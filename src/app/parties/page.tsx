"use client"

import * as React from "react"
import { PartiesDashboard } from "@/features/parties/components"
import { Party } from "@/features/parties/types"
import { getPartiesAction } from "@/features/parties/actions"
import {
  applyRecoveryDelta,
  useRecycleBinStore,
} from "@/features/backups/hooks/use-recycle-bin-store"
import { useLayoutStore } from "@/components/layout"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SEED_PARTIES: Party[] = []

export default function PartiesPage() {
  const { activeBusiness } = useLayoutStore()
  const isRealOrg = UUID_REGEX.test(activeBusiness.id)
  const { buckets, ensureHydrated } = useRecycleBinStore()

  const [liveParties, setLiveParties] = React.useState<Party[]>([])
  const [demoBaseParties, setDemoBaseParties] = React.useState<Party[]>(SEED_PARTIES)
  const [loading, setLoading] = React.useState(false)

  const reloadLiveParties = React.useCallback(async () => {
    if (!isRealOrg) return
    const res = await getPartiesAction(activeBusiness.id)
    setLiveParties(res.data)
  }, [activeBusiness.id, isRealOrg])

  React.useEffect(() => {
    let active = true
    ensureHydrated(activeBusiness.id, isRealOrg)

    if (!isRealOrg) {
      setLiveParties([])
      if (typeof window !== "undefined") {
        try {
          const saved = window.localStorage.getItem(`mybillbook_parties_${activeBusiness.id}`)
          if (saved) {
            setDemoBaseParties(JSON.parse(saved))
          } else {
            setDemoBaseParties(SEED_PARTIES.map((p) => ({ ...p, orgId: activeBusiness.id })))
          }
        } catch {
          setDemoBaseParties(SEED_PARTIES.map((p) => ({ ...p, orgId: activeBusiness.id })))
        }
      }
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
  }, [activeBusiness.id, isRealOrg, ensureHydrated])

  const handlePersistDemoParties = React.useCallback(
    (next: Party[]) => {
      if (isRealOrg) return
      setDemoBaseParties(next)
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            `mybillbook_parties_${activeBusiness.id}`,
            JSON.stringify(next)
          )
        } catch {
          // ignore
        }
      }
    },
    [activeBusiness.id, isRealOrg]
  )

  const displayParties = React.useMemo(() => {
    if (isRealOrg) return liveParties
    return applyRecoveryDelta(buckets[activeBusiness.id], "parties", demoBaseParties)
  }, [isRealOrg, liveParties, buckets, activeBusiness.id, demoBaseParties])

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
      initialParties={displayParties}
      orgId={activeBusiness.id}
      onPersistDemoParties={handlePersistDemoParties}
      onRefreshLive={reloadLiveParties}
    />
  )
}
