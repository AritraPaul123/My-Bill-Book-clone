"use client"

import { AutomatedBillsManager } from "@/features/transactions/components/automated-bills"
import { useLayoutStore } from "@/components/layout/layout-store"

export default function AutomatedBillsPage() {
  const { activeBusiness } = useLayoutStore()
  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <AutomatedBillsManager orgId={activeBusiness.id} />
    </div>
  )
}
