import type { PaymentMode } from "@/features/transactions/types"
import type { UserRole } from "@/components/layout/layout-store"

export type AttendanceStatus =
  | "present"
  | "late"
  | "half_day"
  | "leave"
  | "unpaid_leave"
  | "holiday"
  | "absent"

export type PayBasis = "hourly" | "monthly"

export type VerificationMethod = "gps_verified" | "manager_approved" | "manual_override"

export type FallbackReason =
  | "gps_denied"
  | "indoor_inaccuracy"
  | "spoof_flagged"
  | "field_visit"
  | "missed_punch"

export interface OfficeGeofence {
  officeLat: number
  officeLng: number
  radiusMeters: number
  officeLabel: string
}

export interface ShiftPolicy {
  id: string
  name: string
  startTime: string // HH:mm
  endTime: string // HH:mm (supports overnight e.g. 22:00 -> 06:00)
  graceMinutes: number
  halfDayHours: number
  fullDayHours: number
  overtimeMultiplier: number // e.g. 1.5x
  weeklyOffDays: number[] // 0 = Sun, 6 = Sat
  maxGpsAccuracyMeters: number // e.g. 150m indoor drift ceiling
}

export interface OrgHoliday {
  id: string
  date: string // YYYY-MM-DD
  name: string
  isPaid: boolean
  holidayWorkMultiplier: number // e.g. 2.0x double pay if worked on holiday
}

export interface GpsTrustAssessment {
  trustScore: number // 0 - 100
  riskLevel: "low" | "medium" | "high"
  requiresApproval: boolean
  suggestedReason?: FallbackReason
  flags: string[]
}

export interface RegularizationRequest {
  id: string
  memberId: string
  staffName: string
  date: string // YYYY-MM-DD
  action: "check_in" | "check_out" | "full_day"
  requestedTime: string // HH:mm
  fallbackReason: FallbackReason
  explanation: string
  capturedLat?: number | null
  capturedLng?: number | null
  accuracyM?: number | null
  distanceM?: number | null
  spoofRiskScore: number
  spoofFlags: string[]
  status: "pending" | "approved" | "rejected"
  reviewNote?: string | null
  createdAt: string
}

export type PayoutChannel =
  | "upi_qr"
  | "razorpayx_imps"
  | "razorpayx_neft"
  | "razorpayx_upi"
  | "neft_manual"
  | "cheque"
  | "cash"

export type PayoutGatewayStatus =
  | "initiated"
  | "queued"
  | "processing"
  | "processed"
  | "reversed"
  | "failed"

export interface StaffPayoutAccount {
  memberId: string
  accountHolderName: string
  upiId: string
  bankAccountNumber: string
  bankIfsc: string
  bankName: string
  preferredChannel: PayoutChannel
}

export interface StaffMember {
  id: string
  orgId: string
  name: string
  email?: string
  role: UserRole
  phone: string
  designation: string
  payBasis: PayBasis
  baseSalary: number
  hourlyRate: number
  shiftId?: string
  isActive: boolean
  inviteToken?: string
  payoutAccount?: StaffPayoutAccount
}

export interface AttendanceRecord {
  id: string
  memberId: string
  date: string // YYYY-MM-DD
  checkInAt?: string | null // HH:mm
  checkInLat?: number | null
  checkInLng?: number | null
  checkInDistanceM?: number | null
  checkInAccuracyM?: number | null
  checkOutAt?: string | null // HH:mm
  checkOutLat?: number | null
  checkOutLng?: number | null
  checkOutDistanceM?: number | null
  workedHours: number
  overtimeHours?: number
  isLate: boolean
  isHolidayWork?: boolean
  verificationMethod?: VerificationMethod
  spoofRiskScore?: number
  spoofFlags?: string[]
  status: AttendanceStatus
  notes?: string | null
}

export interface PayrollCalculation {
  memberId: string
  staffName: string
  designation: string
  role: UserRole
  payrollMonth: string // YYYY-MM
  payBasis: PayBasis
  baseSalary: number
  hourlyRate: number
  presentDays: number
  lateMarks: number
  paidLeaves: number
  unpaidLeaves: number
  totalWorkedHours: number
  overtimeHours: number
  overtimePay: number
  holidayWorkDays: number
  holidayBonusPay: number
  grossPay: number
  deductions: number
  netPay: number
  status: "pending" | "paid"
  payslipNo?: string
  paidAt?: string
  paymentMode?: PaymentMode
  accountName?: string
  expenseNo?: string
  utrNumber?: string
  gatewayPayoutId?: string
  payoutChannel?: PayoutChannel
  payoutStatus?: PayoutGatewayStatus
  chequeNo?: string
  recipientSummary?: string
}
