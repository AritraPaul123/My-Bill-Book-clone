import type { DateRangePreset } from "@/features/dashboard/types"

export type ReportDatePreset = DateRangePreset
export type HotSellingWindow = "7d" | "15d" | "1m" | "3m" | "6m" | "1y"
export type DeadStockWindow = "6m" | "1y" | "2y"
export type PaymentPeriodMode = "daily" | "weekly" | "15d" | "monthly"

// 1. Deep Category Profit & Stock Report
export interface CategoryProfitStockRow {
  itemId: string
  itemCode: string
  itemName: string
  category: string
  subcategory: string
  currentStock: number
  qtySold: number
  salesRevenue: number
  /** Strictly null for non-admin roles (Rule 2) */
  stockValue: number | null
  /** Strictly null for non-admin roles (Rule 2) */
  netProfit: number | null
  /** Strictly null for non-admin roles (Rule 2) */
  marginPct: number | null
}

// 2. Hot Selling & Dead Stock
export interface HotSellingRow {
  itemId: string
  itemCode: string
  itemName: string
  category: string
  qtySold: number
  revenue: number
  currentStock: number
}

export interface DeadStockRow {
  itemId: string
  itemCode: string
  itemName: string
  category: string
  currentStock: number
  lastSoldDate: string | null
  daysUnsold: number
  /** Strictly null for non-admin roles (Rule 2) */
  blockedValue: number | null
}

// 3. Top Customers & Tier Breakdown
export interface TopCustomerRow {
  partyId: string
  partyName: string
  tier: "VIP" | "Regular" | "Investor" | "One-time"
  invoiceCount: number
  totalSales: number
  /** Strictly null for non-admin roles (Rule 2) */
  totalProfit: number | null
  /** Strictly null for non-admin roles (Rule 2) */
  avgMarginPct: number | null
}

export interface TierPerformanceRow {
  tier: "VIP" | "Regular" | "Investor" | "One-time"
  customerCount: number
  totalSales: number
  /** Strictly null for non-admin roles (Rule 2) */
  totalProfit: number | null
  salesSharePct: number
}

// 4. Payment Mode Breakdown
export interface PaymentModeBreakdownRow {
  period: string
  cashIn: number
  onlineIn: number
  totalIn: number
  cashOut: number
  onlineOut: number
  totalOut: number
  netFlow: number
}

// 5. Statutory & Accounting Reports
export interface GSTR1Row {
  invoiceNo: string
  invoiceDate: string
  partyName: string
  gstin: string
  supplyType: "B2B" | "B2C"
  placeOfSupply: string
  taxableValue: number
  cgst: number
  sgst: number
  igst: number
  invoiceValue: number
}

export interface GSTR2BRow {
  billNo: string
  billDate: string
  supplierName: string
  supplierGstin: string
  taxableValue: number
  cgstItc: number
  sgstItc: number
  igstItc: number
  totalItc: number
  itcStatus: "Eligible" | "Ineligible"
}

export interface PnLLineItem {
  section: "Income" | "Direct Cost" | "Operating Expense"
  account: string
  /** Masked as null for non-admins when revealing exact COGS/Net Profit */
  amount: number | null
}

export interface DayBookRow {
  date: string
  voucherNo: string
  particulars: string
  voucherType: string
  paymentMode: string
  debit: number
  credit: number
}

export interface TrialBalanceRow {
  accountGroup: "Assets" | "Liabilities" | "Income" | "Expenses" | "Equity"
  ledgerName: string
  debit: number
  credit: number
}

export interface PartyStatementRow {
  date: string
  partyName: string
  txnNo: string
  txnType: string
  debit: number
  credit: number
  runningBalance: number
}
