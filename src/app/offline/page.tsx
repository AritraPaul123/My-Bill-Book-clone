"use client"

import * as React from "react"
import Link from "next/link"
import { WifiOff, RefreshCw, Home } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function OfflinePage() {
  return (
    <div className="min-h-[75vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border bg-card p-8 text-center shadow-sm space-y-5">
        <div className="h-14 w-14 rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 flex items-center justify-center mx-auto">
          <WifiOff className="h-7 w-7" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold">You&apos;re Currently Offline</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            myBillBook cannot reach the server right now. Check your internet connection and retry — financial writes are paused offline to prevent ledger or stock drift.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
          <Button onClick={() => window.location.reload()} className="gap-2">
            <RefreshCw className="h-4 w-4" /> Retry Connection
          </Button>
          <Link href="/">
            <Button variant="outline" className="w-full gap-2">
              <Home className="h-4 w-4" /> Go to Dashboard
            </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
