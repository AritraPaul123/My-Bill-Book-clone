"use client"

import * as React from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Plus,
  Trash2,
  Upload,
  Download,
  Layers,
  Store,
  CheckCircle2,
  AlertCircle,
} from "lucide-react"
import type { BulkItemRowValues } from "../schemas"

interface BulkAddItemsModalProps {
  isOpen: boolean
  onClose: () => void
  isAdmin: boolean
  onBulkAdd: (rows: BulkItemRowValues[]) => Promise<{ success: boolean; error?: string | null }>
}

const makeBlankRow = (idx: number): BulkItemRowValues => ({
  itemCode: `SKU-${String(Date.now()).slice(-4)}-${idx}`,
  name: "",
  hsnSac: "",
  unit: "PCS",
  purchaseUnit: "",
  unitsPerPack: 1,
  salePrice: 0,
  purchasePrice: 0,
  packPurchasePrice: null,
  taxRate: 18,
  currentStock: 0,
  lowStockAlert: 5,
  isPublicStorefront: false,
})

const SAMPLE_CSV = `item_code,name,hsn_sac,unit,purchase_unit,units_per_pack,sale_price,purchase_price,tax_rate,current_stock,low_stock_alert,show_online
SKU-COLA-500,Sparkling Cola 500ml,22021010,BOTTLE,CASE,24,40,26,12,120,24,true
SKU-PEN-BLU,Executive Gel Pen Blue,96081019,PCS,BOX,12,25,14,12,60,12,true
SKU-USB-64G,SanDisk Ultra 64GB USB 3.0,85235100,PCS,PACK,10,599,380,18,50,10,false`

function parseCsvLines(raw: string): BulkItemRowValues[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length === 0) return []

  const startIdx = lines[0].toLowerCase().includes("item_code") ? 1 : 0
  const parsed: BulkItemRowValues[] = []

  for (let i = startIdx; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""))
    if (!cols[0] && !cols[1]) continue
    const purchaseUnit = cols[4] ? cols[4].toUpperCase() : ""
    const unitsPerPack = Math.max(1, Number(cols[5]) || 1)
    const purchasePrice = Math.max(0, Number(cols[7]) || 0)
    parsed.push({
      itemCode: cols[0] || `SKU-CSV-${i}`,
      name: cols[1] || `Item ${i}`,
      hsnSac: cols[2] || "",
      unit: (cols[3] || "PCS").toUpperCase(),
      purchaseUnit: purchaseUnit || null,
      unitsPerPack: purchaseUnit ? unitsPerPack : 1,
      salePrice: Math.max(0, Number(cols[6]) || 0),
      purchasePrice,
      packPurchasePrice: purchaseUnit ? Number((purchasePrice * unitsPerPack).toFixed(2)) : null,
      taxRate: Math.min(28, Math.max(0, Number(cols[8]) || 18)),
      currentStock: Math.max(0, Number(cols[9]) || 0),
      lowStockAlert: Math.max(0, Number(cols[10]) || 5),
      isPublicStorefront: ["true", "yes", "1", "y"].includes((cols[11] || "").toLowerCase()),
    })
  }
  return parsed
}

export function BulkAddItemsModal({
  isOpen,
  onClose,
  isAdmin,
  onBulkAdd,
}: BulkAddItemsModalProps) {
  const [mode, setMode] = React.useState<"grid" | "csv">("grid")
  const [rows, setRows] = React.useState<BulkItemRowValues[]>([
    makeBlankRow(1),
    makeBlankRow(2),
    makeBlankRow(3),
  ])
  const [csvText, setCsvText] = React.useState(SAMPLE_CSV)
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const updateRow = <K extends keyof BulkItemRowValues>(
    index: number,
    key: K,
    value: BulkItemRowValues[K]
  ) => {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row
        const next = { ...row, [key]: value }
        if (key === "purchaseUnit" && !value) {
          next.unitsPerPack = 1
          next.packPurchasePrice = null
        }
        return next
      })
    )
  }

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "mybillbook-bulk-items-template.csv"
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCsvText(reader.result)
      }
    }
    reader.readAsText(file)
  }

  const handleSubmit = async () => {
    setError(null)
    const payload =
      mode === "grid"
        ? rows.filter((r) => r.name.trim().length > 0 && r.itemCode.trim().length > 0)
        : parseCsvLines(csvText)

    if (payload.length === 0) {
      setError("Enter at least one valid product with Name and Item Code (SKU).")
      return
    }

    setSubmitting(true)
    const res = await onBulkAdd(payload)
    setSubmitting(false)

    if (!res.success) {
      setError(res.error ?? "Failed to bulk add products.")
      return
    }

    setRows([makeBlankRow(1), makeBlankRow(2), makeBlankRow(3)])
    onClose()
  }

  const csvPreview = React.useMemo(() => parseCsvLines(csvText), [csvText])

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-md bg-primary/10 text-primary">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle>Bulk Product Add (Multi-Row Grid &amp; CSV Import)</DialogTitle>
                <DialogDescription className="text-xs">
                  Add multiple products at once with Pack-to-Unit ratios and E-Commerce Portal toggles.
                </DialogDescription>
              </div>
            </div>
          </div>
        </DialogHeader>

        {/* Mode Switcher */}
        <div className="flex items-center justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={mode === "grid" ? "default" : "outline"}
              onClick={() => setMode("grid")}
              className="text-xs h-8"
            >
              Quick Multi-Row Grid
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "csv" ? "default" : "outline"}
              onClick={() => setMode("csv")}
              className="text-xs h-8 gap-1.5"
            >
              <Upload className="h-3.5 w-3.5" /> CSV Bulk Upload
            </Button>
          </div>
          {mode === "csv" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleDownloadSample}
              className="text-xs h-8 gap-1.5"
            >
              <Download className="h-3.5 w-3.5" /> Download Sample CSV
            </Button>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        {mode === "grid" ? (
          <div className="space-y-3">
            <div className="overflow-x-auto border rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 border-b">
                  <tr>
                    <th className="p-2 text-left">SKU *</th>
                    <th className="p-2 text-left min-w-[160px]">Product Name *</th>
                    <th className="p-2 text-left">Sell Unit</th>
                    <th className="p-2 text-left">Buy Pack</th>
                    <th className="p-2 text-left w-16">Qty/Pack</th>
                    <th className="p-2 text-left w-24">Sale ₹</th>
                    {isAdmin && <th className="p-2 text-left w-24">Cost ₹/Unit</th>}
                    <th className="p-2 text-left w-16">GST %</th>
                    <th className="p-2 text-left w-20">Stock</th>
                    <th className="p-2 text-center" title="Show on Online E-Commerce Portal">
                      <Store className="h-3.5 w-3.5 mx-auto text-emerald-600" />
                    </th>
                    <th className="p-2 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((row, idx) => (
                    <tr key={idx}>
                      <td className="p-1.5">
                        <Input
                          value={row.itemCode}
                          onChange={(e) => updateRow(idx, "itemCode", e.target.value.toUpperCase())}
                          className="h-8 text-xs font-mono"
                          placeholder="SKU-001"
                        />
                      </td>
                      <td className="p-1.5">
                        <Input
                          value={row.name}
                          onChange={(e) => updateRow(idx, "name", e.target.value)}
                          className="h-8 text-xs"
                          placeholder="Product name"
                        />
                      </td>
                      <td className="p-1.5">
                        <select
                          value={row.unit}
                          onChange={(e) => updateRow(idx, "unit", e.target.value)}
                          className="h-8 rounded-md border border-input bg-background px-1.5 text-xs"
                        >
                          <option value="PCS">PCS</option>
                          <option value="BOTTLE">BOTTLE</option>
                          <option value="STRIP">STRIP</option>
                          <option value="KG">KG</option>
                          <option value="LTR">LTR</option>
                          <option value="MTR">MTR</option>
                        </select>
                      </td>
                      <td className="p-1.5">
                        <select
                          value={row.purchaseUnit || ""}
                          onChange={(e) => updateRow(idx, "purchaseUnit", e.target.value || null)}
                          className="h-8 rounded-md border border-input bg-background px-1.5 text-xs"
                        >
                          <option value="">Same</option>
                          <option value="BOX">BOX</option>
                          <option value="CARTON">CARTON</option>
                          <option value="PACK">PACK</option>
                          <option value="CASE">CASE</option>
                          <option value="DOZEN">DOZEN</option>
                          <option value="BAG">BAG</option>
                        </select>
                      </td>
                      <td className="p-1.5">
                        <Input
                          type="number"
                          min={1}
                          disabled={!row.purchaseUnit}
                          value={row.unitsPerPack}
                          onChange={(e) =>
                            updateRow(idx, "unitsPerPack", Math.max(1, Number(e.target.value) || 1))
                          }
                          className="h-8 text-xs disabled:opacity-40"
                        />
                      </td>
                      <td className="p-1.5">
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={row.salePrice}
                          onChange={(e) => updateRow(idx, "salePrice", Number(e.target.value) || 0)}
                          className="h-8 text-xs"
                        />
                      </td>
                      {isAdmin && (
                        <td className="p-1.5">
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            value={row.purchasePrice}
                            onChange={(e) =>
                              updateRow(idx, "purchasePrice", Number(e.target.value) || 0)
                            }
                            className="h-8 text-xs"
                          />
                        </td>
                      )}
                      <td className="p-1.5">
                        <select
                          value={row.taxRate}
                          onChange={(e) => updateRow(idx, "taxRate", Number(e.target.value))}
                          className="h-8 rounded-md border border-input bg-background px-1 text-xs"
                        >
                          <option value={0}>0%</option>
                          <option value={5}>5%</option>
                          <option value={12}>12%</option>
                          <option value={18}>18%</option>
                          <option value={28}>28%</option>
                        </select>
                      </td>
                      <td className="p-1.5">
                        <Input
                          type="number"
                          min={0}
                          value={row.currentStock}
                          onChange={(e) =>
                            updateRow(idx, "currentStock", Number(e.target.value) || 0)
                          }
                          className="h-8 text-xs"
                        />
                      </td>
                      <td className="p-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={row.isPublicStorefront}
                          onChange={(e) => updateRow(idx, "isPublicStorefront", e.target.checked)}
                          className="h-4 w-4 accent-emerald-600 cursor-pointer"
                          title="Show on E-Commerce Portal"
                        />
                      </td>
                      <td className="p-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={rows.length <= 1}
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRows((prev) => [...prev, makeBlankRow(prev.length + 1)])}
              className="gap-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> Add Another Row
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-dashed text-xs font-medium cursor-pointer hover:bg-muted/40">
                <Upload className="h-3.5 w-3.5 text-primary" />
                Upload .CSV File
                <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="hidden" />
              </label>
              <Badge variant="outline" className="text-[11px] gap-1 text-emerald-700 border-emerald-300">
                <CheckCircle2 className="h-3 w-3" /> {csvPreview.length} product(s) parsed &amp; ready
              </Badge>
            </div>
            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              rows={7}
              className="w-full rounded-lg border border-input bg-muted/20 p-3 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              placeholder="Paste CSV rows here..."
            />
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t">
          <span className="text-xs text-muted-foreground">
            Up to 500 items per batch · Existing SKUs are updated atomically
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" size="sm" disabled={submitting} onClick={handleSubmit}>
              {submitting ? "Importing…" : `Save Bulk Products`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
