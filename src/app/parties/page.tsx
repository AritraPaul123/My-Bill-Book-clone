"use client"

import * as React from "react"
import { PartiesDashboard } from "@/features/parties/components"
import { Party } from "@/features/parties/types"
import { getPartiesAction } from "@/features/parties/actions"
import { useLayoutStore } from "@/components/layout"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SEED_PARTIES: Party[] = [
  {
    id: "p-1",
    orgId: "org-1",
    type: "customer",
    name: "Ramesh Sharma & Sons",
    phone: "9820012345",
    additionalPhones: [
      { label: "WhatsApp", number: "9820099887" },
      { label: "Accounts", number: "022-24910022" },
    ],
    email: "ramesh.sharma@example.com",
    gstin: "27AABCU9603R1ZX",
    billingAddress: "402, Trade Link Towers, Senapati Bapat Marg, Lower Parel, Mumbai, MH - 400013",
    creditLimit: 250000,
    customerTier: "VIP",
    customDiscountPct: 10,
    customPriceOverrides: [
      {
        itemId: "itm-1",
        itemName: "MacBook Pro 16 M3 Max",
        itemCode: "ITM-MBP-16M3",
        customPrice: 325000,
      },
    ],
    openingBalance: 15000,
    currentBalance: 42000, // To Collect
    loyaltyPoints: 320,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "p-2",
    orgId: "org-1",
    type: "customer",
    name: "Apex Infotech Solutions",
    phone: "9819098765",
    email: "procurement@apexinfo.in",
    gstin: "27AAACR5432L1Z4",
    billingAddress: "B-Wing, Mindspace Tech Park, Airoli, Navi Mumbai, MH - 400708",
    creditLimit: 500000,
    customerTier: "Investor",
    customDiscountPct: 15,
    customPriceOverrides: [],
    openingBalance: 0,
    currentBalance: 125000, // To Collect
    loyaltyPoints: 850,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "p-3",
    orgId: "org-1",
    type: "supplier",
    name: "Syscom Hardware Distributors",
    phone: "9769011223",
    email: "sales@syscomdist.com",
    gstin: "27AAECS8765N1Z1",
    billingAddress: "Shop 12, Lamington Road, Grant Road East, Mumbai, MH - 400007",
    creditLimit: 1000000,
    customerTier: null,
    customDiscountPct: 0,
    customPriceOverrides: [],
    openingBalance: -45000,
    currentBalance: -98000, // To Pay
    loyaltyPoints: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "p-4",
    orgId: "org-1",
    type: "both",
    name: "Digital Planet Electronics",
    phone: "9833044556",
    email: "contact@digitalplanet.com",
    gstin: "27AABBD1234F1Z8",
    billingAddress: "Plot 88, MIDC Industrial Area, Andheri East, Mumbai, MH - 400093",
    creditLimit: 150000,
    customerTier: "Regular",
    customDiscountPct: 2,
    customPriceOverrides: [
      {
        itemId: "itm-4",
        itemName: "Logitech MX Master 3S",
        itemCode: "ITM-MXM-3S",
        customPrice: 8500,
      },
    ],
    openingBalance: 5000,
    currentBalance: 18500, // To Collect
    loyaltyPoints: 140,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
]

export default function PartiesPage() {
  const { activeBusiness } = useLayoutStore()
  const isRealOrg = UUID_REGEX.test(activeBusiness.id)
  const [liveParties, setLiveParties] = React.useState<Party[]>([])
  const [loading, setLoading] = React.useState(false)

  React.useEffect(() => {
    let active = true
    if (!isRealOrg) {
      setLiveParties([])
      return
    }
    setLoading(true)
    getPartiesAction(activeBusiness.id).then((res) => {
      if (!active) return
      setLiveParties(res.data)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [activeBusiness.id, isRealOrg])

  if (loading && isRealOrg) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Loading parties for {activeBusiness.name}…
      </div>
    )
  }

  return (
    <PartiesDashboard
      key={activeBusiness.id}
      initialParties={isRealOrg ? liveParties : SEED_PARTIES}
      orgId={activeBusiness.id}
    />
  )
}
