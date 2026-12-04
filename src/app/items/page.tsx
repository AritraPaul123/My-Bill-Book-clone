"use client"

import * as React from "react"
import { ItemsDashboard } from "@/features/items/components"
import { SecureItem, CategoryNode } from "@/features/items/types"
import { getCategoriesAction, getItemsForRoleAction } from "@/features/items/actions"
import { useLayoutStore } from "@/components/layout"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Initial Seed Data with 3-Level nested hierarchy
const SEED_CATEGORIES: CategoryNode[] = [
  {
    id: "cat-1",
    orgId: "org-1",
    parentId: null,
    name: "Computers & IT",
    code: "CAT-IT",
    sortOrder: 1,
    children: [
      {
        id: "subcat-1-1",
        orgId: "org-1",
        parentId: "cat-1",
        name: "Laptops & Notebooks",
        code: "SUB-LAP",
        sortOrder: 1,
        children: [
          {
            id: "subsub-1-1-1",
            orgId: "org-1",
            parentId: "subcat-1-1",
            name: "Pro Gaming & Workstation",
            code: "3RD-WRK",
            sortOrder: 1,
          },
          {
            id: "subsub-1-1-2",
            orgId: "org-1",
            parentId: "subcat-1-1",
            name: "Ultrabooks & Slim",
            code: "3RD-ULT",
            sortOrder: 2,
          },
        ],
      },
      {
        id: "subcat-1-2",
        orgId: "org-1",
        parentId: "cat-1",
        name: "Monitors & Displays",
        code: "SUB-DISP",
        sortOrder: 2,
        children: [
          {
            id: "subsub-1-2-1",
            orgId: "org-1",
            parentId: "subcat-1-2",
            name: "4K Color Accurate",
            code: "3RD-4K",
            sortOrder: 1,
          },
        ],
      },
    ],
  },
  {
    id: "cat-2",
    orgId: "org-1",
    parentId: null,
    name: "Computer Accessories",
    code: "CAT-ACC",
    sortOrder: 2,
    children: [
      {
        id: "subcat-2-1",
        orgId: "org-1",
        parentId: "cat-2",
        name: "Mice & Pointers",
        code: "SUB-MOU",
        sortOrder: 1,
        children: [
          {
            id: "subsub-2-1-1",
            orgId: "org-1",
            parentId: "subcat-2-1",
            name: "Ergonomic Bluetooth",
            code: "3RD-ERGO",
            sortOrder: 1,
          },
        ],
      },
    ],
  },
]

const SEED_ITEMS: SecureItem[] = [
  {
    id: "item-1",
    orgId: "org-1",
    categoryId: "cat-1",
    subcategoryId: "subcat-1-1",
    subSubcategoryId: "subsub-1-1-1",
    itemCode: "ITM-MBP-16M3",
    name: "MacBook Pro 16-inch M3 Max (36GB RAM, 1TB SSD)",
    hsnSac: "84713010",
    unit: "PCS",
    salePrice: 349900,
    purchasePrice: 295000,
    dummyPurchasePrice: 310000,
    taxRate: 18,
    currentStock: 12,
    lowStockAlert: 3,
    description: "Liquid Retina XDR display, Space Black, Apple M3 Max",
    imageUrl: null,
    isPublicStorefront: true,
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "item-2",
    orgId: "org-1",
    categoryId: "cat-1",
    subcategoryId: "subcat-1-1",
    subSubcategoryId: "subsub-1-1-2",
    itemCode: "ITM-XPS-15",
    name: "Dell XPS 15 OLED Touch (Core i9, 32GB, RTX 4070)",
    hsnSac: "84713010",
    unit: "PCS",
    salePrice: 224990,
    purchasePrice: 189000,
    dummyPurchasePrice: 198000,
    taxRate: 18,
    currentStock: 2, // Low stock triggered
    lowStockAlert: 4,
    description: "InfinityEdge 3.5K OLED, Platinum Silver",
    imageUrl: null,
    isPublicStorefront: true,
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "item-3",
    orgId: "org-1",
    categoryId: "cat-1",
    subcategoryId: "subcat-1-2",
    subSubcategoryId: "subsub-1-2-1",
    itemCode: "ITM-LG-4K32",
    name: "LG UltraFine 32-inch 4K Ergo Monitor",
    hsnSac: "85285200",
    unit: "PCS",
    salePrice: 58900,
    purchasePrice: 46000,
    dummyPurchasePrice: 49500,
    taxRate: 18,
    currentStock: 8,
    lowStockAlert: 2,
    description: "IPS Display with Ergo Stand, USB Type-C 60W Power",
    imageUrl: null,
    isPublicStorefront: false,
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "item-4",
    orgId: "org-1",
    categoryId: "cat-2",
    subcategoryId: "subcat-2-1",
    subSubcategoryId: "subsub-2-1-1",
    itemCode: "ITM-MXM-3S",
    name: "Logitech MX Master 3S Performance Wireless Mouse",
    hsnSac: "84716060",
    unit: "PCS",
    purchaseUnit: "BOX",
    unitsPerPack: 10,
    salePrice: 9495,
    purchasePrice: 6900,
    packPurchasePrice: 69000,
    dummyPurchasePrice: 7600,
    taxRate: 18,
    currentStock: 45,
    lowStockAlert: 10,
    description: "Quiet Clicks, 8K DPI Sensor, MagSpeed Scrolling (Purchased in Boxes of 10, Sold Individually)",
    imageUrl: null,
    isPublicStorefront: true,
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "item-5",
    orgId: "org-1",
    categoryId: "cat-2",
    subcategoryId: "subcat-2-1",
    subSubcategoryId: "subsub-2-1-1",
    itemCode: "ITM-CBL-USBC",
    name: "Anker 100W Braided USB-C Fast Charging Cable (2m)",
    hsnSac: "85444299",
    unit: "PCS",
    purchaseUnit: "CARTON",
    unitsPerPack: 24,
    salePrice: 799,
    purchasePrice: 450,
    packPurchasePrice: 10800,
    dummyPurchasePrice: 520,
    taxRate: 18,
    currentStock: 72,
    lowStockAlert: 12,
    description: "Bought in Cartons of 24 PCS, sold per individual cable.",
    imageUrl: null,
    isPublicStorefront: true,
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
]

export default function ItemsPage() {
  const { activeRole, activeBusiness } = useLayoutStore()
  const isRealOrg = UUID_REGEX.test(activeBusiness.id)

  const [liveItems, setLiveItems] = React.useState<SecureItem[]>([])
  const [liveCategories, setLiveCategories] = React.useState<CategoryNode[]>([])
  const [liveShowDummy, setLiveShowDummy] = React.useState(true)
  const [loading, setLoading] = React.useState(false)

  React.useEffect(() => {
    let active = true
    if (!isRealOrg) {
      setLiveItems([])
      setLiveCategories([])
      return
    }
    setLoading(true)
    Promise.all([
      getItemsForRoleAction(activeBusiness.id),
      getCategoriesAction(activeBusiness.id),
    ]).then(([itemsRes, catsRes]) => {
      if (!active) return
      setLiveItems(itemsRes.data)
      setLiveShowDummy(itemsRes.showDummyPrice)
      setLiveCategories(catsRes.data)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [activeBusiness.id, isRealOrg])

  // Real-time price masking simulation for local Demo Mode orgs;
  // for real UUID orgs, purchasePrice is strictly masked server-side by get_items_for_role() RPC!
  const displayItems = React.useMemo(() => {
    if (isRealOrg) return liveItems
    const isAdmin = activeRole === "super_admin" || activeRole === "admin"
    return SEED_ITEMS.map((item) => ({
      ...item,
      orgId: activeBusiness.id,
      purchasePrice: isAdmin ? item.purchasePrice : null,
      packPurchasePrice: isAdmin ? item.packPurchasePrice ?? null : null,
    }))
  }, [isRealOrg, liveItems, activeRole, activeBusiness.id])

  if (loading && isRealOrg) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Loading inventory for {activeBusiness.name}…
      </div>
    )
  }

  return (
    <ItemsDashboard
      key={activeBusiness.id}
      initialItems={displayItems}
      categories={isRealOrg ? liveCategories : SEED_CATEGORIES}
      orgId={activeBusiness.id}
      userRole={activeRole}
      showDummyPrice={isRealOrg ? liveShowDummy : true}
    />
  )
}
