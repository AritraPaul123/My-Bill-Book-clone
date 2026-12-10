"use client"

import * as React from "react"
import Link from "next/link"
import { ColumnDef } from "@tanstack/react-table"
import {
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  Package,
  Lock,
  AlertTriangle,
  PackageX,
  FileCheck,
  Receipt,
  ShoppingCart,
  PlusCircle,
  Calculator,
  FileText,
  ArrowRight,
  CheckSquare,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/ui/data-table"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import { useOperationsStore } from "@/features/banking/hooks/use-operations-store"
import {
  getDashboardSummaryAction,
  getSalesOverviewSeriesAction,
  getLatestTransactionsAction,
  getVisibleSuperAdminAction,
  type VisibleSuperAdminInfo,
} from "../actions"
import { SalesOverviewChart } from "./sales-overview-chart"
import type {
  DashboardSummary,
  DateRangePreset,
  LatestTransaction,
  SalesChartPoint,
} from "../types"

function TxnStatusBadge({ status }: { status: LatestTransaction["status"] }) {
  const styles: Record<LatestTransaction["status"], { label: string; cls: string }> = {
    paid: { label: "Paid", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
    partially_paid: { label: "Part Paid", cls: "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300" },
    overdue: { label: "Overdue", cls: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" },
    sent: { label: "Sent", cls: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" },
    draft: { label: "Draft", cls: "bg-muted text-muted-foreground" },
    cancelled: { label: "Cancelled", cls: "bg-gray-100 text-gray-500 line-through" },
  }
  const { label, cls } = styles[status] ?? styles.draft
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {label}
    </span>
  )
}

export function DashboardView() {
  const { activeBusiness, activeRole } = useLayoutStore()
  const { accounts, cheques } = useOperationsStore()

  const isAdmin = activeRole === "super_admin" || activeRole === "admin"

  const [summary, setSummary] = React.useState<DashboardSummary | null>(null)
  const [preset, setPreset] = React.useState<DateRangePreset>("monthly")
  const [customStart, setCustomStart] = React.useState("2024-10-01")
  const [customEnd, setCustomEnd] = React.useState("2024-11-22")
  const [chartData, setChartData] = React.useState<SalesChartPoint[]>([])
  const [chartLoading, setChartLoading] = React.useState(true)
  const [transactions, setTransactions] = React.useState<LatestTransaction[]>([])
  const [visibleSuperAdmin, setVisibleSuperAdmin] =
    React.useState<VisibleSuperAdminInfo | null>(null)

  // Live Cash + Bank & Pending Cheques from connected operations store
  const liveCashBalance = accounts
    .filter((a) => a.accountType === "cash")
    .reduce((s, a) => s + a.currentBalance, 0)
  const liveBankBalance = accounts
    .filter((a) => a.accountType === "bank")
    .reduce((s, a) => s + a.currentBalance, 0)
  const liveTotalCashBank = liveCashBalance + liveBankBalance
  const livePendingCheques = cheques.filter((c) => c.status === "pending")
  const livePendingChequesAmt = livePendingCheques.reduce((s, c) => s + c.amount, 0)

  // Load summary + latest transactions whenever org or role changes (re-verifies server-side masking!)
  React.useEffect(() => {
    let active = true
    Promise.all([
      getDashboardSummaryAction(activeBusiness.id, activeRole),
      getLatestTransactionsAction(activeBusiness.id, 10),
      getVisibleSuperAdminAction(activeBusiness.id),
    ]).then(([sum, txns, saInfo]) => {
      if (!active) return
      setSummary(sum)
      setTransactions(txns)
      setVisibleSuperAdmin(saInfo)
    })
    return () => {
      active = false
    }
  }, [activeBusiness.id, activeRole])

  // Load chart series whenever preset or custom dates change
  React.useEffect(() => {
    let active = true
    setChartLoading(true)
    getSalesOverviewSeriesAction(activeBusiness.id, preset, customStart, customEnd).then(
      (series) => {
        if (!active) return
        setChartData(series)
        setChartLoading(false)
      }
    )
    return () => {
      active = false
    }
  }, [activeBusiness.id, preset, customStart, customEnd])

  // Latest Transactions Columns: DATE | TXN NO | PARTY NAME | TYPE | AMOUNT | STATUS
  const txnColumns: ColumnDef<LatestTransaction>[] = [
    {
      accessorKey: "date",
      header: "DATE",
      cell: ({ row }) => (
        <span className="text-sm whitespace-nowrap">
          {new Date(row.original.date).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })}
        </span>
      ),
    },
    {
      accessorKey: "txnNo",
      header: "TXN NO",
      cell: ({ row }) => (
        <span className="font-mono text-sm font-medium">{row.original.txnNo}</span>
      ),
    },
    {
      accessorKey: "partyName",
      header: "PARTY NAME",
      cell: ({ row }) => <span className="font-medium text-sm">{row.original.partyName}</span>,
    },
    {
      accessorKey: "type",
      header: "TYPE",
      cell: ({ row }) => (
        <Badge variant="outline" className="text-xs font-normal">
          {row.original.type}
        </Badge>
      ),
    },
    {
      accessorKey: "amount",
      header: "AMOUNT",
      cell: ({ row }) => (
        <span className="font-semibold tabular-nums">{formatINR(row.original.amount)}</span>
      ),
    },
    {
      accessorKey: "status",
      header: "STATUS",
      cell: ({ row }) => <TxnStatusBadge status={row.original.status} />,
    },
  ]

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Business Dashboard</h1>
            <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-xs">
              Live
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            {activeBusiness.name} {activeBusiness.gstin ? `• GSTIN: ${activeBusiness.gstin}` : ""}
          </p>
          {visibleSuperAdmin && (
            <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs text-indigo-800">
              <span className="font-semibold">Super Admin:</span>
              <span>{visibleSuperAdmin.fullName}</span>
              <span className="text-indigo-600/80">({visibleSuperAdmin.email})</span>
              {visibleSuperAdmin.phone && (
                <span className="text-indigo-600/80">• {visibleSuperAdmin.phone}</span>
              )}
            </div>
          )}
        </div>

        {/* Quick Action Buttons */}
        <div className="flex flex-wrap gap-2">
          <Link href="/sales">
            <Button size="sm" className="gap-1.5">
              <Receipt className="h-4 w-4" /> Create Sales Invoice
            </Button>
          </Link>
          <Link href="/purchases">
            <Button size="sm" variant="outline" className="gap-1.5">
              <ShoppingCart className="h-4 w-4" /> Create Purchase
            </Button>
          </Link>
          <Link href="/items">
            <Button size="sm" variant="outline" className="gap-1.5">
              <PlusCircle className="h-4 w-4" /> Add Item
            </Button>
          </Link>
          <Link href="/pos">
            <Button size="sm" variant="secondary" className="gap-1.5">
              <Calculator className="h-4 w-4" /> POS
            </Button>
          </Link>
        </div>
      </div>

      {/* ===================== 4 QUICK STAT CARDS ===================== */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. To Collect (Receivables) */}
        <Link
          href="/parties"
          className="rounded-xl border bg-card p-5 shadow-sm hover:border-emerald-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              To Collect
            </span>
            <span className="h-8 w-8 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 flex items-center justify-center">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
          </div>
          <div className="text-2xl font-bold tabular-nums text-emerald-600 mt-2">
            {formatINR(summary?.toCollect ?? 0)}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Receivables across {summary?.receivableCount ?? 0} parties
          </p>
        </Link>

        {/* 2. To Pay (Payables) */}
        <Link
          href="/parties"
          className="rounded-xl border bg-card p-5 shadow-sm hover:border-amber-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              To Pay
            </span>
            <span className="h-8 w-8 rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 flex items-center justify-center">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <div className="text-2xl font-bold tabular-nums text-amber-600 mt-2">
            {formatINR(summary?.toPay ?? 0)}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Payables across {summary?.payableCount ?? 0} suppliers
          </p>
        </Link>

        {/* 3. Total Cash + Bank Balance */}
        <Link
          href="/cash-bank"
          className="rounded-xl border bg-card p-5 shadow-sm hover:border-blue-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Total Cash + Bank
            </span>
            <span className="h-8 w-8 rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 flex items-center justify-center">
              <Landmark className="h-4 w-4" />
            </span>
          </div>
          <div className="text-2xl font-bold tabular-nums text-blue-600 mt-2">
            {formatINR(liveTotalCashBank)}
          </div>
          <p className="text-xs text-muted-foreground mt-1 tabular-nums">
            Cash: {formatINR(liveCashBalance, { showDecimals: false })} • Bank:{" "}
            {formatINR(liveBankBalance, { showDecimals: false })}
          </p>
        </Link>

        {/* 4. Total Stock Value (RBAC Masked for Non-Admins) */}
        <Link
          href="/items"
          className="rounded-xl border bg-card p-5 shadow-sm hover:border-indigo-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Total Stock Value
            </span>
            <span className="h-8 w-8 rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 flex items-center justify-center">
              {isAdmin ? <Package className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </span>
          </div>
          <div className="text-2xl font-bold tabular-nums mt-2">
            {summary?.totalStockValue !== null && summary?.totalStockValue !== undefined ? (
              formatINR(summary.totalStockValue)
            ) : (
              <span className="text-muted-foreground tracking-widest">••••••</span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {isAdmin ? "Computed from real purchase price" : "Restricted — Admins only"}
          </p>
        </Link>
      </section>

      {/* ===================== CHART + SIDE WIDGETS ===================== */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sales Overview Chart (8 cols) */}
        <div className="lg:col-span-8">
          <SalesOverviewChart
            data={chartData}
            preset={preset}
            onPresetChange={setPreset}
            customStart={customStart}
            customEnd={customEnd}
            onCustomRangeChange={(s, e) => {
              setCustomStart(s)
              setCustomEnd(e)
            }}
            loading={chartLoading}
          />
        </div>

        {/* Right Widgets Column (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Invoices Made Counter */}
          <div className="rounded-xl border bg-card p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Invoices Made
              </span>
              <FileText className="h-4 w-4 text-primary" />
            </div>
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-bold tabular-nums">
                {summary?.invoicesMadeTotal ?? 0}
              </span>
              <Badge variant="secondary" className="text-xs text-emerald-700 bg-emerald-100">
                +{summary?.invoicesMadeMonth ?? 0} this month
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              GST-compliant sales invoices issued
            </p>
          </div>

          {/* Today's Checklist */}
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <CheckSquare className="h-4 w-4 text-primary" />
                Today&apos;s Checklist
              </h3>
              <Badge variant="outline" className="text-[11px]">
                {(summary?.checklist.overdueInvoicesCount ?? 0) +
                  (summary?.checklist.lowStockItemsCount ?? 0) +
                  livePendingCheques.length}{" "}
                pending
              </Badge>
            </div>

            <div className="space-y-2.5">
              {/* Overdue Invoices */}
              <Link
                href="/sales"
                className="flex items-center justify-between p-2.5 rounded-lg border border-red-200/70 bg-red-50/50 dark:bg-red-950/20 hover:bg-red-50 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-foreground">
                      {summary?.checklist.overdueInvoicesCount ?? 0} Overdue Invoices
                    </div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {formatINR(summary?.checklist.overdueInvoicesAmount ?? 0)} pending collection
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>

              {/* Low-Stock Items */}
              <Link
                href="/items"
                className="flex items-center justify-between p-2.5 rounded-lg border border-amber-200/70 bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <PackageX className="h-4 w-4 text-amber-600 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-foreground">
                      {summary?.checklist.lowStockItemsCount ?? 0} Low-Stock Items
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Below reorder alert threshold
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>

              {/* Pending Cheques */}
              <Link
                href="/cash-bank"
                className="flex items-center justify-between p-2.5 rounded-lg border border-blue-200/70 bg-blue-50/50 dark:bg-blue-950/20 hover:bg-blue-50 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <FileCheck className="h-4 w-4 text-blue-600 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-foreground">
                      {livePendingCheques.length} Pending Cheques
                    </div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {formatINR(livePendingChequesAmt)} awaiting clearing
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ===================== LATEST TRANSACTIONS TABLE ===================== */}
      <section className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Latest Transactions</h2>
            <p className="text-xs text-muted-foreground">
              Unified live feed across Sales, Purchases, POS &amp; Expenses
            </p>
          </div>
          <Link href="/sales">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              See All Transactions <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>

        <DataTable
          columns={txnColumns}
          data={transactions}
          searchPlaceholder="Search transaction no, party, type…"
          initialPageSize={10}
        />
      </section>
    </div>
  )
}
