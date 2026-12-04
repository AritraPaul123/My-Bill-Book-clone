"use client"

import * as React from "react"
import { Party, LoyaltyTransaction } from "../types"
import { formatINR } from "@/lib/utils"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Award,
  Sparkles,
  Plus,
  Minus,
  RotateCcw,
  History,
  CheckCircle2,
} from "lucide-react"

interface LoyaltyLedgerModalProps {
  isOpen: boolean
  onClose: () => void
  party: Party | null
  onAdjustPoints: (partyId: string, points: number, note: string) => Promise<void>
}

// Mock loyalty history transactions
const MOCK_LOYALTY_HISTORY: LoyaltyTransaction[] = [
  {
    id: "tx-1",
    partyId: "p-1",
    type: "earned",
    points: 150,
    referenceInvoiceId: "INV-2024-001",
    note: "Cashback 2% on order ₹7,500",
    createdAt: "2024-11-20T10:30:00Z",
  },
  {
    id: "tx-2",
    partyId: "p-1",
    type: "redeemed",
    points: -100,
    referenceInvoiceId: "INV-2024-009",
    note: "Redeemed at billing checkout",
    createdAt: "2024-11-21T16:45:00Z",
  },
  {
    id: "tx-3",
    partyId: "p-1",
    type: "manual_adjustment",
    points: 50,
    note: "Festival bonus credit by Admin",
    createdAt: "2024-11-22T08:15:00Z",
  },
]

export function LoyaltyLedgerModal({
  isOpen,
  onClose,
  party,
  onAdjustPoints,
}: LoyaltyLedgerModalProps) {
  const [adjustmentAmount, setAdjustmentAmount] = React.useState<number | "">("")
  const [adjustmentType, setAdjustmentType] = React.useState<"add" | "subtract">("add")
  const [adjustmentNote, setAdjustmentNote] = React.useState("")
  const [isSubmitting, setIsSubmitting] = React.useState(false)

  if (!party) return null

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!adjustmentAmount || adjustmentAmount <= 0) return

    setIsSubmitting(true)
    try {
      const finalPoints =
        adjustmentType === "add" ? Number(adjustmentAmount) : -Number(adjustmentAmount)
      await onAdjustPoints(party.id, finalPoints, adjustmentNote.trim())
      setAdjustmentAmount("")
      setAdjustmentNote("")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-md bg-purple-500/10 text-purple-600">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle>Loyalty Points &amp; Cashback Ledger</DialogTitle>
              <DialogDescription className="text-xs">
                {party.name} ({party.customerTier || "Customer"}) &bull; Balance tracking &amp; manual adjustment
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Current Loyalty Points Card */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-2">
          <div className="p-4 rounded-xl border bg-gradient-to-tr from-purple-50 to-indigo-50 dark:from-purple-950/20 dark:to-indigo-950/20 col-span-2 flex items-center justify-between">
            <div>
              <span className="text-xs font-medium text-muted-foreground block">
                Available Loyalty Balance
              </span>
              <div className="text-3xl font-extrabold text-purple-700 dark:text-purple-300 mt-1 flex items-center gap-1.5">
                <Sparkles className="h-6 w-6 text-amber-500" />
                {party.loyaltyPoints} Points
              </div>
              <span className="text-[11px] text-muted-foreground mt-0.5 block">
                Equivalent to ₹{party.loyaltyPoints} off on future invoices
              </span>
            </div>
            {party.customerTier && (
              <Badge className="bg-purple-100 text-purple-800 dark:bg-purple-900/60 dark:text-purple-200">
                {party.customerTier} Tier
              </Badge>
            )}
          </div>

          <div className="p-4 rounded-xl border bg-card flex flex-col justify-center">
            <span className="text-xs font-medium text-muted-foreground">
              Total Redeemed
            </span>
            <span className="text-xl font-bold text-foreground mt-1">₹350.00</span>
            <span className="text-[10px] text-muted-foreground">3 invoices saved</span>
          </div>
        </div>

        {/* Manual Adjustment Form */}
        <form onSubmit={handleAdjust} className="p-3 border rounded-xl bg-muted/20 space-y-3">
          <span className="text-xs font-semibold text-foreground block">
            Manual Points Adjustment
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <select
              value={adjustmentType}
              onChange={(e) => setAdjustmentType(e.target.value as "add" | "subtract")}
              className="h-8 text-xs rounded-md border border-input bg-background px-2"
            >
              <option value="add">+ Credit (Add Points)</option>
              <option value="subtract">- Debit (Deduct Points)</option>
            </select>

            <Input
              type="number"
              min="1"
              placeholder="Points amount"
              value={adjustmentAmount}
              onChange={(e) =>
                setAdjustmentAmount(e.target.value ? Number(e.target.value) : "")
              }
              className="h-8 text-xs"
              required
            />

            <Input
              type="text"
              placeholder="Reason / Note (optional)"
              value={adjustmentNote}
              onChange={(e) => setAdjustmentNote(e.target.value)}
              className="h-8 text-xs sm:col-span-1"
            />

            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || !adjustmentAmount}
              className="h-8 text-xs gap-1"
            >
              {adjustmentType === "add" ? (
                <Plus className="h-3.5 w-3.5" />
              ) : (
                <Minus className="h-3.5 w-3.5" />
              )}
              {isSubmitting ? "Adjusting..." : "Apply Adjustment"}
            </Button>
          </div>
        </form>

        {/* Loyalty Activity Log */}
        <div className="flex-1 overflow-y-auto space-y-2 mt-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <History className="h-3.5 w-3.5" />
            <span>Reward History &amp; Redemptions</span>
          </div>

          <div className="divide-y divide-border border rounded-lg overflow-hidden bg-card text-xs">
            {MOCK_LOYALTY_HISTORY.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between p-3 hover:bg-muted/40 transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground capitalize">
                      {item.type.replace("_", " ")}
                    </span>
                    {item.referenceInvoiceId && (
                      <span className="text-[10px] font-mono bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                        {item.referenceInvoiceId}
                      </span>
                    )}
                  </div>
                  <span className="text-muted-foreground block text-[11px]">
                    {item.note || "Loyalty points change"}
                  </span>
                </div>

                <div className="text-right">
                  <span
                    className={`font-bold block ${
                      item.points > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600"
                    }`}
                  >
                    {item.points > 0 ? `+${item.points}` : item.points} Pts
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(item.createdAt).toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
