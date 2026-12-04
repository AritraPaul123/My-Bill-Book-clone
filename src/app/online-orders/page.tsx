import type { Metadata } from "next"
import { OnlineOrdersDashboard } from "@/features/online-orders/components/online-orders-dashboard"

export const metadata: Metadata = {
  title: "Online Orders | myBillBook",
  description: "Manage incoming public storefront orders and convert them into GST sales invoices.",
}

export default function OnlineOrdersPage() {
  return <OnlineOrdersDashboard />
}
