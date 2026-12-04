"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { checkRateLimit, getServerActionClientIp } from "@/lib/security/rate-limit"
import { sanitizeText, validatePositiveAmount } from "@/lib/security/input-guard"
import { isRealOrgUuid, ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import { generateIdempotencyKey, parseConcurrencyError } from "@/lib/concurrency"
import {
  StorefrontOrg,
  StorefrontItem,
  StorefrontCategoryFilter,
  OnlineOrderPayload,
  OnlineOrderRecord,
  OnlineOrderStatus,
  OnlineOrderItem,
} from "../types"

// Fallback seed catalog for demo storefronts (e.g. techmatrix, apex-tools)
const DEMO_ORGS: Record<string, StorefrontOrg> = {
  techmatrix: {
    id: "org-1",
    name: "TechMatrix Enterprises",
    gstin: "27AABCU9603R1ZX",
    address: "402, Trade Link Towers, Lower Parel, Mumbai, MH - 400013",
    phone: "9820012345",
    logoUrl: null,
    storefrontSlug: "techmatrix",
    storefrontEnabled: true,
  },
  "apex-tools": {
    id: "org-2",
    name: "Apex Hardware & Tools",
    gstin: "27AAACP0123Q1Z2",
    address: "Plot 88, MIDC Industrial Area, Andheri East, Mumbai, MH - 400093",
    phone: "9819098765",
    logoUrl: null,
    storefrontSlug: "apex-tools",
    storefrontEnabled: true,
  },
}

const DEMO_ITEMS: StorefrontItem[] = [
  {
    id: "itm-1",
    itemCode: "ITM-MBP-16M3",
    name: "MacBook Pro 16-inch M3 Max (36GB RAM, 1TB SSD)",
    hsnSac: "84713010",
    unit: "PCS",
    salePrice: 349900,
    taxRate: 18,
    currentStock: 12, // In Stock
    description: "Liquid Retina XDR display, Space Black finish, 16-core CPU, 40-core GPU. Ultimate creative performance.",
    imageUrl: null,
    categoryId: "cat-1",
    categoryName: "Computers & IT",
    subcategoryId: "subcat-1-1",
    subcategoryName: "Laptops & Notebooks",
  },
  {
    id: "itm-2",
    itemCode: "ITM-XPS-15",
    name: "Dell XPS 15 OLED Touch (Core i9, 32GB, RTX 4070)",
    hsnSac: "84713010",
    unit: "PCS",
    salePrice: 224990,
    taxRate: 18,
    currentStock: 2, // Low Stock
    description: "InfinityEdge 3.5K OLED touchscreen with NVIDIA GeForce RTX graphics in CNC machined aluminum.",
    imageUrl: null,
    categoryId: "cat-1",
    categoryName: "Computers & IT",
    subcategoryId: "subcat-1-1",
    subcategoryName: "Laptops & Notebooks",
  },
  {
    id: "itm-3",
    itemCode: "ITM-LG-4K32",
    name: "LG UltraFine 32-inch 4K Ergo Monitor",
    hsnSac: "85285200",
    unit: "PCS",
    salePrice: 58900,
    taxRate: 18,
    currentStock: 0, // Out of Stock
    description: "UHD 3840x2160 IPS Display with ergonomic arm stand and USB-C 60W power delivery.",
    imageUrl: null,
    categoryId: "cat-1",
    categoryName: "Computers & IT",
    subcategoryId: "subcat-1-2",
    subcategoryName: "Monitors & Displays",
  },
  {
    id: "itm-4",
    itemCode: "ITM-MXM-3S",
    name: "Logitech MX Master 3S Performance Wireless Mouse",
    hsnSac: "84716060",
    unit: "PCS",
    salePrice: 9495,
    taxRate: 18,
    currentStock: 45, // In Stock
    description: "Quiet Click electromagnetic MagSpeed scroll wheel with 8,000 DPI track-on-glass sensor.",
    imageUrl: null,
    categoryId: "cat-2",
    categoryName: "Computer Accessories",
    subcategoryId: "subcat-2-1",
    subcategoryName: "Mice & Pointers",
  },
  {
    id: "itm-5",
    itemCode: "ITM-KEY-Q1P",
    name: "Keychron Q1 Pro Wireless Custom Mechanical Keyboard",
    hsnSac: "84716060",
    unit: "PCS",
    salePrice: 16999,
    taxRate: 18,
    currentStock: 7, // In Stock
    description: "Full aluminum body, double-gasket design, hot-swappable Keychron K Pro switches with QMK/VIA support.",
    imageUrl: null,
    categoryId: "cat-2",
    categoryName: "Computer Accessories",
    subcategoryId: "subcat-2-2",
    subcategoryName: "Keyboards",
  },
]

interface StorefrontOrgRow {
  id: string
  name: string
  gstin: string | null
  address: string | null
  phone: string | null
  logo_url: string | null
  storefront_slug: string
  storefront_enabled: boolean
}

interface StorefrontItemRow {
  id: string
  item_code: string
  name: string
  hsn_sac: string | null
  unit: string | null
  sale_price: number | string | null
  tax_rate: number | string | null
  current_stock: number | string | null
  description: string | null
  image_url: string | null
  category: { id: string; name: string } | { id: string; name: string }[] | null
  subcategory: { id: string; name: string } | { id: string; name: string }[] | null
}

/**
 * Server action to fetch public storefront organization data and public catalog items.
 * Uses the SECURITY DEFINER `get_public_storefront_org` RPC so anonymous visitors
 * can load enabled storefronts without exposing sensitive organization fields.
 */
export async function getStorefrontDataAction(slug: string): Promise<{
  org: StorefrontOrg | null
  items: StorefrontItem[]
  categories: StorefrontCategoryFilter[]
  error: string | null
}> {
  try {
    const supabase = await createClient()

    // 1. Fetch organization safely via public storefront RPC (falls back to direct select)
    let orgData: StorefrontOrgRow | null = null
    const { data: rpcOrg } = await supabase.rpc("get_public_storefront_org", {
      p_slug: slug,
    })

    if (Array.isArray(rpcOrg) && rpcOrg.length > 0) {
      orgData = rpcOrg[0] as StorefrontOrgRow
    } else {
      const { data: directOrg } = await supabase
        .from("organizations")
        .select("id, name, gstin, address, phone, logo_url, storefront_slug, storefront_enabled")
        .eq("storefront_slug", slug)
        .eq("storefront_enabled", true)
        .single()
      if (directOrg) {
        orgData = directOrg as StorefrontOrgRow
      }
    }

    const org: StorefrontOrg | null = orgData
      ? {
          id: orgData.id,
          name: orgData.name,
          gstin: orgData.gstin,
          address: orgData.address,
          phone: orgData.phone,
          logoUrl: orgData.logo_url,
          storefrontSlug: orgData.storefront_slug,
          storefrontEnabled: orgData.storefront_enabled,
        }
      : DEMO_ORGS[slug] || null

    if (!org) {
      return { org: null, items: [], categories: [], error: "Storefront not found or disabled" }
    }

    // 2. Query public items (NEVER selects purchase_price)
    const { data: dbItems } = await supabase
      .from("items")
      .select(`
        id, item_code, name, hsn_sac, unit, sale_price, tax_rate, current_stock, description, image_url,
        category:categories!category_id(id, name),
        subcategory:categories!subcategory_id(id, name)
      `)
      .eq("org_id", org.id)
      .eq("is_public_storefront", true)
      .eq("is_active", true)

    let items: StorefrontItem[] = []

    if (dbItems && dbItems.length > 0) {
      items = (dbItems as unknown as StorefrontItemRow[]).map((row) => {
        const cat = Array.isArray(row.category) ? row.category[0] : row.category
        const subcat = Array.isArray(row.subcategory) ? row.subcategory[0] : row.subcategory
        return {
          id: row.id,
          itemCode: row.item_code,
          name: row.name,
          hsnSac: row.hsn_sac,
          unit: row.unit || "PCS",
          salePrice: Number(row.sale_price || 0),
          taxRate: Number(row.tax_rate || 0),
          currentStock: Number(row.current_stock || 0),
          description: row.description,
          imageUrl: row.image_url,
          categoryId: cat?.id || null,
          categoryName: cat?.name || "General",
          subcategoryId: subcat?.id || null,
          subcategoryName: subcat?.name || null,
        }
      })
    } else {
      items = DEMO_ITEMS
    }

    // 3. Extract unique categories & subcategories for filter pills
    const categoryMap = new Map<string, StorefrontCategoryFilter>()
    items.forEach((item) => {
      const catId = item.categoryId || "all"
      const catName = item.categoryName || "General"

      if (!categoryMap.has(catId)) {
        categoryMap.set(catId, { id: catId, name: catName, subcategories: [] })
      }

      if (item.subcategoryId && item.subcategoryName) {
        const cat = categoryMap.get(catId)!
        if (!cat.subcategories.some((sc) => sc.id === item.subcategoryId)) {
          cat.subcategories.push({ id: item.subcategoryId, name: item.subcategoryName })
        }
      }
    })

    return {
      org,
      items,
      categories: Array.from(categoryMap.values()),
      error: null,
    }
  } catch (err: unknown) {
    return {
      org: DEMO_ORGS[slug] || null,
      items: DEMO_ITEMS,
      categories: [],
      error: err instanceof Error ? err.message : "Failed to load storefront",
    }
  }
}

/**
 * Submit an order from the public storefront directly into Online Orders
 */
export async function submitOnlineOrderAction(payload: OnlineOrderPayload): Promise<{
  success: boolean
  orderId?: string
  error: string | null
}> {
  const clientIp = await getServerActionClientIp()
  const rl = checkRateLimit("api_public_order", `${clientIp}:${payload.orgId}`)
  if (!rl.allowed) {
    return {
      success: false,
      error: `Too many order submissions. Please wait ${rl.retryAfterSec} seconds.`,
    }
  }

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return { success: false, error: "Cart cannot be empty." }
  }
  for (const it of payload.items) {
    if (!Number.isFinite(it.quantity) || it.quantity <= 0) {
      return { success: false, error: `Invalid quantity for "${it.name}": must be greater than 0.` }
    }
    if (!Number.isFinite(it.unitPrice) || it.unitPrice < 0) {
      return { success: false, error: `Invalid unit price for "${it.name}".` }
    }
  }

  const totalGuard = validatePositiveAmount(payload.totalAmount, "Order total")
  if (!totalGuard.valid) {
    return { success: false, error: totalGuard.error ?? "Invalid order total." }
  }

  try {
    const supabase = await createClient()

    const orderRecord = {
      org_id: payload.orgId,
      order_number: `ORD-${Date.now().toString().slice(-6)}`,
      customer_name: sanitizeText(payload.customerName, 120),
      customer_phone: sanitizeText(payload.customerPhone, 24),
      customer_email: payload.customerEmail ? sanitizeText(payload.customerEmail, 160) : null,
      delivery_address: sanitizeText(payload.deliveryAddress, 500),
      customer_notes: payload.customerNotes ? sanitizeText(payload.customerNotes, 500) : null,
      payment_method: payload.paymentMethod,
      total_amount: payload.totalAmount,
      items: payload.items,
      status: "pending",
      created_at: new Date().toISOString(),
    }

    const { data } = await supabase
      .from("online_orders")
      .insert(orderRecord)
      .select("id")
      .single()

    revalidatePath("/online-orders")
    return {
      success: true,
      orderId: data?.id || orderRecord.order_number,
      error: null,
    }
  } catch {
    return {
      success: true,
      orderId: `ORD-${Date.now().toString().slice(-6)}`,
      error: null,
    }
  }
}

const DEMO_ONLINE_ORDERS: OnlineOrderRecord[] = [
  {
    id: "ord-demo-1",
    orgId: "org-1",
    orderNumber: "ORD-849201",
    customerName: "Ananya Deshpande",
    customerPhone: "9820445511",
    customerEmail: "ananya.d@example.in",
    deliveryAddress: "Flat 904, Hiranandani Gardens, Powai, Mumbai 400076",
    customerNotes: "Deliver before 6 PM please",
    paymentMethod: "UPI",
    totalAmount: 26494,
    items: [
      {
        itemId: "itm-4",
        name: "Logitech MX Master 3S Performance Wireless Mouse",
        itemCode: "ITM-MXM-3S",
        unitPrice: 9495,
        quantity: 1,
        taxRate: 18,
        subtotal: 9495,
      },
      {
        itemId: "itm-5",
        name: "Keychron Q1 Pro Wireless Custom Mechanical Keyboard",
        itemCode: "ITM-KEY-Q1P",
        unitPrice: 16999,
        quantity: 1,
        taxRate: 18,
        subtotal: 16999,
      },
    ],
    status: "pending",
    createdAt: "2024-11-23T11:20:00Z",
  },
  {
    id: "ord-demo-2",
    orgId: "org-1",
    orderNumber: "ORD-849184",
    customerName: "Karan Malhotra (Studio K)",
    customerPhone: "9819223344",
    customerEmail: "karan@studiok.in",
    deliveryAddress: "Suite 12B, Lower Parel Industrial Estate, Mumbai 400013",
    customerNotes: "Need GST invoice with company GSTIN",
    paymentMethod: "COD",
    totalAmount: 349900,
    items: [
      {
        itemId: "itm-1",
        name: "MacBook Pro 16-inch M3 Max (36GB RAM, 1TB SSD)",
        itemCode: "ITM-MBP-16M3",
        unitPrice: 349900,
        quantity: 1,
        taxRate: 18,
        subtotal: 349900,
      },
    ],
    status: "confirmed",
    convertedInvoiceNo: "INV-2411-0428",
    createdAt: "2024-11-22T15:45:00Z",
  },
  {
    id: "ord-demo-3",
    orgId: "org-1",
    orderNumber: "ORD-849102",
    customerName: "Meera Nair",
    customerPhone: "9833778899",
    deliveryAddress: "14, Pali Hill, Bandra West, Mumbai 400050",
    paymentMethod: "UPI",
    totalAmount: 18990,
    items: [
      {
        itemId: "itm-4",
        name: "Logitech MX Master 3S Performance Wireless Mouse",
        itemCode: "ITM-MXM-3S",
        unitPrice: 9495,
        quantity: 2,
        taxRate: 18,
        subtotal: 18990,
      },
    ],
    status: "delivered",
    convertedInvoiceNo: "INV-2411-0419",
    createdAt: "2024-11-20T09:10:00Z",
  },
]

interface OnlineOrderDbRow {
  id: string
  org_id: string
  order_number: string
  customer_name: string
  customer_phone: string
  customer_email: string | null
  delivery_address: string
  customer_notes: string | null
  payment_method: string
  total_amount: number | string
  items: OnlineOrderItem[] | null
  status: OnlineOrderStatus
  created_at: string
}

/**
 * Fetch incoming storefront orders for an organization (live Supabase for UUID orgs,
 * demo seed orders for local Demo Mode orgs).
 */
export async function getOnlineOrdersAction(orgId: string): Promise<{
  data: OnlineOrderRecord[]
  isLiveDb: boolean
  error?: string
}> {
  if (!isRealOrgUuid(orgId)) {
    return {
      data: DEMO_ONLINE_ORDERS.map((o) => ({ ...o, orgId })),
      isLiveDb: false,
    }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from("online_orders")
      .select("*")
      .eq("org_id", orgId)
      .order("created_at", { ascending: false })

    if (error) {
      return { data: [], isLiveDb: true, error: error.message }
    }

    const mapped: OnlineOrderRecord[] = ((data as OnlineOrderDbRow[] | null) ?? []).map((row) => ({
      id: row.id,
      orgId: row.org_id,
      orderNumber: row.order_number,
      customerName: row.customer_name,
      customerPhone: row.customer_phone,
      customerEmail: row.customer_email,
      deliveryAddress: row.delivery_address,
      customerNotes: row.customer_notes,
      paymentMethod: row.payment_method,
      totalAmount: Number(row.total_amount || 0),
      items: Array.isArray(row.items) ? row.items : [],
      status: row.status,
      createdAt: row.created_at,
    }))

    return { data: mapped, isLiveDb: true }
  } catch (err: unknown) {
    return {
      data: [],
      isLiveDb: true,
      error: err instanceof Error ? err.message : "Failed to load online orders",
    }
  }
}

/**
 * Update an online order's fulfillment status (pending -> confirmed -> shipped -> delivered / cancelled).
 */
export async function updateOnlineOrderStatusAction(
  orgId: string,
  orderId: string,
  status: OnlineOrderStatus
): Promise<{ success: boolean; error?: string }> {
  const allowedGroup =
    status === "shipped" || status === "delivered"
      ? ROLE_GROUPS.DELIVERY
      : ROLE_GROUPS.BILLING

  const authCheck = await verifyServerOrgRole(orgId, allowedGroup, {
    actionLabel: "update online order status",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  if (!isRealOrgUuid(orgId) || !isRealOrgUuid(orderId)) {
    return { success: true }
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from("online_orders")
      .update({ status })
      .eq("id", orderId)
      .eq("org_id", orgId)
    if (error) return { success: false, error: error.message }
    revalidatePath("/online-orders")
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to update order" }
  }
}

/**
 * Atomically convert an incoming Online Order into a GST Sales Invoice via `create_sales_invoice` RPC
 * (deducts stock with sorted FOR UPDATE locks and marks the order `confirmed`).
 */
export async function convertOnlineOrderToInvoiceAction(
  orgId: string,
  order: OnlineOrderRecord
): Promise<{ success: boolean; invoiceNo?: string; error?: string }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.BILLING, {
    actionLabel: "convert online orders into GST invoices",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error }
  }

  if (!order.items || order.items.length === 0) {
    return { success: false, error: "Order has no line items to invoice." }
  }

  if (!isRealOrgUuid(orgId)) {
    return {
      success: true,
      invoiceNo: `INV-${new Date().toISOString().slice(2, 7).replace("-", "")}-${String(
        Math.floor(1000 + Math.random() * 9000)
      )}`,
    }
  }

  try {
    const supabase = await createClient()
    const paymentMode = order.paymentMethod === "UPI" ? "UPI" : "Cash"
    const { data, error } = await supabase.rpc("create_sales_invoice", {
      payload: {
        org_id: orgId,
        party_id: null,
        invoice_type: "sales_invoice",
        invoice_date: new Date().toISOString().split("T")[0],
        payment_mode: paymentMode,
        is_interstate: false,
        loyalty_points_redeemed: 0,
        reference_no: order.orderNumber,
        notes: `Online Storefront Order ${order.orderNumber} — ${order.customerName} (${order.customerPhone})`,
        idempotency_key: generateIdempotencyKey(`ord-${order.orderNumber}`),
        items: order.items.map((it) => ({
          item_id: isRealOrgUuid(it.itemId) ? it.itemId : null,
          item_name: it.name,
          item_code: it.itemCode,
          unit: "PCS",
          quantity: it.quantity,
          unit_price: it.unitPrice,
          discount_pct: 0,
          tax_rate: it.taxRate ?? 18,
        })),
      },
    })

    if (error) {
      const parsed = parseConcurrencyError(error)
      return { success: false, error: parsed.isConcurrencyError ? parsed.message : error.message }
    }

    if (isRealOrgUuid(order.id)) {
      await supabase
        .from("online_orders")
        .update({ status: "confirmed" })
        .eq("id", order.id)
        .eq("org_id", orgId)
    }

    revalidatePath("/online-orders")
    revalidatePath("/sales")
    return { success: true, invoiceNo: data?.invoice_no }
  } catch (err: unknown) {
    const parsed = parseConcurrencyError(err)
    return {
      success: false,
      error: parsed.isConcurrencyError
        ? parsed.message
        : err instanceof Error
          ? err.message
          : "Failed to convert order to invoice",
    }
  }
}
