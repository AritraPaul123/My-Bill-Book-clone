import { create } from "zustand"
import type { AuthUserSummary } from "@/features/auth/types"

/**
 * RJ Tech 4-Tier Hierarchical RBAC Roles:
 * - Level 1: `main_super_admin` — Main Super Admin (Platform Owner)
 * - Level 2: `super_admin`      — Super Admin (Area / Territory Sales Manager)
 * - Level 3: `admin`            — Admin (Retailer / Shop Owner)
 * - Level 4: Shop Staff         — `partner`, `store_manager`, `stock_manager`, `salesman`, `delivery_boy`
 */
export type UserRole =
  | "main_super_admin"
  | "super_admin"
  | "admin"
  | "partner"
  | "store_manager"
  | "stock_manager"
  | "salesman"
  | "delivery_boy"

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[]
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>
  prompt(): Promise<void>
}

export interface BusinessProfile {
  id: string
  accountCode?: string
  name: string
  ownerName?: string
  gstin?: string
  storefrontSlug?: string
  storefrontEnabled?: boolean
  role?: UserRole
  areaId?: string
  areaName?: string
  onboardedBySuperAdminId?: string
  accountStatus?: "active" | "suspended" | "onboarding"
  subscriptionPlan?: "trial" | "starter" | "growth" | "enterprise"
}

interface LayoutState {
  // Navigation & Sidebar
  isSidebarCollapsed: boolean
  isMobileSidebarOpen: boolean
  toggleSidebarCollapse: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setMobileSidebarOpen: (open: boolean) => void

  // Dialogs & Modals
  isCommandPaletteOpen: boolean
  setCommandPaletteOpen: (open: boolean) => void
  isShortcutsPanelOpen: boolean
  setShortcutsPanelOpen: (open: boolean) => void
  isAnnouncementsOpen: boolean
  setAnnouncementsOpen: (open: boolean) => void
  isFeedbackModalOpen: boolean
  setFeedbackModalOpen: (open: boolean) => void
  isReferFriendModalOpen: boolean
  setReferFriendModalOpen: (open: boolean) => void
  isChatSupportOpen: boolean
  setChatSupportOpen: (open: boolean) => void
  isPwaModalOpen: boolean
  setPwaModalOpen: (open: boolean) => void

  // Auth, Hierarchy & Business Context
  authUser: AuthUserSummary | null
  isAuthHydrated: boolean
  setAuthSession: (
    user: AuthUserSummary | null,
    businesses: (BusinessProfile & { role: UserRole })[],
    platformRole?: UserRole | null
  ) => void
  activeRole: UserRole
  setActiveRole: (role: UserRole) => void
  /** Selected Area Super Admin persona when simulating Level 2 territory isolation */
  activeSuperAdminId: string
  setActiveSuperAdminId: (id: string) => void
  /** Active Store / Branch inside the selected Retailer (`"all"` = consolidated view) */
  activeBranchId: string
  setActiveBranchId: (id: string) => void
  businesses: BusinessProfile[]
  activeBusiness: BusinessProfile
  setActiveBusiness: (business: BusinessProfile) => void
  addBusiness: (business: BusinessProfile) => void
  updateBusinessProfile: (id: string, patch: Partial<BusinessProfile>) => void

  // PWA / Install
  deferredPrompt: BeforeInstallPromptEvent | null
  setDeferredPrompt: (prompt: Event | null) => void
}

export const EMPTY_BUSINESS: BusinessProfile = {
  id: "",
  name: "No Organization",
  role: "admin",
}

export const DEFAULT_BUSINESSES: BusinessProfile[] = []

export const useLayoutStore = create<LayoutState>((set) => ({
  isSidebarCollapsed: false,
  isMobileSidebarOpen: false,
  toggleSidebarCollapse: () =>
    set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),
  setSidebarCollapsed: (collapsed) => set({ isSidebarCollapsed: collapsed }),
  setMobileSidebarOpen: (open) => set({ isMobileSidebarOpen: open }),

  isCommandPaletteOpen: false,
  setCommandPaletteOpen: (open) => set({ isCommandPaletteOpen: open }),
  isShortcutsPanelOpen: false,
  setShortcutsPanelOpen: (open) => set({ isShortcutsPanelOpen: open }),
  isAnnouncementsOpen: false,
  setAnnouncementsOpen: (open) => set({ isAnnouncementsOpen: open }),
  isFeedbackModalOpen: false,
  setFeedbackModalOpen: (open) => set({ isFeedbackModalOpen: open }),
  isReferFriendModalOpen: false,
  setReferFriendModalOpen: (open) => set({ isReferFriendModalOpen: open }),
  isChatSupportOpen: false,
  setChatSupportOpen: (open) => set({ isChatSupportOpen: open }),
  isPwaModalOpen: false,
  setPwaModalOpen: (open) => set({ isPwaModalOpen: open }),

  authUser: null,
  isAuthHydrated: false,
  setAuthSession: (user, fetchedBusinesses, platformRole) =>
    set((state) => {
      if (!user) {
        return {
          authUser: null,
          isAuthHydrated: true,
          businesses: [],
          activeBusiness: EMPTY_BUSINESS,
          activeRole: "admin",
          activeBranchId: "all",
        }
      }
      if (fetchedBusinesses.length > 0) {
        const currentStillExists = fetchedBusinesses.find(
          (b) => b.id === state.activeBusiness.id
        )
        const nextActive = currentStillExists ?? fetchedBusinesses[0]
        return {
          authUser: user,
          isAuthHydrated: true,
          businesses: fetchedBusinesses,
          activeBusiness: nextActive,
          activeRole: platformRole ?? nextActive.role ?? state.activeRole,
        }
      }
      return {
        authUser: user,
        isAuthHydrated: true,
        businesses: [],
        activeBusiness: EMPTY_BUSINESS,
        activeRole: platformRole ?? "admin",
        activeBranchId: "all",
      }
    }),

  activeRole: "admin",
  setActiveRole: (role) => set({ activeRole: role }),
  activeSuperAdminId: "",
  setActiveSuperAdminId: (id) => set({ activeSuperAdminId: id }),
  activeBranchId: "all",
  setActiveBranchId: (id) => set({ activeBranchId: id }),
  businesses: DEFAULT_BUSINESSES,
  activeBusiness: EMPTY_BUSINESS,
  setActiveBusiness: (business) =>
    set((state) => ({
      activeBusiness: business,
      activeBranchId: "all",
      activeRole:
        state.activeRole === "main_super_admin" || state.activeRole === "super_admin"
          ? state.activeRole
          : business.role ?? state.activeRole,
    })),
  addBusiness: (business) =>
    set((state) => ({
      businesses: [business, ...state.businesses.filter((b) => b.id !== business.id)],
      activeBusiness: business,
      activeBranchId: "all",
    })),
  updateBusinessProfile: (id, patch) =>
    set((state) => {
      const nextList = state.businesses.map((b) => (b.id === id ? { ...b, ...patch } : b))
      const nextActive =
        state.activeBusiness.id === id
          ? { ...state.activeBusiness, ...patch }
          : state.activeBusiness
      return { businesses: nextList, activeBusiness: nextActive }
    }),

  deferredPrompt: null,
  setDeferredPrompt: (prompt) =>
    set({ deferredPrompt: prompt as BeforeInstallPromptEvent | null }),
}))
