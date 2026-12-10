"use client"

import * as React from "react"
import { useForm, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { ColumnDef } from "@tanstack/react-table"
import {
  Wallet,
  Plus,
  ReceiptIndianRupee,
  BadgePercent,
  Calendar,
  X,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  ArchiveRestore,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { DataTable } from "@/components/ui/data-table"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import { useOperationsStore } from "@/features/banking/hooks/use-operations-store"
import { RecycleBinModal } from "@/features/backups/components/recycle-bin-modal"
import { useRecycleBinStore } from "@/features/backups/hooks/use-recycle-bin-store"
import { EXPENSE_CATEGORIES, type ExpenseEntry } from "../types"
import { ExpenseFormSchema, type ExpenseFormValues } from "../schemas"
import { createExpenseAction, deleteExpenseAction } from "../actions"

const GST_RATES = [5, 12, 18, 28]

export function ExpensesDashboard() {
  const { activeBusiness, activeRole } = useLayoutStore()
  const isAdmin =
    activeRole === "main_super_admin" ||
    activeRole === "super_admin" ||
    activeRole === "admin"
  const { accounts, expenses, addExpense, softDeleteExpense } = useOperationsStore()
  const { buckets, ensureHydrated, archiveRecords } = useRecycleBinStore()

  const [categoryFilter, setCategoryFilter] = React.useState<string>("All")
  const [itcOnly, setItcOnly] = React.useState(false)
  const [showAddModal, setShowAddModal] = React.useState(false)
  const [showRecycleBin, setShowRecycleBin] = React.useState(false)
  const [banner, setBanner] = React.useState<{ type: "ok" | "err"; text: string } | null>(null)

  React.useEffect(() => {
    ensureHydrated(activeBusiness.id)
  }, [activeBusiness.id, ensureHydrated])

  const deletedExpensesCount = React.useMemo(
    () =>
      (buckets[activeBusiness.id]?.records ?? []).filter(
        (r) => r.entityTable === "expenses"
      ).length,
    [buckets, activeBusiness.id]
  )

  const handleDeleteExpense = async (entry: ExpenseEntry) => {
    if (!isAdmin) return
    const ok = window.confirm(
      `Soft-delete expense "${entry.expenseNo} (${entry.description})"? The paid amount (${formatINR(entry.totalAmount)}) will be refunded to the linked account and you can restore it anytime from the Recycle Bin.`
    )
    if (!ok) return
    const res = await deleteExpenseAction(
      activeBusiness.id,
      entry.id,
      "Deleted from Expenses",
      activeRole
    )
    if (!res.success) {
      setBanner({ type: "err", text: res.error ?? "Failed to delete expense." })
      return
    }
    softDeleteExpense(entry.id)
    archiveRecords(activeBusiness.id, [
      {
        id: entry.id,
        orgId: activeBusiness.id,
        entityTable: "expenses",
        entityLabel: `${entry.expenseNo} (${entry.description})`,
        amountOrStockSummary: `${formatINR(entry.totalAmount)} • ${entry.accountName ?? entry.paymentMode}`,
        deletedAt: new Date().toISOString(),
        deletedBy: activeRole === "super_admin" ? "Super Admin" : "Admin",
        deleteReason: "Deleted from Expenses",
        payload: entry,
      },
    ])
    setBanner({
      type: "ok",
      text: `Moved "${entry.expenseNo}" to Recycle Bin and refunded ${formatINR(entry.totalAmount)} to account.`,
    })
  }

  const filteredExpenses = React.useMemo(() => {
    return expenses.filter((e) => {
      const catOk = categoryFilter === "All" || e.category === categoryFilter
      const itcOk = !itcOnly || e.hasGstItc
      return catOk && itcOk
    })
  }, [expenses, categoryFilter, itcOnly])

  const totalExpenses = expenses.reduce((s, e) => s + e.totalAmount, 0)
  const totalGstItc = expenses.reduce((s, e) => s + (e.hasGstItc ? e.gstAmount : 0), 0)
  const cashExpenses = expenses
    .filter((e) => e.paymentMode === "Cash")
    .reduce((s, e) => s + e.totalAmount, 0)

  const columns: ColumnDef<ExpenseEntry>[] = [
    {
      accessorKey: "expenseDate",
      header: "Date",
      cell: ({ row }) => (
        <div className="text-sm whitespace-nowrap">
          <div>{new Date(row.original.expenseDate).toLocaleDateString("en-IN")}</div>
          <div className="text-[11px] font-mono text-muted-foreground">{row.original.expenseNo}</div>
        </div>
      ),
    },
    {
      accessorKey: "category",
      header: "Category",
      cell: ({ row }) => (
        <Badge variant="secondary" className="text-xs font-medium">
          {row.original.category}
        </Badge>
      ),
    },
    {
      accessorKey: "description",
      header: "Description & Vendor",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-sm">{row.original.description}</div>
          {row.original.vendorName && (
            <div className="text-xs text-muted-foreground">
              {row.original.vendorName}
              {row.original.vendorGstin && (
                <span className="font-mono ml-1.5">• {row.original.vendorGstin}</span>
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      accessorKey: "hasGstItc",
      header: "GST ITC",
      cell: ({ row }) =>
        row.original.hasGstItc ? (
          <div className="space-y-0.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> ITC ({row.original.gstRate}%)
            </span>
            <div className="text-xs font-medium text-emerald-700 tabular-nums">
              {formatINR(row.original.gstAmount)}
            </div>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Non-GST</span>
        ),
    },
    {
      accessorKey: "paymentMode",
      header: "Payment Mode",
      cell: ({ row }) => (
        <div>
          <div className="text-sm font-medium">{row.original.paymentMode.replace("_", " ")}</div>
          {row.original.accountName && (
            <div className="text-xs text-muted-foreground">{row.original.accountName}</div>
          )}
        </div>
      ),
    },
    {
      accessorKey: "totalAmount",
      header: "Total",
      cell: ({ row }) => (
        <div className="text-right">
          <div className="font-bold tabular-nums">{formatINR(row.original.totalAmount)}</div>
          {row.original.hasGstItc && (
            <div className="text-[11px] text-muted-foreground tabular-nums">
              Base: {formatINR(row.original.baseAmount)}
            </div>
          )}
        </div>
      ),
    },
    ...(isAdmin
      ? ([
          {
            id: "actions",
            header: "Actions",
            cell: ({ row }) => (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                onClick={() => handleDeleteExpense(row.original)}
                title="Move Expense to Recycle Bin"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            ),
          },
        ] as ColumnDef<ExpenseEntry>[])
      : []),
  ]

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Wallet className="h-6 w-6 text-primary" />
            Expenses
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Track Rent, Electricity, Packaging & Salaries with GST Input Tax Credit (ITC)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowRecycleBin(true)}
              className="gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <ArchiveRestore className="h-4 w-4 text-emerald-600" />
              Recycle Bin{deletedExpensesCount > 0 ? ` (${deletedExpensesCount})` : ""}
            </Button>
          )}
          <Button size="sm" onClick={() => setShowAddModal(true)} className="gap-1.5">
            <Plus className="h-4 w-4" /> Record Expense
          </Button>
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

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Total Expenses</span>
            <ReceiptIndianRupee className="h-4 w-4 text-orange-600" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-orange-600">
            {formatINR(totalExpenses)}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>GST ITC Claimable</span>
            <BadgePercent className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-emerald-600">
            {formatINR(totalGstItc)}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Paid via Cash</span>
            <Wallet className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-bold tabular-nums">{formatINR(cashExpenses)}</div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Expense Entries</span>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </div>
          <div className="text-2xl font-bold tabular-nums">{expenses.length}</div>
        </div>
      </div>

      {/* Category Filter Pills + ITC Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {["All", "Rent", "Electricity", "Packaging", "Salaries", "Logistics & Freight", "Other"].map(
            (cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  categoryFilter === cat
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            )
          )}
        </div>

        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
          <Switch checked={itcOnly} onCheckedChange={setItcOnly} />
          <span>GST ITC Eligible Only</span>
        </label>
      </div>

      {/* Data Table */}
      <DataTable
        columns={columns}
        data={filteredExpenses}
        searchPlaceholder="Search expenses, vendors, receipt refs…"
      />

      {/* ===================== RECORD EXPENSE MODAL ===================== */}
      {showAddModal && (
        <RecordExpenseModal
          orgId={activeBusiness.id}
          accounts={accounts}
          onClose={() => setShowAddModal(false)}
          onSave={async (values) => {
            const gstAmount = values.hasGstItc
              ? Math.round(values.baseAmount * values.gstRate) / 100
              : 0
            const totalAmount = Math.round((values.baseAmount + gstAmount) * 100) / 100

            await createExpenseAction({
              orgId: activeBusiness.id,
              ...values,
            })

            addExpense({
              orgId: activeBusiness.id,
              category: values.category,
              description: values.description,
              vendorName: values.vendorName || null,
              vendorGstin: values.vendorGstin?.toUpperCase() || null,
              baseAmount: values.baseAmount,
              hasGstItc: values.hasGstItc,
              gstRate: values.hasGstItc ? values.gstRate : 0,
              gstAmount,
              totalAmount,
              paymentMode: values.paymentMode,
              accountId: values.accountId,
              expenseDate: values.expenseDate,
              receiptRef: values.receiptRef || null,
              notes: values.notes || null,
            })
            setShowAddModal(false)
          }}
        />
      )}

      <RecycleBinModal
        isOpen={showRecycleBin}
        onClose={() => setShowRecycleBin(false)}
        orgId={activeBusiness.id}
        callerRole={activeRole}
        defaultTableFilter="expenses"
      />
    </div>
  )
}

function RecordExpenseModal({
  orgId,
  accounts,
  onClose,
  onSave,
}: {
  orgId: string
  accounts: { id: string; accountName: string; currentBalance: number }[]
  onClose: () => void
  onSave: (values: ExpenseFormValues) => Promise<void>
}) {
  const form = useForm<ExpenseFormValues>({
    resolver: zodResolver(ExpenseFormSchema) as unknown as Resolver<ExpenseFormValues>,
    defaultValues: {
      category: "Rent",
      description: "",
      vendorName: "",
      vendorGstin: "",
      baseAmount: 0,
      hasGstItc: false,
      gstRate: 18,
      paymentMode: "Cash",
      accountId: accounts[0]?.id ?? "",
      expenseDate: new Date().toISOString().split("T")[0],
      receiptRef: "",
      notes: "",
    },
  })

  const hasGstItc = form.watch("hasGstItc")
  const baseAmount = form.watch("baseAmount") || 0
  const gstRate = form.watch("gstRate") || 0
  const gstAmount = hasGstItc ? Math.round(baseAmount * gstRate) / 100 : 0
  const totalAmount = Math.round((baseAmount + gstAmount) * 100) / 100

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-lg p-6 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Wallet className="h-5 w-5 text-primary" />
            Record Business Expense
          </h2>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={form.handleSubmit(onSave)} className="space-y-3.5" data-org={orgId}>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Category *</label>
              <select
                {...form.register("category")}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Expense Date *</label>
              <Input type="date" {...form.register("expenseDate")} />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium">Description *</label>
            <Input placeholder="e.g. Monthly shop electricity bill" {...form.register("description")} />
            {form.formState.errors.description && (
              <p className="text-xs text-destructive">{form.formState.errors.description.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Vendor / Payee</label>
              <Input placeholder="e.g. Adani Electricity" {...form.register("vendorName")} />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Vendor GSTIN</label>
              <Input placeholder="27AABCU9603R1ZX" className="uppercase font-mono text-xs" {...form.register("vendorGstin")} />
              {form.formState.errors.vendorGstin && (
                <p className="text-xs text-destructive">{form.formState.errors.vendorGstin.message}</p>
              )}
            </div>
          </div>

          {/* Amount + GST ITC Toggle */}
          <div className="rounded-lg border bg-muted/30 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">GST Input Tax Credit (ITC)</div>
                <div className="text-xs text-muted-foreground">
                  Enable to claim GST input credit on this expense
                </div>
              </div>
              <Controller
                control={form.control}
                name="hasGstItc"
                render={({ field }) => (
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                )}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Base Amount (₹) *</label>
                <Input
                  type="number"
                  min={0}
                  step={0.01}
                  {...form.register("baseAmount", { valueAsNumber: true })}
                  className="bg-background"
                />
              </div>
              {hasGstItc && (
                <div className="space-y-1">
                  <label className="text-xs font-medium">GST Rate (%)</label>
                  <Controller
                    control={form.control}
                    name="gstRate"
                    render={({ field }) => (
                      <select
                        value={field.value}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                        className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                      >
                        {GST_RATES.map((r) => (
                          <option key={r} value={r}>{r}% GST</option>
                        ))}
                      </select>
                    )}
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-xs pt-2 border-t">
              <span className="text-muted-foreground">
                {hasGstItc ? `ITC Claimable: ${formatINR(gstAmount)}` : "Non-GST Expense"}
              </span>
              <span className="text-sm font-bold text-primary tabular-nums">
                Total Outflow: {formatINR(totalAmount)}
              </span>
            </div>
          </div>

          {/* Payment Mode & Linked Account */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Payment Mode *</label>
              <select
                {...form.register("paymentMode")}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank_Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Paid From Account *</label>
              <select
                {...form.register("accountId")}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                {accounts.length === 0 && (
                  <option value="">No accounts yet — add one in Cash &amp; Bank</option>
                )}
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountName} ({formatINR(a.currentBalance)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit">Save Expense</Button>
          </div>
        </form>
      </div>
    </div>
  )
}
