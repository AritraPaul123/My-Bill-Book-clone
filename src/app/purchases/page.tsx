"use client"

import * as React from "react"
import { Plus, ShoppingCart, Clock, X, ArchiveRestore, CheckCircle2, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import { PurchasesTable } from "@/features/transactions/components/purchases-table"
import { PurchaseBillForm } from "@/features/transactions/components/purchase-bill-form"
import {
  getPurchaseBillsAction,
  deletePurchaseBillAction,
} from "@/features/transactions/actions/purchases"
import { RecycleBinModal } from "@/features/backups/components/recycle-bin-modal"
import {
  applyRecoveryDelta,
  useRecycleBinStore,
} from "@/features/backups/hooks/use-recycle-bin-store"
import type { PurchaseBill, PurchaseType, InvoiceStatus } from "@/features/transactions/types"

const TYPE_FILTERS: { value: PurchaseType | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "purchase_bill", label: "Purchase Bill" },
  { value: "purchase_order", label: "Purchase Order" },
  { value: "purchase_return", label: "Return" },
]

const STATUS_FILTERS: { value: InvoiceStatus | "all"; label: string }[] = [
  { value: "all", label: "All Statuses" },
  { value: "draft", label: "Draft" },
  { value: "paid", label: "Paid" },
  { value: "partially_paid", label: "Part Paid" },
  { value: "overdue", label: "Overdue" },
  { value: "cancelled", label: "Cancelled" },
]

export default function PurchasesPage() {
  const { activeBusiness, activeRole } = useLayoutStore()
  const orgId = activeBusiness.id
  const isAdmin =
    activeRole === "main_super_admin" ||
    activeRole === "super_admin" ||
    activeRole === "admin"
  const isRealOrg = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orgId)
  const { buckets, ensureHydrated, archiveRecords } = useRecycleBinStore()

  const [bills, setBills] = React.useState<PurchaseBill[]>([])
  const [loading, setLoading] = React.useState(true)
  const [viewingBill, setViewingBill] = React.useState<PurchaseBill | null>(null)
  const [typeFilter, setTypeFilter] = React.useState("all")
  const [statusFilter, setStatusFilter] = React.useState("all")
  const [showCreateForm, setShowCreateForm] = React.useState(false)
  const [createType, setCreateType] = React.useState<PurchaseType>("purchase_bill")
  const [showRecycleBin, setShowRecycleBin] = React.useState(false)
  const [banner, setBanner] = React.useState<{ type: "ok" | "err"; text: string } | null>(null)

  const load = React.useCallback(async () => {
    setLoading(true)
    const result = await getPurchaseBillsAction(orgId, {
      purchaseType: typeFilter !== "all" ? typeFilter : undefined,
      status: statusFilter !== "all" ? statusFilter : undefined,
    })
    setBills(result.data)
    setLoading(false)
  }, [orgId, typeFilter, statusFilter])

  React.useEffect(() => {
    ensureHydrated(orgId, isRealOrg)
    load()
  }, [load, ensureHydrated, orgId, isRealOrg])

  const activeBills = React.useMemo(() => {
    const merged = isRealOrg
      ? bills
      : applyRecoveryDelta(buckets[orgId], "purchase_bills", bills)
    return merged.filter((b) => {
      if (typeFilter !== "all" && b.purchaseType !== typeFilter) return false
      if (statusFilter !== "all" && b.status !== statusFilter) return false
      return true
    })
  }, [isRealOrg, bills, buckets, orgId, typeFilter, statusFilter])

  const stats = React.useMemo(
    () => ({
      totalBills: activeBills.length,
      totalAmount: activeBills.reduce((s, b) => s + b.totalAmount, 0),
      totalPaid: activeBills.reduce((s, b) => s + b.amountPaid, 0),
      totalDue: activeBills.reduce((s, b) => s + b.balanceDue, 0),
    }),
    [activeBills]
  )

  const deletedBillsCount = React.useMemo(
    () =>
      (buckets[orgId]?.records ?? []).filter((r) => r.entityTable === "purchase_bills")
        .length,
    [buckets, orgId]
  )

  const handleDeleteBill = async (bill: PurchaseBill) => {
    if (!isAdmin) return
    const ok = window.confirm(
      `Soft-delete purchase bill "${bill.billNo}"? Stock & supplier balance will be reversed safely, and you can restore it anytime from the Recycle Bin.`
    )
    if (!ok) return
    const res = await deletePurchaseBillAction(orgId, bill.id, "Deleted from Purchases", activeRole)
    if (!res.success) {
      setBanner({ type: "err", text: res.error ?? "Failed to delete purchase bill." })
      return
    }
    archiveRecords(orgId, [
      {
        id: bill.id,
        orgId,
        entityTable: "purchase_bills",
        entityLabel: `${bill.billNo}${bill.partyName ? ` (${bill.partyName})` : ""}`,
        amountOrStockSummary: `${formatINR(bill.totalAmount)} • Purchase Bill`,
        deletedAt: new Date().toISOString(),
        deletedBy: activeRole === "super_admin" ? "Super Admin" : "Admin",
        deleteReason: "Deleted from Purchases",
        payload: bill,
      },
    ])
    setBills((prev) => prev.filter((b) => b.id !== bill.id))
    setBanner({ type: "ok", text: `Moved "${bill.billNo}" to Recycle Bin.` })
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ShoppingCart className="h-6 w-6 text-primary" />
            Purchases
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Purchase Orders · Bills · Returns
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowRecycleBin(true)}
              className="h-8 gap-1.5 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
              Recycle Bin{deletedBillsCount > 0 ? ` (${deletedBillsCount})` : ""}
            </Button>
          )}
          {TYPE_FILTERS.slice(1).map((t) => (
            <Button
              key={t.value}
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-xs"
              onClick={() => { setCreateType(t.value as PurchaseType); setShowCreateForm(true) }}
            >
              <Plus className="h-3.5 w-3.5" /> {t.label}
            </Button>
          ))}
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between ${
            banner.type === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            {banner.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            )}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: "Total Bills", value: stats.totalBills, format: "count", color: "text-primary" },
            { label: "Total Amount", value: stats.totalAmount, format: "currency", color: "text-orange-600" },
            { label: "Total Paid", value: stats.totalPaid, format: "currency", color: "text-emerald-600" },
            { label: "Total Due", value: stats.totalDue, format: "currency", color: stats.totalDue > 0 ? "text-destructive" : "text-muted-foreground" },
          ].map((s) => (
            <div key={s.label} className="rounded-lg border bg-card p-4 shadow-sm">
              <div className="text-xs text-muted-foreground font-medium mb-2">{s.label}</div>
              <div className={`text-xl font-bold tabular-nums ${s.color}`}>
                {s.format === "currency" ? formatINR(s.value as number) : s.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Form */}
      {showCreateForm && (
        <div className="rounded-lg border bg-card shadow-md p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-semibold">
              New {TYPE_FILTERS.find(t => t.value === createType)?.label}
            </h2>
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setShowCreateForm(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <PurchaseBillForm
            orgId={orgId}
            defaultType={createType}
            onSuccess={(billNo, total) => {
              setShowCreateForm(false)
              load()
              alert(`✅ ${billNo} saved! Total: ${formatINR(total)}`)
            }}
            onCancel={() => setShowCreateForm(false)}
          />
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex gap-1 p-1 rounded-lg bg-muted">
          {TYPE_FILTERS.map((f) => (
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
          className="h-8 rounded-md border border-input bg-background px-2 text-xs focus:outline-none"
        >
          {STATUS_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
        {(typeFilter !== "all" || statusFilter !== "all") && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs text-muted-foreground"
            onClick={() => { setTypeFilter("all"); setStatusFilter("all") }}
          >
            <X className="h-3 w-3" /> Clear
          </Button>
        )}
      </div>

      {/* Table — Purchase Notes visible as column per AGENTS.md */}
      <div className="rounded-lg border bg-card shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center h-32 text-muted-foreground">
            <Clock className="h-5 w-5 animate-spin mr-2" /> Loading…
          </div>
        ) : (
          <PurchasesTable
            data={activeBills}
            onView={(bill) => setViewingBill(bill)}
            onPrint={(bill) => {
              setViewingBill(bill)
              setTimeout(() => window.print(), 250)
            }}
            onDelete={isAdmin ? handleDeleteBill : undefined}
          />
        )}
      </div>

      <RecycleBinModal
        isOpen={showRecycleBin}
        onClose={() => setShowRecycleBin(false)}
        orgId={orgId}
        callerRole={activeRole}
        defaultTableFilter="purchase_bills"
        onRestored={async (rec) => {
          if (rec.entityTable === "purchase_bills" && rec.payload && !isRealOrg) {
            const restored = rec.payload as PurchaseBill
            setBills((prev) =>
              prev.some((b) => b.id === restored.id) ? prev : [restored, ...prev]
            )
          }
          if (isRealOrg) {
            await load()
          }
        }}
      />

      {/* View / Print Purchase Bill Modal */}
      {viewingBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl border bg-background p-6 shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-lg font-bold">{viewingBill.billNo}</h2>
                <p className="text-xs text-muted-foreground">
                  {viewingBill.purchaseType.replace(/_/g, " ")} • {viewingBill.billDate}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => window.print()}>
                  Print
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setViewingBill(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm rounded-lg border bg-muted/30 p-3">
              <div>
                <span className="text-xs text-muted-foreground block">Supplier</span>
                <strong>{viewingBill.partyName || "Supplier"}</strong>
              </div>
              <div>
                <span className="text-xs text-muted-foreground block">Status</span>
                <strong className="capitalize">{viewingBill.status.replace(/_/g, " ")}</strong>
              </div>
              <div>
                <span className="text-xs text-muted-foreground block">Total Amount</span>
                <strong className="tabular-nums">{formatINR(viewingBill.totalAmount)}</strong>
              </div>
              <div>
                <span className="text-xs text-muted-foreground block">Balance Due</span>
                <strong className="tabular-nums text-amber-700">{formatINR(viewingBill.balanceDue)}</strong>
              </div>
            </div>

            {viewingBill.items && viewingBill.items.length > 0 && (
              <div className="rounded-lg border overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 border-b">
                    <tr>
                      <th className="p-2 text-left">Item</th>
                      <th className="p-2 text-right">Qty</th>
                      <th className="p-2 text-right">Rate</th>
                      <th className="p-2 text-right">Tax</th>
                      <th className="p-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {viewingBill.items.map((it, i) => (
                      <tr key={i}>
                        <td className="p-2 font-medium">{it.itemName}</td>
                        <td className="p-2 text-right">{it.quantity} {it.unit}</td>
                        <td className="p-2 text-right">{formatINR(it.unitPrice)}</td>
                        <td className="p-2 text-right">{formatINR((it.cgstAmount || 0) + (it.sgstAmount || 0) + (it.igstAmount || 0))}</td>
                        <td className="p-2 text-right font-semibold">{formatINR(it.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {viewingBill.notes && (
              <div className="text-xs text-muted-foreground border-t pt-2">
                <strong>Notes:</strong> {viewingBill.notes}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
