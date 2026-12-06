"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import { SecureItem, UserRole } from "../types"
import { DataTable } from "@/components/ui/data-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { formatINR } from "@/lib/utils"
import {
  Package,
  Store,
  Edit2,
  AlertTriangle,
  Lock,
  Trash2,
} from "lucide-react"

interface ItemsTableProps {
  data: SecureItem[]
  userRole: UserRole
  showDummyPrice: boolean
  selectedIds: string[]
  onToggleSelect: (itemId: string) => void
  onToggleSelectAll: (allIds: string[]) => void
  onEditItem?: (item: SecureItem) => void
  onDeleteItem?: (item: SecureItem) => void
  onToggleStorefront?: (item: SecureItem, nextValue: boolean) => void
}

function formatPackStock(qty: number, unit: string, purchaseUnit?: string | null, unitsPerPack?: number): string | null {
  if (!purchaseUnit || !unitsPerPack || unitsPerPack <= 1) return null
  const fullPacks = Math.floor(qty / unitsPerPack)
  const remainder = Number((qty % unitsPerPack).toFixed(2))
  if (fullPacks === 0) return `0 ${purchaseUnit} (${qty} ${unit} loose · 1 ${purchaseUnit} = ${unitsPerPack} ${unit})`
  if (remainder === 0) return `${fullPacks} ${purchaseUnit} × ${unitsPerPack} ${unit}`
  return `${fullPacks} ${purchaseUnit} + ${remainder} ${unit} loose`
}

export function ItemsTable({
  data,
  userRole,
  showDummyPrice,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onEditItem,
  onDeleteItem,
  onToggleStorefront,
}: ItemsTableProps) {
  const isAdmin =
    userRole === "main_super_admin" || userRole === "super_admin" || userRole === "admin"
  const canEditInventory =
    isAdmin || userRole === "store_manager" || userRole === "stock_manager"
  const allIds = React.useMemo(() => data.map((d) => d.id), [data])
  const allSelected = data.length > 0 && data.every((d) => selectedIds.includes(d.id))

  const columns = React.useMemo<ColumnDef<SecureItem>[]>(() => {
    return [
      {
        id: "select",
        header: () => (
          <input
            type="checkbox"
            aria-label="Select all items"
            checked={allSelected}
            onChange={() => onToggleSelectAll(allIds)}
            className="h-4 w-4 rounded border-input accent-primary cursor-pointer"
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={`Select ${row.original.name}`}
            checked={selectedIds.includes(row.original.id)}
            onChange={() => onToggleSelect(row.original.id)}
            className="h-4 w-4 rounded border-input accent-primary cursor-pointer"
          />
        ),
        enableSorting: false,
      },
      {
        accessorKey: "name",
        header: "Item & Code",
        cell: ({ row }) => {
          const it = row.original
          return (
            <div className="flex items-start gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                <Package className="h-4 w-4" />
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-semibold text-foreground text-sm">
                    {it.name}
                  </span>
                  {it.purchaseUnit && (it.unitsPerPack ?? 1) > 1 && (
                    <Badge
                      variant="outline"
                      className="text-[10px] py-0 px-1.5 border-indigo-200 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                    >
                      1 {it.purchaseUnit} = {it.unitsPerPack} {it.unit}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-mono">{it.itemCode}</span>
                  {it.hsnSac && <span>HSN: {it.hsnSac}</span>}
                </div>
              </div>
            </div>
          )
        },
      },
      {
        accessorKey: "currentStock",
        header: "Stock In Hand",
        cell: ({ row }) => {
          const it = row.original
          const qty = it.currentStock
          const alertLevel = it.lowStockAlert
          const isLow = qty <= alertLevel
          const packHint = formatPackStock(qty, it.unit, it.purchaseUnit, it.unitsPerPack)

          return (
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-sm text-foreground tabular-nums">
                  {qty}
                </span>
                <span className="text-xs text-muted-foreground">{it.unit}</span>
                {isLow && (
                  <Badge variant="destructive" className="text-[10px] py-0 px-1.5 gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    Low
                  </Badge>
                )}
              </div>
              {packHint ? (
                <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                  {packHint}
                </span>
              ) : (
                <span className="text-[10px] text-muted-foreground">
                  Alert at &le; {alertLevel}
                </span>
              )}
            </div>
          )
        },
      },
      {
        accessorKey: "salePrice",
        header: "Sale Price",
        cell: ({ row }) => (
          <div className="flex flex-col">
            <span className="font-semibold text-sm text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatINR(row.original.salePrice)}
              <span className="text-[10px] font-normal text-muted-foreground ml-1">
                /{row.original.unit}
              </span>
            </span>
            <span className="text-[10px] text-muted-foreground">
              GST: {row.original.taxRate}%
            </span>
          </div>
        ),
      },
      {
        accessorKey: "purchasePrice",
        header: "Purchase Price",
        cell: ({ row }) => {
          const realPrice = row.original.purchasePrice
          const packPrice = row.original.packPurchasePrice
          const dummyPrice = row.original.dummyPurchasePrice

          if (isAdmin && realPrice !== null && realPrice !== undefined) {
            return (
              <div className="flex flex-col">
                <span className="font-medium text-sm text-muted-foreground tabular-nums">
                  {formatINR(realPrice)}
                  <span className="text-[10px] ml-0.5">/{row.original.unit}</span>
                </span>
                {row.original.purchaseUnit && packPrice ? (
                  <span className="text-[10px] text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {formatINR(packPrice)}/{row.original.purchaseUnit}
                  </span>
                ) : null}
              </div>
            )
          }

          return (
            <div className="flex flex-col items-start gap-1">
              <div className="flex items-center gap-1 font-mono text-sm tracking-widest text-muted-foreground">
                <Lock className="h-3 w-3 text-muted-foreground shrink-0" />
                <span>***</span>
              </div>
              {showDummyPrice && dummyPrice !== null && dummyPrice !== undefined && (
                <span className="inline-flex items-center text-[10px] font-medium bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800">
                  Approx Cost: {formatINR(dummyPrice)}
                </span>
              )}
            </div>
          )
        },
      },
      {
        accessorKey: "isPublicStorefront",
        header: "Online Portal",
        cell: ({ row }) => {
          const it = row.original
          return (
            <div className="flex items-center gap-2">
              <Switch
                checked={it.isPublicStorefront}
                disabled={!canEditInventory}
                onCheckedChange={(checked) => onToggleStorefront?.(it, checked)}
                aria-label={`Toggle online storefront for ${it.name}`}
              />
              <span
                className={`text-[11px] font-medium flex items-center gap-1 ${
                  it.isPublicStorefront ? "text-emerald-600" : "text-muted-foreground"
                }`}
              >
                <Store className="h-3 w-3" />
                {it.isPublicStorefront ? "Online" : "Hidden"}
              </span>
            </div>
          )
        },
      },
      {
        id: "actions",
        header: "Action",
        cell: ({ row }) => (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onEditItem?.(row.original)}
              className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
              title="Edit Item"
            >
              <Edit2 className="h-4 w-4" />
            </Button>
            {isAdmin && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDeleteItem?.(row.original)}
                className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                title="Delete Item (Soft Delete)"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        ),
      },
    ]
  }, [
    isAdmin,
    canEditInventory,
    showDummyPrice,
    selectedIds,
    allSelected,
    allIds,
    onToggleSelect,
    onToggleSelectAll,
    onEditItem,
    onDeleteItem,
    onToggleStorefront,
  ])

  return (
    <div className="rounded-lg border bg-card">
      <DataTable
        columns={columns}
        data={data}
        searchKey="name"
        searchPlaceholder="Filter items by product name..."
      />
    </div>
  )
}
