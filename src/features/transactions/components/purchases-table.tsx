"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import { ArrowUpDown, Eye, Printer, FileText, Trash2 } from "lucide-react"
import { DataTable } from "@/components/ui/data-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatINR } from "@/lib/utils"
import type { PurchaseBill, InvoiceStatus } from "../types"

function StatusBadge({ status }: { status: InvoiceStatus }) {
  const map: Record<InvoiceStatus, { label: string; className: string }> = {
    draft: { label: "Draft", className: "bg-muted text-muted-foreground" },
    sent: { label: "Sent", className: "bg-blue-100 text-blue-700" },
    paid: { label: "Paid", className: "bg-emerald-100 text-emerald-700" },
    partially_paid: { label: "Part Paid", className: "bg-orange-100 text-orange-700" },
    overdue: { label: "Overdue", className: "bg-red-100 text-red-700" },
    cancelled: { label: "Cancelled", className: "bg-gray-100 text-gray-500 line-through" },
  }
  const { label, className } = map[status] ?? map.draft
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${className}`}>{label}</span>
}

interface PurchasesTableProps {
  data: PurchaseBill[]
  onView?: (bill: PurchaseBill) => void
  onPrint?: (bill: PurchaseBill) => void
  onDelete?: (bill: PurchaseBill) => void
}

export function PurchasesTable({ data, onView, onPrint, onDelete }: PurchasesTableProps) {
  const columns: ColumnDef<PurchaseBill>[] = [
    {
      accessorKey: "billNo",
      header: ({ column }) => (
        <Button variant="ghost" size="sm" className="h-8 px-2 -ml-2" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
          Bill No <ArrowUpDown className="ml-1 h-3 w-3" />
        </Button>
      ),
      cell: ({ row }) => {
        const typeLabel: Record<string, string> = {
          purchase_bill: "", purchase_order: "PO", purchase_return: "PRN",
        }
        const tag = typeLabel[row.original.purchaseType] ?? ""
        return (
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-medium">{row.original.billNo}</span>
            {tag && <Badge variant="outline" className="text-xs">{tag}</Badge>}
          </div>
        )
      },
    },
    {
      accessorKey: "partyName",
      header: "Supplier",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-sm">{row.original.partyName ?? "—"}</div>
          {row.original.supplierInvoiceNo && (
            <div className="text-xs text-muted-foreground">Ref: {row.original.supplierInvoiceNo}</div>
          )}
        </div>
      ),
    },
    {
      accessorKey: "billDate",
      header: "Date",
      cell: ({ row }) => (
        <div className="text-sm">
          <div>{new Date(row.original.billDate).toLocaleDateString("en-IN")}</div>
          {row.original.dueDate && (
            <div className="text-xs text-muted-foreground">Due: {new Date(row.original.dueDate).toLocaleDateString("en-IN")}</div>
          )}
        </div>
      ),
    },
    // -----------------------------------------------------------------------
    // Quick-View Purchase Notes — visible subtitle column per AGENTS.md
    // -----------------------------------------------------------------------
    {
      accessorKey: "summaryNote",
      header: "Purchase Notes",
      cell: ({ row }) =>
        row.original.summaryNote ? (
          <div className="flex items-start gap-1.5 max-w-[200px]">
            <FileText className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0 mt-0.5" />
            <span className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
              {row.original.summaryNote}
            </span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground/40">—</span>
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
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => onView?.(row.original)} title="View">
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => onPrint?.(row.original)} title="Print">
            <Printer className="h-3.5 w-3.5" />
          </Button>
          {onDelete && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-destructive hover:text-destructive"
              onClick={() => onDelete(row.original)}
              title="Move Purchase Bill to Recycle Bin"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <DataTable
      columns={columns}
      data={data}
      searchPlaceholder="Search bills, suppliers, notes…"
    />
  )
}
