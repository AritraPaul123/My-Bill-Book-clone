"use server"

import { createClient } from "@/lib/supabase/server"
import type { PaymentMode } from "../types"

function isUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
}

function getErrMsg(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message: unknown }).message)
  }
  return String(err)
}

// ---------------------------------------------------------------------------
// 1. Record Partial / Full Payment Against Invoice (with Overpayment Guard)
// ---------------------------------------------------------------------------

export async function recordPartialPaymentAction(payload: {
  invoiceId: string
  invoiceNo: string
  currentAmountPaid: number
  invoiceTotal: number
  currentStatus: string
  amount: number
  allowExcessAsAdvance: boolean
  paymentMode: Exclude<PaymentMode, "Credit">
  accountId: string
  paymentDate: string
  referenceNo?: string
  notes?: string
}): Promise<{
  success: boolean
  receiptNo?: string
  appliedAmount?: number
  excessAdvance?: number
  newAmountPaid?: number
  newBalanceDue?: number
  newStatus?: "paid" | "partially_paid"
  error?: string
}> {
  if (payload.amount <= 0) {
    return { success: false, error: "Payment amount must be greater than ₹0." }
  }
  if (payload.currentStatus === "cancelled") {
    return { success: false, error: `Cannot record payment for cancelled invoice ${payload.invoiceNo}.` }
  }

  const balanceDue = Math.round((payload.invoiceTotal - payload.currentAmountPaid) * 100) / 100
  if (balanceDue <= 0) {
    return { success: false, error: `Invoice ${payload.invoiceNo} is already fully paid.` }
  }

  if (payload.amount > balanceDue && !payload.allowExcessAsAdvance) {
    return {
      success: false,
      error: `Overpayment blocked: ₹${payload.amount.toFixed(2)} exceeds balance due ₹${balanceDue.toFixed(2)}. Check "Credit excess as customer advance" to accept overpayment.`,
    }
  }

  const applied = Math.min(payload.amount, balanceDue)
  const excess = Math.max(0, Math.round((payload.amount - applied) * 100) / 100)
  const newPaid = Math.round((payload.currentAmountPaid + applied) * 100) / 100
  const newDue = Math.max(0, Math.round((payload.invoiceTotal - newPaid) * 100) / 100)
  const newStatus: "paid" | "partially_paid" = newDue <= 0 ? "paid" : "partially_paid"

  if (!isUuid(payload.invoiceId)) {
    return {
      success: true,
      receiptNo: `RCP-${Date.now().toString().slice(-6)}`,
      appliedAmount: applied,
      excessAdvance: excess,
      newAmountPaid: newPaid,
      newBalanceDue: newDue,
      newStatus,
    }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("record_invoice_payment", {
      payload: {
        invoice_id: payload.invoiceId,
        account_id: payload.accountId || null,
        amount: payload.amount,
        allow_excess_as_advance: payload.allowExcessAsAdvance,
        payment_date: payload.paymentDate,
        payment_mode: payload.paymentMode,
        reference_no: payload.referenceNo ?? null,
        notes: payload.notes ?? null,
      },
    })
    if (error) throw error
    return {
      success: true,
      receiptNo: data.receipt_no,
      appliedAmount: Number(data.applied_amount),
      excessAdvance: Number(data.excess_advance),
      newAmountPaid: Number(data.new_amount_paid),
      newBalanceDue: Number(data.new_balance_due),
      newStatus: data.new_status,
    }
  } catch (err) {
    return { success: false, error: getErrMsg(err) }
  }
}

// ---------------------------------------------------------------------------
// 2. Issue GST Credit Note or Debit Note (Sec 34 CGST Act Compliant)
// ---------------------------------------------------------------------------

export async function issueCreditDebitNoteAction(payload: {
  orgId: string
  noteType: "credit_note" | "debit_note"
  originalInvoiceId?: string
  originalInvoiceNo?: string
  originalInvoiceTotal?: number
  originalIsInterstate?: boolean
  partyId: string
  partyName: string
  noteDate: string
  reason: string
  affectsStock: boolean
  isInterstate: boolean
  taxableAmount: number
  gstRate: number
  notes?: string
}): Promise<{
  success: boolean
  noteNo?: string
  cgstAmount?: number
  sgstAmount?: number
  igstAmount?: number
  totalAmount?: number
  error?: string
}> {
  if (payload.taxableAmount <= 0) {
    return { success: false, error: "Taxable amount must be positive." }
  }

  const effectiveInterstate =
    payload.originalIsInterstate !== undefined
      ? payload.originalIsInterstate
      : payload.isInterstate

  // Zero-paisa-drift rounding
  const totalTax = Math.round(payload.taxableAmount * payload.gstRate) / 100
  const cgst = effectiveInterstate ? 0 : Math.round((totalTax / 2) * 100) / 100
  const sgst = effectiveInterstate ? 0 : Math.round((totalTax - cgst) * 100) / 100
  const igst = effectiveInterstate ? totalTax : 0
  const total = Math.round((payload.taxableAmount + totalTax) * 100) / 100

  // Enforce Credit Note <= Original Invoice Total
  if (
    payload.noteType === "credit_note" &&
    payload.originalInvoiceTotal !== undefined &&
    total > payload.originalInvoiceTotal
  ) {
    return {
      success: false,
      error: `Credit Note total (₹${total.toFixed(2)}) cannot exceed original invoice ${payload.originalInvoiceNo} value (₹${payload.originalInvoiceTotal.toFixed(2)}).`,
    }
  }

  if (!isUuid(payload.orgId) || !isUuid(payload.partyId)) {
    const prefix = payload.noteType === "credit_note" ? "CN" : "DN"
    return {
      success: true,
      noteNo: `${prefix}-2411-${String(Math.floor(1000 + Math.random() * 9000))}`,
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      totalAmount: total,
    }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("issue_credit_debit_note", {
      payload: {
        org_id: payload.orgId,
        note_type: payload.noteType,
        original_invoice_id: payload.originalInvoiceId ?? null,
        party_id: payload.partyId,
        note_date: payload.noteDate,
        reason: payload.reason,
        affects_stock: payload.affectsStock,
        is_interstate: effectiveInterstate,
        taxable_amount: payload.taxableAmount,
        gst_rate: payload.gstRate,
        notes: payload.notes ?? null,
      },
    })
    if (error) throw error
    return {
      success: true,
      noteNo: data.note_no,
      cgstAmount: Number(data.cgst_amount),
      sgstAmount: Number(data.sgst_amount),
      igstAmount: Number(data.igst_amount),
      totalAmount: Number(data.total_amount),
    }
  } catch (err) {
    return { success: false, error: getErrMsg(err) }
  }
}

// ---------------------------------------------------------------------------
// 3. Financial Year Opening Balance Carry-Forward (Idempotent Rollover)
// ---------------------------------------------------------------------------

export async function carryForwardFinancialYearAction(payload: {
  orgId: string
  fromFy: string
  toFy: string
  closeDate: string
  partiesCount: number
  accountsCount: number
  totalReceivables: number
  totalPayables: number
  totalCashBank: number
}): Promise<{
  success: boolean
  newFyStartDate?: string
  partiesCarried?: number
  accountsCarried?: number
  error?: string
}> {
  if (!isUuid(payload.orgId)) {
    const nextDay = new Date(payload.closeDate)
    nextDay.setDate(nextDay.getDate() + 1)
    return {
      success: true,
      newFyStartDate: nextDay.toISOString().split("T")[0],
      partiesCarried: payload.partiesCount,
      accountsCarried: payload.accountsCount,
    }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("carry_forward_financial_year", {
      p_org_id: payload.orgId,
      p_from_fy: payload.fromFy,
      p_to_fy: payload.toFy,
      p_close_date: payload.closeDate,
    })
    if (error) throw error
    return {
      success: true,
      newFyStartDate: data.new_fy_start_date,
      partiesCarried: Number(data.parties_carried),
      accountsCarried: Number(data.accounts_carried),
    }
  } catch (err) {
    return { success: false, error: getErrMsg(err) }
  }
}
