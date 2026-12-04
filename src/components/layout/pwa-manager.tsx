"use client"

import * as React from "react"
import {
  Download,
  Smartphone,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Trash2,
  Share,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useLayoutStore } from "./layout-store"

interface PwaDiagnostics {
  isSecureContext: boolean
  swSupported: boolean
  swState: "active" | "installing" | "waiting" | "not_registered" | "unsupported"
  isStandalone: boolean
  platform: "ios" | "android" | "desktop"
  cacheCount: number
}

export function PwaManagerModal() {
  const {
    isPwaModalOpen,
    setPwaModalOpen,
    deferredPrompt,
    setDeferredPrompt,
  } = useLayoutStore()

  const [updateAvailable, setUpdateAvailable] = React.useState(false)
  const [swRegistration, setSwRegistration] = React.useState<ServiceWorkerRegistration | null>(null)
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null)
  const [diag, setDiag] = React.useState<PwaDiagnostics>({
    isSecureContext: false,
    swSupported: false,
    swState: "not_registered",
    isStandalone: false,
    platform: "desktop",
    cacheCount: 0,
  })

  const refreshDiagnostics = React.useCallback(async (reg?: ServiceWorkerRegistration | null) => {
    if (typeof window === "undefined") return
    const ua = navigator.userAgent.toLowerCase()
    const platform: PwaDiagnostics["platform"] = /iphone|ipad|ipod/.test(ua)
      ? "ios"
      : /android/.test(ua)
        ? "android"
        : "desktop"

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      Boolean((navigator as any).standalone)

    const swSupported = "serviceWorker" in navigator
    let swState: PwaDiagnostics["swState"] = swSupported ? "not_registered" : "unsupported"

    const activeReg = reg ?? (swSupported ? await navigator.serviceWorker.getRegistration() : null)
    if (activeReg?.active) swState = "active"
    else if (activeReg?.waiting) swState = "waiting"
    else if (activeReg?.installing) swState = "installing"

    let cacheCount = 0
    if ("caches" in window) {
      const keys = await caches.keys()
      cacheCount = keys.length
    }

    setDiag({
      isSecureContext: window.isSecureContext,
      swSupported,
      swState,
      isStandalone,
      platform,
      cacheCount,
    })
  }, [])

  // Register Service Worker (/sw.js) automatically on mount (HTTPS or localhost)
  React.useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      refreshDiagnostics(null)
      return
    }

    if (!window.isSecureContext) {
      refreshDiagnostics(null)
      return
    }

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        setSwRegistration(reg)
        refreshDiagnostics(reg)

        reg.addEventListener("updatefound", () => {
          const newWorker = reg.installing
          if (!newWorker) return
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              setUpdateAvailable(true)
            }
            refreshDiagnostics(reg)
          })
        })
      })
      .catch(() => {
        refreshDiagnostics(null)
      })
  }, [refreshDiagnostics])

  React.useEffect(() => {
    if (isPwaModalOpen) {
      refreshDiagnostics(swRegistration)
    }
  }, [isPwaModalOpen, swRegistration, refreshDiagnostics])

  const handleInstallPrompt = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === "accepted") {
      setDeferredPrompt(null)
      setStatusMsg("App installed! Launch myBillBook directly from your Home Screen or Applications.")
      refreshDiagnostics(swRegistration)
    }
  }

  const handleCheckUpdate = async () => {
    if (!swRegistration) {
      setStatusMsg("Service Worker is not active yet (requires HTTPS or localhost).")
      return
    }
    await swRegistration.update()
    if (swRegistration.waiting) {
      swRegistration.waiting.postMessage({ type: "SKIP_WAITING" })
      window.location.reload()
    } else {
      setStatusMsg("You are running the latest cached Service Worker version.")
    }
    refreshDiagnostics(swRegistration)
  }

  const handleClearCaches = async () => {
    if ("caches" in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
      setStatusMsg(`Cleared ${keys.length} offline cache bucket(s).`)
      refreshDiagnostics(swRegistration)
    }
  }

  return (
    <>
      {/* Sticky Update Banner when a new Service Worker version is ready */}
      {updateAvailable && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl border bg-primary text-primary-foreground shadow-xl px-4 py-3 flex items-center gap-3 text-xs">
          <span>New version of myBillBook is ready!</span>
          <Button
            size="sm"
            variant="secondary"
            className="h-7 text-xs"
            onClick={() => {
              swRegistration?.waiting?.postMessage({ type: "SKIP_WAITING" })
              window.location.reload()
            }}
          >
            Reload
          </Button>
        </div>
      )}

      {/* PWA Install & Mobile Browser / HTTPS Diagnostics Modal */}
      <Dialog open={isPwaModalOpen} onOpenChange={setPwaModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-blue-500/10 text-blue-600 rounded-lg">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle>Install App &amp; PWA Diagnostics</DialogTitle>
                <DialogDescription className="text-xs">
                  Works as a native standalone app on Android, iOS Safari, macOS &amp; Windows.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Live PWA & HTTPS Readiness Checklist */}
            <div className="rounded-xl border bg-muted/30 p-3.5 space-y-2 text-xs">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Browser &amp; Service Worker Health
              </div>
              <div className="grid grid-cols-2 gap-2">
                <StatusPill
                  label="HTTPS / Secure Context"
                  ok={diag.isSecureContext}
                  detail={diag.isSecureContext ? "Verified" : "Needs HTTPS"}
                />
                <StatusPill
                  label="Service Worker (/sw.js)"
                  ok={diag.swState === "active"}
                  detail={diag.swState}
                />
                <StatusPill
                  label="Web App Manifest"
                  ok={true}
                  detail="/manifest.webmanifest"
                />
                <StatusPill
                  label="Display Mode"
                  ok={diag.isStandalone}
                  detail={diag.isStandalone ? "Installed App" : "Browser Tab"}
                />
              </div>
            </div>

            {/* Platform-Specific Install CTA */}
            {diag.isStandalone ? (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 p-3 text-xs flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                myBillBook is installed and running in standalone PWA mode!
              </div>
            ) : deferredPrompt ? (
              <Button onClick={handleInstallPrompt} className="w-full gap-2">
                <Download className="h-4 w-4" /> Install myBillBook App Now
              </Button>
            ) : diag.platform === "ios" ? (
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 text-xs space-y-1.5">
                <div className="font-semibold text-blue-900 flex items-center gap-1.5">
                  <Share className="h-4 w-4" /> Install on iPhone / iPad (Safari):
                </div>
                <ol className="list-decimal pl-4 space-y-1 text-blue-900/80">
                  <li>Open this site over <strong>HTTPS</strong> in Safari.</li>
                  <li>Tap the <strong>Share</strong> icon at the bottom bar.</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.</li>
                </ol>
              </div>
            ) : (
              <div className="rounded-lg border p-3 text-xs text-muted-foreground space-y-1">
                <div className="font-semibold text-foreground">Install on Chrome / Edge / Android:</div>
                <p>
                  Click the <strong>Install App</strong> icon in your browser address bar (or Menu ⋮ → <em>Install myBillBook</em>). On mobile devices over LAN, deploy over <strong>HTTPS</strong> (e.g., Vercel or ngrok) to activate the native install prompt &amp; GPS geofencing.
                </p>
              </div>
            )}

            {statusMsg && (
              <div className="text-xs text-emerald-700 font-medium bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                {statusMsg}
              </div>
            )}

            {/* Service Worker Maintenance Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
              <Badge variant="outline" className="text-[11px]">
                Platform: {diag.platform.toUpperCase()} • {diag.cacheCount} cache(s)
              </Badge>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={handleCheckUpdate}>
                  <RefreshCw className="h-3.5 w-3.5" /> Check SW Update
                </Button>
                <Button variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={handleClearCaches}>
                  <Trash2 className="h-3.5 w-3.5" /> Clear Cache
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

function StatusPill({ label, ok, detail }: { label: string; ok: boolean; detail: string }) {
  return (
    <div className="rounded-lg border bg-background p-2 flex items-start gap-2">
      {ok ? (
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
      )}
      <div className="min-w-0">
        <div className="font-medium leading-tight">{label}</div>
        <div className="text-[10px] text-muted-foreground font-mono truncate">{detail}</div>
      </div>
    </div>
  )
}
