import type { UserRole } from "@/components/layout/layout-store"

export const PERMISSION_KEYS = [
  { key: "create_invoice", label: "Create Sales Invoices & POS" },
  { key: "delete_invoice", label: "Cancel / Delete Invoices" },
  { key: "view_purchase_price", label: "View Real Purchase Price & Profit", adminOnly: true },
  { key: "manage_inventory", label: "Add / Edit Items & Stock" },
  { key: "manage_parties", label: "Manage Customers & Suppliers" },
  { key: "manage_deliveries", label: "Dispatch & Deliver Online Orders" },
  { key: "manage_banking", label: "Cash, Bank & Contra Transfers" },
  { key: "record_expenses", label: "Record Business Expenses" },
  { key: "export_reports", label: "Export Reports (CSV / Excel / PDF)" },
  { key: "manage_payroll", label: "Run Payroll & Disburse Salaries" },
  { key: "send_campaigns", label: "Send SMS / WhatsApp Campaigns" },
  { key: "manage_settings", label: "Modify Organization Settings" },
] as const

export type PermissionKey = (typeof PERMISSION_KEYS)[number]["key"]

export type RolePermissionMatrix = Record<UserRole, Record<PermissionKey, boolean>>

export interface StaffCategory {
  id: string
  orgId: string
  name: string
  description: string
  baseRole: UserRole
  permissions: Record<PermissionKey, boolean>
  color: string
  isSystem?: boolean
}

export interface OrganizationSettings {
  id: string
  name: string
  gstin: string
  phone: string
  email: string
  address: string
  stateCode: string
  storefrontSlug: string
  storefrontEnabled: boolean
  showDummyPurchasePrice: boolean
  bankName: string
  bankAccountNumber: string
  bankIfsc: string
  upiId: string
  officeLat: number
  officeLng: number
  geofenceRadiusMeters: number
}

export interface OrgUserMember {
  id: string
  orgId: string
  fullName: string
  email: string
  phone: string
  role: UserRole
  staffCategoryId?: string | null
  staffCategoryName?: string | null
  customPermissions?: Partial<Record<PermissionKey, boolean>>
  /**
   * Controlled exclusively by Super Admin: determines whether this subordinate
   * member can see Super Admin accounts in Team, Settings, and Activity views.
   */
  canViewSuperAdmin?: boolean
  baseSalary: number
  hourlyRate: number
  isActive: boolean
  status: "active" | "invited" | "suspended"
  joinedAt: string
  inviteToken?: string
}
