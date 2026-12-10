"use server"

import { createClient } from "@/lib/supabase/server"
import { isRealOrgUuid, ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import type { UserRole } from "@/components/layout/layout-store"
import {
  AreaFormSchema,
  BranchFormSchema,
  OnboardRetailerFormSchema,
  SubscriptionPaymentFormSchema,
  SuperAdminFormSchema,
  type AreaFormValues,
  type BranchFormValues,
  type OnboardRetailerFormValues,
  type SubscriptionPaymentFormValues,
  type SuperAdminFormValues,
} from "../schemas"
import type {
  AccountLifecycleStatus,
  PlatformArea,
  PlatformGlobalSettings,
  PlatformRetailer,
  PlatformSuperAdmin,
  RetailerBranch,
  SubscriptionPayment,
  UserActivityLog,
} from "../types"

interface ActionResult<T = unknown> {
  success: boolean
  mode: "live" | "demo"
  data?: T
  error?: string
}

async function resolveLivePlatformCaller() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { supabase, user: null, platformAdmin: null }
  }

  const { data: platformAdmin } = await supabase
    .from("platform_admins")
    .select("id, account_code, full_name, platform_role, status")
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle()

  return { supabase, user, platformAdmin }
}

export async function getPlatformHydrationAction(): Promise<
  ActionResult<{
    areas: PlatformArea[]
    superAdmins: PlatformSuperAdmin[]
    retailers: PlatformRetailer[]
    branches: RetailerBranch[]
    payments: SubscriptionPayment[]
    activityLogs: UserActivityLog[]
    globalSettings?: PlatformGlobalSettings
  }>
> {
  try {
    const { supabase, user, platformAdmin } = await resolveLivePlatformCaller()
    if (!user || !platformAdmin || platformAdmin.status === "suspended") {
      return { success: true, mode: "demo" }
    }

    const [
      { data: areaRows },
      { data: saRows },
      { data: saAreaRows },
      { data: orgRows },
      { data: branchRows },
      { data: payRows },
      { data: logRows },
      { data: settingsRow },
    ] = await Promise.all([
      supabase.from("platform_areas").select("*").is("deleted_at", null).order("created_at", { ascending: false }),
      supabase.from("platform_admins").select("*").eq("platform_role", "super_admin").is("deleted_at", null).order("created_at", { ascending: false }),
      supabase.from("super_admin_areas").select("super_admin_id, area_id"),
      supabase.from("organizations").select("*").order("created_at", { ascending: false }),
      supabase.from("retailer_branches").select("*").is("deleted_at", null).order("created_at", { ascending: false }),
      supabase.from("subscription_payments").select("*").order("paid_at", { ascending: false }).limit(100),
      supabase.from("user_activity_logs").select("*").order("created_at", { ascending: false }).limit(100),
      supabase.from("platform_settings").select("*").eq("id", 1).maybeSingle(),
    ])

    const areaMapBySa = new Map<string, string[]>()
    for (const link of saAreaRows ?? []) {
      const saId = String(link.super_admin_id)
      const list = areaMapBySa.get(saId) ?? []
      list.push(String(link.area_id))
      areaMapBySa.set(saId, list)
    }

    const areas: PlatformArea[] = (areaRows ?? []).map((a) => ({
      id: String(a.id),
      areaCode: String(a.area_code),
      name: String(a.name),
      district: String(a.district),
      state: String(a.state ?? "West Bengal"),
      pincodePrefix: String(a.pincode_prefix ?? ""),
      isActive: Boolean(a.is_active),
      createdAt: String(a.created_at),
    }))

    const superAdmins: PlatformSuperAdmin[] = (saRows ?? []).map((s) => ({
      id: String(s.id),
      accountCode: String(s.account_code),
      fullName: String(s.full_name),
      email: String(s.email),
      phone: String(s.phone ?? ""),
      loginId: String(s.email),
      assignedAreaIds: areaMapBySa.get(String(s.id)) ?? [],
      status: (s.status as "active" | "suspended") ?? "active",
      inviteToken: s.invite_token ? String(s.invite_token) : undefined,
      lastLoginAt: s.last_login_at ? String(s.last_login_at) : null,
      notes: s.notes ? String(s.notes) : "",
      createdAt: String(s.created_at),
    }))

    const orgNameMap = new Map<string, { name: string; code: string }>()
    for (const o of orgRows ?? []) {
      orgNameMap.set(String(o.id), {
        name: String(o.name),
        code: String(o.account_code ?? o.id),
      })
    }

    const retailers: PlatformRetailer[] = (orgRows ?? []).map((o) => ({
      id: String(o.id),
      accountCode: String(o.account_code ?? `RJT-RTL-${String(o.id).slice(0, 6).toUpperCase()}`),
      shopName: String(o.name),
      ownerName: String(o.owner_name ?? "Shop Owner"),
      ownerEmail: String(o.email ?? ""),
      ownerPhone: String(o.phone ?? ""),
      loginId: String(o.email ?? ""),
      gstin: String(o.gstin ?? ""),
      address: String(o.address ?? ""),
      areaId: String(o.area_id ?? ""),
      onboardedBySuperAdminId: String(o.onboarded_by_super_admin_id ?? ""),
      accountStatus: (o.account_status as AccountLifecycleStatus) ?? "active",
      subscriptionPlan: (o.subscription_plan as PlatformRetailer["subscriptionPlan"]) ?? "growth",
      subscriptionStatus: (o.subscription_status as PlatformRetailer["subscriptionStatus"]) ?? "active",
      subscriptionExpiresAt: String(o.subscription_expires_at ?? new Date().toISOString()),
      monthlyFeeInr: Number(o.monthly_fee_inr ?? 999),
      monthlySalesGmv: 0,
      totalInvoicesCount: 0,
      staffCount: 1,
      storefrontSlug: String(o.storefront_slug ?? ""),
      storefrontEnabled: Boolean(o.storefront_enabled),
      lastActiveAt: String(o.updated_at ?? o.created_at),
      createdAt: String(o.created_at),
    }))

    const branches: RetailerBranch[] = (branchRows ?? []).map((b) => ({
      id: String(b.id),
      orgId: String(b.org_id),
      branchCode: String(b.branch_code),
      name: String(b.name),
      address: String(b.address ?? ""),
      phone: String(b.phone ?? ""),
      managerName: String(b.manager_name ?? ""),
      isMainBranch: Boolean(b.is_main_branch),
      isActive: Boolean(b.is_active),
      createdAt: String(b.created_at),
    }))

    const payments: SubscriptionPayment[] = (payRows ?? []).map((p) => {
      const orgMeta = orgNameMap.get(String(p.org_id))
      return {
        id: String(p.id),
        orgId: String(p.org_id),
        retailerName: orgMeta?.name ?? "Retailer",
        retailerCode: orgMeta?.code ?? String(p.org_id),
        receiptNo: String(p.receipt_no),
        planName: (p.plan_name as SubscriptionPayment["planName"]) ?? "growth",
        billingCycle: (p.billing_cycle as SubscriptionPayment["billingCycle"]) ?? "monthly",
        amount: Number(p.amount ?? 0),
        paymentMode: (p.payment_mode as SubscriptionPayment["paymentMode"]) ?? "UPI",
        status: (p.status as SubscriptionPayment["status"]) ?? "paid",
        paidAt: String(p.paid_at),
        notes: p.notes ? String(p.notes) : "",
      }
    })

    const activityLogs: UserActivityLog[] = (logRows ?? []).map((l) => ({
      id: String(l.id),
      orgId: l.org_id ? String(l.org_id) : null,
      areaId: l.area_id ? String(l.area_id) : null,
      accountCode: String(l.account_code ?? ""),
      actorName: String(l.actor_name),
      actorRole: String(l.actor_role),
      eventType: (l.event_type as UserActivityLog["eventType"]) ?? "LOGIN",
      module: String(l.module ?? "System"),
      summary: String(l.summary),
      createdAt: String(l.created_at),
    }))

    const globalSettings: PlatformGlobalSettings | undefined = settingsRow
      ? {
          platformName: String(settingsRow.platform_name ?? "RJ Tech"),
          platformTagline: String(settingsRow.platform_tagline ?? ""),
          supportEmail: String(settingsRow.support_email ?? "support@rjtech.in"),
          supportPhone: String(settingsRow.support_phone ?? ""),
          defaultTrialDays: Number(settingsRow.default_trial_days ?? 14),
          starterPlanInr: Number(settingsRow.starter_plan_inr ?? 499),
          growthPlanInr: Number(settingsRow.growth_plan_inr ?? 999),
          enterprisePlanInr: Number(settingsRow.enterprise_plan_inr ?? 2499),
          allowSelfSignup: Boolean(settingsRow.allow_self_signup),
          maintenanceMode: Boolean(settingsRow.maintenance_mode),
          announcementBanner: String(settingsRow.announcement_banner ?? ""),
        }
      : undefined

    return {
      success: true,
      mode: "live",
      data: {
        areas,
        superAdmins,
        retailers,
        branches,
        payments,
        activityLogs,
        globalSettings,
      },
    }
  } catch {
    return { success: true, mode: "demo" }
  }
}

export async function savePlatformAreaAction(
  values: AreaFormValues,
  demoRole: UserRole = "main_super_admin"
): Promise<ActionResult> {
  const parsed = AreaFormSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, mode: "demo", error: parsed.error.issues[0]?.message ?? "Invalid area" }
  }

  const { supabase, user, platformAdmin } = await resolveLivePlatformCaller()
  if (!user) {
    if (demoRole !== "main_super_admin") {
      return { success: false, mode: "demo", error: "Only Main Super Admin can manage platform Areas." }
    }
    return { success: true, mode: "demo" }
  }

  if (!platformAdmin || platformAdmin.platform_role !== "main_super_admin" || platformAdmin.status === "suspended") {
    return { success: false, mode: "live", error: "Access Denied: Only active Main Super Admin can manage Areas." }
  }

  if (parsed.data.id && isRealOrgUuid(parsed.data.id)) {
    const { error } = await supabase
      .from("platform_areas")
      .update({
        name: parsed.data.name,
        district: parsed.data.district,
        state: parsed.data.state,
        pincode_prefix: parsed.data.pincodePrefix,
        is_active: parsed.data.isActive,
      })
      .eq("id", parsed.data.id)
    if (error) return { success: false, mode: "live", error: error.message }
  } else {
    const areaCode = `RJT-AREA-${String(Date.now()).slice(-4)}`
    const { error } = await supabase.from("platform_areas").insert({
      area_code: areaCode,
      name: parsed.data.name,
      district: parsed.data.district,
      state: parsed.data.state,
      pincode_prefix: parsed.data.pincodePrefix,
      is_active: parsed.data.isActive,
    })
    if (error) return { success: false, mode: "live", error: error.message }
  }

  return { success: true, mode: "live" }
}

export async function saveSuperAdminAction(
  values: SuperAdminFormValues,
  demoRole: UserRole = "main_super_admin"
): Promise<
  ActionResult<{
    id: string
    inviteToken?: string
    inviteUrl?: string
    mailtoUrl?: string
    smsUrl?: string
    whatsappUrl?: string
  }>
> {
  const parsed = SuperAdminFormSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, mode: "demo", error: parsed.error.issues[0]?.message ?? "Invalid Super Admin" }
  }

  const { supabase, user, platformAdmin } = await resolveLivePlatformCaller()
  if (!user) {
    if (demoRole !== "main_super_admin") {
      return { success: false, mode: "demo", error: "Only Main Super Admin can create or edit Super Admins." }
    }
    return { success: true, mode: "demo" }
  }

  if (!platformAdmin || platformAdmin.platform_role !== "main_super_admin" || platformAdmin.status === "suspended") {
    return { success: false, mode: "live", error: "Access Denied: Main Super Admin role required." }
  }

  let saId = parsed.data.id
  let inviteToken: string | undefined
  if (saId && isRealOrgUuid(saId)) {
    const { error } = await supabase
      .from("platform_admins")
      .update({
        full_name: parsed.data.fullName,
        email: parsed.data.email,
        phone: parsed.data.phone,
        status: parsed.data.status,
        notes: parsed.data.notes,
      })
      .eq("id", saId)
    if (error) return { success: false, mode: "live", error: error.message }
  } else {
    const { data: inserted, error } = await supabase
      .from("platform_admins")
      .insert({
        account_code: `RJT-SA-${String(Date.now()).slice(-4)}`,
        full_name: parsed.data.fullName,
        email: parsed.data.email.trim().toLowerCase(),
        phone: parsed.data.phone.trim(),
        platform_role: "super_admin",
        status: parsed.data.status,
        notes: parsed.data.notes,
        created_by: user.id,
      })
      .select("id, invite_token")
      .single()
    if (error || !inserted) return { success: false, mode: "live", error: error?.message ?? "Failed to create Super Admin" }
    saId = String(inserted.id)
    inviteToken = inserted.invite_token ? String(inserted.invite_token) : undefined
  }

  // Sync multi-area assignments
  await supabase.from("super_admin_areas").delete().eq("super_admin_id", saId)
  const areaLinks = parsed.data.assignedAreaIds
    .filter((id) => isRealOrgUuid(id))
    .map((areaId) => ({ super_admin_id: saId, area_id: areaId }))
  if (areaLinks.length > 0) {
    await supabase.from("super_admin_areas").insert(areaLinks)
  }

  if (inviteToken) {
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
    const inviteUrl = `${baseUrl}/invite/${inviteToken}`
    const cleanPhone = parsed.data.phone.replace(/\D/g, "")
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone
    const subject = "Invitation to join RJ Tech as Area Super Admin"
    const msg = `Hi ${parsed.data.fullName}, you have been invited to join RJ Tech as an Area Super Admin. Open this link to create your password (or sign in if already registered): ${inviteUrl}`
    return {
      success: true,
      mode: "live",
      data: {
        id: saId,
        inviteToken,
        inviteUrl,
        mailtoUrl: `mailto:${encodeURIComponent(parsed.data.email.trim().toLowerCase())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(msg)}`,
        smsUrl: `sms:${cleanPhone}?body=${encodeURIComponent(msg)}`,
        whatsappUrl: `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`,
      },
    }
  }

  return { success: true, mode: "live", data: { id: saId } }
}

export async function toggleSuperAdminStatusAction(
  superAdminId: string,
  nextStatus: "active" | "suspended",
  demoRole: UserRole = "main_super_admin"
): Promise<ActionResult> {
  const { supabase, user, platformAdmin } = await resolveLivePlatformCaller()
  if (!user || !isRealOrgUuid(superAdminId)) {
    if (demoRole !== "main_super_admin") {
      return { success: false, mode: "demo", error: "Only Main Super Admin can suspend or activate Super Admins." }
    }
    return { success: true, mode: "demo" }
  }

  if (!platformAdmin || platformAdmin.platform_role !== "main_super_admin" || platformAdmin.status === "suspended") {
    return { success: false, mode: "live", error: "Access Denied: Main Super Admin role required." }
  }

  const { error } = await supabase
    .from("platform_admins")
    .update({ status: nextStatus })
    .eq("id", superAdminId)
  if (error) return { success: false, mode: "live", error: error.message }

  return { success: true, mode: "live" }
}

export async function deleteSuperAdminAction(
  superAdminId: string,
  demoRole: UserRole = "main_super_admin"
): Promise<ActionResult> {
  const { supabase, user, platformAdmin } = await resolveLivePlatformCaller()
  if (!user || !isRealOrgUuid(superAdminId)) {
    if (demoRole !== "main_super_admin") {
      return { success: false, mode: "demo", error: "Only Main Super Admin can delete Super Admins." }
    }
    return { success: true, mode: "demo" }
  }

  if (!platformAdmin || platformAdmin.platform_role !== "main_super_admin" || platformAdmin.status === "suspended") {
    return { success: false, mode: "live", error: "Access Denied: Main Super Admin role required." }
  }

  const { error } = await supabase
    .from("platform_admins")
    .update({ deleted_at: new Date().toISOString(), status: "suspended" })
    .eq("id", superAdminId)
  if (error) return { success: false, mode: "live", error: error.message }

  return { success: true, mode: "live" }
}

export async function onboardRetailerAction(
  values: OnboardRetailerFormValues,
  demoRole: UserRole = "super_admin"
): Promise<
  ActionResult<{
    orgId?: string
    accountCode?: string
    inviteToken?: string
    inviteUrl?: string
    mailtoUrl?: string
    smsUrl?: string
    whatsappUrl?: string
  }>
> {
  const parsed = OnboardRetailerFormSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, mode: "demo", error: parsed.error.issues[0]?.message ?? "Invalid retailer data" }
  }

  const { supabase, user, platformAdmin } = await resolveLivePlatformCaller()
  if (!user) {
    if (demoRole !== "main_super_admin" && demoRole !== "super_admin") {
      return { success: false, mode: "demo", error: "Only Main Super Admin or Area Super Admin can onboard Retailers." }
    }
    return { success: true, mode: "demo" }
  }

  if (!platformAdmin || platformAdmin.status === "suspended") {
    return { success: false, mode: "live", error: "Access Denied: Active Platform/Area Super Admin required." }
  }

  const { data: rpcData, error } = await supabase.rpc("onboard_retailer_account", {
    payload: {
      shop_name: parsed.data.shopName,
      owner_name: parsed.data.ownerName,
      owner_email: parsed.data.ownerEmail,
      owner_phone: parsed.data.ownerPhone,
      gstin: parsed.data.gstin,
      address: parsed.data.address,
      area_id: parsed.data.areaId,
      subscription_plan: parsed.data.subscriptionPlan,
      monthly_fee_inr: parsed.data.monthlyFeeInr,
    },
  })

  if (error) return { success: false, mode: "live", error: error.message }

  const rpcObj = (rpcData && typeof rpcData === "object" ? rpcData : {}) as {
    org_id?: string
    account_code?: string
    invite_token?: string
  }
  const inviteToken = rpcObj.invite_token
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  const inviteUrl = inviteToken ? `${baseUrl}/invite/${inviteToken}` : undefined
  const cleanPhone = parsed.data.ownerPhone.replace(/\D/g, "")
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone
  const subject = `Welcome to RJ Tech — ${parsed.data.shopName}`
  const msg = inviteUrl
    ? `Hi ${parsed.data.ownerName}, your Retailer Admin account for ${parsed.data.shopName} on RJ Tech is ready! Open this link to create your password (or sign in if already registered): ${inviteUrl}`
    : ""

  return {
    success: true,
    mode: "live",
    data: {
      orgId: rpcObj.org_id,
      accountCode: rpcObj.account_code,
      inviteToken,
      inviteUrl,
      mailtoUrl: inviteUrl
        ? `mailto:${encodeURIComponent(parsed.data.ownerEmail.trim().toLowerCase())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(msg)}`
        : undefined,
      smsUrl: inviteUrl ? `sms:${cleanPhone}?body=${encodeURIComponent(msg)}` : undefined,
      whatsappUrl: inviteUrl ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}` : undefined,
    },
  }
}

export async function toggleRetailerStatusAction(
  orgId: string,
  nextStatus: AccountLifecycleStatus,
  demoRole: UserRole = "main_super_admin"
): Promise<ActionResult> {
  const guard = await verifyServerOrgRole(orgId, ROLE_GROUPS.PLATFORM_ADMINS, {
    demoRole,
    actionLabel: "change Retailer account status",
  })
  if (!guard.allowed) {
    return { success: false, mode: guard.isDemoOrg ? "demo" : "live", error: guard.error }
  }

  if (!guard.isDemoOrg && isRealOrgUuid(orgId)) {
    const supabase = await createClient()
    const { error } = await supabase
      .from("organizations")
      .update({ account_status: nextStatus })
      .eq("id", orgId)
    if (error) return { success: false, mode: "live", error: error.message }
  }

  return { success: true, mode: guard.isDemoOrg ? "demo" : "live" }
}

export async function recordSubscriptionPaymentAction(
  values: SubscriptionPaymentFormValues,
  demoRole: UserRole = "main_super_admin"
): Promise<ActionResult> {
  const parsed = SubscriptionPaymentFormSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, mode: "demo", error: parsed.error.issues[0]?.message ?? "Invalid payment" }
  }

  const { supabase, user, platformAdmin } = await resolveLivePlatformCaller()
  if (!user || !isRealOrgUuid(parsed.data.orgId)) {
    if (demoRole !== "main_super_admin") {
      return { success: false, mode: "demo", error: "Only Main Super Admin can record subscription payments." }
    }
    return { success: true, mode: "demo" }
  }

  if (!platformAdmin || platformAdmin.platform_role !== "main_super_admin" || platformAdmin.status === "suspended") {
    return { success: false, mode: "live", error: "Access Denied: Main Super Admin role required." }
  }

  const receiptNo = `RJT-SUB-${Date.now().toString().slice(-6)}`
  const { error } = await supabase.from("subscription_payments").insert({
    org_id: parsed.data.orgId,
    receipt_no: receiptNo,
    plan_name: parsed.data.planName,
    billing_cycle: parsed.data.billingCycle,
    amount: parsed.data.amount,
    payment_mode: parsed.data.paymentMode,
    status: "paid",
    notes: parsed.data.notes,
    recorded_by: user.id,
  })
  if (error) return { success: false, mode: "live", error: error.message }

  await supabase
    .from("organizations")
    .update({
      subscription_plan: parsed.data.planName,
      subscription_status: parsed.data.planName === "trial" ? "trial" : "active",
    })
    .eq("id", parsed.data.orgId)

  return { success: true, mode: "live" }
}

export async function savePlatformGlobalSettingsAction(
  settings: PlatformGlobalSettings,
  demoRole: UserRole = "main_super_admin"
): Promise<ActionResult> {
  const { supabase, user, platformAdmin } = await resolveLivePlatformCaller()
  if (!user) {
    if (demoRole !== "main_super_admin") {
      return { success: false, mode: "demo", error: "Only Main Super Admin can update Global Settings." }
    }
    return { success: true, mode: "demo" }
  }

  if (!platformAdmin || platformAdmin.platform_role !== "main_super_admin" || platformAdmin.status === "suspended") {
    return { success: false, mode: "live", error: "Access Denied: Main Super Admin role required." }
  }

  const { error } = await supabase
    .from("platform_settings")
    .update({
      platform_name: settings.platformName,
      platform_tagline: settings.platformTagline,
      support_email: settings.supportEmail,
      support_phone: settings.supportPhone,
      default_trial_days: settings.defaultTrialDays,
      starter_plan_inr: settings.starterPlanInr,
      growth_plan_inr: settings.growthPlanInr,
      enterprise_plan_inr: settings.enterprisePlanInr,
      allow_self_signup: settings.allowSelfSignup,
      maintenance_mode: settings.maintenanceMode,
      announcement_banner: settings.announcementBanner,
    })
    .eq("id", 1)

  if (error) return { success: false, mode: "live", error: error.message }
  return { success: true, mode: "live" }
}

export async function getOrgBranchesAction(
  orgId: string
): Promise<RetailerBranch[]> {
  if (!isRealOrgUuid(orgId)) return []
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from("retailer_branches")
      .select("*")
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
    if (error || !data) return []
    return data.map((b) => ({
      id: String(b.id),
      orgId: String(b.org_id),
      branchCode: String(b.branch_code),
      name: String(b.name),
      address: String(b.address ?? ""),
      phone: String(b.phone ?? ""),
      managerName: String(b.manager_name ?? ""),
      isMainBranch: Boolean(b.is_main_branch),
      isActive: Boolean(b.is_active),
      createdAt: String(b.created_at),
    }))
  } catch {
    return []
  }
}

export async function saveRetailerBranchAction(
  orgId: string,
  values: BranchFormValues,
  demoRole: UserRole = "admin"
): Promise<ActionResult> {
  const parsed = BranchFormSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, mode: "demo", error: parsed.error.issues[0]?.message ?? "Invalid branch data" }
  }

  const guard = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole,
    actionLabel: "manage store branches",
  })
  if (!guard.allowed) {
    return { success: false, mode: guard.isDemoOrg ? "demo" : "live", error: guard.error }
  }

  if (!guard.isDemoOrg && isRealOrgUuid(orgId)) {
    const supabase = await createClient()
    if (parsed.data.id && isRealOrgUuid(parsed.data.id)) {
      const { error } = await supabase
        .from("retailer_branches")
        .update({
          name: parsed.data.name,
          branch_code: parsed.data.branchCode,
          address: parsed.data.address,
          phone: parsed.data.phone,
          manager_name: parsed.data.managerName,
          is_main_branch: parsed.data.isMainBranch,
          is_active: parsed.data.isActive,
        })
        .eq("id", parsed.data.id)
        .eq("org_id", orgId)
      if (error) return { success: false, mode: "live", error: error.message }
    } else {
      const { error } = await supabase.from("retailer_branches").insert({
        org_id: orgId,
        name: parsed.data.name,
        branch_code: parsed.data.branchCode,
        address: parsed.data.address,
        phone: parsed.data.phone,
        manager_name: parsed.data.managerName,
        is_main_branch: parsed.data.isMainBranch,
        is_active: parsed.data.isActive,
      })
      if (error) return { success: false, mode: "live", error: error.message }
    }
  }

  return { success: true, mode: guard.isDemoOrg ? "demo" : "live" }
}
