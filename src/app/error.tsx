"use client"

import * as React from "react"
import Link from "next/link"
import { AlertTriangle, RefreshCw, Home } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const [eventId, setEventId] = React.useState<string | null>(null)

  React.useEffect(() => {
    console.error("[myBillBook Error Boundary]", error)
    fetch("/api/telemetry/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: error.message || "Unhandled route error",
        stack: error.stack,
        digest: error.digest,
        route: typeof window !== "undefined" ? window.location.pathname : "/",
        source: "client",
      }),
    })
      .then((r) => r.json())
      .then((d: { eventId?: string }) => {
        if (d.eventId) setEventId(d.eventId)
      })
      .catch(() => null)
  }, [error])

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-xl border bg-card p-6 text-center shadow-sm space-y-4">
        <div className="mx-auto h-12 w-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-foreground">
            Something went wrong
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {error.message || "An unexpected error occurred while loading this page."}
          </p>
          {(error.digest || eventId) && (
            <p className="text-[11px] font-mono text-muted-foreground/80 pt-1">
              Ref: {error.digest ?? eventId}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <Button onClick={reset} size="sm" className="gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </Button>
          <Link href="/">
            <Button variant="outline" size="sm" className="gap-1.5">
              <Home className="h-3.5 w-3.5" />
              Back to Dashboard
            </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
