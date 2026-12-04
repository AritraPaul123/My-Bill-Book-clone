import type { PaymentMode } from "@/features/transactions/types"

export interface POSCatalogItem {
  id: string
  itemCode: string
  barcode: string
  name: string
  category: string
  hsnSac: string
  unit: string
  salePrice: number
  taxRate: number
  currentStock: number
}

export interface POSCartItem {
  itemId: string
  itemCode: string
  name: string
  hsnSac: string
  unit: string
  quantity: number
  unitPrice: number
  discountPct: number
  taxRate: number
}

export interface POSCustomer {
  id: string
  name: string
  phone: string
  customerTier: "VIP" | "Regular" | "Investor" | "One-time"
  customDiscountPct: number
  loyaltyPoints: number
  gstin?: string
}

export interface PaymentSplit {
  mode: Exclude<PaymentMode, "Credit">
  accountId: string
  accountName: string
  amount: number
}

export interface HeldBill {
  id: string
  label: string
  customer: POSCustomer | null
  items: POSCartItem[]
  loyaltyRedeemed: number
  notes: string
  heldAt: string
}

export interface POSCheckoutPayload {
  orgId: string
  partyId?: string
  partyName?: string
  items: POSCartItem[]
  loyaltyPointsRedeemed: number
  paymentSplits: PaymentSplit[]
  notes?: string
  idempotencyKey?: string
}
