import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { captureException } from "@/lib/observability/logger"
import {
  checkRateLimit,
  extractIpFromRequest,
  rateLimitHeaders,
} from "@/lib/security/rate-limit"
import { sanitizeText } from "@/lib/security/input-guard"

/**
 * Client Error Telemetry Intake (`POST /api/telemetry/error`)
 * Called automatically by Next.js `error.tsx` & `global-error.tsx` boundaries.
 */
export async function POST(request: Request) {
  const rl = checkRateLimit("api_support", `telemetry:${extractIpFromRequest(request)}`)
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Telemetry rate limit exceeded." },
      { status: 429, headers: rateLimitHeaders(rl) }
    )
  }

  try {
    const body = (await request.json()) as {
      message?: string
      stack?: string
      route?: string
      digest?: string
      source?: "client" | "server"
    }

    const message = sanitizeText(body.message || "Unhandled client error", 500)
    const route = sanitizeText(body.route || "/", 200)
    const digest = body.digest ? sanitizeText(body.digest, 64) : undefined
    const stack = body.stack ? sanitizeText(body.stack, 1500) : undefined

    const errObj = new Error(message)
    if (stack) errObj.stack = stack

    const captured = await captureException(errObj, {
      source: body.source === "server" ? "server" : "client",
      route,
      digest,
      meta: {
        userAgent: sanitizeText(request.headers.get("user-agent") ?? "", 200),
      },
    })

    // Best-effort persistence to Postgres `system_error_logs` if migration 019 is applied
    try {
      const supabase = await createClient()
      await supabase.from("system_error_logs").insert({
        level: captured.level,
        source: captured.source,
        route: captured.route,
        message: captured.message,
        stack_preview: captured.stackPreview ?? null,
        digest: captured.digest ?? null,
        fingerprint: captured.fingerprint,
      })
    } catch {
      // Non-blocking if migration 019 isn't applied yet
    }

    return NextResponse.json({
      ok: true,
      eventId: captured.id,
      fingerprint: captured.fingerprint,
    })
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid telemetry payload" }, { status: 400 })
  }
}
