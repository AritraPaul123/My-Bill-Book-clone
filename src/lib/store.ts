import { create } from "zustand"

interface AppState {
  currentOrgId: string | null
  currentRole: "super_admin" | "admin" | "salesman" | "stock_manager" | "partner" | "delivery_boy"
  isSidebarOpen: boolean
  setCurrentOrgId: (id: string) => void
  setCurrentRole: (role: "super_admin" | "admin" | "salesman" | "stock_manager" | "partner" | "delivery_boy") => void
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
