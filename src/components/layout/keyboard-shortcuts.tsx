"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useLayoutStore } from "./layout-store"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Keyboard, ArrowRight } from "lucide-react"

const SHORTCUT_ITEMS = [
  { key: "Alt + S", description: "Navigate to Sales / Invoices", path: "/sales" },
  { key: "Alt + I", description: "Navigate to Items / Inventory", path: "/items" },
  { key: "Alt + P", description: "Navigate to Purchases", path: "/purchases" },
  { key: "Alt + B", description: "Navigate to POS Retail Billing", path: "/pos" },
  { key: "Ctrl + K / ⌘ + K", description: "Open Universal Command Search", path: "command" },
  { key: "Alt", description: "Toggle this Keyboard Shortcuts Panel", path: "panel" },
]

export function KeyboardShortcutsHandler() {
  const router = useRouter()
  const {
    isShortcutsPanelOpen,
    setShortcutsPanelOpen,
    isCommandPaletteOpen,
    setCommandPaletteOpen,
  } = useLayoutStore()

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 1. Universal Command Search (Cmd/Ctrl + K)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setCommandPaletteOpen(!isCommandPaletteOpen)
        return
      }

      // 2. Alt + Key shortcuts
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const key = e.key.toLowerCase()
        if (key === "s") {
          e.preventDefault()
          router.push("/sales")
          setShortcutsPanelOpen(false)
        } else if (key === "i") {
          e.preventDefault()
          router.push("/items")
          setShortcutsPanelOpen(false)
        } else if (key === "p") {
          e.preventDefault()
          router.push("/purchases")
          setShortcutsPanelOpen(false)
        } else if (key === "b") {
          e.preventDefault()
          router.push("/pos")
          setShortcutsPanelOpen(false)
        }
      }

      // 3. Single Alt press toggles Shortcuts Panel
      if (e.key === "Alt" && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        // Toggle on Alt key press
        setShortcutsPanelOpen(!isShortcutsPanelOpen)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [
    isShortcutsPanelOpen,
    setShortcutsPanelOpen,
    isCommandPaletteOpen,
    setCommandPaletteOpen,
    router,
  ])

  return (
    <Dialog open={isShortcutsPanelOpen} onOpenChange={setShortcutsPanelOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-md bg-primary/10 text-primary">
              <Keyboard className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-lg">Keyboard Shortcuts</DialogTitle>
              <DialogDescription className="text-xs">
                Press ALT anytime to close or open this quick-reference panel.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="divide-y divide-border border rounded-lg overflow-hidden my-2">
          {SHORTCUT_ITEMS.map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between p-3 text-sm hover:bg-muted/50 transition-colors"
            >
              <span className="text-muted-foreground">{item.description}</span>
              <kbd className="inline-flex items-center gap-1 rounded border bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground shadow-sm">
                {item.key}
              </kbd>
            </div>
          ))}
        </div>

        <div className="text-xs text-muted-foreground text-center">
          Pro-tip: Combine hotkeys to quickly generate invoices or check stock.
        </div>
      </DialogContent>
    </Dialog>
  )
}
