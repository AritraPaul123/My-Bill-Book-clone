"use server"

import { createClient } from "@/lib/supabase/server"
import { generateIdempotencyKey, parseConcurrencyError } from "@/lib/concurrency"
import { ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import {
  validateLineItemsGuardrail,
  validateNonNegativeAmount,
} from "@/lib/security/input-guard"
import type {
  Invoice,
  InvoiceFormPayload,
  InvoiceReversalReceipt,
  SalesSummaryStats,
} from "../types"

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message: unknown }).message)
  }
  return String(err)
}

function isUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
}

// ---------------------------------------------------------------------------
// Get Sales Invoices (with optional filters)
// ---------------------------------------------------------------------------

export async function getSalesInvoicesAction(
  orgId: string,
  filters?: {
    invoiceType?: string
    status?: string
    partyId?: string
    dateFrom?: string
    dateTo?: string
  }
): Promise<{ data: Invoice[]; stats: SalesSummaryStats; error?: string }> {
  const MOCK_INVOICES: Invoice[] = [
    {
      id: "inv-001",
      orgId,
      invoiceNo: "INV-2411-0001",
      invoiceType: "sales_invoice",
      partyId: "party-001",
      partyName: "Rajan Electronics",
      partyGstin: "27AABCR1234B1Z5",
      invoiceDate: "2024-11-01",
      dueDate: "2024-11-15",
      status: "paid",
      paymentMode: "UPI",
      subtotal: 10000,
      discountAmount: 500,
      taxableAmount: 9500,
      cgstAmount: 855,
      sgstAmount: 855,
      igstAmount: 0,
      totalTaxAmount: 1710,
      totalAmount: 11210,
      amountPaid: 11210,
      balanceDue: 0,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscountAmount: 0,
      loyaltyPointsEarned: 112,
      isInterstate: false,
      placeOfSupply: "27",
      reverseCharge: false,
      eInvoiceStatus: "generated",
      eInvoiceIrn: "a3a40e1d234abc123",
      notes: "Thank you for your business!",
      revisionNo: 1,
      stockReversed: false,
      items: [
        {
          id: "ii-1",
          itemId: "item-3",
          itemName: "65W GaN Fast Charger Dual USB-C",
          itemCode: "CHG-GAN-65",
          hsnSac: "8504",
          unit: "Pcs",
          quantity: 5,
          unitPrice: 2000,
          discountPct: 5,
          taxableAmount: 9500,
          cgstRate: 9,
          sgstRate: 9,
          igstRate: 0,
          cgstAmount: 855,
          sgstAmount: 855,
          igstAmount: 0,
          totalTaxAmount: 1710,
          totalAmount: 11210,
        },
      ],
      createdAt: "2024-11-01T10:00:00Z",
      updatedAt: "2024-11-01T10:00:00Z",
    },
    {
      id: "inv-002",
      orgId,
      invoiceNo: "INV-2411-0002",
      invoiceType: "sales_invoice",
      partyId: "party-002",
      partyName: "Priya Fashion House",
      invoiceDate: "2024-11-05",
      dueDate: "2024-11-20",
      status: "overdue",
      paymentMode: "Credit",
      subtotal: 25000,
      discountAmount: 0,
      taxableAmount: 25000,
      cgstAmount: 2250,
      sgstAmount: 2250,
      igstAmount: 0,
      totalTaxAmount: 4500,
      totalAmount: 29500,
      amountPaid: 10000,
      balanceDue: 19500,
      loyaltyPointsRedeemed: 50,
      loyaltyDiscountAmount: 50,
      loyaltyPointsEarned: 295,
      isInterstate: false,
      placeOfSupply: "27",
      reverseCharge: false,
      eInvoiceStatus: "pending",
      revisionNo: 1,
      stockReversed: false,
      items: [
        {
          id: "ii-2",
          itemId: "item-5",
          itemName: "ANC Wireless Earbuds Pro",
          itemCode: "AUD-TWS-01",
          hsnSac: "8518",
          unit: "Pcs",
          quantity: 10,
          unitPrice: 2500,
          discountPct: 0,
          taxableAmount: 25000,
          cgstRate: 9,
          sgstRate: 9,
          igstRate: 0,
          cgstAmount: 2250,
          sgstAmount: 2250,
          igstAmount: 0,
          totalTaxAmount: 4500,
          totalAmount: 29500,
        },
      ],
      createdAt: "2024-11-05T14:00:00Z",
      updatedAt: "2024-11-05T14:00:00Z",
    },
    {
      id: "quo-001",
      orgId,
      invoiceNo: "QUO-2411-0001",
      invoiceType: "quotation",
      partyId: "party-003",
      partyName: "MK Traders",
      invoiceDate: "2024-11-10",
      status: "sent",
      subtotal: 50000,
      discountAmount: 2500,
      taxableAmount: 47500,
      cgstAmount: 4275,
      sgstAmount: 4275,
      igstAmount: 0,
      totalTaxAmount: 8550,
      totalAmount: 56050,
      amountPaid: 0,
      balanceDue: 56050,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscountAmount: 0,
      loyaltyPointsEarned: 0,
      isInterstate: false,
      placeOfSupply: "27",
      reverseCharge: false,
      eInvoiceStatus: "pending",
      revisionNo: 1,
      stockReversed: false,
      items: [
        {
          id: "ii-3",
          itemId: "item-8",
          itemName: "AMOLED Calling Smartwatch",
          itemCode: "SMT-WTC-01",
          hsnSac: "8517",
          unit: "Pcs",
          quantity: 15,
          unitPrice: 3333.33,
          discountPct: 5,
          taxableAmount: 47500,
          cgstRate: 9,
          sgstRate: 9,
          igstRate: 0,
          cgstAmount: 4275,
          sgstAmount: 4275,
          igstAmount: 0,
          totalTaxAmount: 8550,
          totalAmount: 56050,
        },
      ],
      createdAt: "2024-11-10T09:00:00Z",
      updatedAt: "2024-11-10T09:00:00Z",
    },
  ]

  if (!isUuid(orgId)) {
    const stats: SalesSummaryStats = {
      totalInvoices: MOCK_INVOICES.length,
      totalAmount: MOCK_INVOICES.reduce((s, i) => s + i.totalAmount, 0),
      totalPaid: MOCK_INVOICES.reduce((s, i) => s + i.amountPaid, 0),
      totalDue: MOCK_INVOICES.reduce((s, i) => s + i.balanceDue, 0),
      overdueCount: MOCK_INVOICES.filter((i) => i.status === "overdue").length,
    }
    return { data: MOCK_INVOICES, stats }
  }

  try {
    const supabase = await createClient()

    let query = supabase
      .from("invoices")
      .select(`
        *,
        parties(name, gstin)
      `)
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .order("invoice_date", { ascending: false })

    if (filters?.invoiceType) {
      query = query.eq("invoice_type", filters.invoiceType)
    }
    if (filters?.status) {
      query = query.eq("status", filters.status)
    }
    if (filters?.partyId) {
      query = query.eq("party_id", filters.partyId)
    }
    if (filters?.dateFrom) {
      query = query.gte("invoice_date", filters.dateFrom)
    }
    if (filters?.dateTo) {
      query = query.lte("invoice_date", filters.dateTo)
    }

    const { data, error } = await query

    if (error) throw error

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const invoices: Invoice[] = (data || []).map((row: any) => ({
      id: row.id,
      orgId: row.org_id,
      invoiceNo: row.invoice_no,
      invoiceType: row.invoice_type,
      partyId: row.party_id,
      partyName: row.parties?.name ?? null,
      partyGstin: row.parties?.gstin ?? null,
      invoiceDate: row.invoice_date,
      dueDate: row.due_date,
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
      loyaltyPointsRedeemed: Number(row.loyalty_points_redeemed),
      loyaltyDiscountAmount: Number(row.loyalty_discount_amount),
      loyaltyPointsEarned: Number(row.loyalty_points_earned),
      isInterstate: row.is_interstate,
      placeOfSupply: row.place_of_supply,
      reverseCharge: row.reverse_charge,
      eInvoiceStatus: row.e_invoice_status,
      eInvoiceIrn: row.e_invoice_irn,
      eInvoiceQr: row.e_invoice_qr,
      notes: row.notes,
      termsConditions: row.terms_conditions,
      referenceNo: row.reference_no,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))

    const stats: SalesSummaryStats = {
      totalInvoices: invoices.length,
      totalAmount: invoices.reduce((s, i) => s + i.totalAmount, 0),
      totalPaid: invoices.reduce((s, i) => s + i.amountPaid, 0),
      totalDue: invoices.reduce((s, i) => s + i.balanceDue, 0),
      overdueCount: invoices.filter((i) => i.status === "overdue").length,
    }

    return { data: invoices, stats }
  } catch (err) {
    return {
      data: [],
      stats: { totalInvoices: 0, totalAmount: 0, totalPaid: 0, totalDue: 0, overdueCount: 0 },
      error: extractErrorMessage(err),
    }
  }
}

// ---------------------------------------------------------------------------
// Get single invoice with line items
// ---------------------------------------------------------------------------

export async function getInvoiceByIdAction(
  invoiceId: string
): Promise<{ data: Invoice | null; error?: string }> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from("invoices")
      .select(`*, parties(name, gstin, billing_address), invoice_items(*)`)
      .eq("id", invoiceId)
      .single()

    if (error) throw error
    if (!data) return { data: null }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const invoice: Invoice = {
      id: data.id,
      orgId: data.org_id,
      invoiceNo: data.invoice_no,
      invoiceType: data.invoice_type,
      partyId: data.party_id,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      partyName: (data as any).parties?.name ?? null,
      invoiceDate: data.invoice_date,
      dueDate: data.due_date,
      status: data.status,
      paymentMode: data.payment_mode,
      subtotal: Number(data.subtotal),
      discountAmount: Number(data.discount_amount),
      taxableAmount: Number(data.taxable_amount),
      cgstAmount: Number(data.cgst_amount),
      sgstAmount: Number(data.sgst_amount),
      igstAmount: Number(data.igst_amount),
      totalTaxAmount: Number(data.total_tax_amount),
      totalAmount: Number(data.total_amount),
      amountPaid: Number(data.amount_paid),
      balanceDue: Number(data.balance_due),
      loyaltyPointsRedeemed: Number(data.loyalty_points_redeemed),
      loyaltyDiscountAmount: Number(data.loyalty_discount_amount),
      loyaltyPointsEarned: Number(data.loyalty_points_earned),
      isInterstate: data.is_interstate,
      placeOfSupply: data.place_of_supply,
      reverseCharge: data.reverse_charge,
      eInvoiceStatus: data.e_invoice_status,
      eInvoiceIrn: data.e_invoice_irn,
      eInvoiceQr: data.e_invoice_qr,
      notes: data.notes,
      termsConditions: data.terms_conditions,
      referenceNo: data.reference_no,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      items: ((data as any).invoice_items || []).map((it: any) => ({
        id: it.id,
        invoiceId: it.invoice_id,
        itemId: it.item_id,
        itemName: it.item_name,
        itemCode: it.item_code,
        hsnSac: it.hsn_sac,
        unit: it.unit,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unit_price),
        discountPct: Number(it.discount_pct),
        taxableAmount: Number(it.taxable_amount),
        cgstRate: Number(it.cgst_rate),
        sgstRate: Number(it.sgst_rate),
        igstRate: Number(it.igst_rate),
        cgstAmount: Number(it.cgst_amount),
        sgstAmount: Number(it.sgst_amount),
        igstAmount: Number(it.igst_amount),
        totalTaxAmount: Number(it.total_tax_amount),
        totalAmount: Number(it.total_amount),
      })),
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    }
    return { data: invoice }
  } catch (err) {
    return { data: null, error: String(err) }
  }
}

// ---------------------------------------------------------------------------
// Create Sales Invoice (calls atomic Postgres RPC)
// ---------------------------------------------------------------------------

export async function createSalesInvoiceAction(
  payload: InvoiceFormPayload
): Promise<{
  success: boolean
  invoiceId?: string
  invoiceNo?: string
  totalAmount?: number
  loyaltyEarned?: number
  error?: string
}> {
  const authCheck = await verifyServerOrgRole(payload.orgId, ROLE_GROUPS.BILLING, {
    actionLabel: "create sales invoices",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  const lineGuard = validateLineItemsGuardrail(payload.items, {
    role: authCheck.resolvedRole,
    enforceRoleDiscountCap: true,
  })
  if (!lineGuard.valid) {
    return { success: false, error: lineGuard.error }
  }

  const loyaltyGuard = validateNonNegativeAmount(
    payload.loyaltyPointsRedeemed ?? 0,
    "Loyalty points redeemed"
  )
  if (!loyaltyGuard.valid) {
    return { success: false, error: loyaltyGuard.error }
  }

  try {
    const supabase = await createClient()

    const { data, error } = await supabase.rpc("create_sales_invoice", {
      payload: {
        org_id: payload.orgId,
        party_id: payload.partyId ?? null,
        invoice_type: payload.invoiceType,
        invoice_date: payload.invoiceDate,
        due_date: payload.dueDate ?? null,
        payment_mode: payload.paymentMode ?? null,
        is_interstate: payload.isInterstate,
        place_of_supply: payload.placeOfSupply ?? null,
        reverse_charge: payload.reverseCharge ?? false,
        loyalty_points_redeemed: payload.loyaltyPointsRedeemed ?? 0,
        notes: payload.notes ?? null,
        terms_conditions: payload.termsConditions ?? null,
        reference_no: payload.referenceNo ?? null,
        idempotency_key: generateIdempotencyKey("inv"),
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
      invoiceId: data.invoice_id,
      invoiceNo: data.invoice_no,
      totalAmount: data.total_amount,
      loyaltyEarned: data.loyalty_earned,
    }
  } catch (err) {
    const parsed = parseConcurrencyError(err)
    return { success: false, error: parsed.isConcurrencyError ? parsed.message : extractErrorMessage(err) }
  }
}

// ---------------------------------------------------------------------------
// Update E-Invoice Status
// ---------------------------------------------------------------------------

export async function updateEInvoiceStatusAction(
  invoiceId: string,
  status: "pending" | "generated" | "cancelled",
  irn?: string,
  ackNo?: string
): Promise<{ success: boolean; error?: string }> {
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      invoiceId
    )
  if (!isUuid) {
    // Demo/mock invoice record — succeed gracefully without hitting Postgres UUID column
    return { success: true }
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from("invoices")
      .update({
        e_invoice_status: status,
        ...(irn ? { e_invoice_irn: irn } : {}),
        ...(ackNo ? { e_invoice_ack_no: ackNo, e_invoice_ack_date: new Date().toISOString() } : {}),
      })
      .eq("id", invoiceId)

    if (error) throw error
    return { success: true }
  } catch (err) {
    return { success: false, error: extractErrorMessage(err) }
  }
}

// ---------------------------------------------------------------------------
// Atomic Edit Saved Invoice (update_sales_invoice RPC)
// Reverses old stock/loyalty/ledger and re-posts updated snapshot in 1 txn
// ---------------------------------------------------------------------------

export async function updateSalesInvoiceAction(
  invoiceId: string,
  payload: InvoiceFormPayload,
  existingSnapshot?: Invoice
): Promise<InvoiceReversalReceipt> {
  const authCheck = await verifyServerOrgRole(payload.orgId, ROLE_GROUPS.TREASURY, {
    actionLabel: "edit saved invoices",
  })
  if (!authCheck.allowed) {
    return { success: false, action: "edited", error: authCheck.error }
  }

  const lineGuard = validateLineItemsGuardrail(payload.items, {
    role: authCheck.resolvedRole,
    enforceRoleDiscountCap: true,
  })
  if (!lineGuard.valid) {
    return { success: false, action: "edited", error: lineGuard.error }
  }

  const loyaltyGuard = validateNonNegativeAmount(
    payload.loyaltyPointsRedeemed ?? 0,
    "Loyalty points redeemed"
  )
  if (!loyaltyGuard.valid) {
    return { success: false, action: "edited", error: loyaltyGuard.error }
  }

  // Guardrails enforced even for demo/mock invoices
  if (existingSnapshot?.status === "cancelled") {
    return {
      success: false,
      action: "edited",
      error: `Cannot edit cancelled invoice ${existingSnapshot.invoiceNo}.`,
    }
  }
  if (existingSnapshot?.eInvoiceStatus === "generated") {
    return {
      success: false,
      action: "edited",
      error: `Cannot edit ${existingSnapshot.invoiceNo} while GST IRN is active. Cancel IRN first.`,
    }
  }

  if (!isUuid(invoiceId)) {
    const newTotal = payload.items.reduce((sum, it) => {
      const taxable = it.quantity * it.unitPrice * (1 - it.discountPct / 100)
      return sum + taxable * (1 + it.taxRate / 100)
    }, 0) - (payload.loyaltyPointsRedeemed ?? 0)
    const roundedNew = Math.max(0, Math.round(newTotal * 100) / 100)
    const oldTotal = existingSnapshot?.totalAmount ?? 0
    const nextRev = (existingSnapshot?.revisionNo ?? 1) + 1

    return {
      success: true,
      action: "edited",
      invoiceNo: existingSnapshot?.invoiceNo ?? invoiceId,
      revisionNo: nextRev,
      totalAmount: roundedNew,
      balanceDelta: Math.round((roundedNew - oldTotal) * 100) / 100,
      loyaltyDelta:
        Math.floor(roundedNew * 0.01) -
        (payload.loyaltyPointsRedeemed ?? 0) -
        ((existingSnapshot?.loyaltyPointsEarned ?? 0) -
          (existingSnapshot?.loyaltyPointsRedeemed ?? 0)),
      summary: `Amended ${existingSnapshot?.invoiceNo ?? "invoice"} to Rev ${nextRev}: reversed prior stock/loyalty/ledger and reposted atomically.`,
    }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("update_sales_invoice", {
      p_invoice_id: invoiceId,
      payload: {
        expected_revision_no: existingSnapshot?.revisionNo ?? null,
        party_id: payload.partyId ?? null,
        invoice_type: payload.invoiceType,
        invoice_date: payload.invoiceDate,
        due_date: payload.dueDate ?? null,
        payment_mode: payload.paymentMode ?? null,
        is_interstate: payload.isInterstate,
        place_of_supply: payload.placeOfSupply ?? null,
        reverse_charge: payload.reverseCharge ?? false,
        loyalty_points_redeemed: payload.loyaltyPointsRedeemed ?? 0,
        notes: payload.notes ?? null,
        terms_conditions: payload.termsConditions ?? null,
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
      action: "edited",
      invoiceNo: data.invoice_no,
      revisionNo: Number(data.revision_no),
      totalAmount: Number(data.total_amount),
      balanceDelta: Number(data.total_amount) - Number(data.previous_total ?? 0),
      summary: `Amended ${data.invoice_no} (Rev ${data.revision_no}) with atomic reversal & repost.`,
    }
  } catch (err) {
    const parsed = parseConcurrencyError(err)
    return {
      success: false,
      action: "edited",
      error: parsed.isConcurrencyError ? parsed.message : extractErrorMessage(err),
    }
  }
}

// ---------------------------------------------------------------------------
// Atomic Cancel Saved Invoice (cancel_sales_invoice RPC)
// Reverses stock, loyalty, and posts explicit reversal ledger entry ONCE
// ---------------------------------------------------------------------------

export async function cancelSalesInvoiceAction(
  invoiceId: string,
  reason: string,
  existingSnapshot?: Invoice
): Promise<InvoiceReversalReceipt> {
  if (existingSnapshot?.status === "cancelled" || existingSnapshot?.stockReversed) {
    return {
      success: false,
      action: "cancelled",
      alreadyReversed: true,
      error: `Invoice ${existingSnapshot.invoiceNo} is already cancelled (double-reversal blocked).`,
    }
  }

  if (!isUuid(invoiceId)) {
    const isQuotation = existingSnapshot?.invoiceType === "quotation"
    const isReturn = existingSnapshot?.invoiceType === "sales_return"
    const stockDeltas = isQuotation
      ? []
      : (existingSnapshot?.items ?? []).map((it) => ({
          itemName: it.itemName,
          qtyDelta: isReturn ? -it.quantity : it.quantity,
        }))
    const balanceDelta = isQuotation
      ? 0
      : isReturn
        ? existingSnapshot?.totalAmount ?? 0
        : -(existingSnapshot?.totalAmount ?? 0)
    const loyaltyDelta = isQuotation
      ? 0
      : (existingSnapshot?.loyaltyPointsRedeemed ?? 0) -
        (existingSnapshot?.loyaltyPointsEarned ?? 0)

    return {
      success: true,
      action: "cancelled",
      invoiceNo: existingSnapshot?.invoiceNo ?? invoiceId,
      alreadyReversed: false,
      stockDeltas,
      balanceDelta,
      loyaltyDelta,
      summary: `Cancelled ${existingSnapshot?.invoiceNo ?? "invoice"} — stock restored, party balance adjusted by ${balanceDelta}, loyalty adjusted by ${loyaltyDelta} pts, reversal ledger entry posted.`,
    }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("cancel_sales_invoice", {
      p_invoice_id: invoiceId,
      p_reason: reason,
    })
    if (error) throw error

    return {
      success: true,
      action: "cancelled",
      invoiceNo: data.invoice_no,
      alreadyReversed: false,
      stockDeltas: (data.stock_deltas ?? []).map(
        (d: { item_name: string; qty_delta: number }) => ({
          itemName: d.item_name,
          qtyDelta: Number(d.qty_delta),
        })
      ),
      balanceDelta: Number(data.balance_delta ?? 0),
      loyaltyDelta: Number(data.loyalty_delta ?? 0),
      summary: `Cancelled ${data.invoice_no} atomically with full stock, loyalty, and ledger reversal.`,
    }
  } catch (err) {
    return { success: false, action: "cancelled", error: extractErrorMessage(err) }
  }
}

// ---------------------------------------------------------------------------
// Atomic Delete Saved Invoice (delete_sales_invoice RPC)
// Reverses effects ONLY if not already cancelled (zero double-counting!)
// ---------------------------------------------------------------------------

export async function deleteSalesInvoiceAction(
  invoiceId: string,
  existingSnapshot?: Invoice
): Promise<InvoiceReversalReceipt> {
  if (existingSnapshot?.eInvoiceStatus === "generated") {
    return {
      success: false,
      action: "deleted",
      error: `Cannot delete ${existingSnapshot.invoiceNo} with an active GST IRN. Cancel the invoice instead.`,
    }
  }

  if (!isUuid(invoiceId)) {
    const alreadyReversed =
      existingSnapshot?.status === "cancelled" || Boolean(existingSnapshot?.stockReversed)
    const isQuotation = existingSnapshot?.invoiceType === "quotation"
    const isReturn = existingSnapshot?.invoiceType === "sales_return"

    const balanceDelta =
      alreadyReversed || isQuotation
        ? 0
        : isReturn
          ? existingSnapshot?.totalAmount ?? 0
          : -(existingSnapshot?.totalAmount ?? 0)
    const loyaltyDelta =
      alreadyReversed || isQuotation
        ? 0
        : (existingSnapshot?.loyaltyPointsRedeemed ?? 0) -
          (existingSnapshot?.loyaltyPointsEarned ?? 0)

    return {
      success: true,
      action: "deleted",
      invoiceNo: existingSnapshot?.invoiceNo ?? invoiceId,
      alreadyReversed,
      balanceDelta,
      loyaltyDelta,
      summary: alreadyReversed
        ? `Deleted already-cancelled ${existingSnapshot?.invoiceNo} cleanly (0 double-reversal).`
        : `Deleted ${existingSnapshot?.invoiceNo} after reversing stock, loyalty (${loyaltyDelta} pts), and party balance (${balanceDelta}).`,
    }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("delete_sales_invoice", {
      p_invoice_id: invoiceId,
    })
    if (error) throw error

    return {
      success: true,
      action: "deleted",
      invoiceNo: data.invoice_no,
      alreadyReversed: Boolean(data.already_reversed),
      balanceDelta: Number(data.balance_delta ?? 0),
      loyaltyDelta: Number(data.loyalty_delta ?? 0),
      summary: data.already_reversed
        ? `Deleted already-cancelled ${data.invoice_no} (zero double-reversal).`
        : `Deleted ${data.invoice_no} cleanly after full atomic stock, loyalty, and ledger reversal.`,
    }
  } catch (err) {
    return { success: false, action: "deleted", error: extractErrorMessage(err) }
  }
}
