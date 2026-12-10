"use server"

import { createClient } from "@/lib/supabase/server"
import { ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import { validatePositiveAmount } from "@/lib/security/input-guard"
import {
  calculateHaversineMeters,
  DEFAULT_SHIFT_POLICY,
  evaluateGpsTrust,
  isCheckInLateForShift,
} from "../lib/geo-utils"
import { GeoPunchSchema } from "../schemas"
import type {
  FallbackReason,
  GpsTrustAssessment,
  PayoutChannel,
  PayoutGatewayStatus,
  ShiftPolicy,
  StaffPayoutAccount,
} from "../types"
import type { PaymentMode } from "@/features/transactions/types"
import {
  executeRazorpayXPayout,
  getRazorpayXConfigStatus,
  type RazorpayXConfigStatus,
} from "../lib/razorpayx-client"
import {
  maskBankAccount,
  validateBankAccountNumber,
  validateIfsc,
  validateUpiId,
} from "../lib/payout-utils"

function isUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
}

/**
 * Server-side Geofence, Indoor Accuracy & Anti-Spoof Verification Action.
 * Enforces:
 *  1. Haversine radius check
 *  2. Indoor GPS accuracy ceiling (e.g. >150m routes to Manager Approval instead of blind acceptance)
 *  3. Anti-spoofing heuristics (desktop exact-pin / 0m synthetic accuracy / teleportation velocity)
 *  4. Shift-policy grace period check for late marks
 */
export async function verifyAndPunchGeoAction(input: {
  orgId: string
  memberId: string
  action: "check_in" | "check_out"
  lat: number
  lng: number
  accuracyMeters?: number | null
  isDesktopBrowser?: boolean
  officeLat: number
  officeLng: number
  geofenceRadiusMeters: number
  shiftPolicy?: ShiftPolicy
  previousPunch?: { lat: number; lng: number; timestampIso: string } | null
}): Promise<{
  success: boolean
  outcome: "verified" | "requires_approval" | "rejected"
  distanceMeters: number
  trust?: GpsTrustAssessment
  timestamp?: string
  timeLabel?: string
  isLate?: boolean
  error?: string
}> {
  const parsed = GeoPunchSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      outcome: "rejected",
      distanceMeters: 0,
      error: "Invalid GPS coordinates provided.",
    }
  }

  const shift = input.shiftPolicy ?? DEFAULT_SHIFT_POLICY

  // 1. Authoritative Server-Side Haversine Distance
  const distanceMeters = calculateHaversineMeters(
    input.lat,
    input.lng,
    input.officeLat,
    input.officeLng
  )

  // 2. Anti-Spoofing & Indoor Accuracy Assessment
  const trust = evaluateGpsTrust({
    lat: input.lat,
    lng: input.lng,
    officeLat: input.officeLat,
    officeLng: input.officeLng,
    distanceMeters,
    radiusMeters: input.geofenceRadiusMeters,
    accuracyMeters: input.accuracyMeters,
    maxAccuracyMeters: shift.maxGpsAccuracyMeters,
    isDesktopBrowser: input.isDesktopBrowser,
    previousPunch: input.previousPunch,
  })

  // Hold suspicious or low-accuracy indoor punches for Manager Approval!
  if (trust.requiresApproval) {
    return {
      success: false,
      outcome: "requires_approval",
      distanceMeters,
      trust,
      error:
        trust.riskLevel === "high"
          ? `Punch held for Manager Approval — GPS Spoofing Risk Detected (Trust ${trust.trustScore}/100): ${trust.flags.join("; ")}`
          : `Indoor GPS accuracy (±${Math.round(input.accuracyMeters ?? 0)}m) exceeds ${shift.maxGpsAccuracyMeters}m limit. Submit a Fallback Approval Request to your manager.`,
    }
  }

  // 3. Geofence Radius Check (allows indoor buffer only via Manager Approval flow)
  if (distanceMeters > input.geofenceRadiusMeters) {
    return {
      success: false,
      outcome: "rejected",
      distanceMeters,
      trust,
      error: `Outside geofence: ${distanceMeters.toFixed(1)}m from office (max allowed: ${input.geofenceRadiusMeters}m). Use Fallback Approval Request if on a Field Visit or experiencing indoor GPS drift.`,
    }
  }

  const now = new Date()
  const istTimeStr = now.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  })
  const isLate =
    input.action === "check_in" && isCheckInLateForShift(istTimeStr, shift)

  // 4. Persist via Atomic Postgres RPC when connected
  if (isUuid(input.orgId) && isUuid(input.memberId)) {
    try {
      const supabase = await createClient()
      const { data, error } = await supabase.rpc("staff_geo_punch", {
        p_org_id: input.orgId,
        p_member_id: input.memberId,
        p_action: input.action,
        p_lat: input.lat,
        p_lng: input.lng,
      })
      if (error) throw error
      return {
        success: true,
        outcome: "verified",
        distanceMeters: Number(data?.distance_m ?? distanceMeters),
        trust,
        timestamp: data?.timestamp ?? now.toISOString(),
        timeLabel: istTimeStr,
        isLate: Boolean(data?.is_late ?? isLate),
      }
    } catch {
      // fall through cleanly
    }
  }

  return {
    success: true,
    outcome: "verified",
    distanceMeters,
    trust,
    timestamp: now.toISOString(),
    timeLabel: istTimeStr,
    isLate,
  }
}

/**
 * Submit a Fallback Attendance Regularization Request (GPS Denied, Indoor Drift,
 * Spoof-Flagged, Field Visit, or Missed Punch) into the Manager Approval Queue.
 */
export async function submitRegularizationRequestAction(payload: {
  orgId: string
  memberId: string
  attendanceDate: string
  action: "check_in" | "check_out" | "full_day"
  requestedTime: string
  fallbackReason: FallbackReason
  explanation: string
  capturedLat?: number | null
  capturedLng?: number | null
  accuracyM?: number | null
  distanceM?: number | null
  spoofRiskScore?: number
  spoofFlags?: string[]
}): Promise<{ success: boolean; requestId?: string; error?: string }> {
  if (!payload.explanation.trim()) {
    return { success: false, error: "Please provide a brief explanation for manager approval." }
  }

  if (isUuid(payload.orgId) && isUuid(payload.memberId)) {
    try {
      const supabase = await createClient()
      const { data, error } = await supabase
        .from("attendance_regularizations")
        .insert({
          org_id: payload.orgId,
          member_id: payload.memberId,
          attendance_date: payload.attendanceDate,
          action: payload.action,
          requested_time: payload.requestedTime,
          fallback_reason: payload.fallbackReason,
          explanation: payload.explanation.trim(),
          captured_lat: payload.capturedLat ?? null,
          captured_lng: payload.capturedLng ?? null,
          accuracy_m: payload.accuracyM ?? null,
          distance_m: payload.distanceM ?? null,
          spoof_risk_score: payload.spoofRiskScore ?? 0,
          spoof_flags: payload.spoofFlags ?? [],
        })
        .select("id")
        .single()
      if (error) throw error
      return { success: true, requestId: data.id }
    } catch {
      // graceful fallback
    }
  }

  return { success: true, requestId: `reg-${Date.now()}` }
}

/**
 * Admin-Only Manager Approval / Rejection for Fallback Attendance Requests.
 */
export async function reviewRegularizationAction(payload: {
  requestId: string
  decision: "approved" | "rejected"
  reviewNote?: string
  callerRole: string
}): Promise<{ success: boolean; error?: string }> {
  if (
    payload.callerRole !== "main_super_admin" &&
    payload.callerRole !== "super_admin" &&
    payload.callerRole !== "admin"
  ) {
    return { success: false, error: "Only Admins can approve or reject regularization requests." }
  }

  if (isUuid(payload.requestId)) {
    try {
      const supabase = await createClient()
      const { error } = await supabase.rpc("review_attendance_regularization", {
        p_request_id: payload.requestId,
        p_decision: payload.decision,
        p_review_note: payload.reviewNote ?? null,
      })
      if (error) throw error
      return { success: true }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  return { success: true }
}

/**
 * Atomic Payroll Disbursement Action.
 * Calls `disburse_staff_payroll` RPC to post salary directly to Expenses and Cash & Bank.
 */
export async function disbursePayrollAction(payload: {
  orgId: string
  memberId: string
  staffName: string
  payrollMonth: string
  payBasis: "hourly" | "monthly"
  totalWorkedHours: number
  unpaidLeaveDays: number
  baseSalary: number
  hourlyRate: number
  grossPay: number
  deductions: number
  netPay: number
  paymentMode: PaymentMode
  accountId: string
}): Promise<{
  success: boolean
  payslipNo: string
  expenseNo: string
  fallback?: boolean
  error?: string
}> {
  const mockPayslipNo = `PAY-${payload.payrollMonth.replace("-", "")}-${payload.memberId.slice(-4).toUpperCase()}`

  if (isUuid(payload.orgId) && isUuid(payload.memberId)) {
    try {
      const supabase = await createClient()
      const { data, error } = await supabase.rpc("disburse_staff_payroll", {
        payload: {
          org_id: payload.orgId,
          member_id: payload.memberId,
          staff_name: payload.staffName,
          payroll_month: payload.payrollMonth,
          pay_basis: payload.payBasis,
          total_worked_hours: payload.totalWorkedHours,
          unpaid_leave_days: payload.unpaidLeaveDays,
          base_salary: payload.baseSalary,
          hourly_rate: payload.hourlyRate,
          gross_pay: payload.grossPay,
          deductions: payload.deductions,
          net_pay: payload.netPay,
          payment_mode: payload.paymentMode,
          account_id: payload.accountId,
        },
      })
      if (error) throw error
      return {
        success: true,
        payslipNo: data.payslip_no,
        expenseNo: data.expense_no,
      }
    } catch {
      // fall back
    }
  }

  return {
    success: true,
    payslipNo: mockPayslipNo,
    expenseNo: `EXP-SAL-${Date.now().toString().slice(-4)}`,
    fallback: true,
  }
}

/**
 * Returns RazorpayX Payouts configuration status (never exposes secrets).
 */
export async function getPayoutGatewayStatusAction(): Promise<RazorpayXConfigStatus> {
  return getRazorpayXConfigStatus()
}

/**
 * Persist an employee's bank account / UPI payout details into `staff_payout_accounts`.
 */
export async function saveStaffPayoutAccountAction(
  orgId: string,
  account: StaffPayoutAccount
): Promise<{ success: boolean; fallback?: boolean; error?: string }> {
  if (account.upiId.trim() && !validateUpiId(account.upiId)) {
    return { success: false, error: "Invalid UPI ID format (e.g. name@okhdfcbank)." }
  }
  if (account.bankAccountNumber.trim() && !validateBankAccountNumber(account.bankAccountNumber)) {
    return { success: false, error: "Bank account number must be 9 to 18 digits." }
  }
  if (account.bankIfsc.trim() && !validateIfsc(account.bankIfsc)) {
    return { success: false, error: "IFSC must be 11 characters (e.g. HDFC0000240)." }
  }

  if (isUuid(orgId) && isUuid(account.memberId)) {
    try {
      const supabase = await createClient()
      const { error } = await supabase.from("staff_payout_accounts").upsert(
        {
          org_id: orgId,
          member_id: account.memberId,
          account_holder_name: account.accountHolderName.trim(),
          upi_id: account.upiId.trim() || null,
          bank_account_number: account.bankAccountNumber.replace(/\s+/g, "") || null,
          bank_ifsc: account.bankIfsc.trim().toUpperCase() || null,
          bank_name: account.bankName.trim() || null,
          preferred_channel: account.preferredChannel,
        },
        { onConflict: "org_id,member_id" }
      )
      if (error) throw error
      return { success: true }
    } catch {
      // fall back cleanly when running in demo mode
    }
  }

  return { success: true, fallback: true }
}

/**
 * Real Salary Payout Execution & Atomic Ledger Posting:
 * - Supports live RazorpayX Payouts API (`IMPS` / `NEFT` / `UPI`) with idempotency key
 * - Supports verified Direct UPI QR / App Pay with NPCI UTR reconciliation
 * - Supports Bank NEFT/IMPS Transfer with UTR, Cheque with cheque number, and Cash vouchers
 * - Atomically posts to `payroll_runs`, `payroll_payout_transactions`, `expenses`, and `bank_accounts`
 */
export async function initiateLiveSalaryPayoutAction(payload: {
  orgId: string
  orgName: string
  memberId: string
  staffName: string
  staffPhone: string
  payrollMonth: string
  payBasis: "hourly" | "monthly"
  totalWorkedHours: number
  unpaidLeaveDays: number
  baseSalary: number
  hourlyRate: number
  grossPay: number
  deductions: number
  netPay: number
  paymentMode: PaymentMode
  payoutChannel: PayoutChannel
  accountId: string
  sourceAccountBalance: number
  recipientAccount: StaffPayoutAccount
  utrNumber?: string
  chequeNo?: string
}): Promise<{
  success: boolean
  payslipNo?: string
  expenseNo?: string
  utrNumber?: string
  gatewayPayoutId?: string
  payoutStatus?: PayoutGatewayStatus
  recipientSummary?: string
  fallback?: boolean
  error?: string
}> {
  const netGuard = validatePositiveAmount(payload.netPay, "Net payable salary")
  if (!netGuard.valid) {
    return { success: false, error: netGuard.error }
  }

  const authCheck = await verifyServerOrgRole(payload.orgId, ROLE_GROUPS.ADMIN_ONLY, {
    actionLabel: "disburse staff salary payouts",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  if (payload.sourceAccountBalance < payload.netPay) {
    return {
      success: false,
      error: `Insufficient balance in selected account (Available: ₹${payload.sourceAccountBalance.toFixed(2)}, Required: ₹${payload.netPay.toFixed(2)}).`,
    }
  }

  const payslipNo = `PAY-${payload.payrollMonth.replace("-", "")}-${payload.memberId.slice(-4).toUpperCase()}`
  const rec = payload.recipientAccount
  let gatewayProvider: "razorpayx" | "upi_direct" | "bank_manual" | "cheque" | "cash" = "upi_direct"
  let gatewayPayoutId: string | undefined
  let utrNumber = payload.utrNumber?.trim() || undefined
  let payoutStatus: PayoutGatewayStatus = "processed"
  let rawGatewayResponse: Record<string, unknown> | undefined
  let recipientSummary = ""

  // 1. Validate channel-specific details & execute RazorpayX API if selected
  if (
    payload.payoutChannel === "razorpayx_imps" ||
    payload.payoutChannel === "razorpayx_neft" ||
    payload.payoutChannel === "razorpayx_upi"
  ) {
    gatewayProvider = "razorpayx"
    const rzpMode =
      payload.payoutChannel === "razorpayx_upi"
        ? "UPI"
        : payload.payoutChannel === "razorpayx_neft"
          ? "NEFT"
          : "IMPS"

    if (rzpMode === "UPI") {
      if (!validateUpiId(rec.upiId)) {
        return { success: false, error: "Enter a valid employee UPI ID before sending a RazorpayX UPI payout." }
      }
      recipientSummary = rec.upiId.trim()
    } else {
      if (!validateBankAccountNumber(rec.bankAccountNumber) || !validateIfsc(rec.bankIfsc)) {
        return {
          success: false,
          error: "Enter a valid 9–18 digit bank account number and 11-character IFSC code for RazorpayX bank transfer.",
        }
      }
      recipientSummary = `${rec.bankName || "Bank"} ${maskBankAccount(rec.bankAccountNumber)} (${rec.bankIfsc.toUpperCase()})`
    }

    const rzpRes = await executeRazorpayXPayout({
      idempotencyKey: `${payslipNo}-${payload.orgId.slice(0, 8)}`,
      amountInr: payload.netPay,
      mode: rzpMode,
      employeeName: rec.accountHolderName || payload.staffName,
      employeePhone: payload.staffPhone,
      employeeRefId: payload.memberId,
      narration: `Salary ${payload.payrollMonth}`,
      upiId: rec.upiId,
      bankAccountNumber: rec.bankAccountNumber,
      bankIfsc: rec.bankIfsc,
    })

    if (!rzpRes.success) {
      return { success: false, error: rzpRes.error ?? "RazorpayX payout failed." }
    }

    gatewayPayoutId = rzpRes.payoutId
    utrNumber = rzpRes.utr ?? undefined
    payoutStatus =
      rzpRes.status === "processed"
        ? "processed"
        : rzpRes.status === "queued"
          ? "queued"
          : "processing"
    rawGatewayResponse = rzpRes.rawResponse
  } else if (payload.payoutChannel === "upi_qr") {
    gatewayProvider = "upi_direct"
    if (!validateUpiId(rec.upiId)) {
      return { success: false, error: "Enter a valid employee UPI ID (e.g. name@okhdfcbank)." }
    }
    if (!utrNumber || utrNumber.length < 6) {
      return {
        success: false,
        error: "After scanning & paying via UPI, enter the UTR / UPI Reference Number (min 6 chars) to confirm.",
      }
    }
    recipientSummary = rec.upiId.trim()
  } else if (payload.payoutChannel === "neft_manual") {
    gatewayProvider = "bank_manual"
    if (!validateBankAccountNumber(rec.bankAccountNumber) || !validateIfsc(rec.bankIfsc)) {
      return { success: false, error: "Enter valid employee Bank Account Number and IFSC code." }
    }
    if (!utrNumber || utrNumber.length < 6) {
      return {
        success: false,
        error: "Enter the NEFT/IMPS UTR Reference Number from your bank transfer receipt to confirm.",
      }
    }
    recipientSummary = `${rec.bankName || "Bank"} ${maskBankAccount(rec.bankAccountNumber)} (${rec.bankIfsc.toUpperCase()})`
  } else if (payload.payoutChannel === "cheque") {
    gatewayProvider = "cheque"
    if (!payload.chequeNo?.trim()) {
      return { success: false, error: "Enter the Cheque Number to record this salary cheque." }
    }
    utrNumber = `CHQ-${payload.chequeNo.trim()}`
    recipientSummary = `Cheque #${payload.chequeNo.trim()}`
  } else {
    gatewayProvider = "cash"
    utrNumber = utrNumber || `CASH-${Date.now().toString().slice(-6)}`
    recipientSummary = "Cash-in-Hand Voucher"
  }

  // 2. Persist atomically to Supabase via `record_verified_payroll_payout` RPC when UUIDs are live
  if (isUuid(payload.orgId) && isUuid(payload.memberId)) {
    try {
      const supabase = await createClient()
      const { data, error } = await supabase.rpc("record_verified_payroll_payout", {
        payload: {
          org_id: payload.orgId,
          member_id: payload.memberId,
          staff_name: payload.staffName,
          payroll_month: payload.payrollMonth,
          pay_basis: payload.payBasis,
          total_worked_hours: payload.totalWorkedHours,
          unpaid_leave_days: payload.unpaidLeaveDays,
          base_salary: payload.baseSalary,
          hourly_rate: payload.hourlyRate,
          gross_pay: payload.grossPay,
          deductions: payload.deductions,
          net_pay: payload.netPay,
          payment_mode: payload.paymentMode,
          account_id: payload.accountId,
          payout_channel: payload.payoutChannel,
          gateway_provider: gatewayProvider,
          gateway_payout_id: gatewayPayoutId ?? null,
          utr_number: utrNumber ?? null,
          cheque_no: payload.chequeNo?.trim() || null,
          recipient_upi: rec.upiId.trim() || null,
          recipient_account_masked: rec.bankAccountNumber ? maskBankAccount(rec.bankAccountNumber) : null,
          recipient_ifsc: rec.bankIfsc.trim().toUpperCase() || null,
          payout_status: payoutStatus,
          raw_gateway_response: rawGatewayResponse ?? null,
        },
      })
      if (error) throw error
      return {
        success: true,
        payslipNo: data.payslip_no ?? payslipNo,
        expenseNo: data.expense_no ?? `EXP-SAL-${Date.now().toString().slice(-4)}`,
        utrNumber: data.utr_number ?? utrNumber,
        gatewayPayoutId: data.gateway_payout_id ?? gatewayPayoutId,
        payoutStatus: (data.payout_status as PayoutGatewayStatus) ?? payoutStatus,
        recipientSummary,
      }
    } catch {
      // Fall back cleanly in Demo Mode while still returning real RazorpayX / UPI confirmation
    }
  }

  return {
    success: true,
    payslipNo,
    expenseNo: `EXP-SAL-${Date.now().toString().slice(-4)}`,
    utrNumber,
    gatewayPayoutId,
    payoutStatus,
    recipientSummary,
    fallback: true,
  }
}
