import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Format any numerical currency value in Indian Rupee (INR - ₹) with en-IN numbering format.
 * Adheres strictly to Rule 4 in AGENTS.md.
 */
export function formatINR(
  amount: number | null | undefined,
  options?: {
    showDecimals?: boolean
    hideSymbol?: boolean
  }
): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return options?.hideSymbol ? "0" : "₹0"
  }

  const { showDecimals = true, hideSymbol = false } = options || {}

  const formatted = new Intl.NumberFormat("en-IN", {
    style: hideSymbol ? "decimal" : "currency",
    currency: "INR",
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(amount)

  return formatted
}
