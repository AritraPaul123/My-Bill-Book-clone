"use client"

import * as React from "react"

export default function RootGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  React.useEffect(() => {
    fetch("/api/telemetry/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: error.message || "Critical root layout error",
        stack: error.stack,
        digest: error.digest,
        route: typeof window !== "undefined" ? window.location.pathname : "/",
        source: "client",
      }),
    }).catch(() => null)
  }, [error])

  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-900 p-6 font-sans">
        <div className="max-w-md w-full rounded-xl border bg-white p-6 text-center shadow-sm space-y-4">
          <h1 className="text-lg font-bold">Application Recovery Needed</h1>
          <p className="text-xs text-slate-600">
            {error.message || "A critical error occurred. Our telemetry logger has recorded this incident."}
          </p>
          {error.digest && (
            <p className="text-[11px] font-mono text-slate-400">
              Incident ID: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center justify-center rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Reload Workspace
          </button>
        </div>
      </body>
    </html>
  )
}
