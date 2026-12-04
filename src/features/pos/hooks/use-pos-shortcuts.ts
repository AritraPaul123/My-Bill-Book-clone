"use client"

import * as React from "react"

interface UsePOSShortcutsOptions {
  onFocusScan: () => void
  onHoldBill: () => void
  onOpenCheckout: () => void
  onClearCart: () => void
  onEscape: () => void
}

/**
 * High-speed keyboard-driven POS shortcuts:
 * - F2: Focus barcode / item_code scan bar
 * - F4: Hold current bill
 * - F8: Open Split Payment Checkout
 * - F9: Clear cart
 * - Escape: Close active modal/drawer
 */
export function usePOSShortcuts({
  onFocusScan,
  onHoldBill,
  onOpenCheckout,
  onClearCart,
  onEscape,
}: UsePOSShortcutsOptions) {
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault()
        onFocusScan()
      } else if (e.key === "F4") {
        e.preventDefault()
        onHoldBill()
      } else if (e.key === "F8") {
        e.preventDefault()
        onOpenCheckout()
      } else if (e.key === "F9") {
        e.preventDefault()
        onClearCart()
      } else if (e.key === "Escape") {
        onEscape()
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onFocusScan, onHoldBill, onOpenCheckout, onClearCart, onEscape])
}
