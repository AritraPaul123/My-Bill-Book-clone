"use server"

import { createClient } from "@/lib/supabase/server"
import { isRealOrgUuid, ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import { revalidatePath } from "next/cache"
import type { UserRole } from "@/components/layout/layout-store"
import { validateLineItemsGuardrail } from "@/lib/security/input-guard"
import type {
  PurchaseBill,
  PurchaseBillFormPayload,
  PurchaseSummaryStats,
} from "../types"

const MOCK_PURCHASE_BILLS: PurchaseBill[] = [
  {
    id: "pb-001",
    orgId: "org-demo",
    billNo: "PB-2411-0001",
    purchaseType: "purchase_bill",
    partyId: "sup-001",
    partyName: "Suresh Mobile Accessories",
    summaryNote: "Accessories, Glasses, Covers, Chargers",
    billDate: "2024-11-02",
    dueDate: "2024-11-30",
    supplierInvoiceNo: "SUP/2024/1125",
    status: "paid",
    paymentMode: "Bank_Transfer",
    subtotal: 45000,
    discountAmount: 2250,
    taxableAmount: 42750,
    cgstAmount: 3847.5,
    sgstAmount: 3847.5,
    igstAmount: 0,
    totalTaxAmount: 7695,
    totalAmount: 50445,
    amountPaid: 50445,
    balanceDue: 0,
    isInterstate: false,
    placeOfSupply: "27",
    reverseCharge: false,
    notes: "October stock replenishment",
    createdAt: "2024-11-02T11:00:00Z",
    updatedAt: "2024-11-02T11:00:00Z",
  },
  {
    id: "pb-002",
    orgId: "org-demo",
    billNo: "PB-2411-0002",
    purchaseType: "purchase_bill",
    partyId: "sup-002",
    partyName: "Sharma Electronics Wholesale",
    summaryNote: "Earphones, Cables, Power Banks",
    billDate: "2024-11-08",
    status: "partially_paid",
    paymentMode: "Credit",
    subtotal: 85000,
    discountAmount: 0,
    taxableAmount: 85000,
    cgstAmount: 7650,
    sgstAmount: 7650,
    igstAmount: 0,
    totalTaxAmount: 15300,
    totalAmount: 100300,
    amountPaid: 50000,
    balanceDue: 50300,
    isInterstate: false,
    placeOfSupply: "27",
    reverseCharge: false,
    createdAt: "2024-11-08T16:00:00Z",
    updatedAt: "2024-11-08T16:00:00Z",
  },
  {
    id: "po-001",
    orgId: "org-demo",
    billNo: "PO-2411-0001",
    purchaseType: "purchase_order",
    partyId: "sup-003",
    partyName: "Delhi Wholesale Electronics",
    summaryNote: "LED Bulbs, Fans, Switches",
    billDate: "2024-11-15",
    status: "draft",
    subtotal: 30000,
    discountAmount: 0,
    taxableAmount: 30000,
    cgstAmount: 1500,
    sgstAmount: 1500,
    igstAmount: 0,
    totalTaxAmount: 3000,
    totalAmount: 33000,
    amountPaid: 0,
    balanceDue: 33000,
    isInterstate: false,
    placeOfSupply: "27",
    reverseCharge: false,
    createdAt: "2024-11-15T10:00:00Z",
    updatedAt: "2024-11-15T10:00:00Z",
  },
]

// ---------------------------------------------------------------------------
// Get Purchase Bills
// ---------------------------------------------------------------------------

export async function getPurchaseBillsAction(
  orgId: string,
  filters?: {
    purchaseType?: string
    status?: string
    partyId?: string
    dateFrom?: string
    dateTo?: string
  }
): Promise<{ data: PurchaseBill[]; stats: PurchaseSummaryStats; error?: string }> {
  if (!isRealOrgUuid(orgId)) {
    const stats: PurchaseSummaryStats = {
      totalBills: MOCK_PURCHASE_BILLS.length,
      totalAmount: MOCK_PURCHASE_BILLS.reduce((s, b) => s + b.totalAmount, 0),
      totalPaid: MOCK_PURCHASE_BILLS.reduce((s, b) => s + b.amountPaid, 0),
      totalDue: MOCK_PURCHASE_BILLS.reduce((s, b) => s + b.balanceDue, 0),
    }
    return { data: MOCK_PURCHASE_BILLS.map((b) => ({ ...b, orgId })), stats }
  }

  try {
    const supabase = await createClient()

    let query = supabase
      .from("purchase_bills")
      .select(`*, parties(name)`)
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .order("bill_date", { ascending: false })

    if (filters?.purchaseType) query = query.eq("purchase_type", filters.purchaseType)
    if (filters?.status) query = query.eq("status", filters.status)
    if (filters?.partyId) query = query.eq("party_id", filters.partyId)
    if (filters?.dateFrom) query = query.gte("bill_date", filters.dateFrom)
    if (filters?.dateTo) query = query.lte("bill_date", filters.dateTo)

    const { data, error } = await query
    if (error) throw error

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bills: PurchaseBill[] = (data || []).map((row: any) => ({
      id: row.id,
      orgId: row.org_id,
      billNo: row.bill_no,
      purchaseType: row.purchase_type,
      partyId: row.party_id,
      partyName: row.parties?.name ?? null,
      summaryNote: row.summary_note,
      billDate: row.bill_date,
      dueDate: row.due_date,
      supplierInvoiceNo: row.supplier_invoice_no,
      status: row.status,
      paymentMode: row.payment_mode,
      subtotal: Number(row.subtotal),
      discountAmount: Number(row.discount_amount),
      taxableAmount: Number(row.taxable_amount),
      cgstAmount: Number(row.cgst_amount),
      sgstAmount: Number(row.sgst_amount),
      igstAmount: Number(row.igst_amount),
      totalTaxAmount: Number(row.total_tax_amount),
      totalAmount: Number(row.total_amount),
      amountPaid: Number(row.amount_paid),
      balanceDue: Number(row.balance_due),
      isInterstate: row.is_interstate,
      placeOfSupply: row.place_of_supply,
      reverseCharge: row.reverse_charge,
      notes: row.notes,
      referenceNo: row.reference_no,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))

    const stats: PurchaseSummaryStats = {
      totalBills: bills.length,
      totalAmount: bills.reduce((s, b) => s + b.totalAmount, 0),
      totalPaid: bills.reduce((s, b) => s + b.amountPaid, 0),
      totalDue: bills.reduce((s, b) => s + b.balanceDue, 0),
    }

    return { data: bills, stats }
  } catch (err) {
    return {
      data: [],
      stats: { totalBills: 0, totalAmount: 0, totalPaid: 0, totalDue: 0 },
      error: err instanceof Error ? err.message : "Failed to load purchase bills",
    }
  }
}

// ---------------------------------------------------------------------------
// Create Purchase Bill (atomic Postgres RPC)
// ---------------------------------------------------------------------------

export async function createPurchaseBillAction(
  payload: PurchaseBillFormPayload
): Promise<{
  success: boolean
  billId?: string
  billNo?: string
  totalAmount?: number
  error?: string
}> {
  const authCheck = await verifyServerOrgRole(payload.orgId, ROLE_GROUPS.PURCHASING, {
    actionLabel: "create purchase bills",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  const lineGuard = validateLineItemsGuardrail(payload.items)
  if (!lineGuard.valid) {
    return { success: false, error: lineGuard.error }
  }

  if (!isRealOrgUuid(payload.orgId)) {
    const total = payload.items.reduce((sum, it) => {
      const sub = it.quantity * it.unitPrice
      const taxable = sub - sub * (it.discountPct / 100)
      return sum + taxable + (taxable * it.taxRate) / 100
    }, 0)
    const prefix =
      payload.purchaseType === "purchase_order"
        ? "PO"
        : payload.purchaseType === "purchase_return"
          ? "PRN"
          : "PB"
    return {
      success: true,
      billId: `pb-${Date.now()}`,
      billNo: `${prefix}-${new Date().toISOString().slice(2, 7).replace("-", "")}-${String(
        Math.floor(1000 + Math.random() * 9000)
      )}`,
      totalAmount: Math.round(total * 100) / 100,
    }
  }

  try {
    const supabase = await createClient()

    const { data, error } = await supabase.rpc("create_purchase_bill", {
      payload: {
        org_id: payload.orgId,
        party_id: payload.partyId ?? null,
        purchase_type: payload.purchaseType,
        bill_date: payload.billDate,
        due_date: payload.dueDate ?? null,
        supplier_invoice_no: payload.supplierInvoiceNo ?? null,
        payment_mode: payload.paymentMode ?? null,
        is_interstate: payload.isInterstate,
        place_of_supply: payload.placeOfSupply ?? null,
        summary_note: payload.summaryNote ?? null,
        notes: payload.notes ?? null,
        reference_no: payload.referenceNo ?? null,
        items: payload.items.map((it) => ({
          item_id: it.itemId ?? null,
          item_name: it.itemName,
          item_code: it.itemCode ?? null,
          hsn_sac: it.hsnSac ?? null,
          unit: it.unit,
          quantity: it.quantity,
          unit_conversion_factor: it.unitConversionFactor ?? 1,
          unit_price: it.unitPrice,
          discount_pct: it.discountPct,
          tax_rate: it.taxRate,
        })),
      },
    })

    if (error) throw error

    return {
      success: true,
      billId: data.bill_id,
      billNo: data.bill_no,
      totalAmount: data.total_amount,
    }
  } catch (err) {
    return { success: false, error: String(err) }
  }
}

/**
 * Soft-delete a Purchase Bill / PO / Return (Admin-only, Recycle Bin recoverable).
 */
export async function deletePurchaseBillAction(
  orgId: string,
  billId: string,
  reason = "Deleted from Purchases",
  callerRole?: UserRole
): Promise<{ success: boolean; error?: string }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "delete purchase bills",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error ?? "Access denied" }
  }

  if (!isRealOrgUuid(orgId) || !isRealOrgUuid(billId)) {
    return { success: true }
  }

  try {
    const supabase = await createClient()
    const cleanReason = reason.trim() || "Deleted from Purchases"
    const { error } = await supabase.rpc("soft_delete_record", {
      p_org_id: orgId,
      p_table: "purchase_bills",
      p_record_id: billId,
      p_reason: cleanReason,
    })
    if (error) {
      const { error: updErr } = await supabase
        .from("purchase_bills")
        .update({
          deleted_at: new Date().toISOString(),
          delete_reason: cleanReason,
          status: "cancelled",
        })
        .eq("id", billId)
        .eq("org_id", orgId)
      if (updErr) return { success: false, error: updErr.message }
    }
    revalidatePath("/purchases")
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to delete purchase bill",
    }
  }
}
