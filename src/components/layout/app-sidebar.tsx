"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useLayoutStore, type UserRole } from "./layout-store"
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
  Network,
  ShieldCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"

export interface NavItem {
  name: string
  href: string
  icon: React.ElementType
  badge?: string
  roles?: UserRole[]
}

export const MODULE_ITEMS: NavItem[] = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard },
  {
    name: "SaaS Hierarchy & Areas",
    href: "/platform",
    icon: Network,
    badge: "RJ Tech",
    roles: ["main_super_admin", "super_admin"],
  },
  {
    name: "POS Billing",
    href: "/pos",
    icon: Calculator,
    badge: "Retail",
    roles: ["main_super_admin", "super_admin", "admin", "store_manager", "salesman"],
  },
  {
    name: "Sales",
    href: "/sales",
    icon: Receipt,
    roles: ["main_super_admin", "super_admin", "admin", "partner", "store_manager", "salesman"],
  },
  {
    name: "Items",
    href: "/items",
    icon: Package,
    badge: "Stock",
    roles: [
      "main_super_admin",
      "super_admin",
      "admin",
      "partner",
      "store_manager",
      "stock_manager",
      "salesman",
    ],
  },
  {
    name: "Purchases",
    href: "/purchases",
    icon: ShoppingCart,
    roles: ["main_super_admin", "super_admin", "admin", "partner", "store_manager", "stock_manager"],
  },
  {
    name: "Parties",
    href: "/parties",
    icon: Users,
    roles: ["main_super_admin", "super_admin", "admin", "partner", "store_manager", "salesman"],
  },
  {
    name: "Online Orders & Delivery",
    href: "/online-orders",
    icon: Store,
    badge: "Dispatch",
    roles: [
      "main_super_admin",
      "super_admin",
      "admin",
      "partner",
      "store_manager",
      "salesman",
      "delivery_boy",
    ],
  },
  {
    name: "Expenses",
    href: "/expenses",
    icon: Wallet,
    roles: ["main_super_admin", "super_admin", "admin", "partner", "store_manager"],
  },
  {
    name: "Cash & Bank",
    href: "/cash-bank",
    icon: Landmark,
    roles: ["main_super_admin", "super_admin", "admin", "partner"],
  },
  {
    name: "Reports",
    href: "/reports",
    icon: FileSpreadsheet,
    badge: "P&L",
    roles: ["main_super_admin", "super_admin", "admin", "partner", "store_manager", "stock_manager"],
  },
  {
    name: "Accounting Solutions",
    href: "/accounting",
    icon: BookOpen,
    roles: ["main_super_admin", "super_admin", "admin", "partner"],
  },
  {
    name: "Staff Attendance & Payroll",
    href: "/staff",
    icon: UserCheck,
    badge: "Geo",
    roles: [
      "main_super_admin",
      "super_admin",
      "admin",
      "store_manager",
      "stock_manager",
      "salesman",
      "delivery_boy",
    ],
  },
  {
    name: "Business Tools",
    href: "/tools",
    icon: Briefcase,
    roles: ["main_super_admin", "super_admin", "admin", "store_manager", "stock_manager"],
  },
  {
    name: "SMS Marketing",
    href: "/marketing",
    icon: MessageCircle,
    roles: ["main_super_admin", "super_admin", "admin", "partner", "store_manager"],
  },
  {
    name: "Automated Bills",
    href: "/automated-bills",
    icon: Repeat,
    roles: ["main_super_admin", "super_admin", "admin", "store_manager"],
  },
  {
    name: "E-Invoicing",
    href: "/e-invoicing",
    icon: FileCheck2,
    roles: ["main_super_admin", "super_admin", "admin"],
  },
  {
    name: "Settings, Branches & Roles",
    href: "/settings",
    icon: Settings,
    roles: ["main_super_admin", "super_admin", "admin", "partner", "store_manager"],
  },
]

export function getVisibleNavItems(role: UserRole): NavItem[] {
  return MODULE_ITEMS.filter((item) => !item.roles || item.roles.includes(role)).map((item) => {
    if (item.href === "/") {
      if (role === "main_super_admin") {
        return { ...item, name: "Platform HQ Dashboard", badge: "Owner" }
      }
      if (role === "super_admin") {
        return { ...item, name: "Area Manager Dashboard", badge: "Area" }
      }
      if (role === "admin") {
        return { ...item, name: "Retailer Dashboard", badge: "Shop" }
      }
    }
    return item
  })
}

export const ROLE_DISPLAY_LABELS: Record<UserRole, string> = {
  main_super_admin: "Main Super Admin (Platform Owner)",
  super_admin: "Super Admin (Area Manager)",
  admin: "Retailer Admin (Shop Owner)",
  partner: "Partner",
  store_manager: "Store Manager",
  stock_manager: "Stock Manager",
  salesman: "Sales Staff / Cashier",
  delivery_boy: "Delivery Boy",
}

export function AppSidebar() {
  const pathname = usePathname()
  const { isSidebarCollapsed, toggleSidebarCollapse, activeRole } = useLayoutStore()
  const navItems = React.useMemo(() => getVisibleNavItems(activeRole), [activeRole])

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
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-black text-sm tracking-tight shadow-sm shrink-0">
            RJ
          </div>
          {!isSidebarCollapsed && (
            <div className="flex flex-col truncate">
              <span className="font-bold text-base tracking-tight leading-tight text-foreground">
                RJ Tech
              </span>
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">
                Multi-Tenant SaaS ERP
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

      {/* Role Tier Indicator */}
      {!isSidebarCollapsed && (
        <div className="px-3 pt-3">
          <div className="rounded-lg border bg-primary/5 border-primary/20 px-2.5 py-1.5 flex items-center gap-2 text-[11px]">
            <ShieldCheck className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="font-semibold text-foreground truncate">
              {ROLE_DISPLAY_LABELS[activeRole]}
            </span>
          </div>
        </div>
      )}

      {/* Role-Filtered Navigation Modules */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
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
              <span>RJ Tech Cloud • 4-Tier RBAC</span>
            </div>
            <p>Press <kbd className="font-mono text-[10px] border px-1 rounded bg-muted">ALT</kbd> for hotkeys</p>
          </div>
        </div>
      )}
    </aside>
  )
}
