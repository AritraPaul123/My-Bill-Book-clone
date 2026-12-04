"use client"

import * as React from "react"
import { FileMinus2, FilePlus2, AlertTriangle, CheckCircle2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { formatINR } from "@/lib/utils"
import type { Invoice } from "../types"
import { issueCreditDebitNoteAction } from "../actions/accounting-edge-cases"

interface CreditDebitNoteModalProps {
  orgId: string
  invoices: Invoice[]
  onClose: () => void
  onIssued: (info: {
    noteNo: string
    noteType: "credit_note" | "debit_note"
    totalAmount: number
    summary: string
  }) => void
}

const REASONS = {
  credit_note: [
    "Post-Sale Discount (Financial only)",
    "Rate Difference / Overcharge (Financial only)",
    "Sales Return / Defective Goods (Restores Stock)",
  ],
  debit_note: [
    "Under-billed GST / Rate Revision (Financial only)",
    "Additional Freight / Packing Charge (Financial only)",
    "Purchase Return to Supplier (Reduces Stock)",
  ],
}

export function CreditDebitNoteModal({
  orgId,
  invoices,
  onClose,
  onIssued,
}: CreditDebitNoteModalProps) {
  const activeInvoices = invoices.filter(
    (i) => i.invoiceType === "sales_invoice" && i.status !== "cancelled"
  )

  const [noteType, setNoteType] = React.useState<"credit_note" | "debit_note">("credit_note")
  const [linkedInvId, setLinkedInvId] = React.useState<string>(activeInvoices[0]?.id ?? "")
  const [reason, setReason] = React.useState(REASONS.credit_note[0])
  const [affectsStock, setAffectsStock] = React.useState(false)
  const [taxableAmount, setTaxableAmount] = React.useState(2000)
  const [gstRate, setGstRate] = React.useState(18)
  const [noteDate, setNoteDate] = React.useState(new Date().toISOString().split("T")[0])
  const [notes, setNotes] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const linkedInv = activeInvoices.find((i) => i.id === linkedInvId) ?? null
  const isInterstate = linkedInv?.isInterstate ?? false

  // Exact zero-paisa-drift GST split
  const totalTax = Math.round(taxableAmount * gstRate) / 100
  const cgst = isInterstate ? 0 : Math.round((totalTax / 2) * 100) / 100
  const sgst = isInterstate ? 0 : Math.round((totalTax - cgst) * 100) / 100
  const igst = isInterstate ? totalTax : 0
  const grandTotal = Math.round((taxableAmount + totalTax) * 100) / 100

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!linkedInv) {
      setError("Select an original invoice to link this GST note.")
      return
    }
    setSubmitting(true)
    setError(null)

    const res = await issueCreditDebitNoteAction({
      orgId,
      noteType,
      originalInvoiceId: linkedInv.id,
      originalInvoiceNo: linkedInv.invoiceNo,
      originalInvoiceTotal: linkedInv.totalAmount,
      originalIsInterstate: linkedInv.isInterstate,
      partyId: linkedInv.partyId ?? "party-001",
      partyName: linkedInv.partyName ?? "Customer",
      noteDate,
      reason,
      affectsStock,
      isInterstate,
      taxableAmount,
      gstRate,
      notes: notes || undefined,
    })

    if (!res.success) {
      setError(res.error ?? "Failed to issue note.")
      setSubmitting(false)
      return
    }

    setSubmitting(false)
    onIssued({
      noteNo: res.noteNo!,
      noteType,
      totalAmount: res.totalAmount ?? grandTotal,
      summary: `Issued ${noteType === "credit_note" ? "Credit Note" : "Debit Note"} ${res.noteNo} (${formatINR(res.totalAmount ?? grandTotal)}) against ${linkedInv.invoiceNo} — ${isInterstate ? "IGST" : "CGST+SGST"} mirrored, ${affectsStock ? "stock adjusted" : "financial only (stock untouched)"}.`,
    })
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-lg p-6 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            {noteType === "credit_note" ? (
              <FileMinus2 className="h-5 w-5 text-emerald-600" />
            ) : (
              <FilePlus2 className="h-5 w-5 text-amber-600" />
            )}
            Issue GST Credit / Debit Note (Sec 34)
          </h2>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Note Type Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-muted">
            <button
              type="button"
              onClick={() => {
                setNoteType("credit_note")
                setReason(REASONS.credit_note[0])
              }}
              className={`py-1.5 rounded-md text-xs font-semibold ${
                noteType === "credit_note" ? "bg-background shadow-sm text-emerald-700" : "text-muted-foreground"
              }`}
            >
              Credit Note (Reduce Receivable)
            </button>
            <button
              type="button"
              onClick={() => {
                setNoteType("debit_note")
                setReason(REASONS.debit_note[0])
              }}
              className={`py-1.5 rounded-md text-xs font-semibold ${
                noteType === "debit_note" ? "bg-background shadow-sm text-amber-700" : "text-muted-foreground"
              }`}
            >
              Debit Note (Add Charge / Return)
            </button>
          </div>

          {/* Linked Original Invoice */}
          <div className="space-y-1">
            <label className="text-xs font-medium">Original GST Invoice *</label>
            <select
              value={linkedInvId}
              onChange={(e) => setLinkedInvId(e.target.value)}
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              {activeInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNo} — {inv.partyName} ({formatINR(inv.totalAmount)}) [{inv.isInterstate ? "IGST" : "CGST+SGST"}]
                </option>
              ))}
            </select>
            {linkedInv && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Badge variant="outline" className="text-[11px]">
                  Inherited Regime: {isInterstate ? "Inter-State (IGST)" : "Intra-State (CGST + SGST)"}
                </Badge>
                {noteType === "credit_note" && (
                  <Badge variant="secondary" className="text-[11px]">
                    Max Cap: {formatINR(linkedInv.totalAmount)}
                  </Badge>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Reason</label>
              <select
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value)
                  setAffectsStock(e.target.value.toLowerCase().includes("stock"))
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              >
                {REASONS[noteType].map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Note Date</label>
              <Input type="date" value={noteDate} onChange={(e) => setNoteDate(e.target.value)} />
            </div>
          </div>

          {/* Financial-Only vs Stock-Affecting Edge Case Toggle */}
          <div className="rounded-lg border bg-muted/30 p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold">Adjust Physical Inventory Stock?</div>
              <div className="text-[11px] text-muted-foreground">
                Keep OFF for Post-Sale Discounts or Rate Differences (prevents false stock inflation).
              </div>
            </div>
            <Switch checked={affectsStock} onCheckedChange={setAffectsStock} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Taxable Adjustment (₹) *</label>
              <Input
                type="number"
                min={1}
                step={0.01}
                value={taxableAmount}
                onChange={(e) => setTaxableAmount(Number(e.target.value) || 0)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">GST Rate (%)</label>
              <select
                value={gstRate}
                onChange={(e) => setGstRate(Number(e.target.value))}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-sm"
              >
                {[0, 5, 12, 18, 28].map((r) => (
                  <option key={r} value={r}>{r}% GST</option>
                ))}
              </select>
            </div>
          </div>

          {/* Zero-Paisa-Drift GST Breakdown */}
          <div className="rounded-lg border p-3 bg-card text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Taxable Value</span>
              <span className="tabular-nums">{formatINR(taxableAmount)}</span>
            </div>
            {isInterstate ? (
              <div className="flex justify-between">
                <span className="text-muted-foreground">IGST ({gstRate}%)</span>
                <span className="tabular-nums">{formatINR(igst)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">CGST ({gstRate / 2}%)</span>
                  <span className="tabular-nums">{formatINR(cgst)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">SGST ({gstRate / 2}%)</span>
                  <span className="tabular-nums">{formatINR(sgst)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between font-bold text-sm border-t pt-1.5 mt-1">
              <span>Total Note Value</span>
              <span className="text-primary tabular-nums">{formatINR(grandTotal)}</span>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Remarks</label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional GSTR-1 narration"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-2.5 text-xs text-destructive flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" /> {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={submitting} className="gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Issuing…" : `Issue ${noteType === "credit_note" ? "Credit Note" : "Debit Note"}`}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
