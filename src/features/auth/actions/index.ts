"use server"

import { createClient } from "@/lib/supabase/server"
import { createClient as createServiceClient } from "@supabase/supabase-js"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import {
  checkRateLimit,
  getServerActionClientIp,
} from "@/lib/security/rate-limit"
import type { BusinessProfile, UserRole } from "@/components/layout/layout-store"
import {
  LoginSchema,
  SignUpSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
  CreateBusinessSchema,
  type LoginFormValues,
  type SignUpFormValues,
  type ForgotPasswordFormValues,
  type ResetPasswordFormValues,
  type CreateBusinessFormValues,
} from "../schemas"
import type {
  AuthActionResult,
  AuthSessionPayload,
  InvitationPreview,
} from "../types"

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as { message?: unknown }).message
    if (typeof msg === "string" && msg.trim()) return msg
  }
  return fallback
}

async function getRequestOrigin(): Promise<string> {
  const hdrs = await headers()
  const origin = hdrs.get("origin")
  if (origin) return origin
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host") || "localhost:3000"
  const proto = hdrs.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https")
  return `${proto}://${host}`
}

function getInitials(name: string, email: string): string {
  const src = name.trim() || email.split("@")[0] || "MB"
  const parts = src.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return src.slice(0, 2).toUpperCase()
}

/**
 * Fetch current authenticated user and their Supabase organizations + roles.
 */
export async function getAuthSessionAction(): Promise<AuthSessionPayload> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return { user: null, businesses: [] }
    }

    const fullName =
      (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name) ||
      user.email?.split("@")[0] ||
      "User"

    const [{ data: memberships }, { data: platformAdmin }] = await Promise.all([
      supabase
        .from("organization_members")
        .select(
          "role, organization:organizations(id, name, gstin, storefront_slug, storefront_enabled)"
        )
        .eq("user_id", user.id)
        .eq("is_active", true),
      supabase
        .from("platform_admins")
        .select("platform_role, status")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .maybeSingle(),
    ])

    const platformRole: UserRole | null =
      platformAdmin && platformAdmin.status === "active"
        ? (platformAdmin.platform_role as UserRole)
        : null

    interface MembershipOrgRow {
      role: UserRole
      organization:
        | {
            id: string
            name: string
            gstin: string | null
            storefront_slug: string | null
            storefront_enabled: boolean
          }
        | {
            id: string
            name: string
            gstin: string | null
            storefront_slug: string | null
            storefront_enabled: boolean
          }[]
        | null
    }

    const businesses: (BusinessProfile & { role: UserRole })[] = []
    for (const row of (memberships as MembershipOrgRow[] | null) ?? []) {
      const org = Array.isArray(row.organization)
        ? row.organization[0]
        : row.organization
      if (org) {
        businesses.push({
          id: org.id,
          name: org.name,
          gstin: org.gstin ?? undefined,
          storefrontSlug: org.storefront_slug ?? undefined,
          storefrontEnabled: org.storefront_enabled,
          role: row.role,
        })
      }
    }

    return {
      user: {
        id: user.id,
        email: user.email ?? "",
        fullName,
        avatarInitials: getInitials(fullName, user.email ?? ""),
      },
      businesses,
      platformRole,
    }
  } catch {
    return { user: null, businesses: [] }
  }
}

/**
 * Sign in with email & password via Supabase Auth.
 */
export async function signInAction(
  values: LoginFormValues
): Promise<AuthActionResult<{ email: string }>> {
  const parsed = LoginSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid credentials" }
  }

  const clientIp = await getServerActionClientIp()
  const rl = checkRateLimit("auth_login", `${clientIp}:${parsed.data.email}`)
  if (!rl.allowed) {
    return {
      success: false,
      error: `Too many sign-in attempts. Please wait ${rl.retryAfterSec} seconds and try again.`,
    }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    })

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath("/", "layout")
    return { success: true, data: { email: data.user?.email ?? parsed.data.email } }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Unable to sign in right now.") }
  }
}

/**
 * Register a new account and atomically bootstrap their first organization (if not joining via invite).
 */
export async function signUpAction(
  values: SignUpFormValues,
  options?: { skipOrgBootstrap?: boolean; nextPath?: string }
): Promise<AuthActionResult<{ orgId?: string; email: string }>> {
  const parsed = SignUpSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Check your details" }
  }

  const clientIp = await getServerActionClientIp()
  const rl = checkRateLimit("auth_signup", clientIp)
  if (!rl.allowed) {
    return {
      success: false,
      error: `Too many sign-up requests from this device. Please retry in ${rl.retryAfterSec}s.`,
    }
  }

  try {
    const supabase = await createClient()
    const origin = await getRequestOrigin()
    const callbackUrl = new URL("/auth/callback", origin)
    if (options?.nextPath && options.nextPath.startsWith("/")) {
      callbackUrl.searchParams.set("next", options.nextPath)
    }

    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: callbackUrl.toString(),
        data: {
          full_name: parsed.data.fullName,
          business_name: parsed.data.businessName || "",
          phone: parsed.data.phone || "",
        },
      },
    })

    if (error) {
      return { success: false, error: error.message }
    }

    // If Supabase email confirmation is enabled, session is null until verified
    if (!data.session) {
      return {
        success: true,
        needsEmailConfirmation: true,
        data: { email: parsed.data.email },
      }
    }

    let createdOrgId: string | undefined
    if (!options?.skipOrgBootstrap && parsed.data.businessName) {
      const { data: orgData, error: orgRpcError } = await supabase.rpc("bootstrap_organization", {
        p_name: parsed.data.businessName,
        p_gstin: parsed.data.gstin || null,
        p_phone: parsed.data.phone || null,
        p_email: parsed.data.email,
        p_address: null,
        p_storefront_slug: null,
      })
      if (!orgRpcError && orgData && typeof orgData === "object" && "id" in orgData) {
        createdOrgId = String((orgData as { id: string }).id)
      } else if (orgRpcError) {
        return {
          success: false,
          error: `Account created, but failed to create business: ${orgRpcError.message}`,
        }
      }
    }

    revalidatePath("/", "layout")
    return {
      success: true,
      data: { orgId: createdOrgId, email: parsed.data.email },
    }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Unable to create account right now.") }
  }
}

/**
 * Send password recovery email via Supabase Auth.
 */
export async function requestPasswordResetAction(
  values: ForgotPasswordFormValues
): Promise<AuthActionResult> {
  const parsed = ForgotPasswordSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid email" }
  }

  const clientIp = await getServerActionClientIp()
  const rl = checkRateLimit("auth_reset", `${clientIp}:${parsed.data.email}`)
  if (!rl.allowed) {
    return {
      success: false,
      error: `Too many password reset requests. Please wait ${rl.retryAfterSec} seconds.`,
    }
  }

  try {
    const supabase = await createClient()
    const origin = await getRequestOrigin()
    const redirectTo = `${origin}/auth/callback?next=/reset-password`

    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo,
    })

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Failed to send reset link.") }
  }
}

/**
 * Update password for the currently authenticated recovery session.
 */
export async function updatePasswordAction(
  values: ResetPasswordFormValues
): Promise<AuthActionResult> {
  const parsed = ResetPasswordSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid password" }
  }

  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return {
        success: false,
        error: "Your password reset session has expired. Please request a new reset link.",
      }
    }

    const { error } = await supabase.auth.updateUser({
      password: parsed.data.password,
    })

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath("/", "layout")
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Failed to update password.") }
  }
}

/**
 * Sign out of Supabase Auth cleanly.
 */
export async function signOutAction(): Promise<AuthActionResult> {
  try {
    const supabase = await createClient()
    await supabase.auth.signOut()
    revalidatePath("/", "layout")
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Failed to sign out.") }
  }
}

/**
 * Create a new business profile for the active user via atomic `bootstrap_organization` RPC.
 */
export async function createBusinessAction(
  values: CreateBusinessFormValues
): Promise<AuthActionResult<BusinessProfile & { role: UserRole; fallback?: boolean }>> {
  const parsed = CreateBusinessSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid business details" }
  }

  const slug = parsed.data.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "business"

  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return {
        success: false,
        error: "Please sign in or create an account first to create a business.",
      }
    }

    const { data, error } = await supabase.rpc("bootstrap_organization", {
      p_name: parsed.data.name,
      p_gstin: parsed.data.gstin || null,
      p_phone: parsed.data.phone || null,
      p_email: user.email ?? null,
      p_address: parsed.data.address || null,
      p_storefront_slug: slug,
    })

    if (!error && data && typeof data === "object") {
      const org = data as {
        id: string
        name: string
        gstin?: string | null
        storefront_slug?: string | null
        storefront_enabled?: boolean
        role?: UserRole
      }
      revalidatePath("/", "layout")
      return {
        success: true,
        data: {
          id: org.id,
          name: org.name,
          gstin: org.gstin ?? undefined,
          storefrontSlug: org.storefront_slug ?? slug,
          storefrontEnabled: org.storefront_enabled ?? true,
          role: org.role ?? "admin",
        },
      }
    }

    // Fallback via service role client if `bootstrap_organization` RPC has not been updated yet
    const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (supaUrl && serviceKey) {
      const adminDb = createServiceClient(supaUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const uniqueSlug = `${slug}-${Math.random().toString(36).slice(2, 7)}`
      const { data: insertedOrg, error: orgErr } = await adminDb
        .from("organizations")
        .insert({
          name: parsed.data.name.trim(),
          gstin: parsed.data.gstin || null,
          phone: parsed.data.phone || null,
          email: user.email ?? null,
          address: parsed.data.address || null,
          storefront_slug: uniqueSlug,
          storefront_enabled: true,
        })
        .select("id, name, gstin, storefront_slug, storefront_enabled")
        .single()

      if (!orgErr && insertedOrg) {
        await adminDb.from("organization_members").upsert(
          {
            org_id: insertedOrg.id,
            user_id: user.id,
            role: "admin",
            is_active: true,
          },
          { onConflict: "org_id,user_id" }
        )
        revalidatePath("/", "layout")
        return {
          success: true,
          data: {
            id: String(insertedOrg.id),
            name: String(insertedOrg.name),
            gstin: insertedOrg.gstin ? String(insertedOrg.gstin) : undefined,
            storefrontSlug: String(insertedOrg.storefront_slug ?? uniqueSlug),
            storefrontEnabled: Boolean(insertedOrg.storefront_enabled ?? true),
            role: "admin",
          },
        }
      }
    }

    return {
      success: false,
      error: error?.message ?? "Failed to create business in database. Please run migration 023_fix_bootstrap_organization.sql.",
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: getErrorMessage(err, "Failed to create business profile."),
    }
  }
}

/**
 * Preview a staff invitation safely by invite token (works for both signed-out & signed-in visitors).
 */
export async function getInvitationPreviewAction(token: string): Promise<InvitationPreview> {
  if (!token || token.length < 6) {
    return { found: false }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("get_staff_invitation_by_token", {
      p_token: token,
    })

    if (error || !data || typeof data !== "object") {
      return { found: false }
    }

    const preview = data as InvitationPreview
    return preview.found ? preview : { found: false }
  } catch {
    return { found: false }
  }
}

/**
 * Accept a staff invitation atomically via `accept_staff_invitation` RPC.
 */
export async function acceptInvitationAction(
  token: string
): Promise<AuthActionResult<{ orgId: string; orgName: string; role: UserRole; alreadyAccepted?: boolean }>> {
  if (!token) {
    return { success: false, error: "Invalid invitation token." }
  }

  const clientIp = await getServerActionClientIp()
  const rl = checkRateLimit("auth_invite", clientIp)
  if (!rl.allowed) {
    return {
      success: false,
      error: `Too many invite attempts. Please retry in ${rl.retryAfterSec} seconds.`,
    }
  }

  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return {
        success: false,
        requiresAuth: true,
        error: "Please sign in or create an account to accept this invitation.",
      }
    }

    const { data, error } = await supabase.rpc("accept_staff_invitation", {
      p_token: token,
    })

    if (error) {
      return { success: false, error: error.message }
    }

    const result = data as {
      orgId: string
      orgName: string
      role: UserRole
      alreadyAccepted?: boolean
    }
    revalidatePath("/", "layout")
    return { success: true, data: result }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, "Failed to accept invitation.") }
  }
}
