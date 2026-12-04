import type { Metadata } from "next"
import { AuthShell } from "@/features/auth/components/auth-shell"
import { InviteAcceptCard } from "@/features/auth/components/invite-accept-card"
import {
  getAuthSessionAction,
  getInvitationPreviewAction,
} from "@/features/auth/actions"

export const metadata: Metadata = {
  title: "Accept Team Invitation | myBillBook",
  description: "Accept your organization invitation and join your myBillBook team.",
}

export default async function InviteAcceptPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const [invitation, session] = await Promise.all([
    getInvitationPreviewAction(token),
    getAuthSessionAction(),
  ])

  return (
    <AuthShell
      title="You've been invited"
      subtitle="Review your organization role and accept to join the workspace."
    >
      <InviteAcceptCard
        token={token}
        invitation={invitation}
        currentUser={session.user}
      />
    </AuthShell>
  )
}
