"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"
import type {
  AccountLifecycleStatus,
  PlatformActivityEventType,
  PlatformArea,
  PlatformGlobalSettings,
  PlatformRetailer,
  PlatformSuperAdmin,
  RetailerBranch,
  SubscriptionPayment,
  UserActivityLog,
} from "../types"
import type {
  AreaFormValues,
  BranchFormValues,
  OnboardRetailerFormValues,
  SubscriptionPaymentFormValues,
  SuperAdminFormValues,
} from "../schemas"

const SEED_AREAS: PlatformArea[] = []

const SEED_SUPER_ADMINS: PlatformSuperAdmin[] = []

const SEED_RETAILERS: PlatformRetailer[] = []

const SEED_BRANCHES: RetailerBranch[] = []

const SEED_PAYMENTS: SubscriptionPayment[] = []

const SEED_ACTIVITY_LOGS: UserActivityLog[] = []

const DEFAULT_GLOBAL_SETTINGS: PlatformGlobalSettings = {
  platformName: "RJ Tech",
  platformTagline: "Multi-Tenant SaaS Billing, Inventory & Business Management",
  supportEmail: "support@rjtech.in",
  supportPhone: "+91 98300 00100",
  defaultTrialDays: 14,
  starterPlanInr: 499,
  growthPlanInr: 999,
  enterprisePlanInr: 2499,
  allowSelfSignup: false,
  maintenanceMode: false,
  announcementBanner: "RJ Tech SaaS v2.4 — Multi-Area Super Admin & Multi-Branch Storefront Live",
}

interface PlatformStoreState {
  areas: PlatformArea[]
  superAdmins: PlatformSuperAdmin[]
  retailers: PlatformRetailer[]
  branches: RetailerBranch[]
  payments: SubscriptionPayment[]
  activityLogs: UserActivityLog[]
  globalSettings: PlatformGlobalSettings

  // Hydration from live server
  hydrateFromServer: (payload: {
    areas?: PlatformArea[]
    superAdmins?: PlatformSuperAdmin[]
    retailers?: PlatformRetailer[]
    branches?: RetailerBranch[]
    payments?: SubscriptionPayment[]
    activityLogs?: UserActivityLog[]
    globalSettings?: PlatformGlobalSettings
  }) => void

  // Areas
  saveArea: (values: AreaFormValues, actorName?: string) => PlatformArea
  toggleAreaActive: (areaId: string) => void

  // Super Admins
  saveSuperAdmin: (values: SuperAdminFormValues, actorName?: string) => PlatformSuperAdmin
  toggleSuperAdminStatus: (superAdminId: string, actorName?: string) => void
  deleteSuperAdmin: (superAdminId: string, actorName?: string) => void

  // Retailers
  onboardRetailer: (
    values: OnboardRetailerFormValues,
    superAdminId: string,
    actorName?: string
  ) => PlatformRetailer
  setRetailerStatus: (
    orgId: string,
    status: AccountLifecycleStatus,
    actorName?: string,
    actorRole?: string
  ) => void
  updateRetailerPlan: (
    orgId: string,
    plan: PlatformRetailer["subscriptionPlan"],
    monthlyFeeInr: number
  ) => void

  // Branches (Multi-Store per Retailer)
  saveBranch: (orgId: string, values: BranchFormValues, actorName?: string) => RetailerBranch
  toggleBranchActive: (branchId: string) => void

  // Subscription Payments
  recordPayment: (values: SubscriptionPaymentFormValues, actorName?: string) => SubscriptionPayment

  // Global Platform Settings
  updateGlobalSettings: (
    patch: Partial<PlatformGlobalSettings>,
    actorName?: string
  ) => void

  // Activity Log
  appendActivityLog: (entry: {
    orgId?: string | null
    areaId?: string | null
    accountCode: string
    actorName: string
    actorRole: string
    eventType: PlatformActivityEventType
    module: string
    summary: string
  }) => void
}

export const usePlatformStore = create<PlatformStoreState>()(
  persist(
    (set, get) => ({
      areas: SEED_AREAS,
      superAdmins: SEED_SUPER_ADMINS,
      retailers: SEED_RETAILERS,
      branches: SEED_BRANCHES,
      payments: SEED_PAYMENTS,
      activityLogs: SEED_ACTIVITY_LOGS,
      globalSettings: DEFAULT_GLOBAL_SETTINGS,

      hydrateFromServer: (payload) =>
        set((state) => ({
          areas: payload.areas && payload.areas.length > 0 ? payload.areas : state.areas,
          superAdmins:
            payload.superAdmins && payload.superAdmins.length > 0
              ? payload.superAdmins
              : state.superAdmins,
          retailers:
            payload.retailers && payload.retailers.length > 0
              ? payload.retailers
              : state.retailers,
          branches:
            payload.branches && payload.branches.length > 0 ? payload.branches : state.branches,
          payments:
            payload.payments && payload.payments.length > 0 ? payload.payments : state.payments,
          activityLogs:
            payload.activityLogs && payload.activityLogs.length > 0
              ? payload.activityLogs
              : state.activityLogs,
          globalSettings: payload.globalSettings ?? state.globalSettings,
        })),

      saveArea: (values, actorName = "Main Super Admin") => {
        const now = new Date().toISOString()
        const existing = values.id
          ? get().areas.find((a) => a.id === values.id)
          : undefined

        const record: PlatformArea = existing
          ? {
              ...existing,
              name: values.name,
              district: values.district,
              state: values.state,
              pincodePrefix: values.pincodePrefix ?? "",
              isActive: values.isActive,
            }
          : {
              id: `area-${Date.now()}`,
              areaCode: `RJT-AREA-${String(get().areas.length + 1).padStart(2, "0")}`,
              name: values.name,
              district: values.district,
              state: values.state,
              pincodePrefix: values.pincodePrefix ?? "",
              isActive: values.isActive,
              createdAt: now,
            }

        set((state) => ({
          areas: existing
            ? state.areas.map((a) => (a.id === record.id ? record : a))
            : [record, ...state.areas],
        }))

        get().appendActivityLog({
          areaId: record.id,
          accountCode: "RJT-MSA-000",
          actorName,
          actorRole: "main_super_admin",
          eventType: "AREA_ASSIGNED",
          module: "Territories",
          summary: `${existing ? "Updated" : "Created"} Area "${record.name}" (${record.areaCode})`,
        })

        return record
      },

      toggleAreaActive: (areaId) =>
        set((state) => ({
          areas: state.areas.map((a) =>
            a.id === areaId ? { ...a, isActive: !a.isActive } : a
          ),
        })),

      saveSuperAdmin: (values, actorName = "Main Super Admin") => {
        const now = new Date().toISOString()
        const existing = values.id
          ? get().superAdmins.find((s) => s.id === values.id)
          : undefined

        const record: PlatformSuperAdmin = existing
          ? {
              ...existing,
              fullName: values.fullName,
              email: values.email,
              phone: values.phone,
              loginId: values.email,
              assignedAreaIds: values.assignedAreaIds,
              status: values.status,
              notes: values.notes,
            }
          : {
              id: `sa-${Date.now()}`,
              accountCode: `RJT-SA-${String(get().superAdmins.length + 1).padStart(3, "0")}`,
              fullName: values.fullName,
              email: values.email,
              phone: values.phone,
              loginId: values.email,
              assignedAreaIds: values.assignedAreaIds,
              status: values.status,
              lastLoginAt: null,
              notes: values.notes,
              createdAt: now,
            }

        set((state) => ({
          superAdmins: existing
            ? state.superAdmins.map((s) => (s.id === record.id ? record : s))
            : [record, ...state.superAdmins],
        }))

        get().appendActivityLog({
          accountCode: record.accountCode,
          actorName,
          actorRole: "main_super_admin",
          eventType: existing ? "SUPER_ADMIN_UPDATED" : "SUPER_ADMIN_CREATED",
          module: "Super Admins",
          summary: `${existing ? "Updated" : "Created"} Area Super Admin ${record.fullName} (${record.assignedAreaIds.length} area(s))`,
        })

        return record
      },

      toggleSuperAdminStatus: (superAdminId, actorName = "Main Super Admin") => {
        const target = get().superAdmins.find((s) => s.id === superAdminId)
        if (!target) return
        const nextStatus = target.status === "active" ? "suspended" : "active"

        set((state) => ({
          superAdmins: state.superAdmins.map((s) =>
            s.id === superAdminId ? { ...s, status: nextStatus } : s
          ),
        }))

        get().appendActivityLog({
          accountCode: target.accountCode,
          actorName,
          actorRole: "main_super_admin",
          eventType: nextStatus === "suspended" ? "ACCOUNT_SUSPENDED" : "ACCOUNT_ACTIVATED",
          module: "Super Admins",
          summary: `${nextStatus === "suspended" ? "Suspended" : "Activated"} Super Admin ${target.fullName} (${target.accountCode})`,
        })
      },

      deleteSuperAdmin: (superAdminId, actorName = "Main Super Admin") => {
        const target = get().superAdmins.find((s) => s.id === superAdminId)
        set((state) => ({
          superAdmins: state.superAdmins.filter((s) => s.id !== superAdminId),
        }))
        if (target) {
          get().appendActivityLog({
            accountCode: target.accountCode,
            actorName,
            actorRole: "main_super_admin",
            eventType: "ACCOUNT_SUSPENDED",
            module: "Super Admins",
            summary: `Removed Super Admin account ${target.fullName} (${target.accountCode})`,
          })
        }
      },

      onboardRetailer: (values, superAdminId, actorName = "Area Super Admin") => {
        const now = new Date().toISOString()
        const id = `org-${Date.now()}`
        const accountCode = `RJT-RTL-${1001 + get().retailers.length}`
        const slug = values.shopName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/(^-|-$)/g, "")

        const expiresAt = new Date()
        expiresAt.setDate(expiresAt.getDate() + 30)

        const newRetailer: PlatformRetailer = {
          id,
          accountCode,
          shopName: values.shopName,
          ownerName: values.ownerName,
          ownerEmail: values.ownerEmail,
          ownerPhone: values.ownerPhone,
          loginId: values.ownerEmail,
          gstin: values.gstin ?? "",
          address: values.address,
          areaId: values.areaId,
          onboardedBySuperAdminId: superAdminId,
          accountStatus: "active",
          subscriptionPlan: values.subscriptionPlan,
          subscriptionStatus: values.subscriptionPlan === "trial" ? "trial" : "active",
          subscriptionExpiresAt: expiresAt.toISOString(),
          monthlyFeeInr: values.monthlyFeeInr,
          monthlySalesGmv: 0,
          totalInvoicesCount: 0,
          staffCount: 1,
          storefrontSlug: slug || id,
          storefrontEnabled: false,
          lastActiveAt: now,
          createdAt: now,
        }

        const defaultBranch: RetailerBranch = {
          id: `br-${id}-main`,
          orgId: id,
          branchCode: "BR-01",
          name: `${values.shopName} — Main Store`,
          address: values.address,
          phone: values.ownerPhone,
          managerName: values.ownerName,
          isMainBranch: true,
          isActive: true,
          createdAt: now,
        }

        set((state) => ({
          retailers: [newRetailer, ...state.retailers],
          branches: [defaultBranch, ...state.branches],
        }))

        get().appendActivityLog({
          orgId: newRetailer.id,
          areaId: newRetailer.areaId,
          accountCode: newRetailer.accountCode,
          actorName,
          actorRole: "super_admin",
          eventType: "RETAILER_ONBOARDED",
          module: "Retailer Onboarding",
          summary: `Onboarded Retailer "${newRetailer.shopName}" (${newRetailer.accountCode}) for owner ${newRetailer.ownerName}`,
        })

        return newRetailer
      },

      setRetailerStatus: (
        orgId,
        status,
        actorName = "Platform Admin",
        actorRole = "main_super_admin"
      ) => {
        const target = get().retailers.find((r) => r.id === orgId)
        if (!target) return

        set((state) => ({
          retailers: state.retailers.map((r) =>
            r.id === orgId ? { ...r, accountStatus: status } : r
          ),
        }))

        get().appendActivityLog({
          orgId,
          areaId: target.areaId,
          accountCode: target.accountCode,
          actorName,
          actorRole,
          eventType: status === "suspended" ? "ACCOUNT_SUSPENDED" : "ACCOUNT_ACTIVATED",
          module: "Retailer Access",
          summary: `Set Retailer "${target.shopName}" (${target.accountCode}) status to ${status.toUpperCase()}`,
        })
      },

      updateRetailerPlan: (orgId, plan, monthlyFeeInr) =>
        set((state) => ({
          retailers: state.retailers.map((r) =>
            r.id === orgId
              ? {
                  ...r,
                  subscriptionPlan: plan,
                  monthlyFeeInr,
                  subscriptionStatus: plan === "trial" ? "trial" : "active",
                }
              : r
          ),
        })),

      saveBranch: (orgId, values, actorName = "Retailer Admin") => {
        const now = new Date().toISOString()
        const existing = values.id
          ? get().branches.find((b) => b.id === values.id)
          : undefined

        const record: RetailerBranch = existing
          ? {
              ...existing,
              name: values.name,
              branchCode: values.branchCode,
              address: values.address,
              phone: values.phone,
              managerName: values.managerName ?? "",
              isMainBranch: values.isMainBranch,
              isActive: values.isActive,
            }
          : {
              id: `br-${Date.now()}`,
              orgId,
              branchCode: values.branchCode,
              name: values.name,
              address: values.address,
              phone: values.phone,
              managerName: values.managerName ?? "",
              isMainBranch: values.isMainBranch,
              isActive: values.isActive,
              createdAt: now,
            }

        set((state) => ({
          branches: existing
            ? state.branches.map((b) => (b.id === record.id ? record : b))
            : [record, ...state.branches],
        }))

        const retailer = get().retailers.find((r) => r.id === orgId)
        get().appendActivityLog({
          orgId,
          areaId: retailer?.areaId ?? null,
          accountCode: retailer?.accountCode ?? orgId,
          actorName,
          actorRole: "admin",
          eventType: "BRANCH_CREATED",
          module: "Multi-Branch",
          summary: `${existing ? "Updated" : "Added"} branch "${record.name}" (${record.branchCode})`,
        })

        return record
      },

      toggleBranchActive: (branchId) =>
        set((state) => ({
          branches: state.branches.map((b) =>
            b.id === branchId ? { ...b, isActive: !b.isActive } : b
          ),
        })),

      recordPayment: (values, actorName = "Main Super Admin") => {
        const now = new Date().toISOString()
        const retailer = get().retailers.find((r) => r.id === values.orgId)
        const nextExpiry = new Date()
        nextExpiry.setMonth(
          nextExpiry.getMonth() +
            (values.billingCycle === "yearly"
              ? 12
              : values.billingCycle === "quarterly"
              ? 3
              : 1)
        )

        const payment: SubscriptionPayment = {
          id: `pay-${Date.now()}`,
          orgId: values.orgId,
          retailerName: retailer?.shopName ?? "Retailer",
          retailerCode: retailer?.accountCode ?? values.orgId,
          receiptNo: `RJT-SUB-2026-${String(get().payments.length + 1).padStart(3, "0")}`,
          planName: values.planName,
          billingCycle: values.billingCycle,
          amount: values.amount,
          paymentMode: values.paymentMode,
          status: "paid",
          paidAt: now,
          notes: values.notes,
        }

        set((state) => ({
          payments: [payment, ...state.payments],
          retailers: state.retailers.map((r) =>
            r.id === values.orgId
              ? {
                  ...r,
                  subscriptionPlan: values.planName,
                  subscriptionStatus: "active",
                  subscriptionExpiresAt: nextExpiry.toISOString(),
                }
              : r
          ),
        }))

        get().appendActivityLog({
          orgId: values.orgId,
          areaId: retailer?.areaId ?? null,
          accountCode: payment.retailerCode,
          actorName,
          actorRole: "main_super_admin",
          eventType: "SUBSCRIPTION_PAID",
          module: "Subscriptions",
          summary: `Recorded ₹${values.amount} subscription payment (${payment.receiptNo}) for ${payment.retailerName}`,
        })

        return payment
      },

      updateGlobalSettings: (patch, actorName = "Main Super Admin") => {
        set((state) => ({
          globalSettings: { ...state.globalSettings, ...patch },
        }))

        get().appendActivityLog({
          accountCode: "RJT-MSA-000",
          actorName,
          actorRole: "main_super_admin",
          eventType: "GLOBAL_SETTINGS_UPDATED",
          module: "Global Settings",
          summary: `Updated RJ Tech global platform configuration`,
        })
      },

      appendActivityLog: (entry) =>
        set((state) => ({
          activityLogs: [
            {
              id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              createdAt: new Date().toISOString(),
              ...entry,
            },
            ...state.activityLogs,
          ].slice(0, 150),
        })),
    }),
    {
      name: "rj-tech-platform-store-v1",
      partialize: (state) => ({
        areas: state.areas,
        superAdmins: state.superAdmins,
        retailers: state.retailers,
        branches: state.branches,
        payments: state.payments,
        activityLogs: state.activityLogs,
        globalSettings: state.globalSettings,
      }),
    }
  )
)
