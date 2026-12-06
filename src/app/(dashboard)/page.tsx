"use client"

import { useLayoutStore } from "@/components/layout/layout-store"
import { DashboardView } from "@/features/dashboard/components/dashboard-view"
import { MainSuperAdminDashboard } from "@/features/platform/components/main-super-admin-dashboard"
import { AreaSuperAdminDashboard } from "@/features/platform/components/area-super-admin-dashboard"

export default function DashboardPage() {
  const activeRole = useLayoutStore((s) => s.activeRole)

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

  return <DashboardView />
}
