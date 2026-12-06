import { create } from "zustand"
import type { UserRole } from "@/components/layout/layout-store"

interface AppState {
  currentOrgId: string | null
  currentRole: UserRole
  isSidebarOpen: boolean
  setCurrentOrgId: (id: string) => void
  setCurrentRole: (role: UserRole) => void
  toggleSidebar: () => void
}

export const useAppStore = create<AppState>((set) => ({
  currentOrgId: null,
  currentRole: "admin",
  isSidebarOpen: true,
  setCurrentOrgId: (id) => set({ currentOrgId: id }),
  setCurrentRole: (role) => set({ currentRole: role }),
  toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
}))
