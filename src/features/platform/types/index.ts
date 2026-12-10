export type SubscriptionPlanTier = "trial" | "starter" | "growth" | "enterprise"

export type SubscriptionBillingStatus =
  | "active"
  | "trial"
  | "past_due"
  | "expired"
  | "cancelled"

export type AccountLifecycleStatus = "active" | "suspended" | "onboarding"

export interface PlatformArea {
  id: string
  areaCode: string
  name: string
  district: string
  state: string
  pincodePrefix: string
  isActive: boolean
  createdAt: string
}

export interface PlatformSuperAdmin {
  id: string
  accountCode: string
  fullName: string
  email: string
  phone: string
  loginId: string
  /** Supports 1 or MULTIPLE assigned Areas per Super Admin */
  assignedAreaIds: string[]
  status: "active" | "suspended"
  inviteToken?: string
  lastLoginAt: string | null
  notes?: string
  createdAt: string
}

export interface PlatformRetailer {
  id: string
  accountCode: string
  shopName: string
  ownerName: string
  ownerEmail: string
  ownerPhone: string
  loginId: string
  gstin: string
  address: string
  areaId: string
  onboardedBySuperAdminId: string
  accountStatus: AccountLifecycleStatus
  subscriptionPlan: SubscriptionPlanTier
  subscriptionStatus: SubscriptionBillingStatus
  subscriptionExpiresAt: string
  monthlyFeeInr: number
  monthlySalesGmv: number
  totalInvoicesCount: number
  staffCount: number
  storefrontSlug: string
  storefrontEnabled: boolean
  lastActiveAt: string
  createdAt: string
}

export interface RetailerBranch {
  id: string
  orgId: string
  branchCode: string
  name: string
  address: string
  phone: string
  managerName: string
  isMainBranch: boolean
  isActive: boolean
  createdAt: string
}

export interface SubscriptionPayment {
  id: string
  orgId: string
  retailerName: string
  retailerCode: string
  receiptNo: string
  planName: SubscriptionPlanTier
  billingCycle: "monthly" | "quarterly" | "yearly"
  amount: number
  paymentMode: "UPI" | "Bank_Transfer" | "Card" | "Cash"
  status: "paid" | "pending" | "failed"
  paidAt: string
  notes?: string
}

export type PlatformActivityEventType =
  | "LOGIN"
  | "SUPER_ADMIN_CREATED"
  | "SUPER_ADMIN_UPDATED"
  | "RETAILER_ONBOARDED"
  | "AREA_ASSIGNED"
  | "ACCOUNT_SUSPENDED"
  | "ACCOUNT_ACTIVATED"
  | "PERMISSION_CHANGED"
  | "SUBSCRIPTION_PAID"
  | "BRANCH_CREATED"
  | "GLOBAL_SETTINGS_UPDATED"

export interface UserActivityLog {
  id: string
  orgId?: string | null
  areaId?: string | null
  accountCode: string
  actorName: string
  actorRole: string
  eventType: PlatformActivityEventType
  module: string
  summary: string
  createdAt: string
}

export interface PlatformGlobalSettings {
  platformName: string
  platformTagline: string
  supportEmail: string
  supportPhone: string
  defaultTrialDays: number
  starterPlanInr: number
  growthPlanInr: number
  enterprisePlanInr: number
  allowSelfSignup: boolean
  maintenanceMode: boolean
  announcementBanner: string
}
