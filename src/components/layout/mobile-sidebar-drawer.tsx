"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useLayoutStore } from "./layout-store"
import { getVisibleNavItems, ROLE_DISPLAY_LABELS } from "./app-sidebar"
import { cn } from "@/lib/utils"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"

export function MobileSidebarDrawer() {
  const pathname = usePathname()
  const { isMobileSidebarOpen, setMobileSidebarOpen, activeRole } = useLayoutStore()
  const navItems = React.useMemo(() => getVisibleNavItems(activeRole), [activeRole])

  return (
    <Sheet open={isMobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
      <SheetContent side="left" className="w-72 p-0 flex flex-col">
        {/* Brand Header */}
        <SheetHeader className="p-4 border-b flex flex-row items-center gap-2.5 space-y-0">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-black text-sm shadow-sm shrink-0">
            RJ
          </div>
          <div className="flex flex-col text-left">
            <SheetTitle className="text-base font-bold leading-tight">
              RJ Tech
            </SheetTitle>
            <span className="text-[10px] text-muted-foreground font-semibold truncate max-w-[180px]">
              {ROLE_DISPLAY_LABELS[activeRole]}
            </span>
          </div>
        </SheetHeader>

        {/* Scrollable Navigation Items */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href)
            const Icon = item.icon

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileSidebarOpen(false)}
                className={cn(
                  "flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                    : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                )}
              >
                <div className="flex items-center gap-3 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.name}</span>
                </div>
                {item.badge && (
                  <span
                    className={cn(
                      "text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0",
                      isActive
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            )
          })}
        </nav>
      </SheetContent>
    </Sheet>
  )
}
