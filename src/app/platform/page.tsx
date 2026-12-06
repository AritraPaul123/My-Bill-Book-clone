"use client"

import * as React from "react"
import Link from "next/link"
import { ShieldAlert } from "lucide-react"
import { useLayoutStore } from "@/components/layout/layout-store"
import { MainSuperAdminDashboard } from "@/features/platform/components/main-super-admin-dashboard"
import { AreaSuperAdminDashboard } from "@/features/platform/components/area-super-admin-dashboard"

export default function PlatformPage() {
  const { activeRole } = useLayoutStore()

  if (activeRole === "main_super_admin") {
    return (
      <div className="p-4 md:p-6">
        <MainSuperAdminDashboard />
      </div>
    )
  }

  if (activeRole === "super_admin") {
    return (
      <div className="p-4 md:p-6">
        <AreaSuperAdminDashboard />
      </div>
    )
  }

  return (
    <div className="p-6 max-w-xl mx-auto mt-12 rounded-xl border bg-white p-8 text-center shadow-sm">
      <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto mb-3" />
      <h1 className="text-lg font-semibold text-slate-900">
        Platform Control Center Restricted
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        Only <strong>Main Super Admin</strong> (Platform Owner) and{" "}
        <strong>Area Super Admin</strong> (Territory Manager) accounts can access the RJ Tech Platform Console.
      </p>
      <Link
        href="/"
        className="mt-5 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        Return to Retailer Dashboard
      </Link>
    </div>
  )
}
