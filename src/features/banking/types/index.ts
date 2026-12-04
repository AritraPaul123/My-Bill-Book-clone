import type { PaymentMode } from "@/features/transactions/types"

export type BankAccountType = "cash" | "bank"
export type ChequeStatus = "pending" | "cleared" | "bounced"
export type ChequeDirection = "received" | "issued"

export type BankTxnType =
  | "pos_sale"
  | "sales_receipt"
  | "purchase_payment"
  | "expense"
  | "contra_in"
  | "contra_out"
  | "cheque_in"
  | "cheque_out"
  | "opening_balance"
  | "adjustment"

export interface BankAccount {
  id: string
  orgId: string
  accountName: string
  accountType: BankAccountType
  bankName?: string | null
  accountNumber?: string | null
  ifscCode?: string | null
  upiId?: string | null
  openingBalance: number
  currentBalance: number
  isDefault: boolean
  isActive: boolean
  createdAt: string
}

export interface BankTransaction {
  id: string
  orgId: string
  accountId: string
  accountName: string
  txnType: BankTxnType
  direction: "in" | "out"
  amount: number
  runningBalance: number
  paymentMode?: PaymentMode | null
  referenceNo?: string | null
  description?: string | null
  txnDate: string
  createdAt: string
}

export interface ChequeEntry {
  id: string
  orgId: string
  chequeNo: string
  direction: ChequeDirection
  partyName: string
  bankAccountId: string
  bankAccountName: string
  drawerBank?: string | null
  amount: number
  chequeDate: string
  clearingDate?: string | null
  status: ChequeStatus
  notes?: string | null
}

export interface BankingSummaryStats {
  cashInHand: number
  totalBankBalance: number
  totalLiquidity: number
  pendingChequesIn: number
  pendingChequesOut: number
}
