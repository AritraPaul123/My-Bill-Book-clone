"use client"

import * as React from "react"
import Link from "next/link"
import { ShieldCheck, Receipt, Users, Sparkles, ArrowLeft, Network } from "lucide-react"

interface AuthShellProps {
  title: string
  subtitle: string
  children: React.ReactNode
  footer?: React.ReactNode
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-background">
      {/* Left Branded Hero Panel (Desktop) */}
      <div className="hidden lg:flex lg:col-span-5 xl:col-span-5 flex-col justify-between p-10 bg-gradient-to-br from-blue-700 via-blue-800 to-indigo-950 text-white relative overflow-hidden">
        <div className="absolute -top-24 -right-24 h-72 w-72 rounded-full bg-white/10 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-indigo-400/20 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-white text-blue-700 flex items-center justify-center font-black text-base shadow-lg">
            RJ
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight">RJ Tech</div>
            <div className="text-xs text-blue-200">Multi-Tenant SaaS Billing &amp; Inventory Platform</div>
          </div>
        </div>

        <div className="relative z-10 space-y-6 my-auto">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-xs font-medium text-blue-100">
              <Sparkles className="h-3.5 w-3.5" /> 4-Tier SaaS Hierarchy • GST Ready • Isolated Tenants
            </span>
            <h2 className="text-3xl font-bold leading-tight tracking-tight">
              Main Super Admin → Area Managers → Retailers → Shop Teams.
            </h2>
            <p className="text-sm text-blue-100/85 leading-relaxed">
              Centralized SaaS business platform with strict area &amp; retailer data isolation, dynamic custom staff roles, and atomic accounting ledgers.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            {[
              {
                icon: Network,
                title: "Territory & Multi-Branch SaaS Hierarchy",
                desc: "Assign multiple areas to Super Admins, onboard retailers, and run multi-store branches.",
              },
              {
                icon: ShieldCheck,
                title: "Database RLS + Server RBAC Enforcement",
                desc: "Zero cross-retailer or cross-area leakage with server-masked purchase costs.",
              },
              {
                icon: Users,
                title: "Dynamic Custom Roles & Audit History",
                desc: "Partner, Store Manager, Stock Manager, Cashier, Delivery Boy, plus custom roles.",
              },
              {
                icon: Receipt,
                title: "Complete GST Billing, POS & Subscriptions",
                desc: "Invoices, Purchase Bills, E-Invoicing, Payroll, and SaaS subscription tracking.",
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3 rounded-xl bg-white/10 border border-white/10 p-3 backdrop-blur-sm"
                >
                  <div className="p-2 rounded-lg bg-white/15 shrink-0">
                    <Icon className="h-4 w-4 text-white" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white">{item.title}</div>
                    <div className="text-xs text-blue-100/80 mt-0.5">{item.desc}</div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-blue-200/80 border-t border-white/15 pt-4">
          <span>Protected by Supabase Auth &amp; Postgres RLS</span>
          <Link href="/" className="hover:text-white underline underline-offset-2">
            Platform Dashboard →
          </Link>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Platform
          </Link>

          <div className="flex lg:hidden items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-black text-xs">
              RJ
            </div>
            <span className="text-sm font-bold">RJ Tech</span>
          </div>
        </div>

        <div className="w-full max-w-md mx-auto my-auto py-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </div>

          <div className="rounded-xl border bg-card p-6 shadow-sm">{children}</div>

          {footer && <div className="text-center text-xs text-muted-foreground">{footer}</div>}
        </div>

        <div className="text-center text-[11px] text-muted-foreground">
          © {new Date().getFullYear()} RJ Tech SaaS Platform • INR (₹) &amp; Indian GST Compliant
        </div>
      </div>
    </div>
  )
}
