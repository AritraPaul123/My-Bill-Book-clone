"use client"

import * as React from "react"
import { EInvoicingManager } from "@/features/transactions/components/e-invoicing"
import { getSalesInvoicesAction } from "@/features/transactions/actions/sales"
import { useLayoutStore } from "@/components/layout/layout-store"
import type { Invoice } from "@/features/transactions/types"

export default function EInvoicingPage() {
  const { activeBusiness } = useLayoutStore()
  const [invoices, setInvoices] = React.useState<Invoice[]>([])
  const [loading, setLoading] = React.useState(true)

  const load = React.useCallback(async () => {
    setLoading(true)
    const { data } = await getSalesInvoicesAction(activeBusiness.id, {
      invoiceType: "sales_invoice",
    })
    setInvoices(data)
    setLoading(false)
  }, [activeBusiness.id])

  React.useEffect(() => {
    load()
  }, [load])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        Loading e-invoicing data…
      </div>
    )
  }

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <EInvoicingManager
        orgId={activeBusiness.id}
        invoices={invoices}
        orgName={activeBusiness.name}
        orgGstin={activeBusiness.gstin ?? "27AABCM1234N1Z5"}
        orgAddress="123, MG Road, Mumbai, Maharashtra"
        orgStateCode={(activeBusiness.gstin ?? "27").slice(0, 2)}
        orgPin={400001}
        onRefresh={load}
      />
    </div>
  )
}
