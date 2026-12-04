import { headers } from "next/headers"

export interface RateLimitRule {
  limit: number
  windowMs: number
}

export interface RateLimitResult {
  allowed: boolean
  limit: number
  remaining: number
  resetAtMs: number
  retryAfterSec: number
}

export const RATE_LIMIT_RULES = {
  auth_login: { limit: 8, windowMs: 60_000 },
  auth_signup: { limit: 5, windowMs: 300_000 },
  auth_reset: { limit: 4, windowMs: 300_000 },
  auth_invite: { limit: 15, windowMs: 60_000 },
  api_support: { limit: 25, windowMs: 60_000 },
  api_webhook: { limit: 120, windowMs: 60_000 },
  api_cron: { limit: 10, windowMs: 60_000 },
  api_public_order: { limit: 12, windowMs: 60_000 },
  financial_mutation: { limit: 60, windowMs: 60_000 },
} as const satisfies Record<string, RateLimitRule>

export type RateLimitBucket = keyof typeof RATE_LIMIT_RULES

// Sliding-window timestamp store (persists across hot requests within a server instance)
const store = new Map<string, number[]>()
let lastPruneAt = Date.now()

function pruneExpiredBuckets(now: number) {
  if (now - lastPruneAt < 60_000) return
  lastPruneAt = now
  const maxWindow = 300_000
  for (const [key, timestamps] of store.entries()) {
    const kept = timestamps.filter((t) => now - t < maxWindow)
    if (kept.length === 0) store.delete(key)
    else store.set(key, kept)
  }
}

/**
 * Checks & records a sliding-window rate limit hit for `bucket:identifier`.
 */
export function checkRateLimit(
  bucket: RateLimitBucket,
  identifier: string
): RateLimitResult {
  const rule = RATE_LIMIT_RULES[bucket]
  const now = Date.now()
  pruneExpiredBuckets(now)

  const key = `${bucket}:${identifier.toLowerCase().trim() || "anon"}`
  const existing = store.get(key) ?? []
  const recent = existing.filter((t) => now - t < rule.windowMs)

  if (recent.length >= rule.limit) {
    const oldest = recent[0] ?? now
    const resetAtMs = oldest + rule.windowMs
    const retryAfterSec = Math.max(1, Math.ceil((resetAtMs - now) / 1000))
    store.set(key, recent)
    return {
      allowed: false,
      limit: rule.limit,
      remaining: 0,
      resetAtMs,
      retryAfterSec,
    }
  }

  recent.push(now)
  store.set(key, recent)

  return {
    allowed: true,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - recent.length),
    resetAtMs: now + rule.windowMs,
    retryAfterSec: 0,
  }
}

export function extractIpFromRequest(request: Request): string {
  const xff = request.headers.get("x-forwarded-for")
  if (xff) return xff.split(",")[0]?.trim() || "unknown"
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("cf-connecting-ip") ||
    "unknown"
  )
}

export async function getServerActionClientIp(): Promise<string> {
  try {
    const hdrs = await headers()
    const xff = hdrs.get("x-forwarded-for")
    if (xff) return xff.split(",")[0]?.trim() || "unknown"
    return hdrs.get("x-real-ip") || hdrs.get("cf-connecting-ip") || "local"
  } catch {
    return "local"
  }
}

export function rateLimitHeaders(res: RateLimitResult): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(res.limit),
    "X-RateLimit-Remaining": String(res.remaining),
    "X-RateLimit-Reset": String(Math.ceil(res.resetAtMs / 1000)),
    ...(res.allowed ? {} : { "Retry-After": String(res.retryAfterSec) }),
  }
}
