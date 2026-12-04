import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { validateStartupEnv } from "@/lib/env"

const PROCESS_STARTED_AT = Date.now()

/**
 * Production Health & Readiness Endpoint (`GET /api/health`)
 * Suitable for Vercel Monitoring, UptimeRobot, BetterStack, and Cloudflare Health Checks.
 */
export async function GET(request: Request) {
  const started = Date.now()
  const envReport = validateStartupEnv({ forceRefresh: true })
  const proto =
    request.headers.get("x-forwarded-proto") ||
    new URL(request.url).protocol.replace(":", "")

  let dbStatus: "connected" | "degraded" | "unconfigured" = "unconfigured"
  let dbLatencyMs: number | null = null
  let dbDetail = "Supabase env vars missing"

  if (envReport.valid) {
    const dbStart = Date.now()
    try {
      const supabase = await createClient()
      // Lightweight read-only probe against organizations table (returns 0 rows cleanly under RLS)
      const { error } = await supabase.from("organizations").select("id").limit(1)
      dbLatencyMs = Date.now() - dbStart
      if (error && !error.message.includes("permission denied")) {
        dbStatus = "degraded"
        dbDetail = error.message
      } else {
        dbStatus = "connected"
        dbDetail = "PostgreSQL reachable"
      }
    } catch (err: unknown) {
      dbLatencyMs = Date.now() - dbStart
      dbStatus = "degraded"
      dbDetail = err instanceof Error ? err.message : "Database unreachable"
    }
  }

  const healthy = envReport.valid && dbStatus === "connected"

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      service: "myBillBook",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - PROCESS_STARTED_AT) / 1000),
      responseMs: Date.now() - started,
      protocol: proto,
      sslActive: proto === "https",
      env: {
        valid: envReport.valid,
        nodeEnv: envReport.nodeEnv,
        appUrl: envReport.appUrl,
        missingRequired: envReport.missingRequired,
        warnings: envReport.warnings,
      },
      database: {
        status: dbStatus,
        latencyMs: dbLatencyMs,
        detail: dbDetail,
      },
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  )
}
