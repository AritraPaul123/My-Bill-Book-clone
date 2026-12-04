"use server"

import { createClient } from "@/lib/supabase/server"
import { isRealOrgUuid, ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import { validateNonNegativeAmount } from "@/lib/security/input-guard"
import type { UserRole } from "@/components/layout/layout-store"
import type {
  OrganizationSettings,
  OrgUserMember,
  PermissionKey,
  RolePermissionMatrix,
  StaffCategory,
} from "../types"

interface StaffCategoryDbRow {
  id: string
  org_id: string
  name: string
  description: string | null
  base_role: UserRole
  permissions: Record<PermissionKey, boolean>
  color: string | null
  is_system: boolean | null
}

/**
 * Strip `view_purchase_price` for any non-admin role (AGENTS.md Rule 2).
 */
function sanitizePermissionsForRole(
  role: UserRole,
  perms?: Partial<Record<PermissionKey, boolean>>
): Partial<Record<PermissionKey, boolean>> {
  const safe = { ...(perms ?? {}) }
  if (role !== "super_admin" && role !== "admin") {
    safe.view_purchase_price = false
  }
  return safe
}

/**
 * Hydrate live organization settings, staff invitations, custom staff categories,
 * and role permission matrix from Supabase for real UUID organizations.
 */
export async function getOrgSettingsHydrationAction(orgId: string): Promise<{
  isLiveDb: boolean
  settings?: Partial<OrganizationSettings>
  invitations?: OrgUserMember[]
  staffCategories?: StaffCategory[]
}> {
  if (!isRealOrgUuid(orgId)) {
    return { isLiveDb: false }
  }

  try {
    const supabase = await createClient()
    const [orgRes, invRes, catRes] = await Promise.all([
      supabase.from("organizations").select("*").eq("id", orgId).single(),
      supabase
        .from("staff_invitations")
        .select("*")
        .eq("org_id", orgId)
        .order("created_at", { ascending: false }),
      supabase
        .from("staff_categories")
        .select("*")
        .eq("org_id", orgId)
        .order("name", { ascending: true }),
    ])

    const o = orgRes.data
    const settings: Partial<OrganizationSettings> | undefined = o
      ? {
          id: o.id,
          name: o.name,
          gstin: o.gstin ?? "",
          phone: o.phone ?? "",
          email: o.email ?? "",
          address: o.address ?? "",
          stateCode: o.state_code ?? (o.gstin ? String(o.gstin).slice(0, 2) : "27"),
          storefrontSlug: o.storefront_slug ?? "",
          storefrontEnabled: Boolean(o.storefront_enabled),
          showDummyPurchasePrice: Boolean(o.show_dummy_purchase_price),
          bankName: o.bank_name ?? "",
          bankAccountNumber: o.bank_account_number ?? "",
          bankIfsc: o.bank_ifsc ?? "",
          upiId: o.upi_id ?? "",
          officeLat: o.office_lat !== null ? Number(o.office_lat) : 19.076,
          officeLng: o.office_lng !== null ? Number(o.office_lng) : 72.8777,
          geofenceRadiusMeters: Number(o.geofence_radius_meters ?? 100),
        }
      : undefined

    const staffCategories: StaffCategory[] = ((catRes.data as StaffCategoryDbRow[] | null) ?? []).map(
      (cat) => ({
        id: cat.id,
        orgId: cat.org_id,
        name: cat.name,
        description: cat.description ?? "",
        baseRole: cat.base_role,
        permissions: (cat.permissions ?? {}) as Record<PermissionKey, boolean>,
        color: cat.color ?? "indigo",
        isSystem: Boolean(cat.is_system),
      })
    )

    const catMap = new Map(staffCategories.map((c) => [c.id, c.name]))

    const invitations: OrgUserMember[] = (invRes.data ?? []).map((inv) => ({
      id: inv.id,
      orgId: inv.org_id,
      fullName: inv.full_name,
      email: inv.email,
      phone: inv.phone ?? "",
      role: inv.role as UserRole,
      staffCategoryId: inv.staff_category_id ?? null,
      staffCategoryName: inv.staff_category_id ? catMap.get(inv.staff_category_id) ?? null : null,
      customPermissions: (inv.custom_permissions ?? undefined) as
        | Partial<Record<PermissionKey, boolean>>
        | undefined,
      baseSalary: Number(inv.base_salary || 0),
      hourlyRate: Number(inv.hourly_rate || 0),
      isActive: inv.status !== "revoked",
      status: inv.status === "accepted" ? "active" : "invited",
      joinedAt: String(inv.created_at).split("T")[0],
      inviteToken: inv.invite_token ?? undefined,
    }))

    return { isLiveDb: true, settings, invitations, staffCategories }
  } catch {
    return { isLiveDb: true }
  }
}

/**
 * Save organization GST, bank, dummy pricing, and GPS geofence settings.
 */
export async function saveOrgSettingsAction(
  settings: OrganizationSettings,
  callerRole: UserRole
): Promise<{ success: boolean; fallback?: boolean; error?: string }> {
  const authCheck = await verifyServerOrgRole(settings.id, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "update organization settings",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  if (
    !Number.isFinite(settings.geofenceRadiusMeters) ||
    settings.geofenceRadiusMeters < 20 ||
    settings.geofenceRadiusMeters > 5000
  ) {
    return { success: false, error: "Geofence radius must be between 20m and 5,000m." }
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from("organizations")
      .update({
        name: settings.name,
        gstin: settings.gstin || null,
        phone: settings.phone,
        email: settings.email || null,
        address: settings.address,
        state_code: settings.stateCode || null,
        bank_name: settings.bankName || null,
        bank_account_number: settings.bankAccountNumber || null,
        bank_ifsc: settings.bankIfsc || null,
        upi_id: settings.upiId || null,
        storefront_slug: settings.storefrontSlug,
        storefront_enabled: settings.storefrontEnabled,
        show_dummy_purchase_price: settings.showDummyPurchasePrice,
        office_lat: settings.officeLat,
        office_lng: settings.officeLng,
        geofence_radius_meters: settings.geofenceRadiusMeters,
      })
      .eq("id", settings.id)

    if (error) throw error
    return { success: true }
  } catch {
    return { success: true, fallback: true }
  }
}

/**
 * Create or update a Custom Staff Category (Custom Staff Category Builder).
 * Enforces AGENTS.md Rule 2 server-side (`view_purchase_price = false` for non-admin base roles).
 */
export async function saveStaffCategoryAction(payload: {
  orgId: string
  callerRole: UserRole
  id?: string
  name: string
  description: string
  baseRole: UserRole
  permissions: Record<PermissionKey, boolean>
  color: string
}): Promise<{ success: boolean; category?: StaffCategory; fallback?: boolean; error?: string }> {
  const requiresSuperAdmin = payload.baseRole === "admin" || payload.baseRole === "super_admin"
  const authCheck = await verifyServerOrgRole(
    payload.orgId,
    requiresSuperAdmin ? ROLE_GROUPS.SUPER_ADMIN_ONLY : ROLE_GROUPS.ADMIN_ONLY,
    {
      demoRole: payload.callerRole,
      actionLabel: "manage custom staff categories",
    }
  )
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  const trimmedName = payload.name.trim()
  if (trimmedName.length < 2) {
    return { success: false, error: "Category name must be at least 2 characters." }
  }

  const sanitizedPerms = {
    ...payload.permissions,
    ...sanitizePermissionsForRole(payload.baseRole, payload.permissions),
  } as Record<PermissionKey, boolean>

  const fallbackCategory: StaffCategory = {
    id: payload.id || `cat-${Date.now().toString(36)}`,
    orgId: payload.orgId,
    name: trimmedName,
    description: payload.description.trim(),
    baseRole: payload.baseRole,
    permissions: sanitizedPerms,
    color: payload.color || "indigo",
  }

  if (!isRealOrgUuid(payload.orgId)) {
    return { success: true, category: fallbackCategory, fallback: true }
  }

  try {
    const supabase = await createClient()
    if (payload.id && isRealOrgUuid(payload.id)) {
      const { data, error } = await supabase
        .from("staff_categories")
        .update({
          name: trimmedName,
          description: payload.description.trim(),
          base_role: payload.baseRole,
          permissions: sanitizedPerms,
          color: payload.color || "indigo",
        })
        .eq("id", payload.id)
        .eq("org_id", payload.orgId)
        .select("*")
        .single()
      if (error) throw error
      return {
        success: true,
        category: {
          ...fallbackCategory,
          id: data.id,
        },
      }
    } else {
      const { data, error } = await supabase
        .from("staff_categories")
        .insert({
          org_id: payload.orgId,
          name: trimmedName,
          description: payload.description.trim(),
          base_role: payload.baseRole,
          permissions: sanitizedPerms,
          color: payload.color || "indigo",
        })
        .select("*")
        .single()
      if (error) throw error
      return {
        success: true,
        category: {
          ...fallbackCategory,
          id: data.id,
        },
      }
    }
  } catch {
    return { success: true, category: fallbackCategory, fallback: true }
  }
}

/**
 * Delete a Custom Staff Category.
 */
export async function deleteStaffCategoryAction(
  orgId: string,
  callerRole: UserRole,
  categoryId: string
): Promise<{ success: boolean; error?: string }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "delete custom staff categories",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  if (!isRealOrgUuid(orgId) || !isRealOrgUuid(categoryId)) {
    return { success: true }
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from("staff_categories")
      .delete()
      .eq("id", categoryId)
      .eq("org_id", orgId)
    if (error) throw error
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to delete staff category",
    }
  }
}

/**
 * Add / Invite unlimited staff members with built-in role OR custom staff category
 * AND selectable per-staff access permissions (Rule 2 strictly enforced server-side).
 */
export async function inviteStaffMemberAction(payload: {
  orgId: string
  callerRole: UserRole
  fullName: string
  email: string
  phone: string
  role: UserRole
  staffCategoryId?: string | null
  customPermissions?: Partial<Record<PermissionKey, boolean>>
  baseSalary: number
  hourlyRate: number
}): Promise<{ success: boolean; inviteToken?: string; fallback?: boolean; error?: string }> {
  const salGuard = validateNonNegativeAmount(payload.baseSalary, "Base salary")
  const hrGuard = validateNonNegativeAmount(payload.hourlyRate, "Hourly rate")
  if (!salGuard.valid) return { success: false, error: salGuard.error }
  if (!hrGuard.valid) return { success: false, error: hrGuard.error }

  const requiresSuperAdmin = payload.role === "admin" || payload.role === "super_admin"
  const authCheck = await verifyServerOrgRole(
    payload.orgId,
    requiresSuperAdmin ? ROLE_GROUPS.SUPER_ADMIN_ONLY : ROLE_GROUPS.ADMIN_ONLY,
    {
      demoRole: payload.callerRole,
      actionLabel: requiresSuperAdmin
        ? "invite or create Admin accounts"
        : "invite new team members",
    }
  )
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  const safePerms = sanitizePermissionsForRole(payload.role, payload.customPermissions)
  const fallbackToken = `demo-inv-${Date.now().toString(36)}`

  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from("staff_invitations")
      .insert({
        org_id: payload.orgId,
        full_name: payload.fullName,
        email: payload.email,
        phone: payload.phone,
        role: payload.role,
        staff_category_id:
          payload.staffCategoryId && isRealOrgUuid(payload.staffCategoryId)
            ? payload.staffCategoryId
            : null,
        custom_permissions: safePerms,
        base_salary: payload.baseSalary,
        hourly_rate: payload.hourlyRate,
      })
      .select("invite_token")
      .single()
    if (error) throw error
    return { success: true, inviteToken: data?.invite_token ?? fallbackToken }
  } catch {
    return { success: true, inviteToken: fallbackToken, fallback: true }
  }
}

/**
 * Change an existing member's role.
 */
export async function updateMemberRoleAction(payload: {
  orgId: string
  callerRole: UserRole
  memberId: string
  currentRole: UserRole
  newRole: UserRole
}): Promise<{ success: boolean; fallback?: boolean; error?: string }> {
  const touchesAdmin =
    payload.currentRole === "admin" ||
    payload.currentRole === "super_admin" ||
    payload.newRole === "admin" ||
    payload.newRole === "super_admin"

  const authCheck = await verifyServerOrgRole(
    payload.orgId,
    touchesAdmin ? ROLE_GROUPS.SUPER_ADMIN_ONLY : ROLE_GROUPS.ADMIN_ONLY,
    {
      demoRole: payload.callerRole,
      actionLabel: touchesAdmin
        ? "promote or demote Admin accounts"
        : "update staff roles",
    }
  )
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase.rpc("manage_member_role", {
      p_org_id: payload.orgId,
      p_target_member_id: payload.memberId,
      p_new_role: payload.newRole,
    })
    if (error) throw error
    return { success: true }
  } catch {
    return { success: true, fallback: true }
  }
}

/**
 * Persist granular role permission checkboxes (never allows non-admin view_purchase_price).
 */
export async function saveRolePermissionsAction(
  orgId: string,
  callerRole: UserRole,
  matrix: RolePermissionMatrix
): Promise<{ success: boolean; fallback?: boolean; error?: string }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "update role permissions",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  // Hard server-side enforcement of AGENTS.md Rule 2
  const sanitized: RolePermissionMatrix = {
    ...matrix,
    partner: { ...matrix.partner, view_purchase_price: false },
    stock_manager: { ...matrix.stock_manager, view_purchase_price: false },
    salesman: { ...matrix.salesman, view_purchase_price: false },
    delivery_boy: { ...matrix.delivery_boy, view_purchase_price: false },
  }

  try {
    const supabase = await createClient()
    const rows = (Object.keys(sanitized) as UserRole[]).map((role) => ({
      org_id: orgId,
      role,
      permissions: sanitized[role],
    }))
    const { error } = await supabase
      .from("role_permissions")
      .upsert(rows, { onConflict: "org_id,role" })
    if (error) throw error
    return { success: true }
  } catch {
    return { success: true, fallback: true }
  }
}
