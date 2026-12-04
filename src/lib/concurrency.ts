export type ConcurrencyErrorCode =
  | "INSUFFICIENT_STOCK"
  | "CONCURRENCY_CONFLICT"
  | "INSUFFICIENT_BALANCE"
  | "INSUFFICIENT_LOYALTY"
  | "DEADLOCK_DETECTED"
  | "LOCK_TIMEOUT"

export interface ParsedConcurrencyError {
  isConcurrencyError: boolean
  code?: ConcurrencyErrorCode
  message: string
}

/**
 * Parses PostgreSQL / Supabase RPC concurrency exceptions so server actions NEVER
 * swallow stock oversells, optimistic-lock edit collisions, or overdraft errors.
 */
export function parseConcurrencyError(err: unknown): ParsedConcurrencyError {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : String(err ?? "")

  const pgCode =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code: unknown }).code)
      : ""

  if (raw.includes("INSUFFICIENT_STOCK:")) {
    return {
      isConcurrencyError: true,
      code: "INSUFFICIENT_STOCK",
      message: raw.split("INSUFFICIENT_STOCK:")[1]?.trim() || raw,
    }
  }
  if (raw.includes("CONCURRENCY_CONFLICT:")) {
    return {
      isConcurrencyError: true,
      code: "CONCURRENCY_CONFLICT",
      message: raw.split("CONCURRENCY_CONFLICT:")[1]?.trim() || raw,
    }
  }
  if (raw.includes("INSUFFICIENT_BALANCE:")) {
    return {
      isConcurrencyError: true,
      code: "INSUFFICIENT_BALANCE",
      message: raw.split("INSUFFICIENT_BALANCE:")[1]?.trim() || raw,
    }
  }
  if (raw.includes("INSUFFICIENT_LOYALTY:")) {
    return {
      isConcurrencyError: true,
      code: "INSUFFICIENT_LOYALTY",
      message: raw.split("INSUFFICIENT_LOYALTY:")[1]?.trim() || raw,
    }
  }
  if (pgCode === "40P01" || raw.toLowerCase().includes("deadlock detected")) {
    return {
      isConcurrencyError: true,
      code: "DEADLOCK_DETECTED",
      message: "Another terminal was updating the same inventory simultaneously. Please retry.",
    }
  }
  if (pgCode === "55P03") {
    return {
      isConcurrencyError: true,
      code: "LOCK_TIMEOUT",
      message: "Record is currently locked by another cashier/admin. Please retry in a moment.",
    }
  }

  return { isConcurrencyError: false, message: raw }
}

/**
 * Generates a collision-resistant client idempotency key for POS & invoice checkouts
 * so double-clicks or flaky retries never bill a customer twice.
 */
export function generateIdempotencyKey(prefix = "txn"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
