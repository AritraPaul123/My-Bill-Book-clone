"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useLayoutStore } from "./layout-store"
import { cn } from "@/lib/utils"
import {
  LayoutDashboard,
  Users,
  Package,
  Receipt,
  ShoppingCart,
  Wallet,
  Landmark,
  FileSpreadsheet,
  BookOpen,
  Briefcase,
  Store,
  Calculator,
  UserCheck,
  MessageCircle,
  Repeat,
  FileCheck2,
  Settings,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"

export interface NavItem {
  name: string
  href: string
  icon: React.ElementType
  badge?: string
}

export const MODULE_ITEMS: NavItem[] = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard },
  { name: "Parties", href: "/parties", icon: Users },
  { name: "Items", href: "/items", icon: Package, badge: "Enhanced" },
  { name: "Sales", href: "/sales", icon: Receipt },
  { name: "Purchases", href: "/purchases", icon: ShoppingCart },
  { name: "Expenses", href: "/expenses", icon: Wallet },
  { name: "Cash & Bank", href: "/cash-bank", icon: Landmark },
  { name: "Reports", href: "/reports", icon: FileSpreadsheet, badge: "P&L" },
  { name: "Accounting Solutions", href: "/accounting", icon: BookOpen },
  { name: "Business Tools", href: "/tools", icon: Briefcase },
  { name: "Online Orders", href: "/online-orders", icon: Store },
  { name: "POS Billing", href: "/pos", icon: Calculator, badge: "Retail" },
  { name: "Staff Attendance & Payroll", href: "/staff", icon: UserCheck, badge: "Geo" },
  { name: "SMS Marketing", href: "/marketing", icon: MessageCircle },
  { name: "Automated Bills", href: "/automated-bills", icon: Repeat },
  { name: "E-Invoicing", href: "/e-invoicing", icon: FileCheck2 },
  { name: "Settings & User Management", href: "/settings", icon: Settings },
]

export function AppSidebar() {
  const pathname = usePathname()
  const { isSidebarCollapsed, toggleSidebarCollapse } = useLayoutStore()

  return (
    <aside
      className={cn(
        "hidden lg:flex flex-col border-r bg-card transition-all duration-300 ease-in-out relative select-none",
        isSidebarCollapsed ? "w-20" : "w-64"
      )}
    >
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between px-4 border-b">
        <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-lg shadow-sm shrink-0">
            B
          </div>
          {!isSidebarCollapsed && (
            <div className="flex flex-col truncate">
              <span className="font-bold text-base tracking-tight leading-tight text-foreground">
                myBillBook
              </span>
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">
                Enterprise GST
              </span>
            </div>
          )}
        </Link>

        {/* Desktop Collapse Toggle Button */}
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleSidebarCollapse}
          className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0"
          title={isSidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
        >
          {isSidebarCollapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </Button>
      </div>

      {/* Navigation Modules (17 Items) */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {MODULE_ITEMS.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href)
          const Icon = item.icon

          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors group relative",
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm font-semibold"
                  : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
              )}
              title={isSidebarCollapsed ? item.name : undefined}
            >
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0 transition-transform group-hover:scale-105",
                  isActive ? "text-primary-foreground" : "text-muted-foreground group-hover:text-foreground"
                )}
              />

              {!isSidebarCollapsed && (
                <div className="flex items-center justify-between w-full truncate">
                  <span className="truncate">{item.name}</span>
                  {item.badge && (
                    <span
                      className={cn(
                        "ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0",
                        isActive
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
              )}
            </Link>
          )
        })}
      </nav>

      {/* Sidebar Footer Info */}
      {!isSidebarCollapsed && (
        <div className="p-3 border-t bg-muted/20">
          <div className="p-2.5 rounded-lg border bg-background/50 text-[11px] text-muted-foreground space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              <span>GST Ready • v2.4</span>
            </div>
            <p>Press <kbd className="font-mono text-[10px] border px-1 rounded bg-muted">ALT</kbd> for hotkeys</p>
          </div>
        </div>
      )}
    </aside>
  )
}
