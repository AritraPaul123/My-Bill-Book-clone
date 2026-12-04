"use client"

import * as React from "react"
import { usePathname } from "next/navigation"
import { AppSidebar } from "./app-sidebar"
import { MobileSidebarDrawer } from "./mobile-sidebar-drawer"
import { TopHeader } from "./top-header"
import { NetworkStatusBanner } from "./network-status-banner"
import { KeyboardShortcutsHandler } from "./keyboard-shortcuts"
import { CommandPalette } from "./command-palette"
import { GlobalModals } from "./global-modals"
import { AuthSessionSync } from "@/features/auth/components/auth-session-sync"

interface AppShellProps {
  children: React.ReactNode
}

const STANDALONE_PREFIXES = [
  "/store/",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/invite/",
  "/offline",
]

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname()

  // Public storefronts, auth pages, invite links, and offline fallback render without internal ERP chrome
  const isStandalone = STANDALONE_PREFIXES.some((prefix) =>
    pathname?.startsWith(prefix)
  )

  if (isStandalone) {
    return (
      <div className="min-h-screen bg-background text-foreground antialiased">
        <NetworkStatusBanner />
        {children}
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground antialiased">
      {/* Hydrate live Supabase user + orgs when authenticated */}
      <AuthSessionSync />

      {/* 1. Offline / Network Status Sticky Banner */}
      <NetworkStatusBanner />

      <div className="flex-1 flex overflow-hidden">
        {/* 2. Desktop Collapsible Sidebar */}
        <AppSidebar />

        {/* 3. Mobile Slide-out Drawer */}
        <MobileSidebarDrawer />

        {/* 4. Main Viewport & Header */}
        <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
          <TopHeader />
          <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>

      {/* 5. Global Command Palette & Modals */}
      <CommandPalette />
      <KeyboardShortcutsHandler />
      <GlobalModals />
    </div>
  )
}
