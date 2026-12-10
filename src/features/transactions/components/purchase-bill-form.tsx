"use client"

import * as React from "react"
import { useForm, useFieldArray, useWatch, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Plus, Trash2, AlertTriangle, FileText, Package, Layers } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { formatINR } from "@/lib/utils"
import { getItemsForRoleAction } from "@/features/items/actions"
import { getPartiesAction } from "@/features/parties/actions"
import { PurchaseBillFormSchema, type PurchaseBillFormValues } from "../schemas"
import type { PurchaseType, PaymentMode } from "../types"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PAYMENT_MODES: PaymentMode[] = ["Cash", "UPI", "Bank_Transfer", "Card", "Cheque", "Credit"]
const PURCHASE_TYPES: { value: PurchaseType; label: string }[] = [
  { value: "purchase_bill", label: "Purchase Bill" },
  { value: "purchase_order", label: "Purchase Order" },
  { value: "purchase_return", label: "Purchase Return" },
]
const PACK_UNITS = ["BOX", "CARTON", "PACK", "CASE", "DOZEN", "BAG"]
const GST_RATES = [0, 5, 12, 18, 28]

interface SupplierOption {
  id: string
  name: string
  gstin?: string
  stateCode?: string
}

const DEMO_SUPPLIERS: SupplierOption[] = []

interface PurchaseCatalogOption {
  id: string
  itemCode: string
  name: string
  hsnSac?: string | null
  baseUnit: string
  purchaseUnit?: string | null
  unitsPerPack: number
  purchasePrice: number
  packPurchasePrice?: number | null
  taxRate: number
  currentStock: number
}

const DEMO_PURCHASE_ITEMS: PurchaseCatalogOption[] = [
  {
    id: "item-4",
    itemCode: "ITM-MXM-3S",
    name: "Logitech MX Master 3S Wireless Mouse",
    hsnSac: "84716060",
    baseUnit: "PCS",
    purchaseUnit: "BOX",
    unitsPerPack: 10,
    purchasePrice: 6900,
    packPurchasePrice: 69000,
    taxRate: 18,
    currentStock: 45,
  },
  {
    id: "item-5",
    itemCode: "ITM-CBL-USBC",
    name: "Anker 100W Braided USB-C Cable (2m)",
    hsnSac: "85444299",
    baseUnit: "PCS",
    purchaseUnit: "CARTON",
    unitsPerPack: 24,
    purchasePrice: 450,
    packPurchasePrice: 10800,
    taxRate: 18,
    currentStock: 72,
  },
  {
    id: "item-1",
    itemCode: "ITM-MBP-16M3",
    name: "MacBook Pro 16-inch M3 Max",
    hsnSac: "84713010",
    baseUnit: "PCS",
    purchaseUnit: null,
    unitsPerPack: 1,
    purchasePrice: 295000,
    packPurchasePrice: null,
    taxRate: 18,
    currentStock: 12,
  },
]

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
  return { lineSubtotal, taxable, cgst, sgst, igst, total: taxable + cgst + sgst + igst }
}

interface PurchaseBillFormProps {
  orgId: string
  defaultType?: PurchaseType
  onSuccess?: (billNo: string, totalAmount: number) => void
  onCancel?: () => void
}

export function PurchaseBillForm({
  orgId,
  defaultType = "purchase_bill",
  onSuccess,
  onCancel,
}: PurchaseBillFormProps) {
  const [isInterstate, setIsInterstate] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const [supplierOptions, setSupplierOptions] = React.useState<SupplierOption[]>([])
  const [catalog, setCatalog] = React.useState<PurchaseCatalogOption[]>([])

  React.useEffect(() => {
    let active = true
    if (!UUID_REGEX.test(orgId)) {
      return
    }
    getPartiesAction(orgId).then((res) => {
      if (!active || !res.data) return
      const suppliers = res.data.filter((pt) => pt.type === "supplier" || pt.type === "both")
      const list = suppliers.length > 0 ? suppliers : res.data
      setSupplierOptions(
        list.map((pt) => ({
          id: pt.id,
          name: pt.name,
          gstin: pt.gstin ?? undefined,
          stateCode: pt.gstin ? pt.gstin.slice(0, 2) : "27",
        }))
      )
    })
    getItemsForRoleAction(orgId).then((res) => {
      if (!active || res.error) return
      setCatalog(
        res.data.map((it) => ({
          id: it.id,
          itemCode: it.itemCode,
          name: it.name,
          hsnSac: it.hsnSac,
          baseUnit: it.unit || "PCS",
          purchaseUnit: it.purchaseUnit || null,
          unitsPerPack: Math.max(1, it.unitsPerPack ?? 1),
          purchasePrice: it.purchasePrice ?? 0,
          packPurchasePrice: it.packPurchasePrice ?? null,
          taxRate: it.taxRate,
          currentStock: it.currentStock,
        }))
      )
    })
    return () => {
      active = false
    }
  }, [orgId])

  const form = useForm<PurchaseBillFormValues>({
    resolver: zodResolver(PurchaseBillFormSchema) as unknown as Resolver<PurchaseBillFormValues>,
    defaultValues: {
      purchaseType: defaultType,
      billDate: new Date().toISOString().split("T")[0],
      isInterstate: false,
      items: [
        {
          itemName: "",
          unit: "PCS",
          baseUnit: "PCS",
          unitConversionFactor: 1,
          quantity: 1,
          unitPrice: 0,
          discountPct: 0,
          taxRate: 18,
        },
      ],
    },
  })

  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" })
  const watchedItems = useWatch({ control: form.control, name: "items" }) ?? []

  const totals = (() => {
    let subtotal = 0,
      taxable = 0,
      cgst = 0,
      sgst = 0,
      igst = 0,
      totalBaseUnitsAdded = 0
    for (const item of watchedItems) {
      const c = calcItem(
        item.quantity || 0,
        item.unitPrice || 0,
        item.discountPct || 0,
        item.taxRate || 0,
        isInterstate
      )
      subtotal += c.lineSubtotal
      taxable += c.taxable
      cgst += c.cgst
      sgst += c.sgst
      igst += c.igst
      totalBaseUnitsAdded += (item.quantity || 0) * Math.max(1, item.unitConversionFactor || 1)
    }
    return {
      subtotal,
      taxable,
      cgst,
      sgst,
      igst,
      totalTax: cgst + sgst + igst,
      grandTotal: taxable + cgst + sgst + igst,
      totalBaseUnitsAdded,
    }
  })()

  const handleCatalogPick = (idx: number, itemId: string) => {
    const picked = catalog.find((c) => c.id === itemId)
    if (!picked) return
    const hasPack = Boolean(picked.purchaseUnit && picked.unitsPerPack > 1)
    const packRate =
      hasPack && picked.packPurchasePrice
        ? picked.packPurchasePrice
        : hasPack
          ? Number((picked.purchasePrice * picked.unitsPerPack).toFixed(2))
          : picked.purchasePrice

    form.setValue(`items.${idx}.itemId`, picked.id)
    form.setValue(`items.${idx}.itemName`, picked.name)
    form.setValue(`items.${idx}.itemCode`, picked.itemCode)
    form.setValue(`items.${idx}.hsnSac`, picked.hsnSac ?? "")
    form.setValue(`items.${idx}.baseUnit`, picked.baseUnit)
    form.setValue(`items.${idx}.unit`, hasPack ? picked.purchaseUnit! : picked.baseUnit)
    form.setValue(`items.${idx}.unitConversionFactor`, hasPack ? picked.unitsPerPack : 1)
    form.setValue(`items.${idx}.unitPrice`, packRate)
    form.setValue(`items.${idx}.taxRate`, picked.taxRate)
  }

  const handleTogglePackMode = (idx: number, buyInPack: boolean) => {
    const cur = form.getValues(`items.${idx}`)
    const picked = cur.itemId ? catalog.find((c) => c.id === cur.itemId) : undefined
    const baseUnit = cur.baseUnit || picked?.baseUnit || "PCS"

    if (buyInPack) {
      const nextPackUnit = picked?.purchaseUnit || "BOX"
      const nextFactor = picked?.unitsPerPack && picked.unitsPerPack > 1 ? picked.unitsPerPack : 12
      form.setValue(`items.${idx}.unit`, nextPackUnit)
      form.setValue(`items.${idx}.baseUnit`, baseUnit)
      form.setValue(`items.${idx}.unitConversionFactor`, nextFactor)
      if (picked) {
        const packPrice =
          picked.packPurchasePrice ?? Number((picked.purchasePrice * nextFactor).toFixed(2))
        form.setValue(`items.${idx}.unitPrice`, packPrice)
      }
    } else {
      form.setValue(`items.${idx}.unit`, baseUnit)
      form.setValue(`items.${idx}.unitConversionFactor`, 1)
      if (picked) {
        form.setValue(`items.${idx}.unitPrice`, picked.purchasePrice)
      }
    }
  }

  const handleSubmit = async (values: PurchaseBillFormValues) => {
    setSubmitting(true)
    setSubmitError(null)
    try {
      const { createPurchaseBillAction } = await import("../actions/purchases")
      const result = await createPurchaseBillAction({
        orgId,
        partyId: values.partyId,
        purchaseType: values.purchaseType,
        billDate: values.billDate,
        dueDate: values.dueDate,
        supplierInvoiceNo: values.supplierInvoiceNo,
        paymentMode: values.paymentMode,
        isInterstate: values.isInterstate,
        placeOfSupply: values.placeOfSupply,
        summaryNote: values.summaryNote,
        notes: values.notes,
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
      })
      if (result.success && result.billNo) onSuccess?.(result.billNo, result.totalAmount ?? 0)
      else setSubmitError(result.error ?? "Failed to create bill")
    } catch (err) {
      setSubmitError(String(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-6">
      {/* Header Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1">
          <label className="text-sm font-medium">Type</label>
          <Controller
            control={form.control}
            name="purchaseType"
            render={({ field }) => (
              <select
                {...field}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {PURCHASE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            )}
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Bill Date *</label>
          <Input type="date" {...form.register("billDate")} />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Due Date</label>
          <Input type="date" {...form.register("dueDate")} />
        </div>
      </div>

      {/* Supplier & Payment */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1 md:col-span-1">
          <label className="text-sm font-medium">Supplier</label>
          <Controller
            control={form.control}
            name="partyId"
            render={({ field }) => (
              <select
                {...field}
                value={field.value ?? ""}
                onChange={(e) => {
                  field.onChange(e.target.value)
                  const sup = supplierOptions.find((s) => s.id === e.target.value)
                  if (sup?.stateCode) {
                    const interstate = sup.stateCode !== "27"
                    setIsInterstate(interstate)
                    form.setValue("isInterstate", interstate)
                  }
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">— Select Supplier —</option>
                {supplierOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Supplier Invoice No.</label>
          <Input placeholder="e.g. SUP/2024/1125" {...form.register("supplierInvoiceNo")} />
        </div>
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
                  <option key={m} value={m}>
                    {m.replace("_", " ")}
                  </option>
                ))}
              </select>
            )}
          />
        </div>
      </div>

      {/* Quick-View Summary Note */}
      <div className="space-y-1 rounded-lg border border-blue-200 bg-blue-50 dark:bg-blue-950/20 p-4">
        <div className="flex items-center gap-2 mb-2">
          <FileText className="h-4 w-4 text-blue-600" />
          <label className="text-sm font-semibold text-blue-700 dark:text-blue-400">
            Quick-View Purchase Notes
          </label>
          <span className="text-xs text-muted-foreground">(visible in purchases list)</span>
        </div>
        <Input
          placeholder='e.g. "5 Cartons USB-C Cables (120 PCS), 3 Boxes Wireless Mice (30 PCS)"'
          {...form.register("summaryNote")}
          className="bg-background"
          maxLength={255}
        />
      </div>

      {/* Interstate toggle */}
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="interstate"
          checked={isInterstate}
          onChange={(e) => {
            setIsInterstate(e.target.checked)
            form.setValue("isInterstate", e.target.checked)
          }}
          className="h-4 w-4"
        />
        <label htmlFor="interstate" className="text-sm">
          Interstate Purchase (IGST)
        </label>
      </div>

      {/* Pack-to-Piece Helper Banner */}
      <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/50 dark:bg-indigo-950/20 px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
        <Layers className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-indigo-800 dark:text-indigo-300">
            Bulk / Pack Purchase → Individual Unit Sale Enabled:
          </span>{" "}
          <span className="text-muted-foreground">
            Purchase items in wholesale packs (Box / Carton / Case / Dozen). Stock is automatically unpacked into individual pieces (e.g. 5 BOX × 12 = +60 PCS) so you can sell per piece on Sales Invoices &amp; POS!
          </span>
        </div>
      </div>

      {/* Line Items */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Purchase Line Items</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              append({
                itemName: "",
                unit: "PCS",
                baseUnit: "PCS",
                unitConversionFactor: 1,
                quantity: 1,
                unitPrice: 0,
                discountPct: 0,
                taxRate: 18,
              })
            }
          >
            <Plus className="h-4 w-4 mr-1" /> Add Item
          </Button>
        </div>

        <div className="space-y-3">
          {fields.map((field, idx) => {
            const item = watchedItems[idx]
            const factor = Math.max(1, Number(item?.unitConversionFactor || 1))
            const isPackMode = factor > 1 || PACK_UNITS.includes((item?.unit || "").toUpperCase())
            const qty = Number(item?.quantity || 0)
            const unitPrice = Number(item?.unitPrice || 0)
            const baseUnit = item?.baseUnit || "PCS"
            const totalBaseQty = Number((qty * factor).toFixed(3))
            const perPieceCost = factor > 0 ? unitPrice / factor : unitPrice
            const { total } = calcItem(
              qty,
              unitPrice,
              item?.discountPct || 0,
              item?.taxRate || 0,
              isInterstate
            )

            return (
              <div
                key={field.id}
                className="rounded-xl border bg-muted/30 p-3 space-y-2.5"
              >
                {/* Row 1: Catalog picker + Buy Mode Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                    <Package className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <select
                      value={item?.itemId ?? ""}
                      onChange={(e) => handleCatalogPick(idx, e.target.value)}
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs flex-1 max-w-xs"
                    >
                      <option value="">— Quick Pick Inventory Item (Optional) —</option>
                      {catalog.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.purchaseUnit && c.unitsPerPack > 1
                            ? ` [1 ${c.purchaseUnit} = ${c.unitsPerPack} ${c.baseUnit}]`
                            : ` (${c.baseUnit})`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Single vs Bulk Pack Mode Toggle */}
                  <div className="inline-flex items-center rounded-md border bg-background p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => handleTogglePackMode(idx, false)}
                      className={`px-2 py-1 rounded font-medium transition-colors ${
                        !isPackMode
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Single Unit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTogglePackMode(idx, true)}
                      className={`px-2 py-1 rounded font-medium transition-colors ${
                        isPackMode
                          ? "bg-indigo-600 text-white"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Bulk / Pack
                    </button>
                  </div>
                </div>

                {/* Row 2: Main line inputs */}
                <div className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-12 md:col-span-3">
                    <label className="text-[10px] text-muted-foreground block mb-0.5">
                      Item Name *
                    </label>
                    <Input
                      placeholder="Item name *"
                      {...form.register(`items.${idx}.itemName`)}
                      className="h-8 text-xs bg-background"
                    />
                  </div>

                  <div className="col-span-4 md:col-span-2">
                    <label className="text-[10px] text-muted-foreground block mb-0.5">
                      {isPackMode ? "Pack Unit" : "Unit"}
                    </label>
                    {isPackMode ? (
                      <select
                        {...form.register(`items.${idx}.unit`)}
                        className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {PACK_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        placeholder="PCS"
                        {...form.register(`items.${idx}.unit`)}
                        className="h-8 text-xs bg-background"
                      />
                    )}
                  </div>

                  {isPackMode && (
                    <div className="col-span-4 md:col-span-1">
                      <label className="text-[10px] text-indigo-700 dark:text-indigo-300 font-medium block mb-0.5">
                        {baseUnit}/Pack
                      </label>
                      <Input
                        type="number"
                        min={1}
                        step={1}
                        {...form.register(`items.${idx}.unitConversionFactor`, {
                          valueAsNumber: true,
                        })}
                        className="h-8 text-xs bg-background border-indigo-300"
                      />
                    </div>
                  )}

                  <div className={`col-span-4 ${isPackMode ? "md:col-span-1" : "md:col-span-2"}`}>
                    <label className="text-[10px] text-muted-foreground block mb-0.5">
                      Qty ({item?.unit || "PCS"})
                    </label>
                    <Input
                      type="number"
                      min={0.001}
                      step={0.001}
                      {...form.register(`items.${idx}.quantity`, { valueAsNumber: true })}
                      className="h-8 text-xs bg-background"
                    />
                  </div>

                  <div className="col-span-6 md:col-span-2">
                    <label className="text-[10px] text-muted-foreground block mb-0.5">
                      Rate (₹/{item?.unit || "PCS"})
                    </label>
                    <Input
                      type="number"
                      min={0}
                      step={0.01}
                      {...form.register(`items.${idx}.unitPrice`, { valueAsNumber: true })}
                      className="h-8 text-xs bg-background"
                    />
                  </div>

                  <div className="col-span-3 md:col-span-1">
                    <label className="text-[10px] text-muted-foreground block mb-0.5">GST%</label>
                    <Controller
                      control={form.control}
                      name={`items.${idx}.taxRate`}
                      render={({ field: f }) => (
                        <select
                          {...f}
                          onChange={(e) => f.onChange(Number(e.target.value))}
                          className="w-full h-8 rounded-md border border-input bg-background px-1.5 text-xs"
                        >
                          {GST_RATES.map((r) => (
                            <option key={r} value={r}>
                              {r}%
                            </option>
                          ))}
                        </select>
                      )}
                    />
                  </div>

                  <div className="col-span-3 md:col-span-2 flex items-end justify-end gap-1.5 pt-4">
                    <span className="text-xs font-semibold tabular-nums">{formatINR(total)}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => remove(idx)}
                      disabled={fields.length === 1}
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Live Pack-to-Piece Conversion Preview Strip */}
                {isPackMode && factor > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900 px-3 py-1.5 text-[11px]">
                    <span className="font-medium text-indigo-800 dark:text-indigo-200">
                      Unpacks into inventory:{" "}
                      <strong>
                        {qty} {item?.unit} × {factor} {baseUnit} = +{totalBaseQty} {baseUnit}
                      </strong>
                    </span>
                    <Badge
                      variant="outline"
                      className="text-[10px] bg-background border-indigo-300 text-indigo-700 dark:text-indigo-300"
                    >
                      Per-unit cost: {formatINR(perPieceCost)} / {baseUnit}
                    </Badge>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Notes */}
      <div className="space-y-1">
        <label className="text-sm font-medium">Notes</label>
        <textarea
          {...form.register("notes")}
          rows={2}
          placeholder="Additional notes…"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
        />
      </div>

      {/* Summary */}
      <div className="rounded-lg border bg-muted/40 p-4 space-y-2">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold">Bill Summary</h3>
          <Badge variant="outline" className="text-xs text-indigo-700 border-indigo-300">
            Total Stock Inward: +{totals.totalBaseUnitsAdded} base unit(s)
          </Badge>
        </div>
        <SummaryRow label="Subtotal" value={totals.subtotal} />
        <SummaryRow label="Taxable Amount" value={totals.taxable} />
        {!isInterstate ? (
          <>
            <SummaryRow label="CGST" value={totals.cgst} className="text-muted-foreground" />
            <SummaryRow label="SGST" value={totals.sgst} className="text-muted-foreground" />
          </>
        ) : (
          <SummaryRow label="IGST" value={totals.igst} className="text-muted-foreground" />
        )}
        <div className="border-t pt-2 mt-2">
          <SummaryRow
            label="Total Payable"
            value={totals.grandTotal}
            className="text-lg font-bold text-primary"
          />
        </div>
      </div>

      {submitError && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {submitError}
        </div>
      )}

      <div className="flex flex-col-reverse sm:flex-row justify-end gap-3">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={submitting} className="min-w-32">
          {submitting ? "Saving…" : "Save Bill"}
        </Button>
      </div>
    </form>
  )
}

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
