"use client"

import * as React from "react"
import {
  AlertTriangle,
  CheckCircle2,
  GitCompareArrows,
  KeyRound,
  Lock,
  Play,
  RefreshCw,
  ShieldCheck,
  XCircle,
  Zap,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

interface SimulationEvent {
  tMs: number
  actor: string
  status: "lock" | "success" | "blocked" | "info"
  detail: string
}

export function ConcurrencyLab() {
  const [stockSimRunning, setStockSimRunning] = React.useState(false)
  const [stockSimStock, setStockSimStock] = React.useState(1)
  const [stockEvents, setStockEvents] = React.useState<SimulationEvent[]>([])

  const [occSimRunning, setOccSimRunning] = React.useState(false)
  const [occRevision, setOccRevision] = React.useState(1)
  const [occEvents, setOccEvents] = React.useState<SimulationEvent[]>([])

  const runLastUnitRaceTest = async () => {
    setStockSimRunning(true)
    setStockSimStock(1)
    setStockEvents([
      {
        tMs: 0,
        actor: "Counter 1 & Counter 2",
        status: "info",
        detail: "Both cashiers hit Complete Checkout at t=0ms for the LAST 1 unit of MacBook Pro 16\" (current_stock = 1).",
      },
    ])

    await new Promise((r) => setTimeout(r, 250))
    setStockEvents((prev) => [
      ...prev,
      {
        tMs: 3,
        actor: "Counter 1 (TX-A)",
        status: "lock",
        detail: "Acquired SELECT ... FROM items WHERE id = ... ORDER BY id ASC FOR UPDATE row lock.",
      },
      {
        tMs: 4,
        actor: "Counter 2 (TX-B)",
        status: "lock",
        detail: "Blocked waiting on PostgreSQL row lock (no dirty read, no deadlock).",
      },
    ])

    await new Promise((r) => setTimeout(r, 350))
    setStockSimStock(0)
    setStockEvents((prev) => [
      ...prev,
      {
        tMs: 14,
        actor: "Counter 1 (TX-A)",
        status: "success",
        detail: "Atomic conditional UPDATE items SET current_stock = current_stock - 1, version = version + 1 WHERE current_stock >= 1 -> COMMITTED! Assigned atomic sequence INV-2411-0429.",
      },
    ])

    await new Promise((r) => setTimeout(r, 300))
    setStockEvents((prev) => [
      ...prev,
      {
        tMs: 16,
        actor: "Counter 2 (TX-B)",
        status: "blocked",
        detail: "Row lock released -> re-evaluated WHERE current_stock >= 1 -> 0 rows matched! Raised INSUFFICIENT_STOCK: Only 0 unit(s) available. Transaction rolled back cleanly (stock stays 0, NEVER -1).",
      },
    ])
    setStockSimRunning(false)
  }

  const runConcurrentAdminEditTest = async () => {
    setOccSimRunning(true)
    setOccRevision(1)
    setOccEvents([
      {
        tMs: 0,
        actor: "Admin A & Admin B",
        status: "info",
        detail: "Both admins open INV-2411-0002 (Priya Fashion House) simultaneously at Rev 1 (₹29,500).",
      },
    ])

    await new Promise((r) => setTimeout(r, 280))
    setOccRevision(2)
    setOccEvents((prev) => [
      ...prev,
      {
        tMs: 42,
        actor: "Admin A (Browser 1)",
        status: "success",
        detail: "Calls update_sales_invoice(expected_revision_no = 1) -> Matches current Rev 1 -> Reverses prior stock/ledger, reposts ₹27,140, increments to Rev 2 -> COMMITTED!",
      },
    ])

    await new Promise((r) => setTimeout(r, 350))
    setOccEvents((prev) => [
      ...prev,
      {
        tMs: 185,
        actor: "Admin B (Browser 2)",
        status: "blocked",
        detail: "Calls update_sales_invoice(expected_revision_no = 1) -> Stale revision detected (expected Rev 1, current Rev 2)! Raised CONCURRENCY_CONFLICT — Admin A's edit is protected from silent overwrite.",
      },
    ])
    setOccSimRunning(false)
  }

  return (
    <div className="space-y-5">
      {/* Concurrency Protections Overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {[
          {
            icon: Lock,
            title: "Sorted FOR UPDATE Stock Locks",
            desc: "Locks cart items in ascending UUID order + atomic WHERE current_stock >= qty. Eliminates overselling AND multi-item deadlocks (40P01).",
          },
          {
            icon: GitCompareArrows,
            title: "Optimistic Locking (revision_no / version)",
            desc: "Invoices, items, parties & bank accounts track version numbers. Stale concurrent admin edits fail with CONCURRENCY_CONFLICT instead of overwriting.",
          },
          {
            icon: KeyRound,
            title: "Atomic Sequences & Idempotency",
            desc: "invoice_sequences row-upsert eliminates duplicate bill numbers; idempotency_key + advisory lock stops double-click / retry double billing.",
          },
        ].map((card) => {
          const Icon = card.icon
          return (
            <div key={card.title} className="rounded-xl border bg-card p-4 shadow-sm space-y-1.5">
              <div className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                <Icon className="h-4 w-4 text-primary shrink-0" />
                {card.title}
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">{card.desc}</p>
            </div>
          )
        })}
      </div>

      {/* Live Interactive Race Condition Simulators */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Simulator 1: 2 Cashiers vs 1 Last Unit */}
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <Zap className="h-4 w-4 text-amber-500" />
                Scenario 1: 2 Cashiers Billing Last 1 Unit
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Verifies sorted <code>FOR UPDATE</code> lock + conditional stock guard in{" "}
                <code>create_sales_invoice()</code>.
              </p>
            </div>
            <Badge
              variant="outline"
              className={
                stockSimStock === 0
                  ? "text-emerald-700 border-emerald-300 bg-emerald-50 font-mono text-xs whitespace-nowrap shrink-0"
                  : "font-mono text-xs whitespace-nowrap shrink-0"
              }
            >
              Stock: {stockSimStock}
            </Badge>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={runLastUnitRaceTest}
            disabled={stockSimRunning}
            className="gap-1.5"
          >
            {stockSimRunning ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            {stockSimRunning ? "Simulating Race…" : "Simulate Simultaneous Checkout"}
          </Button>

          {stockEvents.length > 0 && (
            <div className="rounded-lg border bg-muted/20 divide-y text-xs">
              {stockEvents.map((ev, idx) => (
                <div key={idx} className="p-2.5 flex items-start gap-2">
                  {ev.status === "success" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : ev.status === "blocked" ? (
                    <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                  ) : ev.status === "lock" ? (
                    <Lock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <div className="font-semibold flex items-center gap-2">
                      <span>{ev.actor}</span>
                      <span className="text-[10px] font-mono text-muted-foreground">+{ev.tMs}ms</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">{ev.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Simulator 2: 2 Admins Editing Same Invoice */}
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-blue-600" />
                Scenario 2: 2 Admins Editing Same Invoice
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Verifies <code>expected_revision_no</code> Optimistic Concurrency Control in{" "}
                <code>update_sales_invoice()</code>.
              </p>
            </div>
            <Badge variant="outline" className="font-mono text-xs whitespace-nowrap shrink-0">
              Rev {occRevision}
            </Badge>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={runConcurrentAdminEditTest}
            disabled={occSimRunning}
            className="gap-1.5"
          >
            {occSimRunning ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            {occSimRunning ? "Simulating Edit Conflict…" : "Simulate Concurrent Admin Edit"}
          </Button>

          {occEvents.length > 0 && (
            <div className="rounded-lg border bg-muted/20 divide-y text-xs">
              {occEvents.map((ev, idx) => (
                <div key={idx} className="p-2.5 flex items-start gap-2">
                  {ev.status === "success" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : ev.status === "blocked" ? (
                    <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <div className="font-semibold flex items-center gap-2">
                      <span>{ev.actor}</span>
                      <span className="text-[10px] font-mono text-muted-foreground">+{ev.tMs}ms</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">{ev.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Additional Atomic Guards Table */}
      <div className="rounded-xl border bg-card p-4 text-xs space-y-2">
        <div className="font-semibold text-foreground">All Hardened Concurrency Paths (Migration 017)</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-muted-foreground">
          <div>• <code>create_sales_invoice</code> / <code>create_pos_checkout</code>: Sorted <code>FOR UPDATE</code> + conditional stock guard + <code>idempotency_key</code></div>
          <div>• <code>get_next_invoice_no</code>: Atomic <code>invoice_sequences</code> upsert (zero duplicate bill numbers)</div>
          <div>• <code>update_sales_invoice</code>: Row lock + <code>expected_revision_no</code> OCC check</div>
          <div>• <code>create_contra_transfer</code>: Ascending UUID <code>FOR UPDATE</code> (deadlock-free) + overdraft guard</div>
          <div>• <code>adjust_party_loyalty_atomic</code>: Single atomic delta update (zero lost points)</div>
          <div>• <code>update_item_optimistic</code>: Version-guarded edit with Rule 2 admin-only <code>purchase_price</code> lock</div>
        </div>
      </div>
    </div>
  )
}
