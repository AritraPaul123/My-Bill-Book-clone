"use client"

import * as React from "react"
import {
  Briefcase,
  Barcode,
  Calculator,
  Upload,
  Printer,
  Download,
  CheckCircle2,
  XCircle,
  QrCode,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import { generateBarcodeBars, generateQRMatrix } from "../lib/barcode-svg"

const SAMPLE_LABEL_ITEMS = [
  { code: "ACC-GLS-01", barcode: "8901001001", name: "9D Tempered Glass Pro", mrp: 249, hsn: "7007" },
  { code: "CHG-GAN-65", barcode: "8901002001", name: "65W GaN Fast Charger", mrp: 1899, hsn: "8504" },
  { code: "AUD-TWS-01", barcode: "8901003001", name: "ANC Wireless Earbuds Pro", mrp: 2499, hsn: "8518" },
  { code: "ITM-MBP-01", barcode: "8901009001", name: "MacBook Pro M3 Max 36GB", mrp: 249900, hsn: "8471" },
]

interface ParsedImportRow {
  rowNum: number
  raw: Record<string, string>
  valid: boolean
  error?: string
}

export function BusinessToolsDashboard() {
  const { activeBusiness } = useLayoutStore()
  const [activeTab, setActiveTab] = React.useState<"labels" | "gst" | "import">("labels")

  // ===================== TOOL 1: BARCODE / QR LABEL GENERATOR =====================
  const [labelItemName, setLabelItemName] = React.useState(SAMPLE_LABEL_ITEMS[0].name)
  const [labelCode, setLabelCode] = React.useState(SAMPLE_LABEL_ITEMS[0].barcode)
  const [labelMrp, setLabelMrp] = React.useState(SAMPLE_LABEL_ITEMS[0].mrp)
  const [labelHsn, setLabelHsn] = React.useState(SAMPLE_LABEL_ITEMS[0].hsn)
  const [labelCopies, setLabelCopies] = React.useState(6)
  const [showQrOnLabel, setShowQrOnLabel] = React.useState(true)

  const bars = React.useMemo(() => generateBarcodeBars(labelCode), [labelCode])
  const qrMatrix = React.useMemo(
    () => generateQRMatrix(`${labelCode}|${labelItemName}|INR:${labelMrp}`),
    [labelCode, labelItemName, labelMrp]
  )

  // ===================== TOOL 2: GST CALCULATOR =====================
  const [gstMode, setGstMode] = React.useState<"exclusive" | "inclusive">("exclusive")
  const [gstBaseInput, setGstBaseInput] = React.useState(10000)
  const [gstRate, setGstRate] = React.useState(18)
  const [gstSupplyType, setGstSupplyType] = React.useState<"intrastate" | "interstate">("intrastate")

  const gstCalc = React.useMemo(() => {
    const amt = Math.max(0, Number(gstBaseInput) || 0)
    if (gstMode === "exclusive") {
      const tax = Math.round(amt * gstRate) / 100
      return {
        taxable: amt,
        tax,
        cgst: gstSupplyType === "intrastate" ? tax / 2 : 0,
        sgst: gstSupplyType === "intrastate" ? tax / 2 : 0,
        igst: gstSupplyType === "interstate" ? tax : 0,
        total: amt + tax,
      }
    }
    const taxable = Math.round((amt / (1 + gstRate / 100)) * 100) / 100
    const tax = Math.round((amt - taxable) * 100) / 100
    return {
      taxable,
      tax,
      cgst: gstSupplyType === "intrastate" ? tax / 2 : 0,
      sgst: gstSupplyType === "intrastate" ? tax / 2 : 0,
      igst: gstSupplyType === "interstate" ? tax : 0,
      total: amt,
    }
  }, [gstMode, gstBaseInput, gstRate, gstSupplyType])

  // ===================== TOOL 3: BULK EXCEL / CSV IMPORT WIZARD =====================
  const [importEntity, setImportEntity] = React.useState<"items" | "parties">("items")
  const [rawCsvText, setRawCsvText] = React.useState("")
  const [parsedRows, setParsedRows] = React.useState<ParsedImportRow[]>([])
  const [importCommitted, setImportCommitted] = React.useState<string | null>(null)

  const parseTabularText = (text: string, entity: "items" | "parties") => {
    setRawCsvText(text)
    setImportCommitted(null)
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length < 2) {
      setParsedRows([])
      return
    }
    const sep = lines[0].includes("\t") ? "\t" : ","
    const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase())

    const rows: ParsedImportRow[] = lines.slice(1).map((line, idx) => {
      const vals = line.split(sep).map((v) => v.trim().replace(/^"|"$/g, ""))
      const obj: Record<string, string> = {}
      headers.forEach((h, i) => {
        obj[h] = vals[i] ?? ""
      })

      if (entity === "items") {
        const price = Number(obj["sale_price"] || obj["price"] || "NaN")
        if (!obj["item_code"] || !obj["name"]) {
          return { rowNum: idx + 2, raw: obj, valid: false, error: "Missing item_code or name" }
        }
        if (isNaN(price) || price < 0) {
          return { rowNum: idx + 2, raw: obj, valid: false, error: "Invalid sale_price" }
        }
        return { rowNum: idx + 2, raw: obj, valid: true }
      } else {
        const gstin = obj["gstin"] ?? ""
        if (!obj["name"]) {
          return { rowNum: idx + 2, raw: obj, valid: false, error: "Missing party name" }
        }
        if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin.toUpperCase())) {
          return { rowNum: idx + 2, raw: obj, valid: false, error: "Invalid 15-char GSTIN" }
        }
        return { rowNum: idx + 2, raw: obj, valid: true }
      }
    })
    setParsedRows(rows)
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => parseTabularText(String(reader.result ?? ""), importEntity)
    reader.readAsText(file)
  }

  const downloadSampleTemplate = () => {
    const sample =
      importEntity === "items"
        ? "item_code,name,hsn_sac,unit,sale_price,purchase_price,tax_rate,current_stock\nACC-USB-99,USB-C Hub 7-in-1,8471,Pcs,1499,980,18,25\nAUD-SPK-10,Portable Bluetooth Speaker,8518,Pcs,2199,1420,18,14"
        : "name,type,customer_tier,phone,gstin,opening_balance\nMehta Computers,customer,VIP,9820998877,27AABCM1234N1Z5,12500\nSunrise Wholesalers,supplier,Regular,9819887766,27AABCS4412P1Z2,-45000"
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `mybillbook-${importEntity}-template.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const validCount = parsedRows.filter((r) => r.valid).length
  const errorCount = parsedRows.length - validCount

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Briefcase className="h-6 w-6 text-primary" />
          Business Tools
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Barcode &amp; QR Label Generator · Indian GST Calculator · Bulk Excel/CSV Import Wizard
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-muted w-fit no-print">
        {(
          [
            { id: "labels", label: "Barcode & QR Labels", icon: Barcode },
            { id: "gst", label: "GST Calculator", icon: Calculator },
            { id: "import", label: "Bulk Excel / CSV Import", icon: Upload },
          ] as const
        ).map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === t.id
                  ? "bg-background shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* ===================== TOOL 1: BARCODE / QR LABEL GENERATOR ===================== */}
      {activeTab === "labels" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 rounded-xl border bg-card p-5 shadow-sm space-y-4 no-print">
            <h2 className="text-base font-semibold">Label Configuration</h2>

            <div className="space-y-1">
              <label className="text-xs font-medium">Quick Pick Catalog Item</label>
              <select
                onChange={(e) => {
                  const found = SAMPLE_LABEL_ITEMS.find((i) => i.code === e.target.value)
                  if (found) {
                    setLabelItemName(found.name)
                    setLabelCode(found.barcode)
                    setLabelMrp(found.mrp)
                    setLabelHsn(found.hsn)
                  }
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                {SAMPLE_LABEL_ITEMS.map((i) => (
                  <option key={i.code} value={i.code}>
                    {i.name} ({i.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Item Name</label>
              <Input value={labelItemName} onChange={(e) => setLabelItemName(e.target.value)} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Barcode / SKU</label>
                <Input value={labelCode} onChange={(e) => setLabelCode(e.target.value)} className="font-mono text-xs" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">MRP (₹)</label>
                <Input type="number" value={labelMrp} onChange={(e) => setLabelMrp(Number(e.target.value) || 0)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">HSN Code</label>
                <Input value={labelHsn} onChange={(e) => setLabelHsn(e.target.value)} className="font-mono text-xs" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Copies</label>
                <Input
                  type="number"
                  min={1}
                  max={24}
                  value={labelCopies}
                  onChange={(e) => setLabelCopies(Math.min(24, Math.max(1, Number(e.target.value) || 1)))}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={showQrOnLabel}
                onChange={(e) => setShowQrOnLabel(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              <QrCode className="h-3.5 w-3.5" /> Include QR Code on Sticker
            </label>

            <Button onClick={() => window.print()} className="w-full gap-2">
              <Printer className="h-4 w-4" /> Print {labelCopies} Label(s)
            </Button>
          </div>

          {/* Printable Sticker Sheet Preview */}
          <div className="lg:col-span-8 rounded-xl border bg-card p-5 shadow-sm">
            <div className="text-xs font-semibold text-muted-foreground mb-3 no-print">
              Printable Sticker Sheet Preview ({labelCopies} labels)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {Array.from({ length: labelCopies }).map((_, idx) => {
                let x = 2
                return (
                  <div
                    key={idx}
                    className="rounded-lg border-2 border-dashed border-slate-300 bg-white text-slate-900 p-3 space-y-1.5"
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 truncate">
                      {activeBusiness.name}
                    </div>
                    <div className="font-bold text-xs leading-tight line-clamp-2">
                      {labelItemName}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex-1 min-w-0">
                        <svg viewBox="0 0 160 36" className="w-full h-8">
                          {bars.map((w, bIdx) => {
                            const draw = bIdx % 2 === 0
                            const curX = x
                            x += w * 1.4
                            return draw ? (
                              <rect key={bIdx} x={curX} y={0} width={w * 1.4} height={36} fill="#000" />
                            ) : null
                          })}
                        </svg>
                        <div className="text-[10px] font-mono text-center tracking-widest">
                          {labelCode}
                        </div>
                      </div>
                      {showQrOnLabel && (
                        <svg viewBox="0 0 21 21" className="w-11 h-11 shrink-0">
                          {qrMatrix.map((row, rIdx) =>
                            row.map((on, cIdx) =>
                              on ? (
                                <rect key={`${rIdx}-${cIdx}`} x={cIdx} y={rIdx} width={1} height={1} fill="#000" />
                              ) : null
                            )
                          )}
                        </svg>
                      )}
                    </div>
                    <div className="flex items-center justify-between border-t pt-1 text-[11px]">
                      <span className="font-mono text-[9px] text-slate-500">HSN: {labelHsn}</span>
                      <span className="font-bold">MRP {formatINR(labelMrp)}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================== TOOL 2: GST CALCULATOR ===================== */}
      {activeTab === "gst" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-xl border bg-card p-6 shadow-sm space-y-5">
            <h2 className="text-base font-semibold">Indian GST Calculator</h2>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-muted">
              <button
                type="button"
                onClick={() => setGstMode("exclusive")}
                className={`py-2 rounded-md text-xs font-medium ${
                  gstMode === "exclusive" ? "bg-background shadow-sm" : "text-muted-foreground"
                }`}
              >
                GST Exclusive (Add GST)
              </button>
              <button
                type="button"
                onClick={() => setGstMode("inclusive")}
                className={`py-2 rounded-md text-xs font-medium ${
                  gstMode === "inclusive" ? "bg-background shadow-sm" : "text-muted-foreground"
                }`}
              >
                GST Inclusive (Extract GST)
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">
                {gstMode === "exclusive" ? "Base Taxable Amount (₹)" : "Total GST-Inclusive Amount (₹)"}
              </label>
              <Input
                type="number"
                min={0}
                value={gstBaseInput}
                onChange={(e) => setGstBaseInput(Number(e.target.value) || 0)}
                className="text-lg font-semibold h-11"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">GST Slab</label>
              <div className="flex flex-wrap gap-2">
                {[0, 5, 12, 18, 28].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setGstRate(r)}
                    className={`px-4 py-1.5 rounded-lg text-xs font-semibold ${
                      gstRate === r ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {r}%
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Supply Type</label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={gstSupplyType === "intrastate" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setGstSupplyType("intrastate")}
                >
                  Intra-State (CGST + SGST)
                </Button>
                <Button
                  type="button"
                  variant={gstSupplyType === "interstate" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setGstSupplyType("interstate")}
                >
                  Inter-State (IGST)
                </Button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-xl border bg-card p-6 shadow-sm flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                Tax Breakdown
              </h3>
              <div className="flex justify-between text-sm py-2 border-b">
                <span>Net Taxable Value</span>
                <span className="font-semibold tabular-nums">{formatINR(gstCalc.taxable)}</span>
              </div>
              {gstSupplyType === "intrastate" ? (
                <>
                  <div className="flex justify-between text-sm py-2 border-b">
                    <span>CGST ({gstRate / 2}%)</span>
                    <span className="font-semibold text-blue-600 tabular-nums">{formatINR(gstCalc.cgst)}</span>
                  </div>
                  <div className="flex justify-between text-sm py-2 border-b">
                    <span>SGST ({gstRate / 2}%)</span>
                    <span className="font-semibold text-blue-600 tabular-nums">{formatINR(gstCalc.sgst)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-sm py-2 border-b">
                  <span>IGST ({gstRate}%)</span>
                  <span className="font-semibold text-indigo-600 tabular-nums">{formatINR(gstCalc.igst)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm py-2 border-b">
                <span>Total GST Amount</span>
                <span className="font-bold text-amber-600 tabular-nums">{formatINR(gstCalc.tax)}</span>
              </div>
            </div>

            <div className="rounded-xl bg-primary/5 border border-primary/20 p-4 flex items-center justify-between">
              <span className="font-semibold">Gross Invoice Value</span>
              <span className="text-2xl font-bold text-primary tabular-nums">
                {formatINR(gstCalc.total)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ===================== TOOL 3: BULK EXCEL / CSV IMPORT WIZARD ===================== */}
      {activeTab === "import" && (
        <div className="rounded-xl border bg-card p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex gap-1 p-1 rounded-lg bg-muted">
              <button
                onClick={() => {
                  setImportEntity("items")
                  setParsedRows([])
                  setRawCsvText("")
                  setImportCommitted(null)
                }}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium ${
                  importEntity === "items" ? "bg-background shadow-sm" : "text-muted-foreground"
                }`}
              >
                Import Items
              </button>
              <button
                onClick={() => {
                  setImportEntity("parties")
                  setParsedRows([])
                  setRawCsvText("")
                  setImportCommitted(null)
                }}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium ${
                  importEntity === "parties" ? "bg-background shadow-sm" : "text-muted-foreground"
                }`}
              >
                Import Parties
              </button>
            </div>

            <Button variant="outline" size="sm" onClick={downloadSampleTemplate} className="gap-1.5 text-xs">
              <Download className="h-3.5 w-3.5" /> Download Sample {importEntity === "items" ? "Items" : "Parties"} CSV
            </Button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border-2 border-dashed p-6 flex flex-col items-center justify-center text-center space-y-2">
              <Upload className="h-8 w-8 text-primary/70" />
              <div className="text-sm font-semibold">Upload CSV / TSV File</div>
              <p className="text-xs text-muted-foreground">
                Export your sheet from Excel or Google Sheets as CSV and drop it here.
              </p>
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={handleFileUpload}
                className="text-xs mt-2"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Or Paste Directly From Excel / Google Sheets</label>
              <textarea
                rows={6}
                value={rawCsvText}
                onChange={(e) => parseTabularText(e.target.value, importEntity)}
                placeholder={
                  importEntity === "items"
                    ? "item_code,name,hsn_sac,unit,sale_price,purchase_price,tax_rate,current_stock\nACC-01,Fast Charger,8504,Pcs,999,650,18,50"
                    : "name,type,customer_tier,phone,gstin,opening_balance\nMehta Computers,customer,VIP,9820112233,27AABCM1234N1Z5,10000"
                }
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          {parsedRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                    {validCount} Valid Rows
                  </Badge>
                  {errorCount > 0 && (
                    <Badge className="bg-red-100 text-red-800 hover:bg-red-100">
                      {errorCount} Errors
                    </Badge>
                  )}
                </div>
                <Button
                  size="sm"
                  disabled={validCount === 0}
                  onClick={() =>
                    setImportCommitted(
                      `Successfully validated and queued ${validCount} ${importEntity} into ${activeBusiness.name}!`
                    )
                  }
                >
                  Commit {validCount} Valid {importEntity === "items" ? "Items" : "Parties"}
                </Button>
              </div>

              {importCommitted && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 p-3 text-sm flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" /> {importCommitted}
                </div>
              )}

              <div className="border rounded-lg overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 border-b">
                    <tr>
                      <th className="p-2 text-left">Row</th>
                      <th className="p-2 text-left">Status</th>
                      <th className="p-2 text-left">Preview Data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {parsedRows.map((r) => (
                      <tr key={r.rowNum}>
                        <td className="p-2 font-mono">#{r.rowNum}</td>
                        <td className="p-2">
                          {r.valid ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Valid
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-destructive font-medium">
                              <XCircle className="h-3.5 w-3.5" /> {r.error}
                            </span>
                          )}
                        </td>
                        <td className="p-2 font-mono text-muted-foreground">
                          {Object.entries(r.raw)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(" • ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
