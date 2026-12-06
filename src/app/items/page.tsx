"use client"

import * as React from "react"
import { ItemsDashboard } from "@/features/items/components"
import { SecureItem, CategoryNode } from "@/features/items/types"
import { getCategoriesAction, getItemsForRoleAction } from "@/features/items/actions"
import {
  applyRecoveryDelta,
  useRecycleBinStore,
} from "@/features/backups/hooks/use-recycle-bin-store"
import { useLayoutStore } from "@/components/layout"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Initial Seed Data with 3-Level nested hierarchy
const SEED_CATEGORIES: CategoryNode[] = []

const SEED_ITEMS: SecureItem[] = []

export default function ItemsPage() {
  const { activeRole, activeBusiness } = useLayoutStore()
  const isRealOrg = UUID_REGEX.test(activeBusiness.id)
  const { buckets, ensureHydrated } = useRecycleBinStore()

  const [liveItems, setLiveItems] = React.useState<SecureItem[]>([])
  const [demoBaseItems, setDemoBaseItems] = React.useState<SecureItem[]>(SEED_ITEMS)
  const [liveCategories, setLiveCategories] = React.useState<CategoryNode[]>([])
  const [demoCategories, setDemoCategories] = React.useState<CategoryNode[]>(SEED_CATEGORIES)
  const [liveShowDummy, setLiveShowDummy] = React.useState(true)
  const [loading, setLoading] = React.useState(false)

  const reloadLiveInventory = React.useCallback(async () => {
    if (!isRealOrg) return
    const [itemsRes, catsRes] = await Promise.all([
      getItemsForRoleAction(activeBusiness.id),
      getCategoriesAction(activeBusiness.id),
    ])
    setLiveItems(itemsRes.data)
    setLiveShowDummy(itemsRes.showDummyPrice)
    setLiveCategories(catsRes.data)
  }, [activeBusiness.id, isRealOrg])

  React.useEffect(() => {
    let active = true
    ensureHydrated(activeBusiness.id, isRealOrg)

    if (!isRealOrg) {
      setLiveItems([])
      setLiveCategories([])
      if (typeof window !== "undefined") {
        try {
          const savedItems = window.localStorage.getItem(`mybillbook_items_${activeBusiness.id}`)
          if (savedItems) {
            setDemoBaseItems(JSON.parse(savedItems))
          } else {
            setDemoBaseItems(SEED_ITEMS.map((it) => ({ ...it, orgId: activeBusiness.id })))
          }
        } catch {
          setDemoBaseItems(SEED_ITEMS.map((it) => ({ ...it, orgId: activeBusiness.id })))
        }
      }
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
  }, [activeBusiness.id, isRealOrg, ensureHydrated])

  const handlePersistDemoItems = React.useCallback(
    (nextItems: SecureItem[]) => {
      if (isRealOrg) return
      setDemoBaseItems(nextItems)
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            `mybillbook_items_${activeBusiness.id}`,
            JSON.stringify(nextItems)
          )
        } catch {
          // ignore storage quota errors
        }
      }
    },
    [activeBusiness.id, isRealOrg]
  )

  // Real-time price masking simulation for local Demo Mode orgs + Recycle Bin delta sync;
  // for real UUID orgs, purchasePrice is strictly masked server-side by get_items_for_role() RPC!
  const displayItems = React.useMemo(() => {
    if (isRealOrg) return liveItems
    const isAdmin =
      activeRole === "main_super_admin" ||
      activeRole === "super_admin" ||
      activeRole === "admin"
    const merged = applyRecoveryDelta(buckets[activeBusiness.id], "items", demoBaseItems)
    return merged.map((item) => ({
      ...item,
      orgId: activeBusiness.id,
      purchasePrice: isAdmin ? item.purchasePrice : null,
      packPurchasePrice: isAdmin ? item.packPurchasePrice ?? null : null,
    }))
  }, [isRealOrg, liveItems, activeRole, activeBusiness.id, buckets, demoBaseItems])

  const displayCategories = React.useMemo(() => {
    if (isRealOrg) return liveCategories
    const deletedCats = new Set(buckets[activeBusiness.id]?.deletedIds?.categories ?? [])
    const filterTree = (nodes: CategoryNode[]): CategoryNode[] =>
      nodes
        .filter((n) => !deletedCats.has(n.id))
        .map((n) => ({
          ...n,
          children: n.children ? filterTree(n.children) : [],
        }))
    return filterTree(demoCategories)
  }, [isRealOrg, liveCategories, buckets, activeBusiness.id, demoCategories])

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
      categories={displayCategories}
      orgId={activeBusiness.id}
      userRole={activeRole}
      showDummyPrice={isRealOrg ? liveShowDummy : true}
      onPersistDemoItems={handlePersistDemoItems}
      onCategoriesChange={isRealOrg ? reloadLiveInventory : undefined}
      onAddDemoCategory={(cat) => {
        if (isRealOrg) return
        setDemoCategories((prev) => [...prev, cat])
      }}
      onRefreshLive={reloadLiveInventory}
    />
  )
}
