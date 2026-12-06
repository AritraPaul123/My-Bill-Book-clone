"use client"

import * as React from "react"
import { Party } from "../types"
import { PartiesTable } from "./parties-table"
import { PartyFormModal } from "./party-form-modal"
import { PartyLedgerModal } from "./party-ledger-modal"
import { LoyaltyLedgerModal } from "./loyalty-ledger-modal"
import { PartyFormValues } from "../schemas"
import { savePartyAction, deletePartyAction, adjustLoyaltyPointsAction } from "../actions"
import { RecycleBinModal } from "@/features/backups/components/recycle-bin-modal"
import { useRecycleBinStore } from "@/features/backups/hooks/use-recycle-bin-store"
import { useLayoutStore } from "@/components/layout/layout-store"
import { formatINR } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Users,
  UserPlus,
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  RotateCcw,
  Filter,
  ArchiveRestore,
} from "lucide-react"

interface PartiesDashboardProps {
  initialParties: Party[]
  orgId: string
  onPersistDemoParties?: (parties: Party[]) => void
  onRefreshLive?: () => Promise<void> | void
}

export function PartiesDashboard({
  initialParties,
  orgId,
  onPersistDemoParties,
  onRefreshLive,
}: PartiesDashboardProps) {
  const [parties, setParties] = React.useState<Party[]>(initialParties)
  React.useEffect(() => {
    setParties(initialParties)
  }, [initialParties])
  const [isFormModalOpen, setIsFormModalOpen] = React.useState(false)
  const [isLedgerModalOpen, setIsLedgerModalOpen] = React.useState(false)
  const [isLoyaltyModalOpen, setIsLoyaltyModalOpen] = React.useState(false)
  const [isRecycleBinOpen, setIsRecycleBinOpen] = React.useState(false)
  const [selectedParty, setSelectedParty] = React.useState<Party | null>(null)
  const { buckets, archiveRecords } = useRecycleBinStore()

  // Filtering States
  const [typeFilter, setTypeFilter] = React.useState<string>("all")
  const [tierFilter, setTierFilter] = React.useState<string>("all")
  const [balanceFilter, setBalanceFilter] = React.useState<string>("all")

  // Filter application
  const filteredParties = React.useMemo(() => {
    return parties.filter((party) => {
      // Type Filter
      if (typeFilter !== "all") {
        if (typeFilter === "customer" && party.type !== "customer" && party.type !== "both") {
          return false
        }
        if (typeFilter === "supplier" && party.type !== "supplier" && party.type !== "both") {
          return false
        }
      }

      // Tier Filter
      if (tierFilter !== "all" && party.customerTier !== tierFilter) {
        return false
      }

      // Balance Filter
      if (balanceFilter === "to_collect" && party.currentBalance <= 0) {
        return false
      }
      if (balanceFilter === "to_pay" && party.currentBalance >= 0) {
        return false
      }

      return true
    })
  }, [parties, typeFilter, tierFilter, balanceFilter])

  // Summary Metrics
  const summaryStats = React.useMemo(() => {
    let toCollect = 0
    let toPay = 0
    let loyaltyTotal = 0
    let customerCount = 0
    let supplierCount = 0

    parties.forEach((p) => {
      if (p.currentBalance > 0) toCollect += p.currentBalance
      if (p.currentBalance < 0) toPay += Math.abs(p.currentBalance)
      loyaltyTotal += p.loyaltyPoints || 0
      if (p.type === "customer" || p.type === "both") customerCount++
      if (p.type === "supplier" || p.type === "both") supplierCount++
    })

    return {
      toCollect,
      toPay,
      loyaltyTotal,
      customerCount,
      supplierCount,
    }
  }, [parties])

  const { activeRole } = useLayoutStore()
  const isAdmin =
    activeRole === "main_super_admin" ||
    activeRole === "super_admin" ||
    activeRole === "admin"
  const [banner, setBanner] = React.useState<{ type: "ok" | "err"; text: string } | null>(null)

  const deletedPartiesCount = React.useMemo(
    () => (buckets[orgId]?.records ?? []).filter((r) => r.entityTable === "parties").length,
    [buckets, orgId]
  )

  const syncParties = (updater: (prev: Party[]) => Party[]) => {
    setParties((prev) => {
      const next = updater(prev)
      onPersistDemoParties?.(next)
      return next
    })
  }

  const notify = (type: "ok" | "err", text: string) => {
    setBanner({ type, text })
    setTimeout(() => setBanner(null), 5000)
  }

  const handleSaveParty = async (values: PartyFormValues) => {
    const res = await savePartyAction(orgId, values, activeRole)
    if (!res.success) {
      notify("err", res.error ?? "Failed to save party.")
      return
    }
    if (res.data) {
      syncParties((prev) => {
        if (values.id) {
          return prev.map((p) => (p.id === values.id ? res.data! : p))
        } else {
          return [res.data!, ...prev]
        }
      })
      await onRefreshLive?.()
      notify("ok", `Saved "${res.data.name}" successfully.`)
    }
  }

  const handleDeleteParty = async (party: Party) => {
    if (!isAdmin) {
      notify("err", "Only Admin or Super Admin can delete customers or suppliers.")
      return
    }
    const balWarning =
      party.currentBalance !== 0
        ? `\n\nNote: This party still has an outstanding balance of ${formatINR(Math.abs(party.currentBalance))}.`
        : ""
    const ok = window.confirm(
      `Soft-delete "${party.name}"?${balWarning}\n\nTheir historical invoices & ledger stay safe, and you can restore them anytime from the Recycle Bin.`
    )
    if (!ok) return

    const res = await deletePartyAction(orgId, party.id, "Deleted from Parties page", activeRole)
    if (!res.success) {
      notify("err", res.error ?? "Failed to delete party.")
      return
    }

    archiveRecords(orgId, [
      {
        id: party.id,
        orgId,
        entityTable: "parties",
        entityLabel: `${party.name} (${party.type})`,
        amountOrStockSummary: `Balance: ${formatINR(party.currentBalance)}`,
        deletedAt: new Date().toISOString(),
        deletedBy: activeRole === "super_admin" ? "Super Admin" : "Admin",
        deleteReason: "Deleted from Parties Management",
        payload: party,
      },
    ])

    syncParties((prev) => prev.filter((p) => p.id !== party.id))
    notify("ok", `Moved "${party.name}" to Recycle Bin. Click Recycle Bin to recover anytime.`)
  }

  const handleAdjustLoyalty = async (
    partyId: string,
    points: number,
    note: string
  ) => {
    const res = await adjustLoyaltyPointsAction(orgId, {
      partyId,
      points,
      type: points > 0 ? "earned" : "redeemed",
      note,
    })

    if (res.success && res.newTotal !== undefined) {
      setParties((prev) =>
        prev.map((p) =>
          p.id === partyId ? { ...p, loyaltyPoints: res.newTotal! } : p
        )
      )
      if (selectedParty && selectedParty.id === partyId) {
        setSelectedParty((prev) =>
          prev ? { ...prev, loyaltyPoints: res.newTotal! } : null
        )
      }
    }
  }

  return (
    <div className="space-y-6">
      {/* Header and CTA */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Parties Management
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
              Customers &amp; Suppliers
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Maintain customer ledgers, VIP tier discounts, custom price overrides, and loyalty cashback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsRecycleBinOpen(true)}
              className="gap-1.5 h-9 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <ArchiveRestore className="h-4 w-4 text-emerald-600" />
              Recycle Bin{deletedPartiesCount > 0 ? ` (${deletedPartiesCount})` : ""}
            </Button>
          )}

          <Button
            size="sm"
            onClick={() => {
              setSelectedParty(null)
              setIsFormModalOpen(true)
            }}
            className="gap-1.5 h-9 text-xs"
          >
            <UserPlus className="h-4 w-4" />
            Add Customer / Supplier
          </Button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border bg-card shadow-sm space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground uppercase">
              To Collect (Receivable)
            </span>
            <ArrowUpRight className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatINR(summaryStats.toCollect)}
          </div>
          <p className="text-[11px] text-muted-foreground">
            From {summaryStats.customerCount} registered customers
          </p>
        </div>

        <div className="p-4 rounded-xl border bg-card shadow-sm space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground uppercase">
              To Pay (Payable)
            </span>
            <ArrowDownLeft className="h-4 w-4 text-rose-600" />
          </div>
          <div className="text-2xl font-bold text-rose-600">
            {formatINR(summaryStats.toPay)}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Owed to {summaryStats.supplierCount} suppliers
          </p>
        </div>

        <div className="p-4 rounded-xl border bg-card shadow-sm space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground uppercase">
              Loyalty Cashback Pool
            </span>
            <Award className="h-4 w-4 text-purple-600" />
          </div>
          <div className="text-2xl font-bold text-purple-600 dark:text-purple-400">
            {summaryStats.loyaltyTotal} Pts
          </div>
          <p className="text-[11px] text-muted-foreground">
            Worth ₹{summaryStats.loyaltyTotal} in customer discounts
          </p>
        </div>

        <div className="p-4 rounded-xl border bg-card shadow-sm space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground uppercase">
              Total Business Network
            </span>
            <Users className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-bold text-foreground">
            {parties.length} Parties
          </div>
          <p className="text-[11px] text-muted-foreground">
            All GST &amp; retail profiles
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 rounded-xl border bg-card shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-primary" />
            <span className="text-xs font-semibold text-foreground">
              Filter Parties by Category, Type &amp; Balance
            </span>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setTypeFilter("all")
              setTierFilter("all")
              setBalanceFilter("all")
            }}
            className="h-7 text-xs text-muted-foreground gap-1 hover:text-foreground"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              Party Type
            </label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full h-8 text-xs rounded-md border border-input bg-background px-2"
            >
              <option value="all">All Parties</option>
              <option value="customer">Customers Only</option>
              <option value="supplier">Suppliers Only</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              Customer Tier
            </label>
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              className="w-full h-8 text-xs rounded-md border border-input bg-background px-2"
            >
              <option value="all">All Tiers</option>
              <option value="VIP">VIP Tier</option>
              <option value="Investor">Investor Tier</option>
              <option value="Regular">Regular Tier</option>
              <option value="One-time">One-time Buyer</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              Balance Status
            </label>
            <select
              value={balanceFilter}
              onChange={(e) => setBalanceFilter(e.target.value)}
              className="w-full h-8 text-xs rounded-md border border-input bg-background px-2"
            >
              <option value="all">All Balances</option>
              <option value="to_collect">To Collect (Receivable &gt; 0)</option>
              <option value="to_pay">To Pay (Payable &lt; 0)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            banner.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-300"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Main Parties Table */}
      <PartiesTable
        data={filteredParties}
        canDelete={isAdmin}
        onEditParty={(party) => {
          setSelectedParty(party)
          setIsFormModalOpen(true)
        }}
        onDeleteParty={handleDeleteParty}
        onOpenLedger={(party) => {
          setSelectedParty(party)
          setIsLedgerModalOpen(true)
        }}
        onOpenLoyalty={(party) => {
          setSelectedParty(party)
          setIsLoyaltyModalOpen(true)
        }}
      />

      {/* Party Form Modal */}
      <PartyFormModal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        initialData={selectedParty}
        onSave={handleSaveParty}
      />

      {/* Statement of Ledger Modal */}
      <PartyLedgerModal
        isOpen={isLedgerModalOpen}
        onClose={() => setIsLedgerModalOpen(false)}
        party={selectedParty}
      />

      {/* Loyalty & Cashback Ledger Modal */}
      <LoyaltyLedgerModal
        isOpen={isLoyaltyModalOpen}
        onClose={() => setIsLoyaltyModalOpen(false)}
        party={selectedParty}
        onAdjustPoints={handleAdjustLoyalty}
      />

      {/* Parties Recycle Bin Modal */}
      <RecycleBinModal
        isOpen={isRecycleBinOpen}
        onClose={() => setIsRecycleBinOpen(false)}
        orgId={orgId}
        callerRole={activeRole}
        defaultTableFilter="parties"
        onRestored={async (rec) => {
          if (rec.entityTable === "parties" && rec.payload) {
            const restored = rec.payload as Party
            syncParties((prev) =>
              prev.some((p) => p.id === restored.id) ? prev : [restored, ...prev]
            )
          }
          await onRefreshLive?.()
        }}
      />
    </div>
  )
}
