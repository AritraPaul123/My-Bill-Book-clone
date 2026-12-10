"use client"

import * as React from "react"
import { useLayoutStore } from "./layout-store"
import { usePlatformStore } from "@/features/platform/hooks/use-platform-store"
import { getOrgBranchesAction } from "@/features/platform/actions"
import { AnimatedSearchTrigger } from "./animated-search-trigger"
import { BusinessProfileSwitcher } from "./business-profile-switcher"
import { Button } from "@/components/ui/button"
import {
  Bell,
  MessageSquare,
  Headphones,
  Download,
  Gift,
  Store,
  Menu,
} from "lucide-react"

export function TopHeader() {
  const {
    activeBusiness,
    activeRole,
    activeBranchId,
    setActiveBranchId,
    setAnnouncementsOpen,
    setFeedbackModalOpen,
    setReferFriendModalOpen,
    setChatSupportOpen,
    setPwaModalOpen,
    setMobileSidebarOpen,
    setDeferredPrompt,
  } = useLayoutStore()

  const branches = usePlatformStore((s) => s.branches)
  const hydrateFromServer = usePlatformStore((s) => s.hydrateFromServer)
  const orgBranches = React.useMemo(
    () => branches.filter((b) => b.orgId === activeBusiness.id && b.isActive),
    [branches, activeBusiness.id]
  )
  const isRetailerView = activeRole !== "main_super_admin" && activeRole !== "super_admin"

  React.useEffect(() => {
    if (!activeBusiness.id) return
    void getOrgBranchesAction(activeBusiness.id).then((rows) => {
      if (rows.length > 0) {
        hydrateFromServer({ branches: rows })
      }
    })
  }, [activeBusiness.id, hydrateFromServer])

  // Listen for PWA Install prompt
  React.useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt)
    return () =>
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt)
  }, [setDeferredPrompt])

  const handlePwaInstall = () => {
    setPwaModalOpen(true)
  }

  const handleOpenStorefront = () => {
    if (activeBusiness.storefrontSlug) {
      window.open(`/store/${activeBusiness.storefrontSlug}`, "_blank")
    } else {
      alert("Please configure a storefront slug in Settings.")
    }
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b bg-background/95 backdrop-blur px-4 md:px-6 gap-3">
      {/* Mobile Sidebar Hamburger + Universal Search */}
      <div className="flex items-center gap-3 flex-1 max-w-xl">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setMobileSidebarOpen(true)}
          className="lg:hidden h-9 w-9 shrink-0"
          aria-label="Open Navigation Menu"
        >
          <Menu className="h-5 w-5" />
        </Button>

        <AnimatedSearchTrigger />
      </div>

      {/* Top Header Utilities & Actions */}
      <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
        {isRetailerView && activeBusiness.accountStatus === "suspended" && (
          <span className="hidden md:inline-flex items-center rounded-md bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800 border border-red-200">
            Account Suspended
          </span>
        )}
        {orgBranches.length > 0 && (
          <select
            aria-label="Active Store Branch"
            className="h-9 rounded-md border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground max-w-[180px]"
            value={activeBranchId}
            onChange={(e) => setActiveBranchId(e.target.value)}
          >
            <option value="all">All Branches ({orgBranches.length})</option>
            {orgBranches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.branchCode})
              </option>
            ))}
          </select>
        )}
        {/* External Storefront Button */}
        {activeBusiness.storefrontEnabled && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleOpenStorefront}
            className="hidden sm:flex items-center gap-1.5 h-9 text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
            title="Open Storefront in New Tab"
          >
            <Store className="h-4 w-4" />
            <span className="hidden md:inline">Online Storefront</span>
          </Button>
        )}

        {/* Announcements Trigger */}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setAnnouncementsOpen(true)}
          className="relative h-9 w-9 text-muted-foreground hover:text-foreground"
          title="Announcements"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-amber-500" />
        </Button>

        {/* Share a Suggestion Trigger */}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setFeedbackModalOpen(true)}
          className="h-9 w-9 text-muted-foreground hover:text-foreground hidden sm:flex"
          title="Share a Suggestion"
        >
          <MessageSquare className="h-4 w-4" />
        </Button>

        {/* Chat Support Trigger */}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setChatSupportOpen(true)}
          className="h-9 w-9 text-muted-foreground hover:text-foreground"
          title="Priority Chat Support"
        >
          <Headphones className="h-4 w-4" />
        </Button>

        {/* Download App / PWA Diagnostics (Visible on Mobile & Desktop) */}
        <Button
          variant="ghost"
          size="icon"
          onClick={handlePwaInstall}
          className="h-9 w-9 text-muted-foreground hover:text-foreground"
          title="Install App & PWA Status"
        >
          <Download className="h-4 w-4" />
        </Button>

        {/* Refer a Friend Trigger */}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setReferFriendModalOpen(true)}
          className="h-9 w-9 text-purple-600 hover:text-purple-700 hover:bg-purple-50 dark:hover:bg-purple-950/30 hidden md:flex"
          title="Refer a Friend (Earn ₹500)"
        >
          <Gift className="h-4 w-4" />
        </Button>

        {/* Organization / Profile Switcher */}
        <div className="pl-1 border-l">
          <BusinessProfileSwitcher />
        </div>
      </div>
    </header>
  )
}
