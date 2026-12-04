"use client"

import * as React from "react"
import { IndianRupee, AlertTriangle, CheckCircle2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { formatINR } from "@/lib/utils"
import { useOperationsStore } from "@/features/banking/hooks/use-operations-store"
import type { Invoice, PaymentMode } from "../types"
import { recordPartialPaymentAction } from "../actions/accounting-edge-cases"

interface PartialPaymentModalProps {
  invoice: Invoice
  onClose: () => void
  onSuccess: (update: {
    invoiceId: string
    receiptNo: string
    appliedAmount: number
    excessAdvance: number
    newAmountPaid: number
    newBalanceDue: number
    newStatus: "paid" | "partially_paid"
  }) => void
}

export function PartialPaymentModal({
  invoice,
  onClose,
  onSuccess,
}: PartialPaymentModalProps) {
  const { accounts, recordPOSCheckoutSplits } = useOperationsStore()
  const [amount, setAmount] = React.useState<number>(invoice.balanceDue)
  const [paymentMode, setPaymentMode] = React.useState<Exclude<PaymentMode, "Credit">>("UPI")
  const [accountId, setAccountId] = React.useState<string>(
    accounts.find((a) => a.accountType === "bank")?.id ?? accounts[0]?.id ?? ""
  )
  const [paymentDate, setPaymentDate] = React.useState(new Date().toISOString().split("T")[0])
  const [referenceNo, setReferenceNo] = React.useState("")
  const [allowExcess, setAllowExcess] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const isOverpayment = amount > invoice.balanceDue + 0.001
  const excessAmount = Math.max(0, Math.round((amount - invoice.balanceDue) * 100) / 100)
  const appliedAmount = Math.min(amount, invoice.balanceDue)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    const res = await recordPartialPaymentAction({
      invoiceId: invoice.id,
      invoiceNo: invoice.invoiceNo,
      currentAmountPaid: invoice.amountPaid,
      invoiceTotal: invoice.totalAmount,
      currentStatus: invoice.status,
      amount,
      allowExcessAsAdvance: allowExcess,
      paymentMode,
      accountId,
      paymentDate,
      referenceNo: referenceNo || undefined,
    })

    if (!res.success) {
      setError(res.error ?? "Failed to record payment.")
      setSubmitting(false)
      return
    }

    // Credit linked Cash / Bank account live in connected operations store
    const acc = accounts.find((a) => a.id === accountId)
    if (acc) {
      recordPOSCheckoutSplits({
        invoiceNo: res.receiptNo ?? invoice.invoiceNo,
        customerName: `${invoice.partyName ?? "Customer"} (${invoice.invoiceNo})`,
        splits: [
          {
            mode: paymentMode,
            accountId: acc.id,
            accountName: acc.accountName,
            amount,
          },
        ],
        date: paymentDate,
      })
    }

    setSubmitting(false)
    onSuccess({
      invoiceId: invoice.id,
      receiptNo: res.receiptNo!,
      appliedAmount: res.appliedAmount ?? appliedAmount,
      excessAdvance: res.excessAdvance ?? excessAmount,
      newAmountPaid: res.newAmountPaid!,
      newBalanceDue: res.newBalanceDue!,
      newStatus: res.newStatus!,
    })
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <IndianRupee className="h-5 w-5 text-emerald-600" />
              Record Partial / Full Payment
            </h2>
            <p className="text-xs text-muted-foreground">
              {invoice.invoiceNo} • {invoice.partyName ?? "Customer"}
            </p>
          </div>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Invoice Balance Breakdown */}
        <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-3 text-center text-xs">
          <div>
            <div className="text-muted-foreground">Invoice Total</div>
            <div className="font-bold tabular-nums">{formatINR(invoice.totalAmount)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Already Paid</div>
            <div className="font-bold text-emerald-600 tabular-nums">{formatINR(invoice.amountPaid)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Balance Due</div>
            <div className="font-bold text-destructive tabular-nums">{formatINR(invoice.balanceDue)}</div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Amount Received (₹) *</label>
              <Input
                type="number"
                min={0.01}
                step={0.01}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value) || 0)}
                className="font-semibold"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Payment Date *</label>
              <Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => setAmount(Math.round((invoice.balanceDue / 2) * 100) / 100)}
            >
              50% ({formatINR(invoice.balanceDue / 2)})
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => setAmount(invoice.balanceDue)}
            >
              Full Balance ({formatINR(invoice.balanceDue)})
            </Button>
          </div>

          {/* Overpayment Guard Box */}
          {isOverpayment && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/20 p-3 space-y-2 text-xs">
              <div className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Overpayment Detected (+{formatINR(excessAmount)} above due)
              </div>
              <p className="text-muted-foreground">
                Invoice settlement is capped at {formatINR(appliedAmount)} so balance due never goes negative.
              </p>
              <label className="flex items-center gap-2 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowExcess}
                  onChange={(e) => setAllowExcess(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                Credit excess {formatINR(excessAmount)} as Customer Advance
              </label>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Payment Mode</label>
              <select
                value={paymentMode}
                onChange={(e) => {
                  const m = e.target.value as Exclude<PaymentMode, "Credit">
                  setPaymentMode(m)
                  const matching = accounts.find((a) =>
                    m === "Cash" ? a.accountType === "cash" : a.accountType === "bank"
                  )
                  if (matching) setAccountId(matching.id)
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Bank_Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Deposit Into Account</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">UTR / Reference No</label>
            <Input
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="e.g. UPI/43219876123"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-2.5 text-xs text-destructive flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" /> {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t">
            <Badge variant="outline" className="text-[11px]">
              Next Status: {amount >= invoice.balanceDue ? "Paid" : "Part Paid"}
            </Badge>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={submitting} className="gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                {submitting ? "Posting…" : "Post Payment"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
