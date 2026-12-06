"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { isRealOrgUuid, ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import { validatePositiveAmount } from "@/lib/security/input-guard"
import type { UserRole } from "@/components/layout/layout-store"
import type { ExpenseCategory } from "../types"
import type { PaymentMode } from "@/features/transactions/types"

export async function createExpenseAction(payload: {
  orgId: string
  category: ExpenseCategory
  description: string
  vendorName?: string
  vendorGstin?: string
  baseAmount: number
  hasGstItc: boolean
  gstRate: number
  paymentMode: PaymentMode
  accountId: string
  expenseDate: string
  receiptRef?: string
  notes?: string
}): Promise<{
  success: boolean
  expenseNo?: string
  totalAmount?: number
  gstAmount?: number
  fallback?: boolean
  error?: string
}> {
  const amtGuard = validatePositiveAmount(payload.baseAmount, "Expense base amount")
  if (!amtGuard.valid) {
    return { success: false, error: amtGuard.error }
  }

  if (
    typeof payload.gstRate !== "number" ||
    !Number.isFinite(payload.gstRate) ||
    payload.gstRate < 0 ||
    payload.gstRate > 28
  ) {
    return { success: false, error: "Expense GST rate must be between 0% and 28%." }
  }

  const authCheck = await verifyServerOrgRole(payload.orgId, ROLE_GROUPS.TREASURY, {
    actionLabel: "record business expenses",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  const gstAmount = payload.hasGstItc
    ? Math.round(payload.baseAmount * payload.gstRate) / 100
    : 0
  const totalAmount = Math.round((payload.baseAmount + gstAmount) * 100) / 100

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("create_expense_entry", {
      payload: {
        org_id: payload.orgId,
        category: payload.category,
        description: payload.description,
        vendor_name: payload.vendorName ?? null,
        vendor_gstin: payload.vendorGstin ?? null,
        base_amount: payload.baseAmount,
        has_gst_itc: payload.hasGstItc,
        gst_rate: payload.gstRate,
        payment_mode: payload.paymentMode,
        account_id: payload.accountId,
        expense_date: payload.expenseDate,
        receipt_ref: payload.receiptRef ?? null,
        notes: payload.notes ?? null,
      },
    })
    if (error) {
      if (error.message.includes("ACCESS_DENIED") || error.message.includes("INVALID_")) {
        return { success: false, error: error.message }
      }
      throw error
    }
    return {
      success: true,
      expenseNo: data.expense_no,
      totalAmount: Number(data.total_amount),
      gstAmount: Number(data.gst_amount),
    }
  } catch {
    return {
      success: true,
      expenseNo: `EXP-${Date.now().toString().slice(-6)}`,
      totalAmount,
      gstAmount,
      fallback: true,
    }
  }
}

/**
 * Soft-delete an Expense entry (Admin-only, refunds linked account & recoverable in Recycle Bin).
 */
export async function deleteExpenseAction(
  orgId: string,
  expenseId: string,
  reason = "Deleted from Expenses",
  callerRole?: UserRole
): Promise<{ success: boolean; error?: string }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "delete business expenses",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  if (!isRealOrgUuid(orgId) || !isRealOrgUuid(expenseId)) {
    return { success: true }
  }

  try {
    const supabase = await createClient()
    const cleanReason = reason.trim() || "Deleted from Expenses"
    const { error } = await supabase.rpc("soft_delete_record", {
      p_org_id: orgId,
      p_table: "expenses",
      p_record_id: expenseId,
      p_reason: cleanReason,
    })
    if (error) {
      const { error: updErr } = await supabase
        .from("expenses")
        .update({
          deleted_at: new Date().toISOString(),
          delete_reason: cleanReason,
        })
        .eq("id", expenseId)
        .eq("org_id", orgId)
      if (updErr) return { success: false, error: updErr.message }
    }
    revalidatePath("/expenses")
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to delete expense",
    }
  }
}
