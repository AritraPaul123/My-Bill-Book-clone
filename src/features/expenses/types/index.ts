import type { PaymentMode } from "@/features/transactions/types"

export const EXPENSE_CATEGORIES = [
  "Rent",
  "Electricity",
  "Packaging",
  "Salaries",
  "Internet & Phone",
  "Logistics & Freight",
  "Office Supplies",
  "Maintenance",
  "Marketing",
  "Other",
] as const

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

export interface ExpenseEntry {
  id: string
  orgId: string
  expenseNo: string
  category: ExpenseCategory
  description: string
  vendorName?: string | null
  vendorGstin?: string | null
  baseAmount: number
  hasGstItc: boolean
  gstRate: number
  gstAmount: number
  totalAmount: number
  paymentMode: PaymentMode
  accountId?: string | null
  accountName?: string | null
  expenseDate: string
  receiptRef?: string | null
  notes?: string | null
  createdAt: string
}

export interface ExpenseSummaryStats {
  totalExpenses: number
  totalGstItcClaimable: number
  thisMonthExpenses: number
  entryCount: number
  byCategory: Record<string, number>
}
