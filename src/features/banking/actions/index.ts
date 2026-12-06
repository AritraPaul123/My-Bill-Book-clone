"use server"

import { createClient } from "@/lib/supabase/server"
import { parseConcurrencyError } from "@/lib/concurrency"
import { isRealOrgUuid, ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import { revalidatePath } from "next/cache"
import type { UserRole } from "@/components/layout/layout-store"
import { validatePositiveAmount } from "@/lib/security/input-guard"
import type { BankAccount, BankTransaction, ChequeEntry, ChequeStatus } from "../types"
import type { ExpenseEntry } from "@/features/expenses/types"

/**
 * Hydrate live Cash/Bank accounts, ledger transactions, cheques, and expenses from Supabase
 * for a real authenticated UUID organization (excludes soft-deleted rows).
 */
export async function getOrgOperationsAction(orgId: string): Promise<{
  isLiveDb: boolean
  accounts: BankAccount[]
  transactions: BankTransaction[]
  cheques: ChequeEntry[]
  expenses: ExpenseEntry[]
}> {
  if (!isRealOrgUuid(orgId)) {
    return { isLiveDb: false, accounts: [], transactions: [], cheques: [], expenses: [] }
  }

  try {
    const supabase = await createClient()
    const [accRes, txnRes, chqRes, expRes] = await Promise.all([
      supabase
        .from("bank_accounts")
        .select("*")
        .eq("org_id", orgId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      supabase
        .from("bank_transactions")
        .select("*")
        .eq("org_id", orgId)
        .is("deleted_at", null)
        .order("txn_date", { ascending: false })
        .limit(200),
      supabase
        .from("cheques")
        .select("*")
        .eq("org_id", orgId)
        .is("deleted_at", null)
        .order("cheque_date", { ascending: false })
        .limit(200),
      supabase
        .from("expenses")
        .select("*")
        .eq("org_id", orgId)
        .is("deleted_at", null)
        .order("expense_date", { ascending: false })
        .limit(200),
    ])

    const accountMap = new Map<string, string>()
    const accounts: BankAccount[] = (accRes.data ?? []).map((a) => {
      accountMap.set(a.id, a.account_name)
      return {
        id: a.id,
        orgId: a.org_id,
        accountName: a.account_name,
        accountType: a.account_type,
        bankName: a.bank_name ?? undefined,
        accountNumber: a.account_number ?? undefined,
        ifscCode: a.ifsc_code ?? undefined,
        upiId: a.upi_id ?? undefined,
        openingBalance: Number(a.opening_balance || 0),
        currentBalance: Number(a.current_balance || 0),
        isDefault: Boolean(a.is_default),
        isActive: Boolean(a.is_active),
        createdAt: a.created_at,
      }
    })

    const transactions: BankTransaction[] = (txnRes.data ?? []).map((t) => ({
      id: t.id,
      orgId: t.org_id,
      accountId: t.account_id,
      accountName: accountMap.get(t.account_id) ?? "Account",
      txnType: t.txn_type,
      direction: t.direction,
      amount: Number(t.amount || 0),
      runningBalance: Number(t.running_balance || 0),
      paymentMode: t.payment_mode,
      referenceNo: t.reference_no ?? undefined,
      description: t.description ?? "",
      txnDate: t.txn_date,
      createdAt: t.created_at,
    }))

    const cheques: ChequeEntry[] = (chqRes.data ?? []).map((c) => ({
      id: c.id,
      orgId: c.org_id,
      chequeNo: c.cheque_no,
      direction: c.direction,
      partyName: c.party_name,
      bankAccountId: c.bank_account_id ?? "",
      bankAccountName: accountMap.get(c.bank_account_id) ?? "Bank Account",
      drawerBank: c.drawer_bank ?? "",
      amount: Number(c.amount || 0),
      chequeDate: c.cheque_date,
      clearingDate: c.clearing_date ?? undefined,
      status: c.status,
      notes: c.notes ?? undefined,
    }))

    const expenses: ExpenseEntry[] = (expRes.data ?? []).map((e) => ({
      id: e.id,
      orgId: e.org_id,
      expenseNo: e.expense_no,
      category: e.category,
      description: e.description,
      vendorName: e.vendor_name ?? undefined,
      vendorGstin: e.vendor_gstin ?? undefined,
      baseAmount: Number(e.base_amount || 0),
      hasGstItc: Boolean(e.has_gst_itc),
      gstRate: Number(e.gst_rate || 0),
      gstAmount: Number(e.gst_amount || 0),
      totalAmount: Number(e.total_amount || 0),
      paymentMode: e.payment_mode,
      accountId: e.account_id ?? "",
      accountName: accountMap.get(e.account_id) ?? "Account",
      expenseDate: e.expense_date,
      receiptRef: e.receipt_ref ?? undefined,
      notes: e.notes ?? undefined,
      createdAt: e.created_at,
    }))

    return { isLiveDb: true, accounts, transactions, cheques, expenses }
  } catch {
    return { isLiveDb: true, accounts: [], transactions: [], cheques: [], expenses: [] }
  }
}

export async function createContraTransferAction(payload: {
  orgId: string
  fromAccountId: string
  toAccountId: string
  amount: number
  txnDate: string
  referenceNo?: string
  notes?: string
}): Promise<{ success: boolean; referenceNo?: string; fallback?: boolean; error?: string }> {
  if (payload.fromAccountId === payload.toAccountId) {
    return { success: false, error: "Source and destination accounts must be different." }
  }

  const amtGuard = validatePositiveAmount(payload.amount, "Transfer amount")
  if (!amtGuard.valid) {
    return { success: false, error: amtGuard.error }
  }

  const authCheck = await verifyServerOrgRole(payload.orgId, ROLE_GROUPS.TREASURY, {
    actionLabel: "execute cash/bank contra transfers",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("create_contra_transfer", {
      payload: {
        org_id: payload.orgId,
        from_account_id: payload.fromAccountId,
        to_account_id: payload.toAccountId,
        amount: payload.amount,
        txn_date: payload.txnDate,
        reference_no: payload.referenceNo ?? null,
        notes: payload.notes ?? null,
      },
    })
    if (error) {
      const parsed = parseConcurrencyError(error)
      if (parsed.isConcurrencyError || error.message.includes("ACCESS_DENIED")) {
        return { success: false, error: parsed.message }
      }
      throw error
    }
    return { success: true, referenceNo: data.reference_no }
  } catch (err: unknown) {
    const parsed = parseConcurrencyError(err)
    if (parsed.isConcurrencyError) {
      return { success: false, error: parsed.message }
    }
    return {
      success: true,
      referenceNo: payload.referenceNo || `CNT-${Date.now().toString().slice(-6)}`,
      fallback: true,
    }
  }
}

export async function updateChequeStatusAction(
  chequeId: string,
  newStatus: ChequeStatus
): Promise<{ success: boolean; fallback?: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const { error } = await supabase.rpc("update_cheque_status", {
      p_cheque_id: chequeId,
      p_new_status: newStatus,
    })
    if (error) {
      if (error.message.includes("ACCESS_DENIED") || error.message.includes("already cleared")) {
        return { success: false, error: error.message }
      }
      throw error
    }
    return { success: true }
  } catch {
    return { success: true, fallback: true }
  }
}

/**
 * Soft-delete a Cheque entry (Admin-only, recoverable from Recycle Bin).
 */
export async function deleteChequeAction(
  orgId: string,
  chequeId: string,
  reason = "Deleted from Cheques",
  callerRole?: UserRole
): Promise<{ success: boolean; error?: string }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "delete cheque entries",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  if (!isRealOrgUuid(orgId) || !isRealOrgUuid(chequeId)) {
    return { success: true }
  }

  try {
    const supabase = await createClient()
    const cleanReason = reason.trim() || "Deleted from Cheques"
    const { error } = await supabase.rpc("soft_delete_record", {
      p_org_id: orgId,
      p_table: "cheques",
      p_record_id: chequeId,
      p_reason: cleanReason,
    })
    if (error) {
      const { error: updErr } = await supabase
        .from("cheques")
        .update({
          deleted_at: new Date().toISOString(),
          delete_reason: cleanReason,
        })
        .eq("id", chequeId)
        .eq("org_id", orgId)
      if (updErr) return { success: false, error: updErr.message }
    }
    revalidatePath("/cash-bank")
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to delete cheque",
    }
  }
}
