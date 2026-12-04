export type DateRangePreset =
  | "daily"
  | "weekly"
  | "monthly"
  | "quarterly"
  | "last_90_days"
  | "last_180_days"
  | "last_3_months"
  | "last_6_months"
  | "last_1_year"
  | "custom"

export interface DashboardChecklist {
  overdueInvoicesCount: number
  overdueInvoicesAmount: number
  lowStockItemsCount: number
  pendingChequesCount: number
  pendingChequesAmount: number
}

export interface DashboardSummary {
  toCollect: number
  receivableCount: number
  toPay: number
  payableCount: number
  cashBalance: number
  bankBalance: number
  totalCashBank: number
  /**
   * Rule 2 (AGENTS.md): computed from real purchase_price for admins only;
   * strictly null for non-admin roles (salesman, stock_manager, partner).
   */
  totalStockValue: number | null
  invoicesMadeTotal: number
  invoicesMadeMonth: number
  checklist: DashboardChecklist
}

export interface SalesChartPoint {
  date: string
  label: string
  sales: number
  purchases: number
  invoices: number
}

export interface LatestTransaction {
  id: string
  date: string
  txnNo: string
  partyName: string
  type:
    | "Sales Invoice"
    | "Quotation"
    | "Delivery Challan"
    | "Sales Return"
    | "Purchase Bill"
    | "Purchase Order"
    | "Purchase Return"
    | "Expense"
    | "POS Sale"
  amount: number
  status: "paid" | "partially_paid" | "overdue" | "sent" | "draft" | "cancelled"
}
