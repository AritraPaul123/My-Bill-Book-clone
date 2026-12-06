import { z } from "zod"

export const UserRoleSchema = z.enum([
  "main_super_admin",
  "super_admin",
  "admin",
  "partner",
  "store_manager",
  "stock_manager",
  "salesman",
  "delivery_boy",
])

export type UserRole = z.infer<typeof UserRoleSchema>

export interface CategoryNode {
  id: string
  orgId: string
  parentId: string | null
  name: string
  code: string | null
  sortOrder: number
  children?: CategoryNode[]
}

/**
 * Item schema matching supabase/migrations/001_core_schema.sql + 020_delivery_custom_staff_bulk_pack_units.sql
 * and AGENTS.md Rule 2: Zero purchase_price / pack_purchase_price leakage.
 */
export interface SecureItem {
  id: string
  orgId: string
  categoryId: string | null
  subcategoryId: string | null
  subSubcategoryId: string | null
  itemCode: string
  name: string
  hsnSac: string | null
  unit: string
  /** Optional bulk purchase unit (e.g. BOX, CARTON, PACK, CASE, DOZEN) */
  purchaseUnit?: string | null
  /** Number of individual selling `unit`s inside 1 `purchaseUnit` (e.g. 12 PCS per 1 BOX) */
  unitsPerPack?: number
  salePrice: number
  // Masked as null for non-admins (salesman, stock_manager, partner, delivery_boy)
  purchasePrice: number | null
  // Masked as null for non-admins (AGENTS.md Rule 2)
  packPurchasePrice?: number | null
  // Returned only if org setting show_dummy_purchase_price = true
  dummyPurchasePrice: number | null
  taxRate: number
  /** Always stored in individual base selling `unit` so stock never drifts */
  currentStock: number
  lowStockAlert: number
  description: string | null
  imageUrl: string | null
  isPublicStorefront: boolean
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface InventoryStats {
  totalItems: number
  lowStockCount: number
  totalStockUnits: number
  totalStockValue: number | null // null for non-admins (purchase cost hidden)
  totalSalesValue: number
}
