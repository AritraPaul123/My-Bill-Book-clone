"use client"

import * as React from "react"
import {
  Plus, FileText, TrendingUp, Clock, AlertCircle,
  Printer, Share2, X, Ban, Trash2, CheckCircle2, AlertTriangle, ShieldAlert, ArchiveRestore,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import { RecycleBinModal } from "@/features/backups/components/recycle-bin-modal"
import {
  applyRecoveryDelta,
  useRecycleBinStore,
} from "@/features/backups/hooks/use-recycle-bin-store"
import { SalesTable } from "@/features/transactions/components/sales-table"
import { SalesInvoiceForm } from "@/features/transactions/components/sales-invoice-form"
import { InvoiceA4Print } from "@/features/transactions/components/print/invoice-a4-print"
import { InvoiceThermalPrint } from "@/features/transactions/components/print/invoice-thermal-print"
import { InvoicePDFDownload } from "@/features/transactions/components/print/invoice-pdf"
import { WhatsAppShare } from "@/features/transactions/components/print/invoice-whatsapp-share"
import { PartialPaymentModal } from "@/features/transactions/components/partial-payment-modal"
import { CreditDebitNoteModal } from "@/features/transactions/components/credit-debit-note-modal"
import {
  getSalesInvoicesAction,
  cancelSalesInvoiceAction,
  deleteSalesInvoiceAction,
} from "@/features/transactions/actions/sales"
import type {
  Invoice,
  InvoiceReversalReceipt,
  InvoiceType,
  InvoiceStatus,
  SalesSummaryStats,
} from "@/features/transactions/types"

const INVOICE_TYPE_FILTERS: { value: InvoiceType | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "sales_invoice", label: "Tax Invoice" },
  { value: "quotation", label: "Quotation" },
  { value: "delivery_challan", label: "Delivery Challan" },
  { value: "sales_return", label: "Sales Return" },
]

const STATUS_FILTERS: { value: InvoiceStatus | "all"; label: string }[] = [
  { value: "all", label: "All Statuses" },
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "paid", label: "Paid" },
  { value: "partially_paid", label: "Part Paid" },
  { value: "overdue", label: "Overdue" },
  { value: "cancelled", label: "Cancelled" },
]

function computeStats(list: Invoice[]): SalesSummaryStats {
  const active = list.filter((i) => i.status !== "cancelled")
  return {
    totalInvoices: active.length,
    totalAmount: active.reduce((s, i) => s + i.totalAmount, 0),
    totalPaid: active.reduce((s, i) => s + i.amountPaid, 0),
    totalDue: active.reduce((s, i) => s + i.balanceDue, 0),
    overdueCount: active.filter((i) => i.status === "overdue").length,
  }
}

export default function SalesPage() {
  const { activeBusiness, activeRole } = useLayoutStore()
  const orgId = activeBusiness.id
  const isAdmin =
    activeRole === "main_super_admin" ||
    activeRole === "super_admin" ||
    activeRole === "admin"
  const isRealOrg = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orgId)
  const { buckets, ensureHydrated, archiveRecords } = useRecycleBinStore()

  const [invoices, setInvoices] = React.useState<Invoice[]>([])
  const [loading, setLoading] = React.useState(true)
  const [showRecycleBin, setShowRecycleBin] = React.useState(false)

  // Filters
  const [typeFilter, setTypeFilter] = React.useState<string>("all")
  const [statusFilter, setStatusFilter] = React.useState<string>("all")
  const [dateFrom, setDateFrom] = React.useState("")
  const [dateTo, setDateTo] = React.useState("")

  // Modals & Accounting Audit States
  const [showCreateForm, setShowCreateForm] = React.useState(false)
  const [createType, setCreateType] = React.useState<InvoiceType>("sales_invoice")
  const [editingInvoice, setEditingInvoice] = React.useState<Invoice | null>(null)
  const [viewInvoice, setViewInvoice] = React.useState<Invoice | null>(null)
  const [printMode, setPrintMode] = React.useState<"a4" | "thermal" | null>(null)
  const [shareInvoice, setShareInvoice] = React.useState<Invoice | null>(null)

  const [cancelTarget, setCancelTarget] = React.useState<Invoice | null>(null)
  const [cancelReason, setCancelReason] = React.useState("")
  const [deleteTarget, setDeleteTarget] = React.useState<Invoice | null>(null)
  const [paymentTarget, setPaymentTarget] = React.useState<Invoice | null>(null)
  const [showNoteModal, setShowNoteModal] = React.useState(false)
  const [mutating, setMutating] = React.useState(false)
  const [auditReceipt, setAuditReceipt] = React.useState<InvoiceReversalReceipt | null>(null)

  const loadInvoices = React.useCallback(async () => {
    setLoading(true)
    const result = await getSalesInvoicesAction(orgId, {
      invoiceType: typeFilter !== "all" ? typeFilter : undefined,
      status: statusFilter !== "all" ? statusFilter : undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    })
    setInvoices(result.data)
    setLoading(false)
  }, [orgId, typeFilter, statusFilter, dateFrom, dateTo])

  React.useEffect(() => {
    ensureHydrated(orgId, isRealOrg)
    loadInvoices()
  }, [loadInvoices, ensureHydrated, orgId, isRealOrg])

  const activeInvoices = React.useMemo(
    () => (isRealOrg ? invoices : applyRecoveryDelta(buckets[orgId], "invoices", invoices)),
    [isRealOrg, invoices, buckets, orgId]
  )

  const deletedInvoicesCount = React.useMemo(
    () => (buckets[orgId]?.records ?? []).filter((r) => r.entityTable === "invoices").length,
    [buckets, orgId]
  )

  const filteredInvoices = React.useMemo(() => {
    return activeInvoices.filter((inv) => {
      if (typeFilter !== "all" && inv.invoiceType !== typeFilter) return false
      if (statusFilter !== "all" && inv.status !== statusFilter) return false
      if (dateFrom && inv.invoiceDate < dateFrom) return false
      if (dateTo && inv.invoiceDate > dateTo) return false
      return true
    })
  }, [activeInvoices, typeFilter, statusFilter, dateFrom, dateTo])

  const stats = React.useMemo(() => computeStats(filteredInvoices), [filteredInvoices])

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return
    setMutating(true)
    const receipt = await cancelSalesInvoiceAction(
      cancelTarget.id,
      cancelReason.trim() || "Cancelled by user",
      cancelTarget
    )
    if (receipt.success) {
      setInvoices((prev) =>
        prev.map((inv) =>
          inv.id === cancelTarget.id
            ? {
                ...inv,
                status: "cancelled",
                stockReversed: true,
                amountPaid: 0,
                balanceDue: 0,
                cancelledAt: new Date().toISOString(),
                cancelReason: cancelReason.trim() || "Cancelled by user",
                eInvoiceStatus:
                  inv.eInvoiceStatus === "generated" ? "cancelled" : inv.eInvoiceStatus,
              }
            : inv
        )
      )
    }
    setAuditReceipt(receipt)
    setCancelTarget(null)
    setCancelReason("")
    setMutating(false)
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setMutating(true)
    const receipt = await deleteSalesInvoiceAction(deleteTarget.id, deleteTarget)
    if (receipt.success) {
      archiveRecords(orgId, [
        {
          id: deleteTarget.id,
          orgId,
          entityTable: "invoices",
          entityLabel: `${deleteTarget.invoiceNo}${deleteTarget.partyName ? ` (${deleteTarget.partyName})` : ""}`,
          amountOrStockSummary: `${formatINR(deleteTarget.totalAmount)} • Stock & Ledger Reversed`,
          deletedAt: new Date().toISOString(),
          deletedBy: activeRole === "super_admin" ? "Super Admin" : "Admin",
          deleteReason: "Deleted from Sales page",
          payload: deleteTarget,
        },
      ])
      setInvoices((prev) => prev.filter((inv) => inv.id !== deleteTarget.id))
    }
    setAuditReceipt(receipt)
    setDeleteTarget(null)
    setMutating(false)
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <FileText className="h-6 w-6 text-primary" />
            Sales
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Invoices · Quotations · Delivery Challans · Sales Returns (Atomic Edit / Cancel / Delete)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowRecycleBin(true)}
              className="gap-1.5 h-8 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
              Recycle Bin{deletedInvoicesCount > 0 ? ` (${deletedInvoicesCount})` : ""}
            </Button>
          )}
          {INVOICE_TYPE_FILTERS.slice(1).map((t) => (
            <Button
              key={t.value}
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingInvoice(null)
                setCreateType(t.value as InvoiceType)
                setShowCreateForm(true)
              }}
              className="gap-1 h-8 text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> {t.label}
            </Button>
          ))}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowNoteModal(true)}
            className="gap-1 h-8 text-xs font-semibold"
          >
            <FileText className="h-3.5 w-3.5" /> Credit / Debit Note
          </Button>
        </div>
      </div>

      {/* Accounting Reversal Audit Banner */}
      {auditReceipt && (
        <div
          className={`rounded-lg border p-4 flex items-start justify-between gap-3 text-sm ${
            auditReceipt.success
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
              : "border-red-300 bg-red-50 text-red-900 dark:bg-red-950/30 dark:text-red-200"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {auditReceipt.success ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-semibold">
                {auditReceipt.success
                  ? auditReceipt.summary
                  : auditReceipt.error}
              </div>
              {auditReceipt.success && (
                <div className="flex flex-wrap gap-3 text-xs opacity-85 font-mono">
                  {auditReceipt.balanceDelta !== undefined && (
                    <span>Party Ledger Δ: {auditReceipt.balanceDelta >= 0 ? "+" : ""}{formatINR(auditReceipt.balanceDelta)}</span>
                  )}
                  {auditReceipt.loyaltyDelta !== undefined && (
                    <span>Loyalty Δ: {auditReceipt.loyaltyDelta >= 0 ? "+" : ""}{auditReceipt.loyaltyDelta} pts</span>
                  )}
                  {auditReceipt.stockDeltas && auditReceipt.stockDeltas.length > 0 && (
                    <span>
                      Stock Δ: {auditReceipt.stockDeltas.map((s) => `${s.itemName} (${s.qtyDelta > 0 ? "+" : ""}${s.qtyDelta})`).join(", ")}
                    </span>
                  )}
                  {auditReceipt.alreadyReversed && (
                    <span>Double-reversal guard: 0 duplicate adjustments</span>
                  )}
                </div>
              )}
            </div>
          </div>
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setAuditReceipt(null)}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* Stats Cards (excludes cancelled invoices so totals never double-count) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Active Invoices", value: stats.totalInvoices, format: "count", icon: FileText, color: "text-primary" },
          { label: "Active Sales Total", value: stats.totalAmount, format: "currency", icon: TrendingUp, color: "text-emerald-600" },
          { label: "Total Received", value: stats.totalPaid, format: "currency", icon: TrendingUp, color: "text-blue-600" },
          { label: "Outstanding", value: stats.totalDue, format: "currency", icon: AlertCircle, color: stats.overdueCount > 0 ? "text-destructive" : "text-amber-600" },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-muted-foreground font-medium">{s.label}</span>
              <s.icon className={`h-4 w-4 ${s.color}`} />
            </div>
            <div className={`text-xl font-bold tabular-nums ${s.color}`}>
              {s.format === "currency" ? formatINR(s.value as number) : s.value}
            </div>
            {s.label === "Outstanding" && stats.overdueCount > 0 && (
              <div className="text-xs text-destructive mt-1">{stats.overdueCount} overdue</div>
            )}
          </div>
        ))}
      </div>

      {/* Create OR Atomic Edit Invoice Form */}
      {(showCreateForm || editingInvoice) && (
        <div className="rounded-lg border bg-card shadow-md p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-semibold">
              {editingInvoice
                ? `Edit Invoice — ${editingInvoice.invoiceNo}`
                : INVOICE_TYPE_FILTERS.find((t) => t.value === createType)?.label ?? "New Invoice"}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => {
                setShowCreateForm(false)
                setEditingInvoice(null)
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <SalesInvoiceForm
            key={editingInvoice?.id ?? `new-${createType}`}
            orgId={orgId}
            defaultType={createType}
            initialInvoice={editingInvoice}
            onSuccess={(invoiceNo, total, updatedInv, receipt) => {
              if (editingInvoice && updatedInv) {
                setInvoices((prev) =>
                  prev.map((inv) => (inv.id === updatedInv.id ? updatedInv : inv))
                )
                if (receipt) setAuditReceipt(receipt)
                setEditingInvoice(null)
              } else {
                setShowCreateForm(false)
                loadInvoices()
                setAuditReceipt({
                  success: true,
                  action: "edited",
                  invoiceNo,
                  totalAmount: total,
                  summary: `Created ${invoiceNo} (${formatINR(total)}) atomically.`,
                })
              }
            }}
            onCancel={() => {
              setShowCreateForm(false)
              setEditingInvoice(null)
            }}
          />
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex gap-1 p-1 rounded-lg bg-muted">
          {INVOICE_TYPE_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setTypeFilter(f.value)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                typeFilter === f.value
                  ? "bg-background shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
        >
          {STATUS_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>

        <div className="flex items-center gap-1">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>

        {(typeFilter !== "all" || statusFilter !== "all" || dateFrom || dateTo) && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs text-muted-foreground"
            onClick={() => { setTypeFilter("all"); setStatusFilter("all"); setDateFrom(""); setDateTo("") }}
          >
            <X className="h-3 w-3" /> Clear filters
          </Button>
        )}
      </div>

      {/* Table */}
      <div className="rounded-lg border bg-card shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center h-32 text-muted-foreground">
            <Clock className="h-5 w-5 animate-spin mr-2" /> Loading invoices…
          </div>
        ) : (
          <SalesTable
            data={filteredInvoices}
            onView={(inv) => setViewInvoice(inv)}
            onPrint={(inv) => { setViewInvoice(inv); setPrintMode("a4") }}
            onShare={(inv) => setShareInvoice(inv)}
            onEdit={(inv) => {
              setShowCreateForm(false)
              setEditingInvoice(inv)
              window.scrollTo({ top: 0, behavior: "smooth" })
            }}
            onCancel={(inv) => {
              setCancelReason("")
              setCancelTarget(inv)
            }}
            onDelete={(inv) => setDeleteTarget(inv)}
            onRecordPayment={(inv) => setPaymentTarget(inv)}
          />
        )}
      </div>

      {/* ===================== PARTIAL PAYMENT MODAL ===================== */}
      {paymentTarget && (
        <PartialPaymentModal
          invoice={paymentTarget}
          onClose={() => setPaymentTarget(null)}
          onSuccess={(upd) => {
            setInvoices((prev) =>
              prev.map((inv) =>
                inv.id === upd.invoiceId
                  ? {
                      ...inv,
                      amountPaid: upd.newAmountPaid,
                      balanceDue: upd.newBalanceDue,
                      status: upd.newStatus,
                    }
                  : inv
              )
            )
            setAuditReceipt({
              success: true,
              action: "edited",
              invoiceNo: upd.receiptNo,
              balanceDelta: -(upd.appliedAmount + upd.excessAdvance),
              summary:
                upd.excessAdvance > 0
                  ? `Recorded receipt ${upd.receiptNo}: ${formatINR(upd.appliedAmount)} settled invoice + ${formatINR(upd.excessAdvance)} credited as customer advance (Cash & Bank updated).`
                  : `Recorded payment ${upd.receiptNo} (${formatINR(upd.appliedAmount)}) — Remaining Due: ${formatINR(upd.newBalanceDue)} (Status: ${upd.newStatus.replace("_", " ")}).`,
            })
            setPaymentTarget(null)
          }}
        />
      )}

      {/* ===================== CREDIT / DEBIT NOTE MODAL ===================== */}
      {showNoteModal && (
        <CreditDebitNoteModal
          orgId={orgId}
          invoices={invoices}
          onClose={() => setShowNoteModal(false)}
          onIssued={(info) => {
            setAuditReceipt({
              success: true,
              action: "edited",
              invoiceNo: info.noteNo,
              balanceDelta: info.noteType === "credit_note" ? -info.totalAmount : info.totalAmount,
              summary: info.summary,
            })
            setShowNoteModal(false)
          }}
        />
      )}

      {/* ===================== CANCEL CONFIRMATION MODAL ===================== */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-lg font-semibold flex items-center gap-2 text-amber-700">
                <Ban className="h-5 w-5" />
                Cancel Invoice {cancelTarget.invoiceNo}
              </h2>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setCancelTarget(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 text-xs space-y-1.5">
              <div className="font-semibold text-amber-900 dark:text-amber-300">
                Atomic Reversal Impact Preview (Single Transaction):
              </div>
              {cancelTarget.invoiceType === "quotation" ? (
                <p className="text-muted-foreground">Quotation only — no stock, loyalty, or ledger balance changes.</p>
              ) : (
                <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                  <li>
                    <strong>Stock:</strong>{" "}
                    {(cancelTarget.items ?? []).length > 0
                      ? cancelTarget.items!
                          .map((i) => `${i.itemName} (${cancelTarget.invoiceType === "sales_return" ? "-" : "+"}${i.quantity} ${i.unit})`)
                          .join(", ")
                      : "All line item quantities restored"}
                  </li>
                  <li>
                    <strong>Party Balance:</strong>{" "}
                    {cancelTarget.invoiceType === "sales_return" ? "+" : "-"}
                    {formatINR(cancelTarget.totalAmount)} ({cancelTarget.partyName ?? "Customer"})
                  </li>
                  <li>
                    <strong>Loyalty Points:</strong>{" "}
                    +{cancelTarget.loyaltyPointsRedeemed} redeemed restored / -{cancelTarget.loyaltyPointsEarned} earned clawed back
                  </li>
                  <li>
                    <strong>Ledger:</strong> Posts explicit contra reversal entry (audit-safe, zero double-reversal).
                  </li>
                </ul>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Cancellation Reason</label>
              <Input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Customer returned order / Incorrect GSTIN"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setCancelTarget(null)}>Keep Active</Button>
              <Button
                variant="destructive"
                disabled={mutating}
                onClick={handleConfirmCancel}
                className="gap-1.5"
              >
                <Ban className="h-4 w-4" />
                {mutating ? "Reversing…" : "Confirm Cancellation"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== DELETE CONFIRMATION MODAL ===================== */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-lg font-semibold flex items-center gap-2 text-destructive">
                <Trash2 className="h-5 w-5" />
                Delete {deleteTarget.invoiceNo}?
              </h2>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setDeleteTarget(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="rounded-lg border p-3.5 text-xs space-y-1.5 bg-muted/40">
              {deleteTarget.status === "cancelled" || deleteTarget.stockReversed ? (
                <div className="flex items-start gap-2 text-emerald-700 dark:text-emerald-300">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>Zero Double-Counting Guard Active:</strong> This invoice was already cancelled and reversed. Deleting it now removes the record without touching stock, loyalty points, or party balance again.
                  </span>
                </div>
              ) : (
                <div className="space-y-1 text-muted-foreground">
                  <p>
                    Deleting an active invoice will first atomically restore stock, reverse{" "}
                    <strong>{formatINR(deleteTarget.totalAmount)}</strong> from{" "}
                    <strong>{deleteTarget.partyName ?? "party"}</strong>, revert loyalty points, remove its ledger rows, and save an immutable snapshot in <code>invoice_audit_logs</code>.
                  </p>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
              <Button
                variant="destructive"
                disabled={mutating}
                onClick={handleConfirmDelete}
                className="gap-1.5"
              >
                <Trash2 className="h-4 w-4" />
                {mutating ? "Deleting…" : "Permanently Delete"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Invoice View / Print Modal */}
      {viewInvoice && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center overflow-y-auto py-8 px-4">
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-4xl">
            <div className="flex items-center justify-between p-4 border-b">
              <h2 className="text-lg font-semibold">{viewInvoice.invoiceNo}</h2>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1 text-xs"
                  onClick={() => setPrintMode(printMode === "a4" ? null : "a4")}
                >
                  <Printer className="h-3.5 w-3.5" />
                  {printMode === "a4" ? "A4 ✓" : "A4"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1 text-xs"
                  onClick={() => setPrintMode(printMode === "thermal" ? null : "thermal")}
                >
                  <Printer className="h-3.5 w-3.5" />
                  {printMode === "thermal" ? "Thermal ✓" : "80mm"}
                </Button>
                <InvoicePDFDownload invoice={viewInvoice} orgName="My Business" />
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1 text-xs"
                  onClick={() => setShareInvoice(viewInvoice)}
                >
                  <Share2 className="h-3.5 w-3.5" /> WhatsApp
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0"
                  onClick={() => { setViewInvoice(null); setPrintMode(null) }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="p-4 overflow-auto max-h-[75vh] print:p-0">
              {printMode === "thermal" ? (
                <InvoiceThermalPrint invoice={viewInvoice} orgName="My Business" />
              ) : (
                <InvoiceA4Print invoice={viewInvoice} orgName="My Business" />
              )}
              {printMode && (
                <div className="no-print flex justify-center mt-4">
                  <Button onClick={() => window.print()} className="gap-2">
                    <Printer className="h-4 w-4" />
                    Print Now
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Share Modal */}
      {shareInvoice && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Share via WhatsApp</h2>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setShareInvoice(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <WhatsAppShare invoice={shareInvoice} orgName="My Business" />
          </div>
        </div>
      )}

      <RecycleBinModal
        isOpen={showRecycleBin}
        onClose={() => setShowRecycleBin(false)}
        orgId={orgId}
        callerRole={activeRole}
        defaultTableFilter="invoices"
        onRestored={async (rec) => {
          if (rec.entityTable === "invoices" && rec.payload && !isRealOrg) {
            const restored = rec.payload as Invoice
            setInvoices((prev) =>
              prev.some((i) => i.id === restored.id) ? prev : [restored, ...prev]
            )
          }
          if (isRealOrg) {
            await loadInvoices()
          }
        }}
      />
    </div>
  )
}
