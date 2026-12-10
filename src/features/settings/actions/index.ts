"use server"

import { createClient } from "@/lib/supabase/server"
import { createClient as createServiceClient } from "@supabase/supabase-js"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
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
 * Hydrate live organization settings, staff invitations/members, custom staff categories,
 * and enforce server-side Super Admin stealth visibility so unauthorized subordinate
 * members never receive Super Admin rows over the wire.
 */
export async function getOrgSettingsHydrationAction(orgId: string): Promise<{
  isLiveDb: boolean
  settings?: Partial<OrganizationSettings>
  invitations?: OrgUserMember[]
  staffCategories?: StaffCategory[]
  callerCanViewSuperAdmin?: boolean
}> {
  if (!isRealOrgUuid(orgId)) {
    return { isLiveDb: false }
  }

  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const [orgRes, invRes, omRes, catRes] = await Promise.all([
      supabase.from("organizations").select("*").eq("id", orgId).single(),
      supabase
        .from("staff_invitations")
        .select("*")
        .eq("org_id", orgId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      supabase
        .from("organization_members")
        .select("*")
        .eq("org_id", orgId)
        .is("deleted_at", null)
        .order("joined_at", { ascending: true }),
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
    const acceptedUserIds = new Set<string>()
    const invitedEmails = new Set<string>()

    // Determine caller's role and whether they are permitted to see Super Admin rows
    let callerCanViewSuperAdmin = false
    if (user) {
      const callerMember = (omRes.data ?? []).find((m) => m.user_id === user.id)
      const callerInvite = (invRes.data ?? []).find(
        (inv) => user.email && String(inv.email).toLowerCase() === user.email.toLowerCase()
      )
      if (callerMember || callerInvite) {
        callerCanViewSuperAdmin =
          callerMember?.role === "super_admin" ||
          Boolean(callerMember?.can_view_super_admin) ||
          Boolean(callerInvite?.can_view_super_admin)
      }
    }

    const fromInvites: OrgUserMember[] = (invRes.data ?? []).map((inv) => {
      if (inv.accepted_by) acceptedUserIds.add(String(inv.accepted_by))
      if (inv.email) invitedEmails.add(String(inv.email).toLowerCase())
      const isRevoked = inv.status === "revoked"
      return {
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
        canViewSuperAdmin:
          inv.role === "super_admin" ? true : Boolean(inv.can_view_super_admin),
        baseSalary: Number(inv.base_salary || 0),
        hourlyRate: Number(inv.hourly_rate || 0),
        isActive: !isRevoked,
        status: isRevoked ? "suspended" : inv.status === "accepted" ? "active" : "invited",
        joinedAt: String(inv.created_at).split("T")[0],
        inviteToken: inv.invite_token ?? undefined,
      }
    })

    // Include direct `organization_members` (e.g. Super Admin owner created on org bootstrap)
    const fromDirectMembers: OrgUserMember[] = (omRes.data ?? [])
      .filter((om) => {
        if (acceptedUserIds.has(String(om.user_id))) return false
        if (om.email && invitedEmails.has(String(om.email).toLowerCase())) return false
        return true
      })
      .map((om) => {
        const isCurrentAuthUser = Boolean(user && om.user_id === user.id)
        const fallbackEmail = isCurrentAuthUser ? user?.email ?? "" : ""
        const fallbackName =
          om.full_name ||
          (isCurrentAuthUser
            ? (user?.user_metadata?.full_name as string | undefined) || "Organization Owner"
            : om.role === "super_admin"
              ? "Super Admin"
              : "Team Member")
        return {
          id: om.id,
          orgId: om.org_id,
          fullName: fallbackName,
          email: om.email ?? fallbackEmail,
          phone: om.phone ?? "",
          role: om.role as UserRole,
          staffCategoryId: om.staff_category_id ?? null,
          staffCategoryName: om.staff_category_id ? catMap.get(om.staff_category_id) ?? null : null,
          customPermissions: (om.custom_permissions ?? undefined) as
            | Partial<Record<PermissionKey, boolean>>
            | undefined,
          canViewSuperAdmin:
            om.role === "super_admin" ? true : Boolean(om.can_view_super_admin),
          baseSalary: Number(om.base_salary || 0),
          hourlyRate: Number(om.hourly_rate || 0),
          isActive: Boolean(om.is_active),
          status: om.is_active ? "active" : "suspended",
          joinedAt: String(om.joined_at ?? new Date().toISOString()).split("T")[0],
        }
      })

    const combined = [...fromDirectMembers, ...fromInvites]

    // Include the Area Super Admin / Main Super Admin when callerCanViewSuperAdmin is true
    if (callerCanViewSuperAdmin) {
      const { data: saRpc } = await supabase.rpc("get_org_super_admin_if_visible", {
        p_org_id: orgId,
      })

      if (saRpc && typeof saRpc === "object" && "email" in saRpc) {
        const saRow = saRpc as {
          id: string
          fullName: string
          email: string
          phone?: string
          status?: string
          createdAt?: string
        }
        if (!combined.some((m) => m.email.toLowerCase() === String(saRow.email).toLowerCase())) {
          combined.unshift({
            id: String(saRow.id),
            orgId,
            fullName: String(saRow.fullName),
            email: String(saRow.email),
            phone: String(saRow.phone ?? ""),
            role: "super_admin",
            staffCategoryId: null,
            staffCategoryName: "Super Admin",
            canViewSuperAdmin: true,
            baseSalary: 0,
            hourlyRate: 0,
            isActive: saRow.status === "active",
            status: saRow.status === "active" ? "active" : "suspended",
            joinedAt: String(saRow.createdAt ?? new Date().toISOString()).split("T")[0],
          })
        }
      }
    }

    // Strict Server-Side Visibility Filter: omit `super_admin` members when caller isn't allowed to see them
    const visibleMembers = callerCanViewSuperAdmin
      ? combined
      : combined.filter((m) => m.role !== "super_admin")

    return {
      isLiveDb: true,
      settings,
      invitations: visibleMembers,
      staffCategories,
      callerCanViewSuperAdmin,
    }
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
 * Add / Invite unlimited staff members with built-in role OR custom staff category,
 * selectable per-staff access permissions (Rule 2 strictly enforced server-side),
 * and Super Admin stealth visibility selection (`canViewSuperAdmin`).
 */
export async function inviteStaffMemberAction(payload: {
  orgId: string
  orgName?: string
  callerRole: UserRole
  fullName: string
  email: string
  phone: string
  role: UserRole
  staffCategoryId?: string | null
  customPermissions?: Partial<Record<PermissionKey, boolean>>
  canViewSuperAdmin?: boolean
  baseSalary: number
  hourlyRate: number
}): Promise<{
  success: boolean
  memberId?: string
  inviteToken?: string
  inviteUrl?: string
  mailtoUrl?: string
  smsUrl?: string
  whatsappUrl?: string
  canViewSuperAdmin?: boolean
  fallback?: boolean
  error?: string
}> {
  const salGuard = validateNonNegativeAmount(payload.baseSalary, "Base salary")
  const hrGuard = validateNonNegativeAmount(payload.hourlyRate, "Hourly rate")
  if (!salGuard.valid) return { success: false, error: salGuard.error }
  if (!hrGuard.valid) return { success: false, error: hrGuard.error }

  const requiresMainSuperAdmin = payload.role === "main_super_admin"
  const requiresSuperAdmin =
    requiresMainSuperAdmin || payload.role === "admin" || payload.role === "super_admin"
  const authCheck = await verifyServerOrgRole(
    payload.orgId,
    requiresMainSuperAdmin
      ? ROLE_GROUPS.MAIN_SUPER_ADMIN_ONLY
      : requiresSuperAdmin
        ? ROLE_GROUPS.SUPER_ADMIN_ONLY
        : ROLE_GROUPS.ADMIN_ONLY,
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

  // Only a verified Super Admin can allow subordinate members to see Super Admin
  const isCallerSa =
    authCheck.resolvedRole === "main_super_admin" || authCheck.resolvedRole === "super_admin"
  const resolvedCanViewSuperAdmin =
    payload.role === "main_super_admin" || payload.role === "super_admin"
      ? true
      : isCallerSa
        ? Boolean(payload.canViewSuperAdmin)
        : false

  const safePerms = sanitizePermissionsForRole(payload.role, payload.customPermissions)
  const demoMeta = Buffer.from(
    JSON.stringify({
      orgId: payload.orgId,
      orgName: payload.orgName || "RJ Tech Store",
      fullName: payload.fullName.trim(),
      email: payload.email.trim().toLowerCase(),
      role: payload.role,
    })
  ).toString("base64url")
  const fallbackToken = `demo-inv-${demoMeta}`

  let baseUrl = process.env.NEXT_PUBLIC_SITE_URL || ""
  if (!baseUrl) {
    try {
      const hdrs = await headers()
      const origin = hdrs.get("origin")
      if (origin) {
        baseUrl = origin
      } else {
        const host = hdrs.get("x-forwarded-host") || hdrs.get("host") || "localhost:3000"
        const proto = hdrs.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https")
        baseUrl = `${proto}://${host}`
      }
    } catch {
      baseUrl = "http://localhost:3000"
    }
  }

  const dispatchInviteNotifications = async (token: string) => {
    const inviteUrl = `${baseUrl}/invite/${token}`
    const cleanPhone = payload.phone.replace(/\D/g, "")
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone
    const roleLabel = payload.role.replace(/_/g, " ")
    const shopLabel = payload.orgName ? `${payload.orgName} on RJ Tech` : "RJ Tech"
    const subject = `Invitation to join ${shopLabel} (${roleLabel})`
    const messageText = `Hi ${payload.fullName}, you have been invited to join ${shopLabel} with the role "${roleLabel}". Open this link to create your password (or log in if already registered) and enter the platform: ${inviteUrl}`

    const mailtoUrl = `mailto:${encodeURIComponent(payload.email.trim().toLowerCase())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(messageText)}`
    const smsUrl = `sms:${cleanPhone}?body=${encodeURIComponent(messageText)}`
    const whatsappUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(messageText)}`

    return { inviteUrl, mailtoUrl, smsUrl, whatsappUrl }
  }

  if (!isRealOrgUuid(payload.orgId)) {
    const notify = await dispatchInviteNotifications(fallbackToken)
    return {
      success: true,
      memberId: `m-${Date.now()}`,
      inviteToken: fallbackToken,
      ...notify,
      canViewSuperAdmin: resolvedCanViewSuperAdmin,
      fallback: true,
    }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from("staff_invitations")
      .insert({
        org_id: payload.orgId,
        full_name: payload.fullName.trim(),
        email: payload.email.trim().toLowerCase(),
        phone: payload.phone.trim(),
        role: payload.role,
        staff_category_id:
          payload.staffCategoryId && isRealOrgUuid(payload.staffCategoryId)
            ? payload.staffCategoryId
            : null,
        custom_permissions: safePerms,
        can_view_super_admin: resolvedCanViewSuperAdmin,
        base_salary: payload.baseSalary,
        hourly_rate: payload.hourlyRate,
      })
      .select("id, invite_token")
      .single()
    if (error) throw error
    revalidatePath("/settings")
    const token = data?.invite_token ?? fallbackToken
    const notify = await dispatchInviteNotifications(token)
    return {
      success: true,
      memberId: data?.id,
      inviteToken: token,
      ...notify,
      canViewSuperAdmin: resolvedCanViewSuperAdmin,
    }
  } catch {
    const notify = await dispatchInviteNotifications(fallbackToken)
    return {
      success: true,
      memberId: `m-${Date.now()}`,
      inviteToken: fallbackToken,
      ...notify,
      canViewSuperAdmin: resolvedCanViewSuperAdmin,
      fallback: true,
    }
  }
}

/**
 * Full Staff Details Editor (Super Admin & Admin):
 * Updates name, email, phone, role, custom category, salary, hourly rate,
 * active/suspended status, custom permissions, and (Super Admin only) Super Admin visibility.
 */
export async function updateStaffMemberAction(payload: {
  orgId: string
  callerRole: UserRole
  memberId: string
  currentRole: UserRole
  fullName: string
  email: string
  phone: string
  role: UserRole
  staffCategoryId?: string | null
  customPermissions?: Partial<Record<PermissionKey, boolean>>
  canViewSuperAdmin?: boolean
  baseSalary: number
  hourlyRate: number
  isActive: boolean
}): Promise<{
  success: boolean
  canViewSuperAdmin?: boolean
  fallback?: boolean
  error?: string
}> {
  const salGuard = validateNonNegativeAmount(payload.baseSalary, "Base salary")
  const hrGuard = validateNonNegativeAmount(payload.hourlyRate, "Hourly rate")
  if (!salGuard.valid) return { success: false, error: salGuard.error }
  if (!hrGuard.valid) return { success: false, error: hrGuard.error }

  if (!payload.fullName || payload.fullName.trim().length < 2) {
    return { success: false, error: "Full name must be at least 2 characters." }
  }

  const touchesMainSuperAdmin =
    payload.currentRole === "main_super_admin" || payload.role === "main_super_admin"
  const touchesSuperAdmin =
    touchesMainSuperAdmin ||
    payload.currentRole === "super_admin" ||
    payload.role === "super_admin"

  const authCheck = await verifyServerOrgRole(
    payload.orgId,
    touchesMainSuperAdmin
      ? ROLE_GROUPS.MAIN_SUPER_ADMIN_ONLY
      : touchesSuperAdmin
        ? ROLE_GROUPS.SUPER_ADMIN_ONLY
        : ROLE_GROUPS.ADMIN_ONLY,
    {
      demoRole: payload.callerRole,
      actionLabel: touchesSuperAdmin
        ? "edit Super Admin accounts"
        : "edit staff member details",
    }
  )
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  const safePerms = sanitizePermissionsForRole(payload.role, payload.customPermissions)
  const isCallerSuperAdmin =
    authCheck.resolvedRole === "main_super_admin" || authCheck.resolvedRole === "super_admin"
  const resolvedCanViewSa =
    payload.role === "main_super_admin" || payload.role === "super_admin"
      ? true
      : isCallerSuperAdmin && payload.canViewSuperAdmin !== undefined
        ? Boolean(payload.canViewSuperAdmin)
        : undefined

  if (!isRealOrgUuid(payload.orgId) || !isRealOrgUuid(payload.memberId)) {
    return {
      success: true,
      canViewSuperAdmin: resolvedCanViewSa,
      fallback: true,
    }
  }

  try {
    const supabase = await createClient()
    const rpcPayload: Record<string, unknown> = {
      org_id: payload.orgId,
      member_id: payload.memberId,
      full_name: payload.fullName.trim(),
      email: payload.email.trim().toLowerCase(),
      phone: payload.phone.trim(),
      role: payload.role,
      staff_category_id:
        payload.staffCategoryId && isRealOrgUuid(payload.staffCategoryId)
          ? payload.staffCategoryId
          : null,
      custom_permissions: safePerms,
      base_salary: payload.baseSalary,
      hourly_rate: payload.hourlyRate,
      is_active: payload.isActive,
    }
    if (isCallerSuperAdmin && resolvedCanViewSa !== undefined) {
      rpcPayload.can_view_super_admin = resolvedCanViewSa
    }

    const { error } = await supabase.rpc("update_staff_member_details", {
      payload: rpcPayload,
    })
    if (error) {
      if (error.message.includes("ACCESS_DENIED") || error.message.includes("INVALID_")) {
        return { success: false, error: error.message }
      }
      throw error
    }
    revalidatePath("/settings")
    return { success: true, canViewSuperAdmin: resolvedCanViewSa }
  } catch {
    return { success: true, canViewSuperAdmin: resolvedCanViewSa, fallback: true }
  }
}

/**
 * Super Admin Only: Toggle whether one or multiple subordinate members can see Super Admin.
 */
export async function toggleSuperAdminVisibilityAction(payload: {
  orgId: string
  callerRole: UserRole
  memberIds: string[]
  canViewSuperAdmin: boolean
}): Promise<{ success: boolean; fallback?: boolean; error?: string }> {
  const authCheck = await verifyServerOrgRole(
    payload.orgId,
    ROLE_GROUPS.SUPER_ADMIN_ONLY,
    {
      demoRole: payload.callerRole,
      actionLabel: "control whether subordinate members can see Super Admin",
    }
  )
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  const validIds = payload.memberIds.filter(isRealOrgUuid)
  if (!isRealOrgUuid(payload.orgId) || validIds.length === 0) {
    return { success: true, fallback: true }
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase.rpc("set_member_super_admin_visibility", {
      p_org_id: payload.orgId,
      p_member_ids: validIds,
      p_can_view: payload.canViewSuperAdmin,
    })
    if (error) {
      return { success: false, error: error.message }
    }
    revalidatePath("/settings")
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update visibility",
    }
  }
}

/**
 * Soft-delete / archive a staff member so mistaken removals can be recovered from the Recycle Bin.
 */
export async function removeStaffMemberAction(payload: {
  orgId: string
  callerRole: UserRole
  memberId: string
  targetRole: UserRole
  reason?: string
}): Promise<{ success: boolean; fallback?: boolean; error?: string }> {
  if (payload.targetRole === "super_admin") {
    return { success: false, error: "Super Admin owner account cannot be deleted." }
  }

  const touchesAdmin = payload.targetRole === "admin"
  const authCheck = await verifyServerOrgRole(
    payload.orgId,
    touchesAdmin ? ROLE_GROUPS.SUPER_ADMIN_ONLY : ROLE_GROUPS.ADMIN_ONLY,
    {
      demoRole: payload.callerRole,
      actionLabel: touchesAdmin ? "remove Admin accounts" : "remove staff members",
    }
  )
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  if (!isRealOrgUuid(payload.orgId) || !isRealOrgUuid(payload.memberId)) {
    return { success: true, fallback: true }
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase.rpc("soft_delete_record", {
      p_org_id: payload.orgId,
      p_table: "staff_invitations",
      p_record_id: payload.memberId,
      p_reason: payload.reason?.trim() || "Removed from Team & Staff",
    })
    if (error) return { success: false, error: error.message }
    revalidatePath("/settings")
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to remove staff member",
    }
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

  if (!isRealOrgUuid(payload.orgId) || !isRealOrgUuid(payload.memberId)) {
    return { success: true, fallback: true }
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase.rpc("manage_member_role", {
      p_org_id: payload.orgId,
      p_target_member_id: payload.memberId,
      p_new_role: payload.newRole,
    })
    if (error) {
      // Fallback if target row is in staff_invitations
      await supabase
        .from("staff_invitations")
        .update({ role: payload.newRole, updated_at: new Date().toISOString() })
        .eq("id", payload.memberId)
        .eq("org_id", payload.orgId)
    }
    revalidatePath("/settings")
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
