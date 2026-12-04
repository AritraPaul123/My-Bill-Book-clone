"use client"

import * as React from "react"
import { RefreshCw, WifiOff } from "lucide-react"

/**
 * Reliable Network Connectivity Banner:
 * Never blindly trusts `navigator.onLine === false` (which frequently gives false
 * negatives on macOS/Chrome after sleep, VPN switches, or localhost).
 * Confirms actual connectivity against `/api/health` before showing the banner.
 */
export function NetworkStatusBanner() {
  const [isOffline, setIsOffline] = React.useState(false)
  const [checking, setChecking] = React.useState(false)

  const verifyConnectivity = React.useCallback(async () => {
    setChecking(true)
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 3500)
    try {
      const res = await fetch("/api/health", {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      })
      // Any HTTP response from our server means network connectivity is alive
      setIsOffline(!res)
    } catch {
      setIsOffline(true)
    } finally {
      window.clearTimeout(timer)
      setChecking(false)
    }
  }, [])

  React.useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false)
      verifyConnectivity()
    }
    const handleOffline = () => {
      // Confirm via actual fetch before displaying offline banner
      verifyConnectivity()
    }
    const handleFocus = () => {
      if (isOffline) verifyConnectivity()
    }

    // Only probe initially if browser claims offline
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      verifyConnectivity()
    }

    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    window.addEventListener("focus", handleFocus)

    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
      window.removeEventListener("focus", handleFocus)
    }
  }, [isOffline, verifyConnectivity])

  // Auto re-check every 10s while offline so banner clears automatically once reconnected
  React.useEffect(() => {
    if (!isOffline) return
    const id = window.setInterval(verifyConnectivity, 10_000)
    return () => window.clearInterval(id)
  }, [isOffline, verifyConnectivity])

  if (!isOffline) return null

  return (
    <div className="sticky top-0 z-50 flex items-center justify-center gap-3 bg-rose-600 px-4 py-2 text-xs md:text-sm font-semibold text-white shadow-md animate-in slide-in-from-top duration-300">
      <WifiOff className="h-4 w-4 shrink-0 animate-pulse" />
      <span>
        Internet disconnected. Please check your internet connection and try again.
      </span>
      <button
        type="button"
        onClick={verifyConnectivity}
        disabled={checking}
        className="inline-flex items-center gap-1 rounded bg-white/15 hover:bg-white/25 px-2.5 py-0.5 text-xs font-medium transition-colors"
      >
        <RefreshCw className={`h-3 w-3 ${checking ? "animate-spin" : ""}`} />
        {checking ? "Checking…" : "Retry"}
      </button>
    </div>
  )
}
