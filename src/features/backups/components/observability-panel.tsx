"use client"

import * as React from "react"
import {
  Activity,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Globe,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import type { UserRole } from "@/components/layout/layout-store"
import type { StartupEnvReport } from "@/lib/env"
import type { CapturedErrorEvent } from "@/lib/observability/logger"
import {
  getObservabilityStatusAction,
  triggerTestObservabilityEventAction,
} from "../actions/observability"

interface HealthApiPayload {
  status: "ok" | "degraded"
  uptimeSeconds: number
  responseMs: number
  protocol: string
  sslActive: boolean
  database: {
    status: string
    latencyMs: number | null
    detail: string
  }
}

interface ObservabilityPanelProps {
  orgId: string
  callerRole: UserRole
  onNotify: (type: "ok" | "err", text: string) => void
}

export function ObservabilityPanel({
  orgId,
  callerRole,
  onNotify,
}: ObservabilityPanelProps) {
  const [loading, setLoading] = React.useState(true)
  const [testing, setTesting] = React.useState(false)
  const [envReport, setEnvReport] = React.useState<StartupEnvReport | null>(null)
  const [events, setEvents] = React.useState<CapturedErrorEvent[]>([])
  const [health, setHealth] = React.useState<HealthApiPayload | null>(null)

  const refreshAll = React.useCallback(async () => {
    setLoading(true)
    const [obsRes, healthRes] = await Promise.all([
      getObservabilityStatusAction(orgId, callerRole),
      fetch("/api/health", { cache: "no-store" })
        .then((r) => r.json() as Promise<HealthApiPayload>)
        .catch(() => null),
    ])

    if (obsRes.success) {
      setEnvReport(obsRes.envReport ?? null)
      setEvents(obsRes.recentEvents ?? [])
    }
    if (healthRes) setHealth(healthRes)
    setLoading(false)
  }, [orgId, callerRole])

  React.useEffect(() => {
    refreshAll()
  }, [refreshAll])

  const handleTestAlert = async () => {
    setTesting(true)
    const res = await triggerTestObservabilityEventAction(orgId, callerRole)
    setTesting(false)
    if (!res.success || !res.event) {
      onNotify("err", res.error ?? "Failed to emit test alert.")
      return
    }
    setEvents((prev) => [res.event!, ...prev])
    onNotify(
      "ok",
      `Test event captured (${res.event.fingerprint}) with automatic secret/purchase_price redaction.`
    )
  }

  return (
    <div className="space-y-5">
      {/* Live Health Probe & SSL/Domain Readiness Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border bg-card p-4 shadow-sm space-y-1">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-emerald-600" />
            Health Probe (/api/health)
          </div>
          <div className="text-base font-bold flex items-center gap-2">
            {health?.status === "ok" ? (
              <span className="text-emerald-700">200 Healthy</span>
            ) : (
              <span className="text-amber-600">Degraded</span>
            )}
          </div>
          <div className="text-[11px] font-mono text-muted-foreground">
            DB Latency: {health?.database.latencyMs !== null && health?.database.latencyMs !== undefined ? `${health.database.latencyMs}ms` : "—"} • Uptime: {health?.uptimeSeconds ?? 0}s
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm space-y-1">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Lock className="h-4 w-4 text-blue-600" />
            Domain &amp; SSL / HSTS
          </div>
          <div className="text-base font-bold">
            {health?.sslActive ? (
              <span className="text-emerald-700">HTTPS + HSTS</span>
            ) : (
              <span className="text-amber-600">Local HTTP</span>
            )}
          </div>
          <div className="text-[11px] text-muted-foreground">
            HSTS preload + Mumbai <code>bom1</code> ready in <code>vercel.json</code>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm space-y-1">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Server className="h-4 w-4 text-indigo-600" />
            Startup Env Check
          </div>
          <div className="text-base font-bold">
            {envReport?.valid ? (
              <span className="text-emerald-700">Core Valid</span>
            ) : (
              <span className="text-destructive">Missing Core Env</span>
            )}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Validated via <code>src/instrumentation.ts</code> on boot
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm space-y-1">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Globe className="h-4 w-4 text-purple-600" />
            Error Tracking
          </div>
          <div className="text-base font-bold tabular-nums">{events.length} Captured</div>
          <div className="text-[11px] text-muted-foreground">
            Auto-redacts tokens, secrets &amp; <code>purchase_price</code>
          </div>
        </div>
      </div>

      {/* Startup Environment Variable Validation Matrix */}
      <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Environment Variable Validation Matrix (Masked)
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Verified on server startup via <code>src/lib/env.ts</code>. Secret values are never transmitted to the browser.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1"
              onClick={refreshAll}
              disabled={loading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Re-check
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs gap-1"
              onClick={handleTestAlert}
              disabled={testing}
            >
              <BellRing className="h-3.5 w-3.5" />
              {testing ? "Emitting…" : "Test Error Capture"}
            </Button>
          </div>
        </div>

        <div className="divide-y rounded-lg border">
          {(envReport?.checks ?? []).map((chk) => (
            <div
              key={chk.key}
              className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-0.5">
                <div className="font-mono font-semibold flex items-center gap-2">
                  <span>{chk.key}</span>
                  <Badge variant="outline" className="text-[10px] font-sans">
                    {chk.group}
                  </Badge>
                </div>
                <div className="text-[11px] text-muted-foreground">{chk.detail}</div>
              </div>
              <Badge
                variant="outline"
                className={
                  chk.status === "ok"
                    ? "text-emerald-700 border-emerald-300 bg-emerald-50 text-[11px] whitespace-nowrap shrink-0"
                    : chk.status === "missing_required"
                      ? "text-red-700 border-red-300 bg-red-50 text-[11px] whitespace-nowrap shrink-0"
                      : chk.status === "warning"
                        ? "text-amber-700 border-amber-300 bg-amber-50 text-[11px] whitespace-nowrap shrink-0"
                        : "text-muted-foreground text-[11px] whitespace-nowrap shrink-0"
                }
              >
                {chk.status === "ok"
                  ? "Configured"
                  : chk.status === "missing_required"
                    ? "Required Missing"
                    : chk.status === "warning"
                      ? "Recommended in Prod"
                      : "Optional"}
              </Badge>
            </div>
          ))}
        </div>
      </div>

      {/* Live Captured Error & Security Events */}
      <div className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold">Recent Server &amp; Client Telemetry Events</h3>
            <p className="text-xs text-muted-foreground">
              Captured automatically by <code>src/instrumentation.ts</code>, <code>error.tsx</code>, and <code>/api/telemetry/error</code>.
            </p>
          </div>
        </div>

        {events.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground flex flex-col items-center gap-1.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <span>Zero runtime errors captured since server startup. Click &quot;Test Error Capture&quot; above to verify logging &amp; redaction.</span>
          </div>
        ) : (
          <div className="divide-y rounded-lg border text-xs">
            {events.map((ev) => (
              <div key={ev.id} className="p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <Badge variant="outline" className="uppercase font-mono text-[10px]">
                      {ev.level} · {ev.source}
                    </Badge>
                    <span className="font-mono text-[11px] text-muted-foreground">{ev.route}</span>
                  </div>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    #{ev.fingerprint} • {new Date(ev.timestamp).toLocaleTimeString("en-IN")}
                  </span>
                </div>
                <div className="font-medium text-foreground">{ev.message}</div>
                {ev.meta && (
                  <pre className="text-[10px] font-mono bg-muted/40 rounded p-2 overflow-x-auto text-muted-foreground">
                    {JSON.stringify(ev.meta)}
                  </pre>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
