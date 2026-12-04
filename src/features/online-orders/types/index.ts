export interface StorefrontItem {
  id: string
  itemCode: string
  name: string
  hsnSac?: string | null
  unit: string
  salePrice: number
  taxRate: number
  currentStock: number
  description?: string | null
  imageUrl?: string | null
  categoryId?: string | null
  categoryName?: string | null
  subcategoryId?: string | null
  subcategoryName?: string | null
}

export interface StorefrontOrg {
  id: string
  name: string
  gstin?: string | null
  address?: string | null
  phone?: string | null
  logoUrl?: string | null
  storefrontSlug: string
  storefrontEnabled: boolean
}

export interface StorefrontCategoryFilter {
  id: string
  name: string
  subcategories: { id: string; name: string }[]
}

export interface OnlineOrderItem {
  itemId: string
  name: string
  itemCode: string
  unitPrice: number
  quantity: number
  taxRate: number
  subtotal: number
}

export type OnlineOrderStatus =
  | "pending"
  | "confirmed"
  | "shipped"
  | "delivered"
  | "cancelled"

export interface OnlineOrderPayload {
  orgId: string
  customerName: string
  customerPhone: string
  customerEmail?: string
  deliveryAddress: string
  customerNotes?: string
  paymentMethod: "COD" | "UPI" | "WhatsApp Inquiry"
  items: OnlineOrderItem[]
  totalAmount: number
}

export interface OnlineOrderRecord {
  id: string
  orgId: string
  orderNumber: string
  customerName: string
  customerPhone: string
  customerEmail?: string | null
  deliveryAddress: string
  customerNotes?: string | null
  paymentMethod: string
  totalAmount: number
  items: OnlineOrderItem[]
  status: OnlineOrderStatus
  convertedInvoiceNo?: string | null
  createdAt: string
}
