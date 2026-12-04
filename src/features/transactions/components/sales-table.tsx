"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import { ArrowUpDown, Eye, Printer, Share2, Pencil, Ban, Trash2, IndianRupee } from "lucide-react"
import { DataTable } from "@/components/ui/data-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatINR } from "@/lib/utils"
import type { Invoice, InvoiceType, InvoiceStatus } from "../types"

// ---------------------------------------------------------------------------
// Status Badge
// ---------------------------------------------------------------------------
function StatusBadge({ status }: { status: InvoiceStatus }) {
  const map: Record<InvoiceStatus, { label: string; className: string }> = {
    draft: { label: "Draft", className: "bg-muted text-muted-foreground" },
    sent: { label: "Sent", className: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300" },
    paid: { label: "Paid", className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300" },
    partially_paid: { label: "Part Paid", className: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300" },
    overdue: { label: "Overdue", className: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300" },
    cancelled: { label: "Cancelled", className: "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400 line-through" },
  }
  const { label, className } = map[status] ?? map.draft
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${className}`}>{label}</span>
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface SalesTableProps {
  data: Invoice[]
  onView?: (invoice: Invoice) => void
  onPrint?: (invoice: Invoice) => void
  onShare?: (invoice: Invoice) => void
  onEdit?: (invoice: Invoice) => void
  onCancel?: (invoice: Invoice) => void
  onDelete?: (invoice: Invoice) => void
  onRecordPayment?: (invoice: Invoice) => void
}

export function SalesTable({
  data,
  onView,
  onPrint,
  onShare,
  onEdit,
  onCancel,
  onDelete,
  onRecordPayment,
}: SalesTableProps) {
  const columns: ColumnDef<Invoice>[] = [
    {
      accessorKey: "invoiceNo",
      header: ({ column }) => (
        <Button variant="ghost" size="sm" className="h-8 px-2 -ml-2" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
          Invoice No <ArrowUpDown className="ml-1 h-3 w-3" />
        </Button>
      ),
      cell: ({ row }) => {
        const typeLabel: Record<InvoiceType, string> = {
          sales_invoice: "", quotation: "QUO", delivery_challan: "DC", sales_return: "CRN",
        }
        const tag = typeLabel[row.original.invoiceType]
        return (
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-medium">{row.original.invoiceNo}</span>
            {tag && <Badge variant="outline" className="text-xs">{tag}</Badge>}
            {(row.original.revisionNo ?? 1) > 1 && (
              <Badge variant="secondary" className="text-[10px]">
                Rev {row.original.revisionNo}
              </Badge>
            )}
          </div>
        )
      },
    },
    {
      accessorKey: "partyName",
      header: "Party",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-sm">{row.original.partyName ?? "—"}</div>
          {row.original.partyGstin && <div className="text-xs text-muted-foreground font-mono">{row.original.partyGstin}</div>}
        </div>
      ),
    },
    {
      accessorKey: "invoiceDate",
      header: ({ column }) => (
        <Button variant="ghost" size="sm" className="h-8 px-2 -ml-2" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
          Date <ArrowUpDown className="ml-1 h-3 w-3" />
        </Button>
      ),
      cell: ({ row }) => (
        <div className="text-sm">
          <div>{new Date(row.original.invoiceDate).toLocaleDateString("en-IN")}</div>
          {row.original.dueDate && (
            <div className="text-xs text-muted-foreground">Due: {new Date(row.original.dueDate).toLocaleDateString("en-IN")}</div>
          )}
        </div>
      ),
    },
    {
      accessorKey: "totalAmount",
      header: ({ column }) => (
        <Button variant="ghost" size="sm" className="h-8 px-2 -ml-2 justify-end w-full" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
          Amount <ArrowUpDown className="ml-1 h-3 w-3" />
        </Button>
      ),
      cell: ({ row }) => (
        <div className="text-right">
          <div className="font-semibold tabular-nums">{formatINR(row.original.totalAmount)}</div>
          {row.original.balanceDue > 0 && (
            <div className="text-xs text-destructive tabular-nums">Due: {formatINR(row.original.balanceDue)}</div>
          )}
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <div className="flex flex-col gap-1">
          <StatusBadge status={row.original.status} />
          {row.original.paymentMode && (
            <span className="text-xs text-muted-foreground">{row.original.paymentMode.replace("_", " ")}</span>
          )}
        </div>
      ),
      filterFn: (row, _id, value) => row.original.status === value,
    },
    {
      accessorKey: "eInvoiceStatus",
      header: "E-Invoice",
      cell: ({ row }) => {
        const s = row.original.eInvoiceStatus
        return (
          <span className={`text-xs font-medium ${s === "generated" ? "text-emerald-600" : s === "cancelled" ? "text-red-500" : "text-muted-foreground"}`}>
            {s === "generated" ? "✓ IRN" : s === "cancelled" ? "✗ Cancelled" : "—"}
          </span>
        )
      },
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const inv = row.original
        const isCancelled = inv.status === "cancelled"
        const hasActiveIrn = inv.eInvoiceStatus === "generated"
        return (
          <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => onView?.(inv)} title="View">
              <Eye className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => onPrint?.(inv)} title="Print">
              <Printer className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => onShare?.(inv)} title="WhatsApp Share">
              <Share2 className="h-3.5 w-3.5" />
            </Button>
            {onRecordPayment && !isCancelled && inv.balanceDue > 0 && inv.invoiceType === "sales_invoice" && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-emerald-600 hover:text-emerald-700"
                onClick={() => onRecordPayment(inv)}
                title={`Record Partial/Full Payment (Due: ${formatINR(inv.balanceDue)})`}
              >
                <IndianRupee className="h-3.5 w-3.5" />
              </Button>
            )}
            {onEdit && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-blue-600 hover:text-blue-700 disabled:opacity-35"
                disabled={isCancelled || hasActiveIrn}
                onClick={() => onEdit(inv)}
                title={
                  isCancelled
                    ? "Cannot edit cancelled invoice"
                    : hasActiveIrn
                      ? "Cancel active GST IRN before editing"
                      : "Edit (Atomic Reverse & Repost)"
                }
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            )}
            {onCancel && !isCancelled && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-amber-600 hover:text-amber-700"
                onClick={() => onCancel(inv)}
                title="Cancel Invoice (Reverse Stock, Loyalty & Ledger)"
              >
                <Ban className="h-3.5 w-3.5" />
              </Button>
            )}
            {onDelete && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-destructive hover:text-destructive disabled:opacity-35"
                disabled={hasActiveIrn}
                onClick={() => onDelete(inv)}
                title={
                  hasActiveIrn
                    ? "Cannot delete active IRN invoice (Cancel instead)"
                    : isCancelled
                      ? "Delete already-cancelled invoice (no double reversal)"
                      : "Delete Invoice (Reverses Stock, Loyalty & Ledger)"
                }
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        )
      },
    },
  ]

  return (
    <DataTable
      columns={columns}
      data={data}
      searchPlaceholder="Search invoices, parties…"
    />
  )
}
