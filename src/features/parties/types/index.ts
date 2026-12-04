import { z } from "zod"

export const PartyTypeSchema = z.enum(["customer", "supplier", "both"])
export type PartyType = z.infer<typeof PartyTypeSchema>

export const CustomerTierSchema = z.enum(["VIP", "Regular", "Investor", "One-time"])
export type CustomerTier = z.infer<typeof CustomerTierSchema>

export interface CustomPriceOverride {
  itemId: string
  itemName: string
  itemCode: string
  customPrice: number
}

export interface LoyaltyTransaction {
  id: string
  partyId: string
  type: "earned" | "redeemed" | "manual_adjustment"
  points: number // positive for earned / added, negative for redeemed / subtracted
  referenceInvoiceId?: string | null
  note?: string | null
  createdAt: string
}

export interface LedgerEntry {
  id: string
  partyId: string
  date: string
  txnType: "Sales Invoice" | "Purchase Bill" | "Payment In" | "Payment Out" | "Credit Note" | "Opening Balance"
  txnNo: string
  debit: number // party owes org
  credit: number // org owes party or payment received
  runningBalance: number
  paymentMode?: "Cash" | "Online" | "Cheque" | "UPI"
  notes?: string
}

export interface PartyPhoneEntry {
  label: string
  number: string
}

export interface Party {
  id: string
  orgId: string
  type: PartyType
  name: string
  phone?: string | null
  additionalPhones?: PartyPhoneEntry[]
  email?: string | null
  gstin?: string | null
  billingAddress?: string | null
  shippingAddress?: string | null
  creditLimit?: number | null
  customerTier?: CustomerTier | null
  customDiscountPct: number // default discount % applied at invoice creation
  customPriceOverrides?: CustomPriceOverride[]
  openingBalance: number // positive = receivable, negative = payable
  currentBalance: number
  loyaltyPoints: number
  createdAt: string
  updatedAt: string
}

export interface PartySummaryStats {
  totalReceivable: number // To Collect
  totalPayable: number // To Pay
  totalCustomers: number
  totalSuppliers: number
  totalLoyaltyOutstanding: number
}
