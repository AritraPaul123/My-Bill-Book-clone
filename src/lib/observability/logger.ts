export type LogLevel = "info" | "warn" | "error" | "security"
export type ErrorSource = "server" | "client" | "api" | "rpc"

export interface CapturedErrorEvent {
  id: string
  level: LogLevel
  source: ErrorSource
  route: string
  message: string
  digest?: string
  fingerprint: string
  stackPreview?: string
  meta?: Record<string, unknown>
  timestamp: string
}

const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|authorization|cookie|api_?key|purchase_price|bank_account|ifsc|credit_card|cvv)/i

/**
 * Recursively strips secret/credential/PII keys before emitting structured logs
 * (enforces AGENTS.md Rule 2 zero purchase_price leakage in telemetry too).
 */
export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value
  if (typeof value === "string") {
    return value.length > 600 ? `${value.slice(0, 600)}…` : value
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactSensitiveData(item, depth + 1))
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]"
      } else {
        out[k] = redactSensitiveData(v, depth + 1)
      }
    }
    return out
  }
  return value
}

// Bounded in-memory ring buffer of recent errors/security events for instant Admin inspection
const MAX_RECENT_EVENTS = 100
const recentEvents: CapturedErrorEvent[] = []

function pushRecentEvent(event: CapturedErrorEvent) {
  recentEvents.unshift(event)
  if (recentEvents.length > MAX_RECENT_EVENTS) {
    recentEvents.length = MAX_RECENT_EVENTS
  }
}

export function getRecentObservabilityEvents(limit = 50): CapturedErrorEvent[] {
  return recentEvents.slice(0, Math.min(limit, MAX_RECENT_EVENTS))
}

function buildFingerprint(source: string, route: string, message: string): string {
  // Pure Edge- & Node-compatible FNV-1a 64-bit-ish fingerprint (no Node `crypto` import needed)
  const input = `${source}:${route}:${message.slice(0, 140)}`
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 0x01000193)
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(4, "0").slice(0, 4)}`
}

function emitJsonLog(level: LogLevel, event: string, meta?: Record<string, unknown>) {
  const entry = {
    ts: new Date().toISOString(),
    service: "mybillbook",
    level,
    event,
    ...(meta ? { meta: redactSensitiveData(meta) } : {}),
  }

  const serialized = JSON.stringify(entry)
  if (level === "error") console.error(serialized)
  else if (level === "warn" || level === "security") console.warn(serialized)
  else console.log(serialized)
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => emitJsonLog("info", event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => emitJsonLog("warn", event, meta),
  error: (event: string, meta?: Record<string, unknown>) => emitJsonLog("error", event, meta),
  security: (event: string, meta?: Record<string, unknown>) => {
    emitJsonLog("security", event, meta)
    pushRecentEvent({
      id: `sec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      level: "security",
      source: "server",
      route: String(meta?.route ?? "/"),
      message: event,
      fingerprint: buildFingerprint("security", String(meta?.route ?? "/"), event),
      meta: redactSensitiveData(meta) as Record<string, unknown> | undefined,
      timestamp: new Date().toISOString(),
    })
  },
}

async function forwardErrorWebhook(event: CapturedErrorEvent) {
  const url = process.env.ERROR_WEBHOOK_URL?.trim()
  if (!url || !url.startsWith("https://")) return
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: `🚨 [myBillBook ${event.level.toUpperCase()}] (${event.source}) ${event.route}: ${event.message}`,
        event,
      }),
    })
  } catch {
    // Non-blocking alerting
  }
}

/**
 * Captures server, API, RPC, or client exceptions into structured JSON logs,
 * the in-memory admin observability ring buffer, and optional webhook alerting.
 */
export async function captureException(
  err: unknown,
  context: {
    source: ErrorSource
    route: string
    digest?: string
    level?: LogLevel
    meta?: Record<string, unknown>
  }
): Promise<CapturedErrorEvent> {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "Unknown runtime exception"
  const stackPreview =
    err instanceof Error && err.stack
      ? err.stack.split("\n").slice(0, 4).join("\n")
      : undefined

  const event: CapturedErrorEvent = {
    id: `err-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    level: context.level ?? "error",
    source: context.source,
    route: context.route.slice(0, 200),
    message: message.slice(0, 500),
    digest: context.digest,
    fingerprint: buildFingerprint(context.source, context.route, message),
    stackPreview,
    meta: context.meta
      ? (redactSensitiveData(context.meta) as Record<string, unknown>)
      : undefined,
    timestamp: new Date().toISOString(),
  }

  emitJsonLog(event.level, event.message, {
    id: event.id,
    source: event.source,
    route: event.route,
    digest: event.digest,
    fingerprint: event.fingerprint,
    ...event.meta,
  })

  pushRecentEvent(event)
  await forwardErrorWebhook(event)

  return event
}
