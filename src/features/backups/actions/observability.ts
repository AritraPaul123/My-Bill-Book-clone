"use server"

import { validateStartupEnv, type StartupEnvReport } from "@/lib/env"
import {
  captureException,
  getRecentObservabilityEvents,
  type CapturedErrorEvent,
} from "@/lib/observability/logger"
import { ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import type { UserRole } from "@/components/layout/layout-store"

export async function getObservabilityStatusAction(
  orgId: string,
  callerRole: UserRole
): Promise<{
  success: boolean
  envReport?: StartupEnvReport
  recentEvents?: CapturedErrorEvent[]
  error?: string
}> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "view system health and error logs",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  return {
    success: true,
    envReport: validateStartupEnv({ forceRefresh: true }),
    recentEvents: getRecentObservabilityEvents(30),
  }
}

export async function triggerTestObservabilityEventAction(
  orgId: string,
  callerRole: UserRole
): Promise<{ success: boolean; event?: CapturedErrorEvent; error?: string }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "send test observability alert",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  const event = await captureException(
    new Error("Synthetic Health Alert: Verified structured JSON logging, redaction & webhook pipeline."),
    {
      source: "server",
      route: "/settings#observability",
      level: "warn",
      meta: {
        orgId,
        purchase_price: "99999", // Verifies automatic redaction -> [REDACTED]
        api_key: "secret-test",
        triggeredBy: authCheck.resolvedRole,
      },
    }
  )

  return { success: true, event }
}
