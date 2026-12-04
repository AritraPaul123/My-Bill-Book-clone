import { createClient } from "@/lib/supabase/server"
import type { UserRole } from "@/components/layout/layout-store"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const ROLE_GROUPS = {
  SUPER_ADMIN_ONLY: ["super_admin"] as readonly UserRole[],
  ADMIN_ONLY: ["super_admin", "admin"] as readonly UserRole[],
  TREASURY: ["super_admin", "admin", "partner"] as readonly UserRole[],
  PURCHASING: ["super_admin", "admin", "partner", "stock_manager"] as readonly UserRole[],
  INVENTORY: ["super_admin", "admin", "stock_manager"] as readonly UserRole[],
  BILLING: ["super_admin", "admin", "partner", "salesman"] as readonly UserRole[],
  DELIVERY: ["super_admin", "admin", "partner", "salesman", "delivery_boy"] as readonly UserRole[],
  ALL_MEMBERS: [
    "super_admin",
    "admin",
    "partner",
    "stock_manager",
    "salesman",
    "delivery_boy",
  ] as readonly UserRole[],
} as const

export interface RbacVerificationResult {
  allowed: boolean
  resolvedRole: UserRole | null
  userId: string | null
  isDemoOrg: boolean
  error?: string
}

export function isRealOrgUuid(orgId: string): boolean {
  return UUID_REGEX.test(orgId)
}

/**
 * Strict Server-Side RBAC Verification:
 * - For real Supabase organizations (UUID `orgId`): ALWAYS queries `auth.getUser()` and
 *   `organization_members` in Postgres — NEVER trusts a client-supplied `callerRole` parameter!
 * - For local demo orgs (non-UUID e.g. `"org-1"`): enforces `allowedRoles` against the
 *   explicitly provided `demoRole` so simulated RBAC testing behaves identically.
 */
export async function verifyServerOrgRole(
  orgId: string,
  allowedRoles: readonly UserRole[],
  options?: {
    demoRole?: UserRole
    actionLabel?: string
  }
): Promise<RbacVerificationResult> {
  const label = options?.actionLabel ?? "perform this action"

  // Real multi-tenant Supabase organization -> strict DB-backed role verification
  if (isRealOrgUuid(orgId)) {
    try {
      const supabase = await createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        return {
          allowed: false,
          resolvedRole: null,
          userId: null,
          isDemoOrg: false,
          error: `Authentication required to ${label}. Please sign in.`,
        }
      }

      const { data: member, error } = await supabase
        .from("organization_members")
        .select("role, is_active")
        .eq("org_id", orgId)
        .eq("user_id", user.id)
        .eq("is_active", true)
        .single()

      if (error || !member) {
        return {
          allowed: false,
          resolvedRole: null,
          userId: user.id,
          isDemoOrg: false,
          error: `Access Denied: You are not an active member of this organization.`,
        }
      }

      const dbRole = member.role as UserRole
      if (!allowedRoles.includes(dbRole)) {
        return {
          allowed: false,
          resolvedRole: dbRole,
          userId: user.id,
          isDemoOrg: false,
          error: `Access Denied: Your role (${dbRole.replace("_", " ")}) is not authorized to ${label}.`,
        }
      }

      return {
        allowed: true,
        resolvedRole: dbRole,
        userId: user.id,
        isDemoOrg: false,
      }
    } catch {
      return {
        allowed: false,
        resolvedRole: null,
        userId: null,
        isDemoOrg: false,
        error: `Unable to verify organization permissions. Please retry.`,
      }
    }
  }

  // Local Demo Organization -> still enforce role hierarchy against active demo role
  const effectiveDemoRole = options?.demoRole ?? "admin"
  if (!allowedRoles.includes(effectiveDemoRole)) {
    return {
      allowed: false,
      resolvedRole: effectiveDemoRole,
      userId: null,
      isDemoOrg: true,
      error: `Access Denied: Role "${effectiveDemoRole.replace("_", " ")}" cannot ${label}.`,
    }
  }

  return {
    allowed: true,
    resolvedRole: effectiveDemoRole,
    userId: null,
    isDemoOrg: true,
  }
}
