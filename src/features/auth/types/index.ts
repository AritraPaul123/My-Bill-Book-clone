import type { BusinessProfile, UserRole } from "@/components/layout/layout-store"

export interface AuthUserSummary {
  id: string
  email: string
  fullName: string
  avatarInitials: string
}

export interface AuthSessionPayload {
  user: AuthUserSummary | null
  businesses: (BusinessProfile & { role: UserRole })[]
  platformRole?: UserRole | null
}

export interface InvitationPreview {
  found: boolean
  id?: string
  orgId?: string
  orgName?: string
  orgGstin?: string | null
  fullName?: string
  email?: string
  role?: UserRole
  status?: "pending" | "accepted" | "revoked" | "expired"
  expiresAt?: string
  createdAt?: string
  isDemo?: boolean
  isRegisteredUser?: boolean
}

export interface AuthActionResult<T = undefined> {
  success: boolean
  data?: T
  error?: string
  needsEmailConfirmation?: boolean
  requiresAuth?: boolean
}
