"use client"

import * as React from "react"
import { useForm, Controller, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { ColumnDef } from "@tanstack/react-table"
import {
  Landmark,
  Banknote,
  ArrowLeftRight,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  FileCheck,
  ArrowDownLeft,
  ArrowUpRight,
  Trash2,
  ArchiveRestore,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/toast"
import { DataTable } from "@/components/ui/data-table"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import { useOperationsStore } from "../hooks/use-operations-store"
import { RecycleBinModal } from "@/features/backups/components/recycle-bin-modal"
import { useRecycleBinStore } from "@/features/backups/hooks/use-recycle-bin-store"
import {
  BankAccountFormSchema,
  ContraTransferSchema,
  ChequeFormSchema,
  type BankAccountFormValues,
  type ContraTransferFormValues,
  type ChequeFormValues,
} from "../schemas"
import {
  createBankAccountAction,
  createChequeAction,
  createContraTransferAction,
  updateChequeStatusAction,
  deleteChequeAction,
} from "../actions"
import type { BankTransaction, ChequeEntry, ChequeStatus } from "../types"

export function BankingDashboard() {
  const { activeBusiness, activeRole } = useLayoutStore()
  const isAdmin =
    activeRole === "main_super_admin" ||
    activeRole === "super_admin" ||
    activeRole === "admin"
  const {
    accounts,
    transactions,
    cheques,
    addAccount,
    recordContraTransfer,
    addCheque,
    updateChequeStatus,
    softDeleteCheque,
  } = useOperationsStore()
  const { buckets, ensureHydrated, archiveRecords } = useRecycleBinStore()

  const [activeTab, setActiveTab] = React.useState<"ledger" | "cheques">("ledger")
  const [selectedAccountId, setSelectedAccountId] = React.useState<string>("all")
  const [showAddAccount, setShowAddAccount] = React.useState(false)
  const [showContraModal, setShowContraModal] = React.useState(false)
  const [showChequeModal, setShowChequeModal] = React.useState(false)
  const [showRecycleBin, setShowRecycleBin] = React.useState(false)

  React.useEffect(() => {
    ensureHydrated(activeBusiness.id)
  }, [activeBusiness.id, ensureHydrated])

  const deletedChequesCount = React.useMemo(
    () =>
      (buckets[activeBusiness.id]?.records ?? []).filter(
        (r) => r.entityTable === "cheques"
      ).length,
    [buckets, activeBusiness.id]
  )

  const handleDeleteCheque = async (chq: ChequeEntry) => {
    if (!isAdmin) return
    const ok = window.confirm(
      `Move Cheque #${chq.chequeNo} (${chq.partyName}) to Recycle Bin? You can restore it anytime.`
    )
    if (!ok) return
    const res = await deleteChequeAction(
      activeBusiness.id,
      chq.id,
      "Deleted from Cheques",
      activeRole
    )
    if (!res.success) return
    softDeleteCheque(chq.id)
    archiveRecords(activeBusiness.id, [
      {
        id: chq.id,
        orgId: activeBusiness.id,
        entityTable: "cheques",
        entityLabel: `Cheque #${chq.chequeNo} (${chq.partyName})`,
        amountOrStockSummary: `${formatINR(chq.amount)} • ${chq.direction === "received" ? "Received" : "Issued"}`,
        deletedAt: new Date().toISOString(),
        deletedBy: activeRole === "super_admin" ? "Super Admin" : "Admin",
        deleteReason: "Deleted from Cheques",
        payload: chq,
      },
    ])
  }

  // Summary metrics
  const cashInHand = accounts
    .filter((a) => a.accountType === "cash")
    .reduce((s, a) => s + a.currentBalance, 0)
  const totalBankBalance = accounts
    .filter((a) => a.accountType === "bank")
    .reduce((s, a) => s + a.currentBalance, 0)
  const pendingChequesIn = cheques
    .filter((c) => c.status === "pending" && c.direction === "received")
    .reduce((s, c) => s + c.amount, 0)
  const pendingChequesOut = cheques
    .filter((c) => c.status === "pending" && c.direction === "issued")
    .reduce((s, c) => s + c.amount, 0)

  const filteredTransactions = React.useMemo(() => {
    if (selectedAccountId === "all") return transactions
    return transactions.filter((t) => t.accountId === selectedAccountId)
  }, [transactions, selectedAccountId])

  const handleChequeAction = async (chequeId: string, nextStatus: ChequeStatus) => {
    await updateChequeStatusAction(chequeId, nextStatus)
    updateChequeStatus(chequeId, nextStatus)
  }

  // Ledger Columns
  const ledgerColumns: ColumnDef<BankTransaction>[] = [
    {
      accessorKey: "txnDate",
      header: "Date",
      cell: ({ row }) => (
        <span className="text-sm whitespace-nowrap">
          {new Date(row.original.txnDate).toLocaleDateString("en-IN")}
        </span>
      ),
    },
    {
      accessorKey: "accountName",
      header: "Account",
      cell: ({ row }) => (
        <div className="font-medium text-sm">{row.original.accountName}</div>
      ),
    },
    {
      accessorKey: "description",
      header: "Particulars",
      cell: ({ row }) => (
        <div>
          <div className="text-sm">{row.original.description ?? "—"}</div>
          {row.original.referenceNo && (
            <div className="text-xs font-mono text-muted-foreground">
              Ref: {row.original.referenceNo}
            </div>
          )}
        </div>
      ),
    },
    {
      accessorKey: "txnType",
      header: "Type",
      cell: ({ row }) => (
        <Badge variant="outline" className="text-xs capitalize">
          {row.original.txnType.replace("_", " ")}
        </Badge>
      ),
    },
    {
      accessorKey: "amount",
      header: "Amount",
      cell: ({ row }) => {
        const isIn = row.original.direction === "in"
        return (
          <div
            className={`font-semibold tabular-nums flex items-center gap-1 ${
              isIn ? "text-emerald-600" : "text-destructive"
            }`}
          >
            {isIn ? (
              <ArrowDownLeft className="h-3.5 w-3.5" />
            ) : (
              <ArrowUpRight className="h-3.5 w-3.5" />
            )}
            {isIn ? "+" : "-"} {formatINR(row.original.amount)}
          </div>
        )
      },
    },
    {
      accessorKey: "runningBalance",
      header: "Balance",
      cell: ({ row }) => (
        <span className="text-sm font-medium tabular-nums">
          {formatINR(row.original.runningBalance)}
        </span>
      ),
    },
  ]

  // Cheque Columns
  const chequeColumns: ColumnDef<ChequeEntry>[] = [
    {
      accessorKey: "chequeNo",
      header: "Cheque No",
      cell: ({ row }) => (
        <div>
          <div className="font-mono font-semibold text-sm">#{row.original.chequeNo}</div>
          <div className="text-xs text-muted-foreground">
            {new Date(row.original.chequeDate).toLocaleDateString("en-IN")}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "partyName",
      header: "Party",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-sm">{row.original.partyName}</div>
          {row.original.drawerBank && (
            <div className="text-xs text-muted-foreground">{row.original.drawerBank}</div>
          )}
        </div>
      ),
    },
    {
      accessorKey: "direction",
      header: "Direction",
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={
            row.original.direction === "received"
              ? "text-emerald-700 border-emerald-300 bg-emerald-50"
              : "text-orange-700 border-orange-300 bg-orange-50"
          }
        >
          {row.original.direction === "received" ? "Received (In)" : "Issued (Out)"}
        </Badge>
      ),
    },
    {
      accessorKey: "bankAccountName",
      header: "Bank Account",
      cell: ({ row }) => <span className="text-sm">{row.original.bankAccountName}</span>,
    },
    {
      accessorKey: "amount",
      header: "Amount",
      cell: ({ row }) => (
        <span className="font-semibold tabular-nums">{formatINR(row.original.amount)}</span>
      ),
    },
    {
      accessorKey: "status",
      header: "Clearing Status",
      cell: ({ row }) => {
        const st = row.original.status
        if (st === "cleared") {
          return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> Cleared
            </span>
          )
        }
        if (st === "bounced") {
          return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
              <XCircle className="h-3 w-3" /> Bounced
            </span>
          )
        }
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
            <Clock className="h-3 w-3" /> Pending
          </span>
        )
      },
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {row.original.status === "pending" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                onClick={() => handleChequeAction(row.original.id, "cleared")}
              >
                Clear
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs text-destructive border-destructive/30 hover:bg-destructive/10"
                onClick={() => handleChequeAction(row.original.id, "bounced")}
              >
                Bounce
              </Button>
            </>
          ) : (
            <span className="text-xs text-muted-foreground mr-1">
              {row.original.clearingDate
                ? new Date(row.original.clearingDate).toLocaleDateString("en-IN")
                : "—"}
            </span>
          )}
          {isAdmin && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
              onClick={() => handleDeleteCheque(row.original)}
              title="Move Cheque to Recycle Bin"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Landmark className="h-6 w-6 text-primary" />
            Cash & Bank
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Cash-in-Hand · Multiple Bank Accounts · Cheque Clearing · Contra Transfers
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowRecycleBin(true)}
              className="gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <ArchiveRestore className="h-4 w-4 text-emerald-600" />
              Recycle Bin{deletedChequesCount > 0 ? ` (${deletedChequesCount})` : ""}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setShowChequeModal(true)} className="gap-1.5">
            <FileCheck className="h-4 w-4" /> Record Cheque
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowContraModal(true)} className="gap-1.5">
            <ArrowLeftRight className="h-4 w-4" /> Contra Transfer
          </Button>
          <Button size="sm" onClick={() => setShowAddAccount(true)} className="gap-1.5">
            <Plus className="h-4 w-4" /> Add Bank Account
          </Button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Cash-in-Hand</span>
            <Banknote className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-emerald-600">
            {formatINR(cashInHand)}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Total Bank Balance</span>
            <Landmark className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-blue-600">
            {formatINR(totalBankBalance)}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Total Liquidity</span>
            <CheckCircle2 className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-bold tabular-nums">
            {formatINR(cashInHand + totalBankBalance)}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Pending Cheques</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-sm font-semibold tabular-nums text-emerald-600">
            In: {formatINR(pendingChequesIn)}
          </div>
          <div className="text-sm font-semibold tabular-nums text-orange-600">
            Out: {formatINR(pendingChequesOut)}
          </div>
        </div>
      </div>

      {/* Account Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {accounts.map((acc) => (
          <button
            key={acc.id}
            onClick={() =>
              setSelectedAccountId((prev) => (prev === acc.id ? "all" : acc.id))
            }
            className={`text-left rounded-xl border p-4 transition-all ${
              selectedAccountId === acc.id
                ? "border-primary ring-2 ring-primary/20 bg-primary/5"
                : "bg-card hover:border-primary/50"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <Badge variant={acc.accountType === "cash" ? "secondary" : "outline"} className="text-[10px] uppercase">
                {acc.accountType === "cash" ? "Cash Drawer" : acc.bankName ?? "Bank"}
              </Badge>
              {acc.isDefault && (
                <span className="text-[10px] text-primary font-semibold">Default</span>
              )}
            </div>
            <div className="font-semibold text-sm">{acc.accountName}</div>
            {acc.accountNumber && (
              <div className="text-xs font-mono text-muted-foreground mt-0.5">
                A/C ••••{acc.accountNumber.slice(-4)} {acc.ifscCode ? `• ${acc.ifscCode}` : ""}
              </div>
            )}
            {acc.upiId && (
              <div className="text-xs text-muted-foreground truncate">UPI: {acc.upiId}</div>
            )}
            <div className="text-xl font-bold tabular-nums mt-3">
              {formatINR(acc.currentBalance)}
            </div>
          </button>
        ))}
      </div>

      {/* Tabs: Ledger vs Cheque Clearing */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex gap-1 p-1 rounded-lg bg-muted">
            <button
              onClick={() => setActiveTab("ledger")}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === "ledger"
                  ? "bg-background shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Cash & Bank Ledger ({filteredTransactions.length})
            </button>
            <button
              onClick={() => setActiveTab("cheques")}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === "cheques"
                  ? "bg-background shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Cheques ({cheques.length})
            </button>
          </div>

          {activeTab === "ledger" && selectedAccountId !== "all" && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs gap-1"
              onClick={() => setSelectedAccountId("all")}
            >
              <X className="h-3 w-3" /> Show All Accounts
            </Button>
          )}
        </div>

        {activeTab === "ledger" ? (
          <DataTable
            columns={ledgerColumns}
            data={filteredTransactions}
            searchPlaceholder="Search transactions, references, accounts…"
          />
        ) : (
          <DataTable
            columns={chequeColumns}
            data={cheques}
            searchPlaceholder="Search cheque number, party, bank…"
          />
        )}
      </div>

      <RecycleBinModal
        isOpen={showRecycleBin}
        onClose={() => setShowRecycleBin(false)}
        orgId={activeBusiness.id}
        callerRole={activeRole}
        defaultTableFilter="cheques"
      />

      {/* ===================== CONTRA TRANSFER MODAL ===================== */}
      {showContraModal && (
        <ContraTransferModal
          orgId={activeBusiness.id}
          accounts={accounts}
          onClose={() => setShowContraModal(false)}
          onTransfer={async (values) => {
            const res = await createContraTransferAction({ orgId: activeBusiness.id, ...values })
            if (!res.success) {
              const msg = res.error ?? "Contra transfer failed."
              toast.add({ title: msg, type: "error" })
              throw new Error(msg)
            }
            recordContraTransfer(values)
            setShowContraModal(false)
            toast.add({ title: "Contra transfer recorded.", type: "success" })
          }}
        />
      )}

      {/* ===================== ADD BANK ACCOUNT MODAL ===================== */}
      {showAddAccount && (
        <AddAccountModal
          orgId={activeBusiness.id}
          onClose={() => setShowAddAccount(false)}
          onAdd={async (values) => {
            const res = await createBankAccountAction({
              orgId: activeBusiness.id,
              callerRole: activeRole,
              accountName: values.accountName,
              accountType: values.accountType,
              bankName: values.bankName || undefined,
              accountNumber: values.accountNumber || undefined,
              ifscCode: values.ifscCode || undefined,
              openingBalance: values.openingBalance,
            })
            if (!res.success) {
              toast.add({ title: res.error ?? "Failed to save account.", type: "error" })
              return
            }
            addAccount({
              orgId: activeBusiness.id,
              accountName: values.accountName,
              accountType: values.accountType,
              bankName: values.bankName || null,
              accountNumber: values.accountNumber || null,
              ifscCode: values.ifscCode || null,
              upiId: values.upiId || null,
              openingBalance: values.openingBalance,
              currentBalance: values.openingBalance,
              isDefault: values.isDefault,
              isActive: true,
            })
            setShowAddAccount(false)
            toast.add({ title: `Saved "${values.accountName}" to Cash & Bank.`, type: "success" })
          }}
        />
      )}

      {/* ===================== RECORD CHEQUE MODAL ===================== */}
      {showChequeModal && (
        <AddChequeModal
          orgId={activeBusiness.id}
          accounts={accounts.filter((a) => a.accountType === "bank")}
          onClose={() => setShowChequeModal(false)}
          onAdd={async (values) => {
            const bankAcc = accounts.find((a) => a.id === values.bankAccountId)
            const res = await createChequeAction({
              orgId: activeBusiness.id,
              callerRole: activeRole,
              chequeNo: values.chequeNo,
              direction: values.direction,
              partyName: values.partyName,
              bankAccountId: values.bankAccountId,
              bankName: values.drawerBank || bankAcc?.bankName || bankAcc?.accountName || "Bank",
              amount: values.amount,
              chequeDate: values.chequeDate,
            })
            if (!res.success) {
              const msg = res.error ?? "Failed to save cheque."
              toast.add({ title: msg, type: "error" })
              throw new Error(msg)
            }
            addCheque({
              orgId: activeBusiness.id,
              chequeNo: values.chequeNo,
              direction: values.direction,
              partyName: values.partyName,
              bankAccountId: values.bankAccountId,
              drawerBank: values.drawerBank || null,
              amount: values.amount,
              chequeDate: values.chequeDate,
              notes: values.notes || null,
            })
            setShowChequeModal(false)
            toast.add({ title: `Cheque #${values.chequeNo} recorded.`, type: "success" })
          }}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sub-Modals
// ---------------------------------------------------------------------------

function ContraTransferModal({
  orgId,
  accounts,
  onClose,
  onTransfer,
}: {
  orgId: string
  accounts: { id: string; accountName: string; currentBalance: number }[]
  onClose: () => void
  onTransfer: (values: ContraTransferFormValues) => Promise<void>
}) {
  const form = useForm<ContraTransferFormValues>({
    resolver: zodResolver(ContraTransferSchema) as unknown as Resolver<ContraTransferFormValues>,
    defaultValues: {
      fromAccountId: accounts[0]?.id ?? "",
      toAccountId: accounts[1]?.id ?? "",
      amount: 0,
      txnDate: new Date().toISOString().split("T")[0],
      referenceNo: "",
      notes: "",
    },
  })

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <ArrowLeftRight className="h-5 w-5 text-primary" />
            Contra Transfer (Cash ↔ Bank)
          </h2>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form
          onSubmit={form.handleSubmit(
            async (vals) => {
              try {
                await onTransfer(vals)
              } catch (err) {
                alert(err instanceof Error ? err.message : "Contra transfer failed.")
              }
            },
            (errs) => {
              const first = Object.values(errs)[0]?.message
              alert(typeof first === "string" ? first : "Please check all required transfer fields.")
            }
          )}
          className="space-y-3"
          data-org={orgId}
        >
          <div className="space-y-1">
            <label className="text-sm font-medium">From Account *</label>
            <Controller
              control={form.control}
              name="fromAccountId"
              render={({ field }) => (
                <select {...field} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({formatINR(a.currentBalance)})
                    </option>
                  ))}
                </select>
              )}
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">To Account *</label>
            <Controller
              control={form.control}
              name="toAccountId"
              render={({ field }) => (
                <select {...field} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({formatINR(a.currentBalance)})
                    </option>
                  ))}
                </select>
              )}
            />
            {form.formState.errors.toAccountId && (
              <p className="text-xs text-destructive">{form.formState.errors.toAccountId.message}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Amount (₹) *</label>
              <Input type="number" min={1} step={0.01} {...form.register("amount", { valueAsNumber: true })} />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Date *</label>
              <Input type="date" {...form.register("txnDate")} />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Notes / Deposit Slip Ref</label>
            <Input placeholder="e.g. Daily cash deposit to HDFC" {...form.register("notes")} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit">Execute Transfer</Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function AddAccountModal({
  orgId,
  onClose,
  onAdd,
}: {
  orgId: string
  onClose: () => void
  onAdd: (values: BankAccountFormValues) => void
}) {
  const form = useForm<BankAccountFormValues>({
    resolver: zodResolver(BankAccountFormSchema) as unknown as Resolver<BankAccountFormValues>,
    defaultValues: {
      accountName: "",
      accountType: "bank",
      bankName: "",
      accountNumber: "",
      ifscCode: "",
      upiId: "",
      openingBalance: 0,
      isDefault: false,
    },
  })

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-lg font-semibold">Add Cash / Bank Account</h2>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form
          onSubmit={form.handleSubmit(
            async (vals) => {
              try {
                await onAdd(vals)
              } catch (err) {
                alert(err instanceof Error ? err.message : "Failed to save cheque.")
              }
            },
            (errs) => {
              const first = Object.values(errs)[0]?.message
              alert(typeof first === "string" ? first : "Please check all required cheque fields.")
            }
          )}
          className="space-y-3"
          data-org={orgId}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Account Name *</label>
              <Input placeholder="e.g. SBI Current A/C" {...form.register("accountName")} />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Type</label>
              <select {...form.register("accountType")} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                <option value="bank">Bank Account</option>
                <option value="cash">Cash Drawer</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Bank Name</label>
              <Input placeholder="State Bank of India" {...form.register("bankName")} />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">IFSC Code</label>
              <Input placeholder="SBIN0000300" {...form.register("ifscCode")} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Account Number</label>
              <Input placeholder="30918273645" {...form.register("accountNumber")} />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Opening Balance (₹)</label>
              <Input type="number" step={0.01} {...form.register("openingBalance", { valueAsNumber: true })} />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">UPI ID (Optional)</label>
            <Input placeholder="business@sbi" {...form.register("upiId")} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit">Save Account</Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function AddChequeModal({
  orgId,
  accounts,
  onClose,
  onAdd,
}: {
  orgId: string
  accounts: { id: string; accountName: string }[]
  onClose: () => void
  onAdd: (values: ChequeFormValues) => void
}) {
  const form = useForm<ChequeFormValues>({
    resolver: zodResolver(ChequeFormSchema) as unknown as Resolver<ChequeFormValues>,
    defaultValues: {
      chequeNo: "",
      direction: "received",
      partyName: "",
      bankAccountId: accounts[0]?.id ?? "",
      drawerBank: "",
      amount: 0,
      chequeDate: new Date().toISOString().split("T")[0],
      notes: "",
    },
  })

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-lg font-semibold">Record Cheque</h2>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form
          onSubmit={form.handleSubmit(
            async (vals) => {
              try {
                await onAdd(vals)
              } catch (err) {
                alert(err instanceof Error ? err.message : "Failed to save cheque.")
              }
            },
            (errs) => {
              const first = Object.values(errs)[0]?.message
              alert(typeof first === "string" ? first : "Please check all required cheque fields.")
            }
          )}
          className="space-y-3"
          data-org={orgId}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Cheque No *</label>
              <Input placeholder="e.g. 549201" {...form.register("chequeNo")} />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Direction</label>
              <select {...form.register("direction")} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                <option value="received">Received (In)</option>
                <option value="issued">Issued (Out)</option>
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Party Name *</label>
            <Input placeholder="Customer or Supplier name" {...form.register("partyName")} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Bank Account *</label>
              <select {...form.register("bankAccountId")} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.accountName}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Drawer Bank</label>
              <Input placeholder="e.g. Axis Bank" {...form.register("drawerBank")} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Amount (₹) *</label>
              <Input type="number" min={1} step={0.01} {...form.register("amount", { valueAsNumber: true })} />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Cheque Date *</label>
              <Input type="date" {...form.register("chequeDate")} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit">Save Cheque</Button>
          </div>
        </form>
      </div>
    </div>
  )
}
