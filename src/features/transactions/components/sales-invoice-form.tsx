"use client"

import * as React from "react"
import { useForm, useFieldArray, useWatch, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Plus, Trash2, ChevronDown, ChevronUp, Gift, AlertTriangle, Package } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { formatINR } from "@/lib/utils"
import { getItemsForRoleAction } from "@/features/items/actions"
import { getPartiesAction } from "@/features/parties/actions"
import { InvoiceFormSchema, type InvoiceFormValues } from "../schemas"
import type { Invoice, InvoiceReversalReceipt, InvoiceType, PaymentMode } from "../types"
import {
  resolveGSTSupplyRegime,
  calculateGSTLineExact,
  type GSTSupplyCategory,
} from "../lib/gst-engine"

// ---------------------------------------------------------------------------
// GST State Codes (India)
// ---------------------------------------------------------------------------

const GST_STATE_CODES = [
  { code: "01", name: "Jammu & Kashmir" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "03", name: "Punjab" },
  { code: "04", name: "Chandigarh" },
  { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi" },
  { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "10", name: "Bihar" },
  { code: "11", name: "Sikkim" },
  { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal" },
  { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha" },
  { code: "22", name: "Chhattisgarh" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "24", name: "Gujarat" },
  { code: "26", name: "Dadra & Nagar Haveli" },
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "30", name: "Goa" },
  { code: "31", name: "Lakshadweep" },
  { code: "32", name: "Kerala" },
  { code: "33", name: "Tamil Nadu" },
  { code: "34", name: "Puducherry" },
  { code: "35", name: "Andaman & Nicobar Islands (UT)" },
  { code: "36", name: "Telangana" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "38", name: "Ladakh (UT)" },
]

const PAYMENT_MODES: PaymentMode[] = ["Cash", "UPI", "Bank_Transfer", "Card", "Cheque", "Credit"]
const INVOICE_TYPES: { value: InvoiceType; label: string }[] = [
  { value: "sales_invoice", label: "Tax Invoice" },
  { value: "quotation", label: "Quotation" },
  { value: "delivery_challan", label: "Delivery Challan" },
  { value: "sales_return", label: "Credit Note / Return" },
]
const GST_RATES = [0, 5, 12, 18, 28]

// ---------------------------------------------------------------------------
// Demo party list (replace with real Supabase fetch)
// ---------------------------------------------------------------------------
interface PartyOption {
  id: string
  name: string
  gstin?: string
  stateCode?: string
  loyaltyPoints: number
  customDiscountPct: number
  customerTier?: string
}

const DEMO_PARTIES: PartyOption[] = []

// ---------------------------------------------------------------------------
// Line item calculation helper
// ---------------------------------------------------------------------------
function calcItem(
  qty: number,
  price: number,
  discPct: number,
  taxRate: number,
  isInterstate: boolean
) {
  const lineSubtotal = qty * price
  const discAmt = lineSubtotal * (discPct / 100)
  const taxable = lineSubtotal - discAmt
  const halfTax = taxRate / 2
  const cgst = isInterstate ? 0 : Math.round(taxable * halfTax) / 100
  const sgst = isInterstate ? 0 : Math.round(taxable * halfTax) / 100
  const igst = isInterstate ? Math.round(taxable * taxRate) / 100 : 0
  const total = taxable + cgst + sgst + igst
  return { lineSubtotal, discAmt, taxable, cgst, sgst, igst, total }
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface SalesInvoiceFormProps {
  orgId: string
  defaultType?: InvoiceType
  initialInvoice?: Invoice | null
  onSuccess?: (invoiceNo: string, totalAmount: number, updatedInvoice?: Invoice, receipt?: InvoiceReversalReceipt) => void
  onCancel?: () => void
}

export function SalesInvoiceForm({
  orgId,
  defaultType = "sales_invoice",
  initialInvoice = null,
  onSuccess,
  onCancel,
}: SalesInvoiceFormProps) {
  const isEditMode = Boolean(initialInvoice)
  const initialParty = initialInvoice?.partyId
    ? DEMO_PARTIES.find((p) => p.id === initialInvoice.partyId) ?? null
    : null

  const [selectedParty, setSelectedParty] = React.useState<PartyOption | null>(initialParty)
  const [supplyCategory, setSupplyCategory] = React.useState<GSTSupplyCategory>("regular")
  const [isInterstate, setIsInterstate] = React.useState(initialInvoice?.isInterstate ?? false)
  const [submitting, setSubmitting] = React.useState(false)
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const [partyOptions, setPartyOptions] = React.useState<PartyOption[]>([])
  const [salesCatalog, setSalesCatalog] = React.useState<
    Array<{
      id: string
      itemCode: string
      name: string
      hsnSac?: string | null
      unit: string
      purchaseUnit?: string | null
      unitsPerPack: number
      salePrice: number
      taxRate: number
      currentStock: number
    }>
  >([])

  React.useEffect(() => {
    let active = true
    if (!orgId) return
    Promise.all([getPartiesAction(orgId), getItemsForRoleAction(orgId)]).then(
      ([partiesRes, itemsRes]) => {
        if (!active) return
        if (partiesRes.data) {
          setPartyOptions(
            partiesRes.data.map((pt) => ({
              id: pt.id,
              name: pt.name,
              gstin: pt.gstin ?? undefined,
              stateCode: pt.gstin ? pt.gstin.slice(0, 2) : "27",
              loyaltyPoints: Number(pt.loyaltyPoints ?? 0),
              customDiscountPct: Number(pt.customDiscountPct ?? 0),
              customerTier: pt.customerTier ?? "Regular",
            }))
          )
        }
        if (itemsRes.data) {
          setSalesCatalog(
            itemsRes.data.map((it) => ({
              id: it.id,
              itemCode: it.itemCode,
              name: it.name,
              hsnSac: it.hsnSac,
              unit: it.unit || "PCS",
              purchaseUnit: it.purchaseUnit,
              unitsPerPack: it.unitsPerPack || 1,
              salePrice: it.salePrice,
              taxRate: it.taxRate,
              currentStock: it.currentStock,
            }))
          )
        }
      }
    )
    return () => {
      active = false
    }
  }, [orgId])

  React.useEffect(() => {
    let active = true
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orgId)) {
      return
    }
    getItemsForRoleAction(orgId).then((res) => {
      if (!active || res.error) return
      setSalesCatalog(
        res.data.map((it) => ({
          id: it.id,
          itemCode: it.itemCode,
          name: it.name,
          hsnSac: it.hsnSac,
          unit: it.unit || "PCS",
          purchaseUnit: it.purchaseUnit || null,
          unitsPerPack: Math.max(1, it.unitsPerPack ?? 1),
          salePrice: it.salePrice,
          taxRate: it.taxRate,
          currentStock: it.currentStock,
        }))
      )
    })
    return () => {
      active = false
    }
  }, [orgId])

  const form = useForm<InvoiceFormValues>({
    resolver: zodResolver(InvoiceFormSchema) as unknown as Resolver<InvoiceFormValues>,
    defaultValues: initialInvoice
      ? {
          partyId: initialInvoice.partyId ?? "",
          invoiceType: initialInvoice.invoiceType,
          invoiceDate: initialInvoice.invoiceDate,
          dueDate: initialInvoice.dueDate ?? "",
          paymentMode: initialInvoice.paymentMode ?? undefined,
          isInterstate: initialInvoice.isInterstate,
          placeOfSupply: initialInvoice.placeOfSupply ?? "",
          reverseCharge: initialInvoice.reverseCharge,
          loyaltyPointsRedeemed: initialInvoice.loyaltyPointsRedeemed ?? 0,
          notes: initialInvoice.notes ?? "",
          termsConditions: initialInvoice.termsConditions ?? "",
          referenceNo: initialInvoice.referenceNo ?? "",
          items:
            initialInvoice.items && initialInvoice.items.length > 0
              ? initialInvoice.items.map((it) => ({
                  itemId: it.itemId ?? undefined,
                  itemName: it.itemName,
                  itemCode: it.itemCode ?? undefined,
                  hsnSac: it.hsnSac ?? undefined,
                  unit: it.unit,
                  quantity: it.quantity,
                  unitPrice: it.unitPrice,
                  discountPct: it.discountPct,
                  taxRate: it.igstRate > 0 ? it.igstRate : it.cgstRate + it.sgstRate,
                }))
              : [
                  {
                    itemName: "Invoice Line Item",
                    unit: "Pcs",
                    quantity: 1,
                    unitPrice: initialInvoice.taxableAmount,
                    discountPct: 0,
                    taxRate:
                      initialInvoice.taxableAmount > 0
                        ? Math.round((initialInvoice.totalTaxAmount / initialInvoice.taxableAmount) * 100)
                        : 18,
                  },
                ],
        }
      : {
          invoiceType: defaultType,
          invoiceDate: new Date().toISOString().split("T")[0],
          isInterstate: false,
          reverseCharge: false,
          loyaltyPointsRedeemed: 0,
          items: [
            { itemName: "", unit: "Pcs", quantity: 1, unitPrice: 0, discountPct: 0, taxRate: 18 },
          ],
        },
  })

  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" })
  const watchedItems = useWatch({ control: form.control, name: "items" }) ?? []
  const watchedLoyaltyRedeemed = useWatch({ control: form.control, name: "loyaltyPointsRedeemed" }) ?? 0
  const watchedPos = useWatch({ control: form.control, name: "placeOfSupply" })

  // Authoritative Indian GST Supply Regime (handles SEZ same-state IGST, UTGST, PoS vs GSTIN mismatch)
  const gstRegime = React.useMemo(
    () =>
      resolveGSTSupplyRegime({
        orgStateCode: "27", // Maharashtra default org origin
        placeOfSupply: watchedPos || selectedParty?.stateCode || "27",
        partyGstin: selectedParty?.gstin,
        supplyCategory,
      }),
    [watchedPos, selectedParty, supplyCategory]
  )

  React.useEffect(() => {
    setIsInterstate(gstRegime.isInterstate)
    form.setValue("isInterstate", gstRegime.isInterstate)
  }, [gstRegime.isInterstate, form])

  // Totals (Exact Zero-Paisa-Drift GST math: cgst + sgst === totalTax)
  const totals = (() => {
    let subtotal = 0, discountAmount = 0, taxableAmount = 0
    let cgstAmount = 0, sgstAmount = 0, igstAmount = 0
    for (const item of watchedItems) {
      const c = calculateGSTLineExact({
        quantity: item.quantity || 0,
        unitPrice: item.unitPrice || 0,
        discountPct: item.discountPct || 0,
        taxRate: item.taxRate || 0,
        regime: gstRegime,
      })
      subtotal += c.lineSubtotal
      discountAmount += c.discountAmount
      taxableAmount += c.taxableAmount
      cgstAmount += c.cgst
      sgstAmount += c.sgst
      igstAmount += c.igst
    }
    const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
    const totalTax = round2(cgstAmount + sgstAmount + igstAmount)
    const loyaltyDiscount = Math.min(watchedLoyaltyRedeemed, round2(taxableAmount + totalTax))
    const grandTotal = round2(taxableAmount + totalTax - loyaltyDiscount)
    return {
      subtotal: round2(subtotal),
      discountAmount: round2(discountAmount),
      taxableAmount: round2(taxableAmount),
      cgstAmount: round2(cgstAmount),
      sgstAmount: round2(sgstAmount),
      igstAmount: round2(igstAmount),
      totalTax,
      loyaltyDiscount,
      grandTotal,
    }
  })()

  const handlePartyChange = (partyId: string) => {
    const party = partyOptions.find((p) => p.id === partyId) ?? null
    setSelectedParty(party)
    form.setValue("partyId", partyId)
    if (party?.stateCode) {
      const orgStateCode = "27" // hardcoded org state: Maharashtra
      const interstate = party.stateCode !== orgStateCode
      setIsInterstate(interstate)
      form.setValue("isInterstate", interstate)
      form.setValue("placeOfSupply", party.stateCode)
    }
    // Auto-apply tier discount to all existing items
    if (party && party.customDiscountPct > 0) {
      const currentItems = form.getValues("items")
      currentItems.forEach((_, idx) => {
        form.setValue(`items.${idx}.discountPct`, party.customDiscountPct)
      })
    }
  }

  const handleSubmit = async (values: InvoiceFormValues) => {
    setSubmitting(true)
    setSubmitError(null)
    try {
      const payload = {
        orgId,
        partyId: values.partyId,
        invoiceType: values.invoiceType,
        invoiceDate: values.invoiceDate,
        dueDate: values.dueDate,
        paymentMode: values.paymentMode,
        isInterstate: values.isInterstate,
        placeOfSupply: values.placeOfSupply,
        reverseCharge: values.reverseCharge,
        loyaltyPointsRedeemed: values.loyaltyPointsRedeemed,
        notes: values.notes,
        termsConditions: values.termsConditions,
        referenceNo: values.referenceNo,
        items: values.items.map((it) => ({
          itemId: it.itemId,
          itemName: it.itemName,
          itemCode: it.itemCode,
          hsnSac: it.hsnSac,
          unit: it.unit,
          quantity: it.quantity,
          unitConversionFactor: Math.max(1, it.unitConversionFactor || 1),
          unitPrice: it.unitPrice,
          discountPct: it.discountPct,
          taxRate: it.taxRate,
        })),
      }

      if (isEditMode && initialInvoice) {
        const { updateSalesInvoiceAction } = await import("../actions/sales")
        const receipt = await updateSalesInvoiceAction(
          initialInvoice.id,
          payload,
          initialInvoice
        )
        if (receipt.success && receipt.invoiceNo) {
          const updatedInvoice: Invoice = {
            ...initialInvoice,
            partyId: values.partyId || null,
            partyName: selectedParty?.name ?? initialInvoice.partyName,
            partyGstin: selectedParty?.gstin ?? initialInvoice.partyGstin,
            invoiceType: values.invoiceType,
            invoiceDate: values.invoiceDate,
            dueDate: values.dueDate || null,
            paymentMode: values.paymentMode ?? null,
            isInterstate: values.isInterstate,
            placeOfSupply: values.placeOfSupply || null,
            reverseCharge: values.reverseCharge,
            subtotal: totals.subtotal,
            discountAmount: totals.discountAmount,
            taxableAmount: totals.taxableAmount,
            cgstAmount: totals.cgstAmount,
            sgstAmount: totals.sgstAmount,
            igstAmount: totals.igstAmount,
            totalTaxAmount: totals.totalTax,
            totalAmount: totals.grandTotal,
            amountPaid:
              values.paymentMode && values.paymentMode !== "Credit"
                ? totals.grandTotal
                : 0,
            balanceDue:
              values.paymentMode && values.paymentMode !== "Credit"
                ? 0
                : totals.grandTotal,
            status:
              values.paymentMode && values.paymentMode !== "Credit"
                ? "paid"
                : "draft",
            loyaltyPointsRedeemed: values.loyaltyPointsRedeemed,
            loyaltyDiscountAmount: totals.loyaltyDiscount,
            loyaltyPointsEarned:
              values.invoiceType === "sales_invoice"
                ? Math.floor(totals.grandTotal * 0.01)
                : 0,
            notes: values.notes || null,
            termsConditions: values.termsConditions || null,
            revisionNo: receipt.revisionNo ?? (initialInvoice.revisionNo ?? 1) + 1,
            items: values.items.map((it) => {
              const c = calcItem(it.quantity, it.unitPrice, it.discountPct, it.taxRate, isInterstate)
              return {
                itemId: it.itemId ?? null,
                itemName: it.itemName,
                itemCode: it.itemCode ?? null,
                hsnSac: it.hsnSac ?? null,
                unit: it.unit,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
                discountPct: it.discountPct,
                taxableAmount: c.taxable,
                cgstRate: isInterstate ? 0 : it.taxRate / 2,
                sgstRate: isInterstate ? 0 : it.taxRate / 2,
                igstRate: isInterstate ? it.taxRate : 0,
                cgstAmount: c.cgst,
                sgstAmount: c.sgst,
                igstAmount: c.igst,
                totalTaxAmount: c.cgst + c.sgst + c.igst,
                totalAmount: c.total,
              }
            }),
            updatedAt: new Date().toISOString(),
          }
          onSuccess?.(receipt.invoiceNo, totals.grandTotal, updatedInvoice, receipt)
        } else {
          setSubmitError(receipt.error ?? "Failed to amend invoice")
        }
      } else {
        const { createSalesInvoiceAction } = await import("../actions/sales")
        const result = await createSalesInvoiceAction(payload)
        if (result.success && result.invoiceNo) {
          onSuccess?.(result.invoiceNo, result.totalAmount ?? 0)
        } else {
          setSubmitError(result.error ?? "Failed to create invoice")
        }
      }
    } catch (err) {
      setSubmitError(String(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-6">
      {isEditMode && initialInvoice && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/70 dark:bg-blue-950/30 p-3 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
          <div>
            <strong>Atomic Edit Mode ({initialInvoice.invoiceNo} • Rev {initialInvoice.revisionNo ?? 1}):</strong>{" "}
            Saving will atomically reverse prior stock quantities, customer balance, and loyalty points, then post the amended invoice in a single database transaction — zero double-counting.
          </div>
        </div>
      )}
      {/* Header Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Invoice Type */}
        <div className="space-y-1">
          <label className="text-sm font-medium">Invoice Type</label>
          <Controller
            control={form.control}
            name="invoiceType"
            render={({ field }) => (
              <select
                {...field}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {INVOICE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            )}
          />
        </div>

        {/* Invoice Date */}
        <div className="space-y-1">
          <label className="text-sm font-medium">Invoice Date *</label>
          <Input type="date" {...form.register("invoiceDate")} />
          {form.formState.errors.invoiceDate && (
            <p className="text-xs text-destructive">{form.formState.errors.invoiceDate.message}</p>
          )}
        </div>

        {/* Due Date */}
        <div className="space-y-1">
          <label className="text-sm font-medium">Due Date</label>
          <Input type="date" {...form.register("dueDate")} />
        </div>
      </div>

      {/* Party & Payment */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Customer */}
        <div className="space-y-1 md:col-span-2">
          <label className="text-sm font-medium">Customer</label>
          <select
            value={form.watch("partyId") ?? ""}
            onChange={(e) => handlePartyChange(e.target.value)}
            className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">— Select Customer —</option>
            {partyOptions.map((p) => (
              <option key={p.id} value={p.id}>{p.name}{p.customerTier ? ` (${p.customerTier})` : ""}</option>
            ))}
          </select>
          {selectedParty && (
            <div className="flex flex-wrap gap-2 mt-1">
              {selectedParty.customerTier && (
                <Badge variant="secondary" className="text-xs">{selectedParty.customerTier}</Badge>
              )}
              {selectedParty.customDiscountPct > 0 && (
                <Badge variant="outline" className="text-xs text-emerald-600">
                  {selectedParty.customDiscountPct}% Tier Discount Applied
                </Badge>
              )}
              {selectedParty.loyaltyPoints > 0 && (
                <Badge variant="outline" className="text-xs text-amber-600">
                  <Gift className="h-3 w-3 mr-1" />
                  {selectedParty.loyaltyPoints} pts available
                </Badge>
              )}
              {isInterstate && (
                <Badge variant="destructive" className="text-xs">Interstate → IGST</Badge>
              )}
            </div>
          )}
        </div>

        {/* Payment Mode */}
        <div className="space-y-1">
          <label className="text-sm font-medium">Payment Mode</label>
          <Controller
            control={form.control}
            name="paymentMode"
            render={({ field }) => (
              <select
                {...field}
                value={field.value ?? ""}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">— Select Mode —</option>
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>{m.replace("_", " ")}</option>
                ))}
              </select>
            )}
          />
        </div>
      </div>

      {/* Place of Supply, GST Supply Category (SEZ/Export) & Reverse Charge */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div className="space-y-1">
            <label className="text-sm font-medium">Place of Supply (PoS)</label>
            <Controller
              control={form.control}
              name="placeOfSupply"
              render={({ field }) => (
                <select
                  {...field}
                  value={field.value ?? ""}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="">— Same as Org (27 – Maharashtra) —</option>
                  {GST_STATE_CODES.map((s) => (
                    <option key={s.code} value={s.code}>{s.code} – {s.name}</option>
                  ))}
                </select>
              )}
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">GST Supply Category</label>
            <select
              value={supplyCategory}
              onChange={(e) => setSupplyCategory(e.target.value as GSTSupplyCategory)}
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="regular">Regular Domestic</option>
              <option value="sez_with_tax">SEZ Supply (With Tax → IGST)</option>
              <option value="sez_without_tax">SEZ Supply (LUT → 0% IGST)</option>
              <option value="export">Export Under LUT (0% IGST)</option>
            </select>
          </div>
          <div className="flex items-center gap-2 pb-2">
            <input
              type="checkbox"
              id="reverse-charge"
              {...form.register("reverseCharge")}
              className="h-4 w-4 rounded border-input"
            />
            <label htmlFor="reverse-charge" className="text-sm">Reverse Charge (RCM)</label>
          </div>
        </div>

        {/* Live GST Regime & Edge-Case Advisory Strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="outline" className="text-blue-700 border-blue-300 bg-blue-50/70">
            {gstRegime.reason}
          </Badge>
          {gstRegime.advisory && (
            <Badge variant="outline" className="text-amber-800 border-amber-300 bg-amber-50/70">
              ⚠ {gstRegime.advisory}
            </Badge>
          )}
        </div>
      </div>

      {/* ===================== LINE ITEMS ===================== */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Line Items</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              append({
                itemName: "",
                unit: "PCS",
                unitConversionFactor: 1,
                quantity: 1,
                unitPrice: 0,
                discountPct: selectedParty?.customDiscountPct ?? 0,
                taxRate: 18,
              })
            }
          >
            <Plus className="h-4 w-4 mr-1" /> Add Item
          </Button>
        </div>

        {form.formState.errors.items?.root && (
          <p className="text-xs text-destructive">{form.formState.errors.items.root.message}</p>
        )}

        {/* Header row */}
        <div className="hidden md:grid grid-cols-12 gap-2 text-xs font-medium text-muted-foreground px-2">
          <div className="col-span-3">Item</div>
          <div className="col-span-1">Unit</div>
          <div className="col-span-1">Qty</div>
          <div className="col-span-2">Rate (₹)</div>
          <div className="col-span-1">Disc%</div>
          <div className="col-span-1">GST%</div>
          <div className="col-span-2 text-right">Total</div>
          <div className="col-span-1"></div>
        </div>

        <div className="space-y-2">
          {fields.map((field, idx) => {
            const item = watchedItems[idx]
            const catalogItem = item?.itemId
              ? salesCatalog.find((c) => c.id === item.itemId)
              : undefined
            const convFactor = Math.max(1, Number(item?.unitConversionFactor || 1))
            const { total } = calcItem(
              item?.quantity || 0,
              item?.unitPrice || 0,
              item?.discountPct || 0,
              item?.taxRate || 0,
              isInterstate
            )
            return (
              <div key={field.id} className="bg-muted/30 rounded-lg p-2.5 space-y-2 border border-border/50">
                {/* Quick Inventory Picker + Individual vs Pack Sell Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                    <Package className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <select
                      value={item?.itemId ?? ""}
                      onChange={(e) => {
                        const picked = salesCatalog.find((c) => c.id === e.target.value)
                        if (!picked) return
                        form.setValue(`items.${idx}.itemId`, picked.id)
                        form.setValue(`items.${idx}.itemName`, picked.name)
                        form.setValue(`items.${idx}.itemCode`, picked.itemCode)
                        form.setValue(`items.${idx}.hsnSac`, picked.hsnSac ?? "")
                        form.setValue(`items.${idx}.baseUnit`, picked.unit)
                        // Default to selling per individual piece!
                        form.setValue(`items.${idx}.unit`, picked.unit)
                        form.setValue(`items.${idx}.unitConversionFactor`, 1)
                        form.setValue(`items.${idx}.unitPrice`, picked.salePrice)
                        form.setValue(`items.${idx}.taxRate`, picked.taxRate)
                      }}
                      className="h-7 rounded-md border border-input bg-background px-2 text-xs flex-1 max-w-xs"
                    >
                      <option value="">— Pick from Inventory (sells per individual unit) —</option>
                      {salesCatalog.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} — {c.currentStock} {c.unit} in stock
                          {c.purchaseUnit && c.unitsPerPack > 1
                            ? ` (${Math.floor(c.currentStock / c.unitsPerPack)} ${c.purchaseUnit} × ${c.unitsPerPack})`
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  {catalogItem && catalogItem.purchaseUnit && catalogItem.unitsPerPack > 1 && (
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="text-muted-foreground">Sell as:</span>
                      <div className="inline-flex items-center rounded border bg-background p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            form.setValue(`items.${idx}.unit`, catalogItem.unit)
                            form.setValue(`items.${idx}.unitConversionFactor`, 1)
                            form.setValue(`items.${idx}.unitPrice`, catalogItem.salePrice)
                          }}
                          className={`px-2 py-0.5 rounded font-medium ${
                            convFactor === 1
                              ? "bg-emerald-600 text-white"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Individual ({catalogItem.unit})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            form.setValue(`items.${idx}.unit`, catalogItem.purchaseUnit!)
                            form.setValue(`items.${idx}.unitConversionFactor`, catalogItem.unitsPerPack)
                            form.setValue(
                              `items.${idx}.unitPrice`,
                              Number((catalogItem.salePrice * catalogItem.unitsPerPack).toFixed(2))
                            )
                          }}
                          className={`px-2 py-0.5 rounded font-medium ${
                            convFactor > 1
                              ? "bg-indigo-600 text-white"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Full {catalogItem.purchaseUnit} (×{catalogItem.unitsPerPack})
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-12 gap-2 items-center">
                  {/* Item Name */}
                  <div className="col-span-12 md:col-span-3 space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Item Name *</label>
                    <Input
                      placeholder="Item name *"
                      {...form.register(`items.${idx}.itemName`)}
                      className="h-8 text-sm bg-background"
                    />
                    {form.formState.errors.items?.[idx]?.itemName && (
                      <p className="text-xs text-destructive mt-0.5">
                        {form.formState.errors.items[idx]?.itemName?.message}
                      </p>
                    )}
                  </div>
                  {/* Unit */}
                  <div className="col-span-4 md:col-span-1 space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Unit</label>
                    <Input
                      placeholder="Unit"
                      {...form.register(`items.${idx}.unit`)}
                      className="h-8 text-sm bg-background"
                    />
                  </div>
                  {/* Qty */}
                  <div className="col-span-4 md:col-span-1 space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Qty</label>
                    <Input
                      type="number"
                      min={0}
                      step={0.001}
                      placeholder="Qty"
                      {...form.register(`items.${idx}.quantity`, { valueAsNumber: true })}
                      className="h-8 text-sm bg-background"
                    />
                  </div>
                  {/* Rate */}
                  <div className="col-span-4 md:col-span-2 space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Rate (₹)</label>
                    <Input
                      type="number"
                      min={0}
                      step={0.01}
                      placeholder="Rate"
                      {...form.register(`items.${idx}.unitPrice`, { valueAsNumber: true })}
                      className="h-8 text-sm bg-background"
                    />
                  </div>
                  {/* Discount % */}
                  <div className="col-span-4 md:col-span-1 space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Disc %</label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      placeholder="Disc%"
                      {...form.register(`items.${idx}.discountPct`, { valueAsNumber: true })}
                      className="h-8 text-sm bg-background"
                    />
                  </div>
                  {/* GST % */}
                  <div className="col-span-4 md:col-span-1">
                    <Controller
                      control={form.control}
                      name={`items.${idx}.taxRate`}
                      render={({ field: f }) => (
                        <select
                          {...f}
                          onChange={(e) => f.onChange(Number(e.target.value))}
                          className="w-full h-8 rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                        >
                          {GST_RATES.map((r) => (
                            <option key={r} value={r}>{r}%</option>
                          ))}
                        </select>
                      )}
                    />
                  </div>
                  {/* Line Total */}
                  <div className="col-span-4 md:col-span-2 text-right text-sm font-medium">
                    {formatINR(total)}
                  </div>
                  {/* Remove */}
                  <div className="col-span-4 md:col-span-1 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => remove(idx)}
                      disabled={fields.length === 1}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {convFactor > 1 && (
                  <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
                    Deducts {Number(((item?.quantity || 0) * convFactor).toFixed(3))} {catalogItem?.unit ?? "PCS"} from stock ({item?.quantity || 0} {item?.unit} × {convFactor})
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Loyalty Redemption */}
      {selectedParty && selectedParty.loyaltyPoints > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/20 p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-amber-600" />
            <span className="text-sm font-medium text-amber-700 dark:text-amber-400">
              Loyalty Points Redemption
            </span>
            <Badge variant="outline" className="text-amber-600">
              {selectedParty.loyaltyPoints} pts = {formatINR(selectedParty.loyaltyPoints)} discount
            </Badge>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm text-muted-foreground">Redeem:</label>
            <Input
              type="number"
              min={0}
              max={selectedParty.loyaltyPoints}
              {...form.register("loyaltyPointsRedeemed", { valueAsNumber: true })}
              className="h-8 w-32 text-sm"
            />
            <span className="text-sm text-muted-foreground">
              = {formatINR(watchedLoyaltyRedeemed)} off
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => form.setValue("loyaltyPointsRedeemed", selectedParty.loyaltyPoints)}
              className="h-8 text-xs"
            >
              Redeem All
            </Button>
          </div>
        </div>
      )}

      {/* Notes & Terms */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label className="text-sm font-medium">Notes / Remarks</label>
          <textarea
            {...form.register("notes")}
            rows={3}
            placeholder="e.g. Thank you for your business!"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Terms & Conditions</label>
          <textarea
            {...form.register("termsConditions")}
            rows={3}
            placeholder="e.g. Payment due within 15 days."
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
          />
        </div>
      </div>

      {/* ===================== SUMMARY SIDEBAR ===================== */}
      <div className="rounded-lg border bg-muted/40 p-4 space-y-2">
        <h3 className="text-sm font-semibold mb-3">Invoice Summary</h3>
        <SummaryRow label="Subtotal" value={totals.subtotal} />
        {totals.discountAmount > 0 && (
          <SummaryRow label="Discount" value={-totals.discountAmount} className="text-emerald-600" />
        )}
        <SummaryRow label="Taxable Amount" value={totals.taxableAmount} />
        {!isInterstate ? (
          <>
            <SummaryRow label={gstRegime.taxLabelPrimary} value={totals.cgstAmount} className="text-muted-foreground" />
            <SummaryRow label={gstRegime.taxLabelSecondary ?? "SGST"} value={totals.sgstAmount} className="text-muted-foreground" />
          </>
        ) : (
          <SummaryRow label={gstRegime.zeroRated ? "IGST (0% LUT)" : "IGST"} value={totals.igstAmount} className="text-muted-foreground" />
        )}
        {totals.loyaltyDiscount > 0 && (
          <SummaryRow
            label={`Loyalty Redemption (${watchedLoyaltyRedeemed} pts)`}
            value={-totals.loyaltyDiscount}
            className="text-amber-600"
          />
        )}
        <div className="border-t pt-2 mt-2">
          <SummaryRow
            label="Grand Total"
            value={totals.grandTotal}
            className="text-lg font-bold text-primary"
          />
        </div>
        {form.watch("invoiceType") === "sales_invoice" && (
          <p className="text-xs text-muted-foreground">
            🎁 Customer earns ~{Math.floor(totals.grandTotal * 0.01)} loyalty points on this invoice
          </p>
        )}
      </div>

      {/* Error */}
      {submitError && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" />
          {submitError}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-col-reverse sm:flex-row justify-end gap-3">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={submitting} className="min-w-32">
          {submitting ? "Saving…" : "Save Invoice"}
        </Button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Summary Row helper
// ---------------------------------------------------------------------------
function SummaryRow({
  label,
  value,
  className,
}: {
  label: string
  value: number
  className?: string
}) {
  return (
    <div className={`flex justify-between items-center text-sm ${className ?? ""}`}>
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{formatINR(value)}</span>
    </div>
  )
}
