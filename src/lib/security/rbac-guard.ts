import { createClient } from "@/lib/supabase/server"
import type { UserRole } from "@/components/layout/layout-store"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const ROLE_GROUPS = {
  MAIN_SUPER_ADMIN_ONLY: ["main_super_admin"] as readonly UserRole[],
  PLATFORM_ADMINS: ["main_super_admin", "super_admin"] as readonly UserRole[],
  SUPER_ADMIN_ONLY: ["main_super_admin", "super_admin"] as readonly UserRole[],
  ADMIN_ONLY: ["main_super_admin", "super_admin", "admin"] as readonly UserRole[],
  STORE_OPERATIONS: ["main_super_admin", "super_admin", "admin", "store_manager"] as readonly UserRole[],
  TREASURY: ["main_super_admin", "super_admin", "admin", "partner"] as readonly UserRole[],
  PURCHASING: [
    "main_super_admin",
    "super_admin",
    "admin",
    "partner",
    "store_manager",
    "stock_manager",
  ] as readonly UserRole[],
  INVENTORY: [
    "main_super_admin",
    "super_admin",
    "admin",
    "store_manager",
    "stock_manager",
  ] as readonly UserRole[],
  BILLING: [
    "main_super_admin",
    "super_admin",
    "admin",
    "partner",
    "store_manager",
    "salesman",
  ] as readonly UserRole[],
  DELIVERY: [
    "main_super_admin",
    "super_admin",
    "admin",
    "partner",
    "store_manager",
    "salesman",
    "delivery_boy",
  ] as readonly UserRole[],
  ALL_MEMBERS: [
    "main_super_admin",
    "super_admin",
    "admin",
    "partner",
    "store_manager",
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
 * Returns true ONLY for owner/admin tiers permitted to view real `purchase_price` (AGENTS.md Rule 2).
 * Store Manager, Partner, Stock Manager, Salesman, and Delivery Boy NEVER receive real purchase cost.
 */
export function isCostAuthorizedRole(role?: UserRole | null): boolean {
  return role === "main_super_admin" || role === "super_admin" || role === "admin"
}

/**
 * Strict Server-Side RBAC & Account Suspension Verification:
 * - For real Supabase organizations (UUID `orgId`): ALWAYS queries `auth.getUser()`,
 *   checks `platform_admins` (Main Super Admin / Area Super Admin territory scope) or
 *   `organization_members` + `organizations.account_status`, and NEVER trusts a client role!
 * - Immediately rejects suspended Retailer accounts (`account_status = 'suspended'`) or
 *   suspended staff (`is_active = false`).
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

      // 1. Check if caller is an active Platform Admin (`main_super_admin` or `super_admin`)
      const { data: platformAdmin } = await supabase
        .from("platform_admins")
        .select("id, platform_role, status")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .maybeSingle()

      if (platformAdmin) {
        if (platformAdmin.status === "suspended") {
          return {
            allowed: false,
            resolvedRole: null,
            userId: user.id,
            isDemoOrg: false,
            error: "Your Super Admin account has been suspended by the RJ Tech Platform Owner.",
          }
        }

        const pRole = platformAdmin.platform_role as UserRole
        if (pRole === "main_super_admin" && allowedRoles.includes("main_super_admin")) {
          return { allowed: true, resolvedRole: "main_super_admin", userId: user.id, isDemoOrg: false }
        }

        if (pRole === "super_admin" && allowedRoles.includes("super_admin")) {
          // Enforce Area Super Admin Isolation: must manage this Retailer's Area or have onboarded it
          const [{ data: orgRow }, { data: areaLinks }] = await Promise.all([
            supabase
              .from("organizations")
              .select("area_id, onboarded_by_super_admin_id")
              .eq("id", orgId)
              .maybeSingle(),
            supabase
              .from("super_admin_areas")
              .select("area_id")
              .eq("super_admin_id", platformAdmin.id),
          ])
          const myAreaIds = new Set((areaLinks ?? []).map((a) => String(a.area_id)))
          const ownsRetailer =
            orgRow &&
            (orgRow.onboarded_by_super_admin_id === platformAdmin.id ||
              (orgRow.area_id && myAreaIds.has(String(orgRow.area_id))))

          if (ownsRetailer) {
            return { allowed: true, resolvedRole: "super_admin", userId: user.id, isDemoOrg: false }
          }
        }
      }

      // 2. Check Retailer membership + Retailer suspension status
      const { data: member, error } = await supabase
        .from("organization_members")
        .select("role, is_active, organization:organizations(account_status)")
        .eq("org_id", orgId)
        .eq("user_id", user.id)
        .single()

      if (error || !member || !member.is_active) {
        return {
          allowed: false,
          resolvedRole: null,
          userId: user.id,
          isDemoOrg: false,
          error: "Access Denied: Your account is inactive, suspended, or not assigned to this Retailer.",
        }
      }

      const orgRel = Array.isArray(member.organization)
        ? member.organization[0]
        : member.organization
      if (orgRel && orgRel.account_status === "suspended") {
        return {
          allowed: false,
          resolvedRole: null,
          userId: user.id,
          isDemoOrg: false,
          error: "Retailer Account Suspended: Contact your Area Super Admin or RJ Tech Support.",
        }
      }

      const dbRole = member.role as UserRole
      if (!allowedRoles.includes(dbRole)) {
        return {
          allowed: false,
          resolvedRole: dbRole,
          userId: user.id,
          isDemoOrg: false,
          error: `Access Denied: Your role (${dbRole.replace(/_/g, " ")}) is not authorized to ${label}.`,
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
        error: "Unable to verify organization permissions. Please retry.",
      }
    }
  }

  // Non-UUID or unauthenticated organization -> deny access in production
  return {
    allowed: false,
    resolvedRole: null,
    userId: null,
    isDemoOrg: false,
    error: `Authentication and a valid organization are required to ${label}.`,
  }
}
