import type { UserRole } from "@/components/layout/layout-store"

export interface FinancialLineInput {
  itemName?: string
  quantity: number
  unitPrice: number
  discountPct: number
  taxRate: number
}

export interface GuardrailResult {
  valid: boolean
  error?: string
}

const MAX_QTY = 1_000_000
const MAX_UNIT_PRICE = 100_000_000 // ₹10 Cr per unit sanity ceiling
const MAX_GST_RATE = 28

/**
 * Role-based maximum line discount ceiling (prevents salesman client-side discount tampering).
 * Admins & Super Admins can grant up to 100%; Partners up to 50%; Salesmen up to 25%.
 */
export function getMaxDiscountPctForRole(role?: UserRole | null): number {
  if (!role || role === "main_super_admin" || role === "super_admin" || role === "admin") return 100
  if (role === "store_manager") return 30
  if (role === "partner") return 50
  return 25
}

/**
 * Validates every invoice / POS / purchase line item on the server:
 * - Blocks empty line items
 * - Blocks zero, negative, NaN, or Infinity quantities (prevents negative-qty stock inflation)
 * - Blocks negative unit prices
 * - Blocks negative or >100% (or >role ceiling) tampered discount percentages
 * - Blocks negative or >28% tampered GST rates
 */
export function validateLineItemsGuardrail(
  items: FinancialLineInput[],
  options?: {
    role?: UserRole | null
    enforceRoleDiscountCap?: boolean
  }
): GuardrailResult {
  if (!Array.isArray(items) || items.length === 0) {
    return { valid: false, error: "At least one line item is required." }
  }
  if (items.length > 500) {
    return { valid: false, error: "A single document cannot exceed 500 line items." }
  }

  const maxDisc = options?.enforceRoleDiscountCap
    ? getMaxDiscountPctForRole(options.role)
    : 100

  for (let i = 0; i < items.length; i++) {
    const line = items[i]
    const label = line.itemName?.trim() || `Line #${i + 1}`

    if (typeof line.quantity !== "number" || !Number.isFinite(line.quantity) || line.quantity <= 0) {
      return {
        valid: false,
        error: `Invalid quantity on "${label}": quantity must be strictly greater than 0.`,
      }
    }
    if (line.quantity > MAX_QTY) {
      return {
        valid: false,
        error: `Quantity on "${label}" exceeds the maximum allowed limit (${MAX_QTY}).`,
      }
    }

    if (typeof line.unitPrice !== "number" || !Number.isFinite(line.unitPrice) || line.unitPrice < 0) {
      return {
        valid: false,
        error: `Invalid unit price on "${label}": price cannot be negative.`,
      }
    }
    if (line.unitPrice > MAX_UNIT_PRICE) {
      return {
        valid: false,
        error: `Unit price on "${label}" exceeds maximum allowed limit.`,
      }
    }

    if (
      typeof line.discountPct !== "number" ||
      !Number.isFinite(line.discountPct) ||
      line.discountPct < 0 ||
      line.discountPct > 100
    ) {
      return {
        valid: false,
        error: `Tampered discount on "${label}": discount percentage must be between 0% and 100%.`,
      }
    }

    if (line.discountPct > maxDisc) {
      return {
        valid: false,
        error: `Discount cap exceeded on "${label}": your role allows up to ${maxDisc}% discount (attempted ${line.discountPct}%).`,
      }
    }

    if (
      typeof line.taxRate !== "number" ||
      !Number.isFinite(line.taxRate) ||
      line.taxRate < 0 ||
      line.taxRate > MAX_GST_RATE
    ) {
      return {
        valid: false,
        error: `Invalid GST tax rate on "${label}": rate must be between 0% and ${MAX_GST_RATE}%.`,
      }
    }
  }

  return { valid: true }
}

export function validatePositiveAmount(amount: number, label = "Amount"): GuardrailResult {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return { valid: false, error: `${label} must be strictly greater than ₹0.` }
  }
  if (amount > MAX_UNIT_PRICE * 10) {
    return { valid: false, error: `${label} exceeds the maximum allowed transaction limit.` }
  }
  return { valid: true }
}

export function validateNonNegativeAmount(amount: number, label = "Amount"): GuardrailResult {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    return { valid: false, error: `${label} cannot be negative.` }
  }
  return { valid: true }
}

export function validatePaymentSplitsGuardrail(
  splits: Array<{ amount: number; mode: string }>,
  expectedTotal: number
): GuardrailResult {
  if (!Array.isArray(splits) || splits.length === 0) {
    return { valid: false, error: "At least one payment split is required." }
  }
  let sum = 0
  for (const sp of splits) {
    if (typeof sp.amount !== "number" || !Number.isFinite(sp.amount) || sp.amount <= 0) {
      return {
        valid: false,
        error: `Invalid payment split (${sp.mode}): split amount must be strictly greater than ₹0.`,
      }
    }
    sum += sp.amount
  }
  if (sum + 0.01 < expectedTotal) {
    return {
      valid: false,
      error: `Payment splits (₹${sum.toFixed(2)}) do not cover the bill total (₹${expectedTotal.toFixed(2)}).`,
    }
  }
  return { valid: true }
}

export function sanitizeText(value: unknown, maxLength = 500): string {
  if (typeof value !== "string") return ""
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, maxLength)
}
