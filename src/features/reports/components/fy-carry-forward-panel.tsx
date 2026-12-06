"use client"

import * as React from "react"
import { CalendarCheck2, Lock, CheckCircle2, AlertTriangle, ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import { useOperationsStore } from "@/features/banking/hooks/use-operations-store"
import { carryForwardFinancialYearAction } from "@/features/transactions/actions/accounting-edge-cases"

const DEMO_PARTY_CLOSINGS = [
  { id: "party-001", name: "Rajan Electronics", type: "Customer", closingBalance: 15000 },
  { id: "party-002", name: "Priya Fashion House", type: "Customer", closingBalance: 19500 },
  { id: "party-003", name: "MK Traders", type: "Customer", closingBalance: 56050 },
  { id: "sup-002", name: "Sharma Electronics Wholesale", type: "Supplier", closingBalance: -50300 },
]

export function FYCarryForwardPanel() {
  const { activeBusiness, activeRole } = useLayoutStore()
  const { accounts } = useOperationsStore()
  const isAdmin =
    activeRole === "main_super_admin" ||
    activeRole === "super_admin" ||
    activeRole === "admin"

  const [fromFy, setFromFy] = React.useState("FY 2024-25")
  const [toFy, setToFy] = React.useState("FY 2025-26")
  const [closeDate, setCloseDate] = React.useState("2025-03-31")
  const [executing, setExecuting] = React.useState(false)
  const [closedFys, setClosedFys] = React.useState<string[]>([])
  const [banner, setBanner] = React.useState<{ type: "ok" | "err"; msg: string } | null>(null)

  const rolloverKey = `${fromFy}->${toFy}`
  const alreadyClosed = closedFys.includes(rolloverKey)

  const totalReceivables = DEMO_PARTY_CLOSINGS.filter((p) => p.closingBalance > 0).reduce(
    (s, p) => s + p.closingBalance,
    0
  )
  const totalPayables = DEMO_PARTY_CLOSINGS.filter((p) => p.closingBalance < 0).reduce(
    (s, p) => s + Math.abs(p.closingBalance),
    0
  )
  const totalCashBank = accounts.reduce((s, a) => s + a.currentBalance, 0)

  const handleCarryForward = async () => {
    if (alreadyClosed) {
      setBanner({
        type: "err",
        msg: `Idempotency Guard: ${fromFy} → ${toFy} is already locked and carried forward (duplicate rollover blocked).`,
      })
      return
    }
    setExecuting(true)
    setBanner(null)
    const res = await carryForwardFinancialYearAction({
      orgId: activeBusiness.id,
      fromFy,
      toFy,
      closeDate,
      partiesCount: DEMO_PARTY_CLOSINGS.length,
      accountsCount: accounts.length,
      totalReceivables,
      totalPayables,
      totalCashBank,
    })
    setExecuting(false)

    if (!res.success) {
      setBanner({ type: "err", msg: res.error ?? "Carry-forward failed." })
      return
    }

    setClosedFys((prev) => [...prev, rolloverKey])
    setBanner({
      type: "ok",
      msg: `Locked ${fromFy} and carried forward opening balances to ${toFy} (effective ${res.newFyStartDate}): ${res.partiesCarried} parties + ${res.accountsCarried} Cash/Bank accounts rolled over with zero balance drift.`,
    })
  }

  return (
    <div className="rounded-xl border bg-card p-6 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2">
            <CalendarCheck2 className="h-5 w-5 text-primary" />
            Financial Year Opening Balance Carry-Forward (1 Apr – 31 Mar)
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Snapshots closing balances of every Party and Cash/Bank account into the next FY&apos;s opening balance with strict idempotency &amp; period locking.
          </p>
        </div>
        {alreadyClosed && (
          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 gap-1 self-start">
            <Lock className="h-3 w-3" /> {fromFy} Locked &amp; Rolled Over
          </Badge>
        )}
      </div>

      {banner && (
        <div
          className={`rounded-lg border p-3.5 text-sm flex items-start gap-2 ${
            banner.type === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <span>{banner.msg}</span>
        </div>
      )}

      {/* Period Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div className="space-y-1">
          <label className="text-xs font-medium">Closing Financial Year</label>
          <select
            value={fromFy}
            onChange={(e) => {
              const v = e.target.value
              setFromFy(v)
              setToFy(v === "FY 2024-25" ? "FY 2025-26" : "FY 2026-27")
              setCloseDate(v === "FY 2024-25" ? "2025-03-31" : "2026-03-31")
            }}
            className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="FY 2024-25">FY 2024-25 (Ends 31 Mar 2025)</option>
            <option value="FY 2025-26">FY 2025-26 (Ends 31 Mar 2026)</option>
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">New Financial Year</label>
          <div className="h-9 rounded-md border bg-muted/40 px-3 flex items-center text-sm font-semibold gap-2">
            <ArrowRight className="h-4 w-4 text-primary" /> {toFy}
          </div>
        </div>
        <Button
          disabled={!isAdmin || executing || alreadyClosed}
          onClick={handleCarryForward}
          className="h-9 gap-1.5"
        >
          <Lock className="h-4 w-4" />
          {alreadyClosed
            ? "Already Rolled Over"
            : executing
              ? "Carrying Forward…"
              : `Carry Forward to ${toFy}`}
        </Button>
      </div>

      {/* Preview Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border overflow-hidden">
          <div className="bg-muted/50 px-3.5 py-2 text-xs font-semibold flex justify-between">
            <span>Party Closing → Opening Balances ({DEMO_PARTY_CLOSINGS.length})</span>
            <span className="text-emerald-700">Dr: {formatINR(totalReceivables)}</span>
          </div>
          <div className="divide-y text-xs">
            {DEMO_PARTY_CLOSINGS.map((p) => (
              <div key={p.id} className="px-3.5 py-2 flex items-center justify-between">
                <div>
                  <span className="font-medium">{p.name}</span>
                  <span className="text-muted-foreground ml-1.5">({p.type})</span>
                </div>
                <span
                  className={`font-semibold tabular-nums ${
                    p.closingBalance >= 0 ? "text-emerald-600" : "text-amber-600"
                  }`}
                >
                  {formatINR(Math.abs(p.closingBalance))} {p.closingBalance >= 0 ? "Dr" : "Cr"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border overflow-hidden">
          <div className="bg-muted/50 px-3.5 py-2 text-xs font-semibold flex justify-between">
            <span>Cash &amp; Bank Closing → Opening ({accounts.length})</span>
            <span className="text-blue-700">Total: {formatINR(totalCashBank)}</span>
          </div>
          <div className="divide-y text-xs">
            {accounts.map((a) => (
              <div key={a.id} className="px-3.5 py-2 flex items-center justify-between">
                <span className="font-medium">{a.accountName}</span>
                <span className="font-semibold text-blue-600 tabular-nums">
                  {formatINR(a.currentBalance)} Dr
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
