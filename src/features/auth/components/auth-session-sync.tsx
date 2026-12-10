"use client"

import * as React from "react"
import { useLayoutStore } from "@/components/layout/layout-store"
import { useOperationsStore } from "@/features/banking/hooks/use-operations-store"
import { getOrgOperationsAction } from "@/features/banking/actions"
import { getAuthSessionAction } from "../actions"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Hydrates Zustand layout store with real Supabase auth user + organizations,
 * and automatically syncs live Cash/Bank accounts, transactions, cheques, and
 * expenses whenever the active organization is a real Supabase UUID org.
 */
export function AuthSessionSync() {
  const setAuthSession = useLayoutStore((s) => s.setAuthSession)
  const activeBusinessId = useLayoutStore((s) => s.activeBusiness.id)
  const hydrateOrgOperations = useOperationsStore((s) => s.hydrateOrgOperations)
  const resetToDemoOperations = useOperationsStore((s) => s.resetToDemoOperations)
  const hydratedOrgId = useOperationsStore((s) => s.hydratedOrgId)

  // 1. Hydrate authenticated Supabase user & org memberships
  React.useEffect(() => {
    let active = true
    getAuthSessionAction().then((payload) => {
      if (!active) return
      setAuthSession(payload.user, payload.businesses, payload.platformRole)
    })
    return () => {
      active = false
    }
  }, [setAuthSession])

  // 2. Hydrate live Cash/Bank/Cheques/Expenses whenever activeBusiness switches
  React.useEffect(() => {
    let active = true
    if (UUID_REGEX.test(activeBusinessId)) {
      if (hydratedOrgId === activeBusinessId) return
      getOrgOperationsAction(activeBusinessId).then((res) => {
        if (!active || !res.isLiveDb) return
        hydrateOrgOperations(activeBusinessId, {
          accounts: res.accounts,
          transactions: res.transactions,
          cheques: res.cheques,
          expenses: res.expenses,
        })
      })
    } else if (hydratedOrgId !== null) {
      resetToDemoOperations()
    }
    return () => {
      active = false
    }
  }, [activeBusinessId, hydratedOrgId, hydrateOrgOperations, resetToDemoOperations])

  return null
}
