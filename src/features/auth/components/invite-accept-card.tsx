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
import { acceptInvitationAction } from "../actions"
import type { AuthUserSummary, InvitationPreview } from "../types"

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
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [acceptedOrg, setAcceptedOrg] = React.useState<string | null>(null)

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

    setAcceptedOrg(res.data?.orgName ?? invitation.orgName ?? "your organization")
    setTimeout(() => {
      router.push("/")
      router.refresh()
    }, 1200)
  }

  if (acceptedOrg) {
    return (
      <div className="text-center space-y-3 py-4">
        <div className="mx-auto h-12 w-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="text-base font-semibold">Welcome to {acceptedOrg}!</h2>
        <p className="text-xs text-muted-foreground">
          Your role has been activated. Redirecting you to the dashboard…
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
          <Badge variant="outline" className="capitalize gap-1 text-xs">
            <ShieldCheck className="h-3 w-3 text-primary" />
            {(invitation.role ?? "salesman").replace("_", " ")}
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
      ) : currentUser || invitation.isDemo ? (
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
            {loading ? "Joining organization…" : `Accept & Join ${invitation.orgName}`}
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-muted-foreground text-center">
            Sign in or create an account using <strong>{invitation.email}</strong> to join this team.
          </p>
          <Link
            href={`/signup?next=${encodeURIComponent(`/invite/${token}`)}&email=${encodeURIComponent(invitation.email ?? "")}`}
            className="block"
          >
            <Button className="w-full gap-2">
              <UserPlus className="h-4 w-4" />
              Create Account &amp; Join
            </Button>
          </Link>
          <Link
            href={`/login?next=${encodeURIComponent(`/invite/${token}`)}&email=${encodeURIComponent(invitation.email ?? "")}`}
            className="block"
          >
            <Button variant="outline" className="w-full gap-2">
              <LogIn className="h-4 w-4" />
              Sign In to Accept
            </Button>
          </Link>
        </div>
      )}
    </div>
  )
}
