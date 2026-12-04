"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import { Party, CustomerTier, PartyType } from "../types"
import { DataTable } from "@/components/ui/data-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatINR } from "@/lib/utils"
import {
  User,
  Building,
  Phone,
  Award,
  BookOpen,
  Edit2,
  Crown,
  Percent,
  Trash2,
} from "lucide-react"

interface PartiesTableProps {
  data: Party[]
  canDelete?: boolean
  onEditParty: (party: Party) => void
  onDeleteParty?: (party: Party) => void
  onOpenLedger: (party: Party) => void
  onOpenLoyalty: (party: Party) => void
}

export function PartiesTable({
  data,
  canDelete = true,
  onEditParty,
  onDeleteParty,
  onOpenLedger,
  onOpenLoyalty,
}: PartiesTableProps) {
  const columns = React.useMemo<ColumnDef<Party>[]>(() => {
    return [
      {
        accessorKey: "name",
        header: "Party & Phone",
        cell: ({ row }) => {
          const party = row.original
          const isCustomer = party.type === "customer" || party.type === "both"

          return (
            <div className="flex items-start gap-2.5">
              <div
                className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                  isCustomer
                    ? "bg-blue-500/10 text-blue-600"
                    : "bg-purple-500/10 text-purple-600"
                }`}
              >
                {isCustomer ? (
                  <User className="h-4 w-4" />
                ) : (
                  <Building className="h-4 w-4" />
                )}
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-sm text-foreground">
                    {party.name}
                  </span>
                  <Badge variant="outline" className="text-[10px] py-0 px-1 capitalize">
                    {party.type}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                  {party.phone && (
                    <span className="flex items-center gap-1">
                      <Phone className="h-3 w-3" /> {party.phone}
                    </span>
                  )}
                  {party.additionalPhones && party.additionalPhones.length > 0 && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium"
                      title={party.additionalPhones
                        .map((p) => `${p.label}: ${p.number}`)
                        .join(" · ")}
                    >
                      +{party.additionalPhones.length} more
                    </span>
                  )}
                  {party.gstin && (
                    <span className="font-mono text-[10px] bg-muted px-1 rounded">
                      GST: {party.gstin}
                    </span>
                  )}
                </div>
                {party.additionalPhones && party.additionalPhones.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {party.additionalPhones.slice(0, 2).map((extra, idx) => (
                      <span
                        key={`${extra.number}-${idx}`}
                        className="text-[10px] text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded"
                      >
                        {extra.label}: {extra.number}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        },
      },
      {
        accessorKey: "customerTier",
        header: "Category & Discount",
        cell: ({ row }) => {
          const tier = row.original.customerTier
          const discount = row.original.customDiscountPct
          const overridesCount = row.original.customPriceOverrides?.length || 0

          if (row.original.type === "supplier") {
            return <span className="text-xs text-muted-foreground">—</span>
          }

          return (
            <div className="flex flex-col items-start gap-1">
              {tier && (
                <div className="flex items-center gap-1">
                  <Badge
                    className={`text-[10px] py-0 px-1.5 ${
                      tier === "VIP"
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                        : tier === "Investor"
                        ? "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300"
                        : tier === "Regular"
                        ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    <Crown className="h-3 w-3 mr-0.5" />
                    {tier}
                  </Badge>
                </div>
              )}
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Percent className="h-3 w-3 text-primary" />
                <span>{discount}% Default Off</span>
                {overridesCount > 0 && (
                  <span className="text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 px-1 rounded">
                    {overridesCount} overrides
                  </span>
                )}
              </div>
            </div>
          )
        },
      },
      {
        accessorKey: "currentBalance",
        header: "Net Balance",
        cell: ({ row }) => {
          const balance = row.original.currentBalance
          const isReceivable = balance >= 0

          return (
            <div className="flex flex-col">
              <span
                className={`font-semibold text-sm ${
                  isReceivable
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600"
                }`}
              >
                {formatINR(Math.abs(balance))}
              </span>
              <span className="text-[10px] text-muted-foreground font-medium">
                {isReceivable ? "To Collect" : "To Pay"}
              </span>
            </div>
          )
        },
      },
      {
        accessorKey: "loyaltyPoints",
        header: "Loyalty Cashback",
        cell: ({ row }) => {
          const points = row.original.loyaltyPoints
          return (
            <button
              type="button"
              onClick={() => onOpenLoyalty(row.original)}
              className="flex items-center gap-1.5 text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline"
            >
              <Award className="h-4 w-4 text-purple-500" />
              <span>{points} Pts</span>
            </button>
          )
        },
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => (
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenLedger(row.original)}
              className="h-7 text-xs px-2 gap-1 text-muted-foreground hover:text-foreground"
              title="Statement of Ledger"
            >
              <BookOpen className="h-3.5 w-3.5 text-blue-500" />
              <span className="hidden sm:inline">Ledger</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onEditParty(row.original)}
              className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
              title="Edit Profile"
            >
              <Edit2 className="h-3.5 w-3.5" />
            </Button>
            {canDelete && onDeleteParty && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDeleteParty(row.original)}
                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                title="Delete Customer / Party (Soft Delete)"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        ),
      },
    ]
  }, [canDelete, onEditParty, onDeleteParty, onOpenLedger, onOpenLoyalty])

  return (
    <div className="rounded-lg border bg-card">
      <DataTable
        columns={columns}
        data={data}
        searchKey="name"
        searchPlaceholder="Search customer or supplier name..."
      />
    </div>
  )
}
