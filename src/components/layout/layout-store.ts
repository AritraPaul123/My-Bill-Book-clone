import { create } from "zustand"
import type { AuthUserSummary } from "@/features/auth/types"

export type UserRole =
  | "super_admin"
  | "admin"
  | "partner"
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
  name: string
  gstin?: string
  storefrontSlug?: string
  storefrontEnabled?: boolean
  role?: UserRole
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

  // Auth & Business Context
  authUser: AuthUserSummary | null
  isAuthHydrated: boolean
  setAuthSession: (
    user: AuthUserSummary | null,
    businesses: (BusinessProfile & { role: UserRole })[]
  ) => void
  activeRole: UserRole
  setActiveRole: (role: UserRole) => void
  businesses: BusinessProfile[]
  activeBusiness: BusinessProfile
  setActiveBusiness: (business: BusinessProfile) => void
  addBusiness: (business: BusinessProfile) => void

  // PWA / Install
  deferredPrompt: BeforeInstallPromptEvent | null
  setDeferredPrompt: (prompt: Event | null) => void
}

const DEFAULT_BUSINESSES: BusinessProfile[] = [
  {
    id: "org-1",
    name: "TechMatrix Enterprises",
    gstin: "27AABCU9603R1ZX",
    storefrontSlug: "techmatrix",
    storefrontEnabled: true,
    role: "admin",
  },
  {
    id: "org-2",
    name: "Apex Hardware & Tools",
    gstin: "27AAACP0123Q1Z2",
    storefrontSlug: "apex-tools",
    storefrontEnabled: true,
    role: "admin",
  },
  {
    id: "org-3",
    name: "GreenLeaf Organics",
    gstin: "27AABCG4567M1Z8",
    storefrontSlug: "greenleaf",
    storefrontEnabled: false,
    role: "super_admin",
  },
]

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
  setAuthSession: (user, fetchedBusinesses) =>
    set((state) => {
      if (user && fetchedBusinesses.length > 0) {
        const currentStillExists = fetchedBusinesses.find(
          (b) => b.id === state.activeBusiness.id
        )
        const nextActive = currentStillExists ?? fetchedBusinesses[0]
        return {
          authUser: user,
          isAuthHydrated: true,
          businesses: fetchedBusinesses,
          activeBusiness: nextActive,
          activeRole: nextActive.role ?? state.activeRole,
        }
      }
      return {
        authUser: user,
        isAuthHydrated: true,
      }
    }),

  activeRole: "admin",
  setActiveRole: (role) => set({ activeRole: role }),
  businesses: DEFAULT_BUSINESSES,
  activeBusiness: DEFAULT_BUSINESSES[0],
  setActiveBusiness: (business) =>
    set((state) => ({
      activeBusiness: business,
      activeRole: business.role ?? state.activeRole,
    })),
  addBusiness: (business) =>
    set((state) => ({
      businesses: [business, ...state.businesses.filter((b) => b.id !== business.id)],
      activeBusiness: business,
      activeRole: business.role ?? state.activeRole,
    })),

  deferredPrompt: null,
  setDeferredPrompt: (prompt) =>
    set({ deferredPrompt: prompt as BeforeInstallPromptEvent | null }),
}))
