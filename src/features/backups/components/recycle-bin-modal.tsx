"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import {
  ArchiveRestore,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/ui/data-table"
import type { UserRole } from "@/components/layout/layout-store"
import type { ExpenseEntry } from "@/features/expenses/types"
import type { ChequeEntry } from "@/features/banking/types"
import { useOperationsStore } from "@/features/banking/hooks/use-operations-store"
import type { SoftDeletableTable, SoftDeletedRecord } from "../types"
import {
  getRecycleBinRecordsAction,
  restoreSoftDeletedRecordAction,
} from "../actions"
import { useRecycleBinStore } from "../hooks/use-recycle-bin-store"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const TABLE_LABELS: Record<SoftDeletableTable, string> = {
  items: "Item",
  categories: "Category",
  parties: "Party",
  invoices: "Sales Invoice",
  purchase_bills: "Purchase Bill",
  expenses: "Expense",
  automated_bills: "Automated Bill",
  cheques: "Cheque",
  staff_invitations: "Staff Member",
}

interface RecycleBinModalProps {
  isOpen: boolean
  onClose: () => void
  orgId: string
  callerRole: UserRole
  defaultTableFilter?: SoftDeletableTable | "all"
  onRestored?: (record: SoftDeletedRecord) => void
}

export function RecycleBinModal({
  isOpen,
  onClose,
  orgId,
  callerRole,
  defaultTableFilter = "all",
  onRestored,
}: RecycleBinModalProps) {
  const isAdmin =
    callerRole === "main_super_admin" ||
    callerRole === "super_admin" ||
    callerRole === "admin"
  const isRealOrg = UUID_REGEX.test(orgId)

  const {
    buckets,
    ensureHydrated,
    syncLiveRecords,
    restoreRecordLocal,
  } = useRecycleBinStore()
  const { restoreExpense, restoreCheque } = useOperationsStore()

  const [tableFilter, setTableFilter] = React.useState<SoftDeletableTable | "all">(
    defaultTableFilter
  )
  const [restoringId, setRestoringId] = React.useState<string | null>(null)
  const [loadingLive, setLoadingLive] = React.useState(false)
  const [banner, setBanner] = React.useState<{ type: "ok" | "err"; text: string } | null>(null)

  React.useEffect(() => {
    setTableFilter(defaultTableFilter)
  }, [defaultTableFilter, isOpen])

  React.useEffect(() => {
    if (!isOpen || !orgId) return
    ensureHydrated(orgId, isRealOrg)
    if (!isRealOrg || !isAdmin) return

    let active = true
    setLoadingLive(true)
    getRecycleBinRecordsAction({ orgId, callerRole }).then((res) => {
      if (!active) return
      setLoadingLive(false)
      if (res.success && res.isLiveDb) {
        syncLiveRecords(orgId, res.records)
      }
    })
    return () => {
      active = false
    }
  }, [isOpen, orgId, isRealOrg, isAdmin, callerRole, ensureHydrated, syncLiveRecords])

  if (!isOpen) return null

  const allRecords = (buckets[orgId]?.records ?? []).filter(
    (r) => callerRole === "super_admin" || r.entityTable !== "staff_invitations" || !r.amountOrStockSummary.includes("super admin")
  )
  const filteredRecords =
    tableFilter === "all"
      ? allRecords
      : allRecords.filter((r) => r.entityTable === tableFilter)

  const actorLabel = callerRole === "super_admin" ? "Super Admin" : "Admin"

  const handleRestore = async (rec: SoftDeletedRecord) => {
    if (!isAdmin) {
      setBanner({ type: "err", text: "Only Admin or Super Admin can restore deleted records." })
      return
    }
    setRestoringId(rec.id)
    const res = await restoreSoftDeletedRecordAction({
      orgId,
      callerRole,
      table: rec.entityTable,
      recordId: rec.id,
    })
    setRestoringId(null)

    if (!res.success) {
      setBanner({ type: "err", text: res.error ?? "Failed to restore record." })
      return
    }

    const restored = restoreRecordLocal(orgId, rec.id, actorLabel) ?? rec

    if (restored.entityTable === "expenses" && restored.payload) {
      restoreExpense(restored.payload as ExpenseEntry)
    } else if (restored.entityTable === "cheques" && restored.payload) {
      restoreCheque(restored.payload as ChequeEntry)
    }

    onRestored?.(restored)
    setBanner({
      type: "ok",
      text: `Restored "${rec.entityLabel}" back to active ${TABLE_LABELS[rec.entityTable]}s.`,
    })
  }

  const columns: ColumnDef<SoftDeletedRecord>[] = [
    {
      accessorKey: "entityTable",
      header: "Type",
      cell: ({ row }) => (
        <Badge variant="outline" className="text-[11px] whitespace-nowrap">
          {TABLE_LABELS[row.original.entityTable] ?? row.original.entityTable}
        </Badge>
      ),
    },
    {
      accessorKey: "entityLabel",
      header: "Deleted Record",
      cell: ({ row }) => (
        <div>
          <div className="font-semibold text-xs sm:text-sm">{row.original.entityLabel}</div>
          <div className="text-[11px] text-muted-foreground">
            {row.original.amountOrStockSummary}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "deleteReason",
      header: "Reason & Time",
      cell: ({ row }) => (
        <div className="max-w-[230px]">
          <div className="text-xs truncate">{row.original.deleteReason}</div>
          <div className="text-[11px] text-muted-foreground">
            {new Date(row.original.deletedAt).toLocaleString("en-IN")}
          </div>
        </div>
      ),
    },
    {
      id: "actions",
      header: "Recover",
      cell: ({ row }) => (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!isAdmin || restoringId === row.original.id}
          onClick={() => handleRestore(row.original)}
          className="h-7 text-xs gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50"
        >
          {restoringId === row.original.id ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <ArchiveRestore className="h-3.5 w-3.5" />
          )}
          Restore
        </Button>
      ),
    },
  ]

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-background rounded-xl shadow-2xl border w-full max-w-4xl p-5 sm:p-6 space-y-4 my-8">
        <div className="flex items-start justify-between gap-3 border-b pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600">
              <ArchiveRestore className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold">
                Recycle Bin &amp; Instant Recovery
              </h2>
              <p className="text-xs text-muted-foreground">
                Nothing is permanently lost — restore wrongly deleted items, parties, invoices, bills, expenses, cheques, or staff with one click.
              </p>
            </div>
          </div>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {banner && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
              banner.type === "ok"
                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                : "border-red-300 bg-red-50 text-red-900"
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              {banner.type === "ok" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
              )}
              {banner.text}
            </span>
            <button type="button" onClick={() => setBanner(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Filter pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTableFilter("all")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              tableFilter === "all"
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            All ({allRecords.length})
          </button>
          {(Object.keys(TABLE_LABELS) as SoftDeletableTable[]).map((tbl) => {
            const count = allRecords.filter((r) => r.entityTable === tbl).length
            if (count === 0 && tableFilter !== tbl) return null
            return (
              <button
                key={tbl}
                type="button"
                onClick={() => setTableFilter(tbl)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  tableFilter === tbl
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {TABLE_LABELS[tbl]}s ({count})
              </button>
            )
          })}
        </div>

        {loadingLive ? (
          <div className="flex items-center justify-center py-10 text-xs text-muted-foreground gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading soft-deleted records…
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={filteredRecords}
            searchPlaceholder="Search deleted items, invoices, parties, reasons…"
            emptyTitle="No deleted records in this view"
            emptyDescription="Records deleted by mistake appear here automatically and can be restored anytime."
          />
        )}

        <div className="flex items-center justify-between pt-2 border-t text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <Trash2 className="h-3.5 w-3.5" /> Also accessible under Settings → Data Safety &amp; Backups → Recycle Bin
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  )
}
