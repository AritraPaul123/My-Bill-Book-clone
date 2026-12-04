"use client"

import * as React from "react"
import Link from "next/link"
import { ShieldCheck, Receipt, Users, Sparkles, ArrowLeft } from "lucide-react"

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
          <div className="h-10 w-10 rounded-xl bg-white text-blue-700 flex items-center justify-center font-black text-lg shadow-lg">
            mB
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight">myBillBook</div>
            <div className="text-xs text-blue-200">Smart Indian GST Billing &amp; ERP</div>
          </div>
        </div>

        <div className="relative z-10 space-y-6 my-auto">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-xs font-medium text-blue-100">
              <Sparkles className="h-3.5 w-3.5" /> Multi-tenant • GST Ready • Offline PWA
            </span>
            <h2 className="text-3xl font-bold leading-tight tracking-tight">
              Run Billing, Inventory, POS &amp; Payroll from one secure workspace.
            </h2>
            <p className="text-sm text-blue-100/85 leading-relaxed">
              Built for Indian wholesalers, retailers, and multi-branch teams with zero purchase-price leakage and atomic accounting ledgers.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            {[
              {
                icon: Receipt,
                title: "NIC E-Invoicing & GST Returns",
                desc: "Auto CGST/SGST/IGST splits, IRN QR generation, GSTR-1/3B exports.",
              },
              {
                icon: ShieldCheck,
                title: "Role-Based Price Masking",
                desc: "Server-enforced RBAC hides real purchase cost from salesmen & partners.",
              },
              {
                icon: Users,
                title: "Unlimited Staff & Geo-Attendance",
                desc: "Anti-spoof geofencing, shift/holiday rules, and one-click payroll.",
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3 rounded-xl bg-white/10 border border-white/10 p-3.5 backdrop-blur-sm"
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
            Demo Dashboard →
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
            Back to Dashboard
          </Link>

          <div className="flex lg:hidden items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-black text-xs">
              mB
            </div>
            <span className="text-sm font-bold">myBillBook</span>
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
          © {new Date().getFullYear()} myBillBook Smart ERP • INR (₹) &amp; Indian GST Compliant
        </div>
      </div>
    </div>
  )
}
