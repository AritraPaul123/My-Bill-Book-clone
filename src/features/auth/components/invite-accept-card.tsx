"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Building2,
  CheckCircle2,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Loader2,
  UserPlus,
  LogIn,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { useLayoutStore, type UserRole } from "@/components/layout/layout-store"
import {
  acceptInvitationAction,
  getAuthSessionAction,
  signInAction,
  signUpAction,
} from "../actions"
import type { AuthUserSummary, InvitationPreview } from "../types"

function formatRoleLabel(role?: UserRole | null): string {
  switch (role) {
    case "main_super_admin":
      return "Main Super Admin"
    case "super_admin":
      return "Area Super Admin"
    case "admin":
      return "Retailer Admin (Shop Owner)"
    case "store_manager":
      return "Store Manager"
    case "stock_manager":
      return "Stock Manager"
    case "salesman":
      return "Sales Staff / Cashier"
    case "delivery_boy":
      return "Delivery Boy"
    case "partner":
      return "Partner"
    default:
      return (role ?? "salesman").replace(/_/g, " ")
  }
}

interface InviteAcceptCardProps {
  token: string
  invitation: InvitationPreview
  currentUser: AuthUserSummary | null
}

export function InviteAcceptCard({
  token,
  invitation,
  currentUser,
}: InviteAcceptCardProps) {
  const router = useRouter()
  const {
    businesses,
    setAuthSession,
    addBusiness,
    setActiveBusiness,
    setActiveRole,
  } = useLayoutStore()
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [infoNotice, setInfoNotice] = React.useState<string | null>(null)
  const [acceptedOrg, setAcceptedOrg] = React.useState<string | null>(null)
  const [acceptedRole, setAcceptedRole] = React.useState<UserRole | null>(null)
  const [authMode, setAuthMode] = React.useState<"signup" | "login">(
    invitation.isRegisteredUser ? "login" : "signup"
  )
  const [password, setPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")

  // Auto-detect registered email in Demo Mode via localStorage registry as well
  React.useEffect(() => {
    if (invitation.isRegisteredUser !== undefined) {
      setAuthMode(invitation.isRegisteredUser ? "login" : "signup")
      return
    }
    if (typeof window !== "undefined" && invitation.email) {
      try {
        const raw = window.localStorage.getItem("rjtech_demo_registered_users")
        const map = raw ? (JSON.parse(raw) as Record<string, string>) : {}
        const emailKey = invitation.email.trim().toLowerCase()
        if (map[emailKey]) {
          setAuthMode("login")
        } else {
          setAuthMode("signup")
        }
      } catch {
        // ignore
      }
    }
  }, [invitation.email, invitation.isRegisteredUser])

  const enterPlatformWithInvitedRole = async (resData?: {
    orgId: string
    orgName: string
    role: UserRole
  }) => {
    const targetOrgId = resData?.orgId ?? invitation.orgId ?? "org-1"
    const targetOrgName = resData?.orgName ?? invitation.orgName ?? "RJ Tech Store"
    const targetRole = resData?.role ?? invitation.role ?? "salesman"

    const session = await getAuthSessionAction()
    if (session.user && session.businesses.length > 0) {
      setAuthSession(session.user, session.businesses)
    }

    const existingBiz = businesses.find((b) => b.id === targetOrgId)
    if (existingBiz) {
      setActiveBusiness({ ...existingBiz, role: targetRole })
    } else {
      addBusiness({
        id: targetOrgId,
        name: targetOrgName,
        gstin: invitation.orgGstin ?? undefined,
        role: targetRole,
      })
    }
    setActiveRole(targetRole)
    setAcceptedRole(targetRole)
    setAcceptedOrg(targetOrgName)
    setTimeout(() => {
      window.location.assign(
        targetRole === "super_admin" || targetRole === "main_super_admin"
          ? "/platform"
          : "/"
      )
    }, 900)
  }

  if (!invitation.found) {
    return (
      <div className="text-center space-y-4 py-4">
        <div className="mx-auto h-12 w-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Invitation not found</h2>
          <p className="text-xs text-muted-foreground">
            This invitation link is invalid or has already been removed. Ask your organization admin to issue a new invite.
          </p>
        </div>
        <Link href="/login">
          <Button variant="outline" size="sm" className="w-full">
            Go to Sign In
          </Button>
        </Link>
      </div>
    )
  }

  const isExpiredOrRevoked =
    invitation.status === "expired" || invitation.status === "revoked"
  const isAlreadyAccepted = invitation.status === "accepted"
  const emailMismatch =
    Boolean(currentUser?.email && invitation.email) &&
    currentUser!.email.toLowerCase().trim() !== invitation.email!.toLowerCase().trim()

  const handleAccept = async () => {
    setLoading(true)
    setError(null)
    const res = await acceptInvitationAction(token)
    setLoading(false)

    if (!res.success) {
      if (res.requiresAuth) {
        router.push(
          `/login?next=${encodeURIComponent(`/invite/${token}`)}${invitation.email ? `&email=${encodeURIComponent(invitation.email)}` : ""}`
        )
        return
      }
      setError(res.error ?? "Failed to accept invitation.")
      return
    }

    await enterPlatformWithInvitedRole(res.data)
  }

  if (acceptedOrg) {
    return (
      <div className="text-center space-y-3 py-4">
        <div className="mx-auto h-12 w-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="text-base font-semibold">Welcome to {acceptedOrg}!</h2>
        <p className="text-xs text-muted-foreground">
          Entering RJ Tech with your assigned role:{" "}
          <strong className="text-foreground">
            {formatRoleLabel(acceptedRole ?? invitation.role)}
          </strong>
          …
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-foreground">
                {invitation.orgName}
              </div>
              {invitation.orgGstin && (
                <div className="text-[11px] font-mono text-muted-foreground">
                  GSTIN: {invitation.orgGstin}
                </div>
              )}
            </div>
          </div>
          <Badge variant="outline" className="gap-1 text-xs">
            <ShieldCheck className="h-3 w-3 text-primary" />
            {formatRoleLabel(invitation.role)}
          </Badge>
        </div>

        <div className="text-xs text-muted-foreground space-y-1 border-t pt-2.5">
          <div>
            Invited for: <strong className="text-foreground">{invitation.fullName}</strong> (
            {invitation.email})
          </div>
          {invitation.expiresAt && (
            <div className="flex items-center gap-1 text-[11px]">
              <Clock className="h-3 w-3" />
              Expires {new Date(invitation.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
            </div>
          )}
        </div>
      </div>

      {invitation.isDemo && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200">
          Demo invite token detected — accepting will simulate joining <strong>{invitation.orgName}</strong>.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {infoNotice && (
        <div className="rounded-lg border border-blue-300 bg-blue-50 p-3 text-xs text-blue-900">
          {infoNotice}
        </div>
      )}

      {isExpiredOrRevoked ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          This invitation is <strong>{invitation.status}</strong>. Please contact your organization administrator for a fresh link.
        </div>
      ) : isAlreadyAccepted ? (
        <div className="space-y-3">
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-200">
            This invitation has already been accepted.
          </div>
          <Link href="/">
            <Button className="w-full" size="sm">
              Open Dashboard
            </Button>
          </Link>
        </div>
      ) : currentUser ? (
        <div className="space-y-3">
          {emailMismatch && !invitation.isDemo && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200">
              You are signed in as <strong>{currentUser?.email}</strong>, but this invite was sent to{" "}
              <strong>{invitation.email}</strong>. Sign in with the invited email to accept.
            </div>
          )}
          <Button
            className="w-full gap-2"
            onClick={handleAccept}
            disabled={loading || (emailMismatch && !invitation.isDemo)}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {loading
              ? "Entering RJ Tech…"
              : `Accept & Enter as ${formatRoleLabel(invitation.role)}`}
          </Button>
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            setError(null)
            setInfoNotice(null)
            const inviteEmail = (invitation.email ?? "").trim().toLowerCase()
            if (!inviteEmail) {
              setError("Invitation email is missing.")
              return
            }
            if (authMode === "signup" && password !== confirmPassword) {
              setError("Passwords do not match.")
              return
            }
            if (password.length < 6) {
              setError("Password must be at least 6 characters.")
              return
            }

            setLoading(true)

            if (invitation.isDemo) {
              // Demo Mode password creation / verification so flow works identically offline/demo
              try {
                const raw = window.localStorage.getItem("rjtech_demo_registered_users")
                const map = raw ? (JSON.parse(raw) as Record<string, string>) : {}
                if (authMode === "signup") {
                  map[inviteEmail] = password
                  window.localStorage.setItem("rjtech_demo_registered_users", JSON.stringify(map))
                } else {
                  if (map[inviteEmail] && map[inviteEmail] !== password) {
                    setLoading(false)
                    setError("Incorrect password for this registered account.")
                    return
                  }
                  if (!map[inviteEmail]) {
                    map[inviteEmail] = password
                    window.localStorage.setItem("rjtech_demo_registered_users", JSON.stringify(map))
                  }
                }
              } catch {
                // ignore storage quota
              }
              const acceptRes = await acceptInvitationAction(token)
              setLoading(false)
              if (!acceptRes.success) {
                setError(acceptRes.error ?? "Failed to accept invitation.")
                return
              }
              await enterPlatformWithInvitedRole(acceptRes.data)
              return
            }

            if (authMode === "signup") {
              const signUpRes = await signUpAction(
                {
                  fullName: invitation.fullName ?? "Team Member",
                  email: inviteEmail,
                  password,
                  confirmPassword,
                },
                {
                  skipOrgBootstrap: true,
                  nextPath: `/invite/${token}`,
                }
              )
              if (!signUpRes.success) {
                setLoading(false)
                // If Supabase says user already registered, seamlessly switch to Login mode!
                if (
                  signUpRes.error?.toLowerCase().includes("already registered") ||
                  signUpRes.error?.toLowerCase().includes("already exists")
                ) {
                  setAuthMode("login")
                  setError("This email is already registered on RJ Tech. Please log in with your password below.")
                  return
                }
                setError(signUpRes.error ?? "Failed to create account.")
                return
              }
              if (signUpRes.needsEmailConfirmation) {
                setLoading(false)
                setInfoNotice(
                  `Account created! Please click the verification link sent to ${inviteEmail} to automatically complete joining as ${formatRoleLabel(invitation.role)}.`
                )
                return
              }
            } else {
              const signInRes = await signInAction({
                email: inviteEmail,
                password,
              })
              if (!signInRes.success) {
                setLoading(false)
                setError(signInRes.error ?? "Invalid email or password.")
                return
              }
            }

            const acceptRes = await acceptInvitationAction(token)
            setLoading(false)
            if (!acceptRes.success) {
              setError(acceptRes.error ?? "Signed in, but failed to accept invitation.")
              return
            }
            await enterPlatformWithInvitedRole(acceptRes.data)
          }}
          className="space-y-3"
        >
          <div className="rounded-md bg-slate-50 border p-2.5 text-xs text-slate-700">
            {authMode === "signup" ? (
              <>
                <strong>{invitation.email}</strong> is not registered on RJ Tech yet. Create a new password below to enter as{" "}
                <strong>{formatRoleLabel(invitation.role)}</strong>.
              </>
            ) : (
              <>
                <strong>{invitation.email}</strong> is already registered on RJ Tech. Log in using your password to enter as{" "}
                <strong>{formatRoleLabel(invitation.role)}</strong>.
              </>
            )}
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground">Invited Email ID</label>
            <Input type="email" value={invitation.email ?? ""} disabled className="bg-muted/50" />
          </div>

          <div>
            <label className="text-xs font-medium">
              {authMode === "signup" ? "Create New Password *" : "Your Password *"}
            </label>
            <Input
              type="password"
              required
              minLength={6}
              placeholder="Minimum 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {authMode === "signup" && (
            <div>
              <label className="text-xs font-medium">Confirm Password *</label>
              <Input
                type="password"
                required
                minLength={6}
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
          )}

          <Button type="submit" className="w-full gap-2" disabled={loading}>
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : authMode === "signup" ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <LogIn className="h-4 w-4" />
            )}
            {loading
              ? "Entering platform..."
              : authMode === "signup"
              ? "Create Password & Join"
              : "Log In & Join"}
          </Button>

          <button
            type="button"
            onClick={() => {
              setError(null)
              setAuthMode((m) => (m === "signup" ? "login" : "signup"))
            }}
            className="w-full text-center text-xs text-primary hover:underline"
          >
            {authMode === "signup"
              ? "Already have an account? Log in instead"
              : "New user? Create a new password instead"}
          </button>
        </form>
      )}
    </div>
  )
}
