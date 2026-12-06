"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { isRealOrgUuid, ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import { validateNonNegativeAmount } from "@/lib/security/input-guard"
import { SecureItem, CategoryNode, UserRole } from "../types"
import {
  ItemFormValues,
  ItemFormSchema,
  CategoryFormValues,
  CategoryFormSchema,
  BulkItemRowValues,
  BulkItemRowSchema,
} from "../schemas"

interface RpcItemRow {
  id: string
  org_id: string
  category_id: string | null
  subcategory_id: string | null
  sub_subcategory_id: string | null
  item_code: string
  name: string
  hsn_sac: string | null
  unit: string | null
  purchase_unit?: string | null
  units_per_pack?: number | string | null
  sale_price: number | string | null
  purchase_price: number | string | null
  pack_purchase_price?: number | string | null
  dummy_purchase_price: number | string | null
  tax_rate: number | string | null
  current_stock: number | string | null
  low_stock_alert: number | string | null
  description: string | null
  image_url: string | null
  is_public_storefront: boolean | null
  is_active: boolean | null
  created_at: string
  updated_at: string
}

function getErrMsg(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback
}

/**
 * Fetch all categories for an organization structured as a 3-level tree:
 * Category -> Subcategory -> 3rd-Level Sub-subcategory
 */
export async function getCategoriesAction(orgId: string): Promise<{
  data: CategoryNode[]
  error: string | null
}> {
  try {
    const supabase = await createClient()

    const { data: rows, error } = await supabase
      .from("categories")
      .select("*")
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true })

    if (error) {
      return { data: [], error: error.message }
    }

    const categoryMap = new Map<string, CategoryNode>()
    const rootNodes: CategoryNode[] = []

    rows?.forEach((row) => {
      categoryMap.set(row.id, {
        id: row.id,
        orgId: row.org_id,
        parentId: row.parent_id,
        name: row.name,
        code: row.code,
        sortOrder: row.sort_order,
        children: [],
      })
    })

    rows?.forEach((row) => {
      const node = categoryMap.get(row.id)!
      if (row.parent_id && categoryMap.has(row.parent_id)) {
        categoryMap.get(row.parent_id)!.children!.push(node)
      } else {
        rootNodes.push(node)
      }
    })

    return { data: rootNodes, error: null }
  } catch (err: unknown) {
    return { data: [], error: getErrMsg(err, "Failed to load categories") }
  }
}

/**
 * Create or update a category (supports Category -> Subcategory -> 3rd level).
 */
export async function saveCategoryAction(
  orgId: string,
  values: CategoryFormValues,
  categoryId?: string
): Promise<{ success: boolean; error: string | null }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    actionLabel: "manage inventory categories",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error ?? "Access denied" }
  }

  try {
    const validated = CategoryFormSchema.parse(values)
    const supabase = await createClient()

    if (categoryId) {
      const { error } = await supabase
        .from("categories")
        .update({
          name: validated.name,
          code: validated.code || null,
          parent_id: validated.parentId || null,
          sort_order: validated.sortOrder,
        })
        .eq("id", categoryId)
        .eq("org_id", orgId)

      if (error) return { success: false, error: error.message }
    } else {
      const { error } = await supabase.from("categories").insert({
        org_id: orgId,
        name: validated.name,
        code: validated.code || null,
        parent_id: validated.parentId || null,
        sort_order: validated.sortOrder,
      })

      if (error) return { success: false, error: error.message }
    }

    revalidatePath("/items")
    return { success: true, error: null }
  } catch (err: unknown) {
    return { success: false, error: getErrMsg(err, "Failed to save category") }
  }
}

/**
 * Soft-delete an inventory category (Admin-only, recoverable from Recycle Bin).
 */
export async function deleteCategoryAction(
  orgId: string,
  categoryId: string,
  reason = "Deleted from Category Manager",
  callerRole?: UserRole
): Promise<{ success: boolean; error: string | null }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "delete inventory categories",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error ?? "Access denied" }
  }

  if (!isRealOrgUuid(orgId) || !isRealOrgUuid(categoryId)) {
    return { success: true, error: null }
  }

  try {
    const supabase = await createClient()
    const { error: rpcErr } = await supabase.rpc("soft_delete_record", {
      p_org_id: orgId,
      p_table: "categories",
      p_record_id: categoryId,
      p_reason: reason.trim() || "Deleted from Category Manager",
    })
    if (rpcErr) {
      const { error: updErr } = await supabase
        .from("categories")
        .update({
          deleted_at: new Date().toISOString(),
          delete_reason: reason.trim() || "Deleted from Category Manager",
        })
        .eq("id", categoryId)
        .eq("org_id", orgId)
      if (updErr) return { success: false, error: updErr.message }
    }
    revalidatePath("/items")
    return { success: true, error: null }
  } catch (err: unknown) {
    return { success: false, error: getErrMsg(err, "Failed to delete category") }
  }
}

/**
 * Fetch items via the secure Postgres RPC `get_items_for_role(p_org_id)`.
 * Strictly adheres to AGENTS.md Rule 2:
 * - super_admin / admin: receives real purchase_price & pack_purchase_price
 * - salesman / stock_manager / partner / delivery_boy: receives NULL for both
 */
export async function getItemsForRoleAction(orgId: string): Promise<{
  data: SecureItem[]
  userRole: UserRole
  showDummyPrice: boolean
  error: string | null
}> {
  try {
    const supabase = await createClient()

    const { data: rpcItems, error: rpcError } = await supabase.rpc(
      "get_items_for_role",
      { p_org_id: orgId }
    )

    if (rpcError) {
      return {
        data: [],
        userRole: "salesman",
        showDummyPrice: false,
        error: rpcError.message,
      }
    }

    const {
      data: { user },
    } = await supabase.auth.getUser()

    let userRole: UserRole = "salesman"
    let showDummyPrice = false

    if (user) {
      const { data: member } = await supabase
        .from("organization_members")
        .select("role, organization:organizations(show_dummy_purchase_price)")
        .eq("org_id", orgId)
        .eq("user_id", user.id)
        .single()

      if (member) {
        userRole = member.role as UserRole
        const orgRel = member.organization as
          | { show_dummy_purchase_price?: boolean }
          | { show_dummy_purchase_price?: boolean }[]
          | null
        showDummyPrice = Array.isArray(orgRel)
          ? Boolean(orgRel[0]?.show_dummy_purchase_price)
          : Boolean(orgRel?.show_dummy_purchase_price)
      }
    }

    const isAdmin =
      userRole === "main_super_admin" ||
      userRole === "super_admin" ||
      userRole === "admin"

    const items: SecureItem[] = ((rpcItems as RpcItemRow[] | null) || []).map((row) => ({
      id: row.id,
      orgId: row.org_id,
      categoryId: row.category_id,
      subcategoryId: row.subcategory_id,
      subSubcategoryId: row.sub_subcategory_id,
      itemCode: row.item_code,
      name: row.name,
      hsnSac: row.hsn_sac,
      unit: row.unit || "PCS",
      purchaseUnit: row.purchase_unit || null,
      unitsPerPack: Math.max(1, Number(row.units_per_pack || 1)),
      salePrice: Number(row.sale_price || 0),
      purchasePrice:
        isAdmin && row.purchase_price !== null && row.purchase_price !== undefined
          ? Number(row.purchase_price)
          : null,
      packPurchasePrice:
        isAdmin && row.pack_purchase_price !== null && row.pack_purchase_price !== undefined
          ? Number(row.pack_purchase_price)
          : null,
      dummyPurchasePrice:
        row.dummy_purchase_price !== null &&
        row.dummy_purchase_price !== undefined
          ? Number(row.dummy_purchase_price)
          : null,
      taxRate: Number(row.tax_rate || 0),
      currentStock: Number(row.current_stock || 0),
      lowStockAlert: Number(row.low_stock_alert || 0),
      description: row.description,
      imageUrl: row.image_url,
      isPublicStorefront: Boolean(row.is_public_storefront),
      isActive: Boolean(row.is_active),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))

    return {
      data: items,
      userRole,
      showDummyPrice,
      error: null,
    }
  } catch (err: unknown) {
    return {
      data: [],
      userRole: "salesman",
      showDummyPrice: false,
      error: getErrMsg(err, "Failed to query items"),
    }
  }
}

/**
 * Create or update an inventory item with nested category references,
 * online e-commerce portal toggle, and bulk pack-to-unit conversion fields.
 */
export async function saveItemAction(
  orgId: string,
  values: ItemFormValues,
  callerRole?: UserRole
): Promise<{ success: boolean; error: string | null }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.INVENTORY, {
    demoRole: callerRole,
    actionLabel: "create or edit inventory items",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error ?? "Access denied" }
  }

  const saleGuard = validateNonNegativeAmount(values.salePrice, "Sale price")
  const purchGuard = validateNonNegativeAmount(values.purchasePrice, "Purchase price")
  if (!saleGuard.valid) return { success: false, error: saleGuard.error ?? "Invalid sale price" }
  if (!purchGuard.valid) return { success: false, error: purchGuard.error ?? "Invalid purchase price" }
  if (values.taxRate < 0 || values.taxRate > 28) {
    return { success: false, error: "GST tax rate must be between 0% and 28%." }
  }
  if (!Number.isFinite(values.unitsPerPack) || values.unitsPerPack <= 0) {
    return { success: false, error: "Units per pack must be greater than 0." }
  }

  if (!isRealOrgUuid(orgId)) {
    return { success: true, error: null }
  }

  const canModifyPurchasePrice =
    authCheck.resolvedRole === "main_super_admin" ||
    authCheck.resolvedRole === "super_admin" ||
    authCheck.resolvedRole === "admin"

  try {
    const validated = ItemFormSchema.parse(values)
    const supabase = await createClient()

    const itemPayload: Record<string, unknown> = {
      org_id: orgId,
      item_code: validated.itemCode,
      name: validated.name,
      hsn_sac: validated.hsnSac || null,
      unit: validated.unit,
      purchase_unit: validated.purchaseUnit?.trim() || null,
      units_per_pack: validated.purchaseUnit?.trim() ? validated.unitsPerPack : 1,
      category_id: validated.categoryId || null,
      subcategory_id: validated.subcategoryId || null,
      sub_subcategory_id: validated.subSubcategoryId || null,
      sale_price: validated.salePrice,
      dummy_purchase_price: validated.dummyPurchasePrice || null,
      tax_rate: validated.taxRate,
      current_stock: validated.currentStock,
      low_stock_alert: validated.lowStockAlert,
      description: validated.description || null,
      image_url: validated.imageUrl || null,
      is_public_storefront: validated.isPublicStorefront,
    }

    // AGENTS.md Rule 2: Stock Managers cannot overwrite real purchase_price or pack_purchase_price
    if (canModifyPurchasePrice || !validated.id) {
      itemPayload.purchase_price = canModifyPurchasePrice ? validated.purchasePrice : 0
      itemPayload.pack_purchase_price =
        canModifyPurchasePrice && validated.purchaseUnit?.trim()
          ? validated.packPurchasePrice ?? null
          : null
    }

    if (validated.id) {
      const { error } = await supabase
        .from("items")
        .update(itemPayload)
        .eq("id", validated.id)
        .eq("org_id", orgId)

      if (error) return { success: false, error: error.message }
    } else {
      const { error } = await supabase.from("items").insert(itemPayload)
      if (error) return { success: false, error: error.message }
    }

    revalidatePath("/items")
    return { success: true, error: null }
  } catch (err: unknown) {
    return { success: false, error: getErrMsg(err, "Failed to save item") }
  }
}

/**
 * Quick-toggle an item's Online E-Commerce Portal visibility (`is_public_storefront`).
 */
export async function toggleItemStorefrontAction(
  orgId: string,
  itemId: string,
  isPublicStorefront: boolean,
  callerRole?: UserRole
): Promise<{ success: boolean; error: string | null }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.INVENTORY, {
    demoRole: callerRole,
    actionLabel: "toggle online storefront visibility",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error ?? "Access denied" }
  }

  if (!isRealOrgUuid(orgId) || !isRealOrgUuid(itemId)) {
    return { success: true, error: null }
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from("items")
      .update({ is_public_storefront: isPublicStorefront })
      .eq("id", itemId)
      .eq("org_id", orgId)
    if (error) return { success: false, error: error.message }
    revalidatePath("/items")
    return { success: true, error: null }
  } catch (err: unknown) {
    return { success: false, error: getErrMsg(err, "Failed to update storefront visibility") }
  }
}

/**
 * Atomic Bulk Product Add via `bulk_upsert_items(p_org_id, p_items)` Postgres RPC.
 */
export async function bulkCreateItemsAction(
  orgId: string,
  rows: BulkItemRowValues[],
  callerRole?: UserRole
): Promise<{ success: boolean; count: number; error: string | null }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.INVENTORY, {
    demoRole: callerRole,
    actionLabel: "bulk-add inventory items",
  })
  if (!authCheck.allowed) {
    return { success: false, count: 0, error: authCheck.error ?? "Access denied" }
  }

  if (!rows || rows.length === 0) {
    return { success: false, count: 0, error: "Add at least one product row." }
  }
  if (rows.length > 500) {
    return { success: false, count: 0, error: "Maximum 500 products per bulk batch." }
  }

  const parsedRows: BulkItemRowValues[] = []
  for (let i = 0; i < rows.length; i++) {
    const parsed = BulkItemRowSchema.safeParse(rows[i])
    if (!parsed.success) {
      return {
        success: false,
        count: 0,
        error: `Row ${i + 1}: ${parsed.error.issues[0]?.message ?? "Invalid item fields"}`,
      }
    }
    parsedRows.push(parsed.data)
  }

  if (!isRealOrgUuid(orgId)) {
    return { success: true, count: parsedRows.length, error: null }
  }

  const isAdmin =
    authCheck.resolvedRole === "main_super_admin" ||
    authCheck.resolvedRole === "super_admin" ||
    authCheck.resolvedRole === "admin"

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("bulk_upsert_items", {
      p_org_id: orgId,
      p_items: parsedRows.map((r) => ({
        item_code: r.itemCode.trim(),
        name: r.name.trim(),
        hsn_sac: r.hsnSac?.trim() || null,
        unit: r.unit || "PCS",
        purchase_unit: r.purchaseUnit?.trim() || null,
        units_per_pack: r.purchaseUnit?.trim() ? r.unitsPerPack : 1,
        sale_price: r.salePrice,
        purchase_price: isAdmin ? r.purchasePrice : 0,
        pack_purchase_price: isAdmin ? r.packPurchasePrice ?? null : null,
        tax_rate: r.taxRate,
        current_stock: r.currentStock,
        low_stock_alert: r.lowStockAlert,
        is_public_storefront: r.isPublicStorefront,
      })),
    })

    if (error) return { success: false, count: 0, error: error.message }
    revalidatePath("/items")
    return { success: true, count: Number(data?.count ?? parsedRows.length), error: null }
  } catch (err: unknown) {
    return { success: false, count: 0, error: getErrMsg(err, "Bulk add failed") }
  }
}

/**
 * Atomic Bulk Edit via `bulk_update_items(p_org_id, p_item_ids, p_updates)` Postgres RPC.
 */
export async function bulkUpdateItemsAction(
  orgId: string,
  itemIds: string[],
  updates: {
    taxRate?: number
    lowStockAlert?: number
    isPublicStorefront?: boolean
    salePriceAdjustPct?: number
    purchaseUnit?: string | null
    unitsPerPack?: number
  },
  callerRole?: UserRole
): Promise<{ success: boolean; count: number; error: string | null }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.INVENTORY, {
    demoRole: callerRole,
    actionLabel: "bulk-edit inventory items",
  })
  if (!authCheck.allowed) {
    return { success: false, count: 0, error: authCheck.error ?? "Access denied" }
  }

  if (itemIds.length === 0) {
    return { success: false, count: 0, error: "Select at least one item to edit." }
  }
  if (
    updates.salePriceAdjustPct !== undefined &&
    (updates.salePriceAdjustPct < -90 || updates.salePriceAdjustPct > 500)
  ) {
    return { success: false, count: 0, error: "Price adjustment must be between -90% and +500%." }
  }

  if (!isRealOrgUuid(orgId)) {
    return { success: true, count: itemIds.length, error: null }
  }

  try {
    const supabase = await createClient()
    const payload: Record<string, unknown> = {}
    if (updates.taxRate !== undefined) payload.tax_rate = updates.taxRate
    if (updates.lowStockAlert !== undefined) payload.low_stock_alert = updates.lowStockAlert
    if (updates.isPublicStorefront !== undefined) {
      payload.is_public_storefront = updates.isPublicStorefront
    }
    if (updates.salePriceAdjustPct !== undefined) {
      payload.sale_price_adjust_pct = updates.salePriceAdjustPct
    }
    if (updates.purchaseUnit !== undefined) {
      payload.purchase_unit = updates.purchaseUnit
    }
    if (updates.unitsPerPack !== undefined) {
      payload.units_per_pack = updates.unitsPerPack
    }

    const { data, error } = await supabase.rpc("bulk_update_items", {
      p_org_id: orgId,
      p_item_ids: itemIds,
      p_updates: payload,
    })

    if (error) return { success: false, count: 0, error: error.message }
    revalidatePath("/items")
    return { success: true, count: Number(data?.count ?? itemIds.length), error: null }
  } catch (err: unknown) {
    return { success: false, count: 0, error: getErrMsg(err, "Bulk update failed") }
  }
}

/**
 * Atomic Bulk Soft-Delete via `bulk_soft_delete_items` (Admin-only, Recycle Bin safe!).
 */
export async function bulkSoftDeleteItemsAction(
  orgId: string,
  itemIds: string[],
  reason: string,
  callerRole?: UserRole
): Promise<{ success: boolean; count: number; error: string | null }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "bulk-delete inventory items",
  })
  if (!authCheck.allowed) {
    return { success: false, count: 0, error: authCheck.error ?? "Access denied" }
  }

  if (itemIds.length === 0) {
    return { success: false, count: 0, error: "Select at least one item to delete." }
  }

  if (!isRealOrgUuid(orgId)) {
    return { success: true, count: itemIds.length, error: null }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("bulk_soft_delete_items", {
      p_org_id: orgId,
      p_item_ids: itemIds,
      p_reason: reason.trim() || "Bulk deleted from Inventory",
    })
    if (error) return { success: false, count: 0, error: error.message }
    revalidatePath("/items")
    return { success: true, count: Number(data?.count ?? itemIds.length), error: null }
  } catch (err: unknown) {
    return { success: false, count: 0, error: getErrMsg(err, "Bulk delete failed") }
  }
}
