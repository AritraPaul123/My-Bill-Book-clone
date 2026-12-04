"use client"

import * as React from "react"
import { Plus, ShoppingCart, TrendingDown, Clock, X, Filter } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import { PurchasesTable } from "@/features/transactions/components/purchases-table"
import { PurchaseBillForm } from "@/features/transactions/components/purchase-bill-form"
import { getPurchaseBillsAction } from "@/features/transactions/actions/purchases"
import type { PurchaseBill, PurchaseType, InvoiceStatus, PurchaseSummaryStats } from "@/features/transactions/types"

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
  const { activeBusiness } = useLayoutStore()
  const orgId = activeBusiness.id
  const [bills, setBills] = React.useState<PurchaseBill[]>([])
  const [stats, setStats] = React.useState<PurchaseSummaryStats | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [typeFilter, setTypeFilter] = React.useState("all")
  const [statusFilter, setStatusFilter] = React.useState("all")
  const [showCreateForm, setShowCreateForm] = React.useState(false)
  const [createType, setCreateType] = React.useState<PurchaseType>("purchase_bill")

  const load = React.useCallback(async () => {
    setLoading(true)
    const result = await getPurchaseBillsAction(orgId, {
      purchaseType: typeFilter !== "all" ? typeFilter : undefined,
      status: statusFilter !== "all" ? statusFilter : undefined,
    })
    setBills(result.data)
    setStats(result.stats)
    setLoading(false)
  }, [orgId, typeFilter, statusFilter])

  React.useEffect(() => { load() }, [load])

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
          <PurchasesTable data={bills} />
        )}
      </div>
    </div>
  )
}
