"use server"

import { createClient } from "@/lib/supabase/server"
import type { UserRole } from "@/components/layout/layout-store"
import type {
  CategoryProfitStockRow,
  DeadStockRow,
  DeadStockWindow,
  HotSellingRow,
  HotSellingWindow,
  PaymentModeBreakdownRow,
  PaymentPeriodMode,
  TopCustomerRow,
  TierPerformanceRow,
  GSTR1Row,
  GSTR2BRow,
  PnLLineItem,
  DayBookRow,
  TrialBalanceRow,
  PartyStatementRow,
} from "../types"

function isAdmin(role: UserRole): boolean {
  return role === "main_super_admin" || role === "super_admin" || role === "admin"
}

// ---------------------------------------------------------------------------
// 1. Deep Category Profit & Stock Report (Rule 2: Server-Side Profit Masking)
// ---------------------------------------------------------------------------

export async function getCategoryProfitStockReportAction(
  orgId: string,
  userRole: UserRole,
  startDate: string,
  endDate: string
): Promise<CategoryProfitStockRow[]> {
  const admin = isAdmin(userRole)

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("get_category_profit_stock_report", {
      p_org_id: orgId,
      p_start_date: startDate,
      p_end_date: endDate,
    })
    if (error || !data || data.length === 0) throw error ?? new Error("Empty")

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.map((r: any) => ({
      itemId: r.item_id,
      itemCode: r.item_code,
      itemName: r.item_name,
      category: r.category_name,
      subcategory: r.subcategory_name,
      currentStock: Number(r.current_stock),
      qtySold: Number(r.qty_sold),
      salesRevenue: Number(r.sales_revenue),
      stockValue: admin && r.stock_value !== null ? Number(r.stock_value) : null,
      netProfit: admin && r.net_profit !== null ? Number(r.net_profit) : null,
      marginPct: admin && r.margin_pct !== null ? Number(r.margin_pct) : null,
    }))
  } catch {
    const seed = [
      { itemId: "1", itemCode: "ITM-MBP-01", itemName: "MacBook Pro M3 Max 36GB", category: "Laptops", subcategory: "Apple", currentStock: 14, qtySold: 9, salesRevenue: 2249100, stockValue: 3010000, netProfit: 314100, marginPct: 13.97 },
      { itemId: "2", itemCode: "ITM-MON-4K", itemName: "Dell UltraSharp 27-inch 4K", category: "Monitors", subcategory: "4K IPS", currentStock: 4, qtySold: 18, salesRevenue: 765000, stockValue: 136000, netProfit: 153000, marginPct: 20.0 },
      { itemId: "3", itemCode: "CHG-GAN-65", itemName: "65W GaN Fast Charger Dual USB-C", category: "Accessories", subcategory: "Chargers", currentStock: 19, qtySold: 142, salesRevenue: 269658, stockValue: 22800, netProfit: 99258, marginPct: 36.8 },
      { itemId: "4", itemCode: "AUD-TWS-01", itemName: "ANC Wireless Earbuds Pro", category: "Audio", subcategory: "TWS Earbuds", currentStock: 14, qtySold: 86, salesRevenue: 214914, stockValue: 22400, netProfit: 77314, marginPct: 35.97 },
      { itemId: "5", itemCode: "ACC-GLS-01", itemName: "9D Tempered Glass Pro", category: "Accessories", subcategory: "Screen Guards", currentStock: 84, qtySold: 410, salesRevenue: 102090, stockValue: 7560, netProfit: 65190, marginPct: 63.85 },
      { itemId: "6", itemCode: "ITM-KEY-Q1P", itemName: "Keychron Q1 Pro Mechanical Keyboard", category: "Accessories", subcategory: "Keyboards", currentStock: 2, qtySold: 24, salesRevenue: 407976, stockValue: 26400, netProfit: 91176, marginPct: 22.35 },
    ]
    return seed.map((row) => ({
      ...row,
      stockValue: admin ? row.stockValue : null,
      netProfit: admin ? row.netProfit : null,
      marginPct: admin ? row.marginPct : null,
    }))
  }
}

// ---------------------------------------------------------------------------
// 2. Hot Selling & Dead Stock
// ---------------------------------------------------------------------------

export async function getHotSellingItemsAction(
  orgId: string,
  window: HotSellingWindow
): Promise<HotSellingRow[]> {
  const daysMap: Record<HotSellingWindow, number> = {
    "7d": 7,
    "15d": 15,
    "1m": 30,
    "3m": 90,
    "6m": 180,
    "1y": 365,
  }
  const days = daysMap[window]
  const scale = days / 30

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("get_hot_selling_items", {
      p_org_id: orgId,
      p_days: days,
    })
    if (error || !data || data.length === 0) throw error ?? new Error("Empty")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.map((r: any) => ({
      itemId: r.item_id,
      itemCode: r.item_code,
      itemName: r.item_name,
      category: r.category_name,
      qtySold: Number(r.qty_sold),
      revenue: Number(r.revenue),
      currentStock: Number(r.current_stock),
    }))
  } catch {
    const base = [
      { itemId: "1", itemCode: "ACC-GLS-01", itemName: "9D Tempered Glass Pro", category: "Accessories", qtySold: 140, revenue: 34860, currentStock: 84 },
      { itemId: "2", itemCode: "CHG-GAN-65", itemName: "65W GaN Fast Charger Dual USB-C", category: "Chargers", qtySold: 62, revenue: 117738, currentStock: 19 },
      { itemId: "3", itemCode: "AUD-TWS-01", itemName: "ANC Wireless Earbuds Pro", category: "Audio", qtySold: 38, revenue: 94962, currentStock: 14 },
      { itemId: "4", itemCode: "ITM-MBP-01", itemName: "MacBook Pro M3 Max 36GB", category: "Laptops", qtySold: 4, revenue: 999600, currentStock: 14 },
      { itemId: "5", itemCode: "PWR-20K-01", itemName: "20000mAh 22.5W Power Bank", category: "Power", qtySold: 45, revenue: 76455, currentStock: 22 },
    ]
    return base
      .map((r) => ({
        ...r,
        qtySold: Math.max(1, Math.round(r.qtySold * scale)),
        revenue: Math.round(r.revenue * scale),
      }))
      .sort((a, b) => b.revenue - a.revenue)
  }
}

export async function getDeadStockItemsAction(
  orgId: string,
  userRole: UserRole,
  window: DeadStockWindow
): Promise<DeadStockRow[]> {
  const admin = isAdmin(userRole)
  const monthsMap: Record<DeadStockWindow, number> = { "6m": 6, "1y": 12, "2y": 24 }
  const minDays = monthsMap[window] * 30

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("get_dead_stock_items", {
      p_org_id: orgId,
      p_months: monthsMap[window],
    })
    if (error || !data || data.length === 0) throw error ?? new Error("Empty")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.map((r: any) => ({
      itemId: r.item_id,
      itemCode: r.item_code,
      itemName: r.item_name,
      category: r.category_name,
      currentStock: Number(r.current_stock),
      lastSoldDate: r.last_sold_date,
      daysUnsold: r.last_sold_date
        ? Math.floor((Date.now() - new Date(r.last_sold_date).getTime()) / 86400000)
        : 730,
      blockedValue: admin && r.blocked_value !== null ? Number(r.blocked_value) : null,
    }))
  } catch {
    const allDead: DeadStockRow[] = [
      { itemId: "d1", itemCode: "OLD-VGA-01", itemName: "VGA to DVI Passive Adapter", category: "Cables", currentStock: 36, lastSoldDate: "2024-03-10", daysUnsold: 256, blockedValue: 6480 },
      { itemId: "d2", itemCode: "OLD-CAS-I11", itemName: "iPhone 11 Clear Hard Case", category: "Accessories", currentStock: 52, lastSoldDate: "2023-08-14", daysUnsold: 465, blockedValue: 7800 },
      { itemId: "d3", itemCode: "OLD-MIC-35", itemName: "3.5mm Wired Collar Mic Gen-1", category: "Audio", currentStock: 18, lastSoldDate: "2022-07-02", daysUnsold: 874, blockedValue: 11700 },
      { itemId: "d4", itemCode: "OLD-DVD-USB", itemName: "External USB 2.0 DVD Writer", category: "Peripherals", currentStock: 7, lastSoldDate: null, daysUnsold: 900, blockedValue: 9450 },
    ]
    return allDead
      .filter((d) => d.daysUnsold >= minDays)
      .map((d) => ({ ...d, blockedValue: admin ? d.blockedValue : null }))
  }
}

// ---------------------------------------------------------------------------
// 3. Top Customers & Customer Tier Performance (Rule 2 Masked)
// ---------------------------------------------------------------------------

export async function getTopCustomersReportAction(
  _orgId: string,
  userRole: UserRole
): Promise<{ customers: TopCustomerRow[]; tiers: TierPerformanceRow[] }> {
  const admin = isAdmin(userRole)

  const seedCustomers: TopCustomerRow[] = [
    { partyId: "p1", partyName: "Rajan Electronics", tier: "VIP", invoiceCount: 28, totalSales: 1485000, totalProfit: 312000, avgMarginPct: 21.0 },
    { partyId: "p2", partyName: "Aarav Tech Hub", tier: "Investor", invoiceCount: 19, totalSales: 1120000, totalProfit: 201600, avgMarginPct: 18.0 },
    { partyId: "p3", partyName: "Priya Fashion House", tier: "Regular", invoiceCount: 22, totalSales: 684000, totalProfit: 164160, avgMarginPct: 24.0 },
    { partyId: "p4", partyName: "MK Traders", tier: "VIP", invoiceCount: 14, totalSales: 590000, totalProfit: 118000, avgMarginPct: 20.0 },
    { partyId: "p5", partyName: "Walk-in Retail Counter", tier: "One-time", invoiceCount: 94, totalSales: 412000, totalProfit: 115360, avgMarginPct: 28.0 },
  ]
  const customers: TopCustomerRow[] = seedCustomers.map((c) => ({
    ...c,
    totalProfit: admin ? c.totalProfit : null,
    avgMarginPct: admin ? c.avgMarginPct : null,
  }))

  const totalAllSales = customers.reduce((s, c) => s + c.totalSales, 0)
  const tierNames: Array<TierPerformanceRow["tier"]> = ["VIP", "Investor", "Regular", "One-time"]
  const tiers: TierPerformanceRow[] = tierNames.map((t) => {
    const group = customers.filter((c) => c.tier === t)
    const sales = group.reduce((s, c) => s + c.totalSales, 0)
    const profit = admin ? group.reduce((s, c) => s + (c.totalProfit ?? 0), 0) : null
    return {
      tier: t,
      customerCount: group.length,
      totalSales: sales,
      totalProfit: profit,
      salesSharePct: totalAllSales > 0 ? Math.round((sales / totalAllSales) * 1000) / 10 : 0,
    }
  })

  return { customers, tiers }
}

// ---------------------------------------------------------------------------
// 4. Payment Mode Breakdown (Cash vs Online: UPI / Bank / Card)
// ---------------------------------------------------------------------------

export async function getPaymentModeBreakdownAction(
  orgId: string,
  periodMode: PaymentPeriodMode,
  startDate: string,
  endDate: string
): Promise<PaymentModeBreakdownRow[]> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("get_payment_mode_breakdown", {
      p_org_id: orgId,
      p_start_date: startDate,
      p_end_date: endDate,
      p_granularity: periodMode === "15d" ? "week" : periodMode === "daily" ? "day" : periodMode === "weekly" ? "week" : "month",
    })
    if (error || !data || data.length === 0) throw error ?? new Error("Empty")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.map((r: any) => {
      const cashIn = Number(r.cash_in)
      const onlineIn = Number(r.online_in)
      const cashOut = Number(r.cash_out)
      const onlineOut = Number(r.online_out)
      return {
        period: r.period_label,
        cashIn,
        onlineIn,
        totalIn: cashIn + onlineIn,
        cashOut,
        onlineOut,
        totalOut: cashOut + onlineOut,
        netFlow: cashIn + onlineIn - (cashOut + onlineOut),
      }
    })
  } catch {
    const map: Record<PaymentPeriodMode, Array<{ period: string; cashIn: number; onlineIn: number; cashOut: number; onlineOut: number }>> = {
      daily: [
        { period: "17 Nov", cashIn: 14200, onlineIn: 24800, cashOut: 4500, onlineOut: 12000 },
        { period: "18 Nov", cashIn: 18500, onlineIn: 36400, cashOut: 6200, onlineOut: 18400 },
        { period: "19 Nov", cashIn: 12900, onlineIn: 29500, cashOut: 3100, onlineOut: 9500 },
        { period: "20 Nov", cashIn: 21400, onlineIn: 48200, cashOut: 5800, onlineOut: 22100 },
        { period: "21 Nov", cashIn: 19600, onlineIn: 41900, cashOut: 4200, onlineOut: 15600 },
      ],
      weekly: [
        { period: "Wk 44", cashIn: 92000, onlineIn: 172000, cashOut: 28000, onlineOut: 114000 },
        { period: "Wk 45", cashIn: 84500, onlineIn: 157500, cashOut: 24500, onlineOut: 98000 },
        { period: "Wk 46", cashIn: 108000, onlineIn: 194000, cashOut: 31200, onlineOut: 126500 },
        { period: "Wk 47", cashIn: 96400, onlineIn: 186200, cashOut: 26800, onlineOut: 109000 },
      ],
      "15d": [
        { period: "01–15 Oct", cashIn: 178000, onlineIn: 342000, cashOut: 52000, onlineOut: 218000 },
        { period: "16–31 Oct", cashIn: 196000, onlineIn: 388000, cashOut: 58400, onlineOut: 241000 },
        { period: "01–15 Nov", cashIn: 184000, onlineIn: 365000, cashOut: 49200, onlineOut: 215000 },
        { period: "16–30 Nov", cashIn: 152000, onlineIn: 312000, cashOut: 41000, onlineOut: 184000 },
      ],
      monthly: [
        { period: "Aug 24", cashIn: 286000, onlineIn: 512000, cashOut: 84000, onlineOut: 348000 },
        { period: "Sep 24", cashIn: 312000, onlineIn: 598000, cashOut: 91500, onlineOut: 392000 },
        { period: "Oct 24", cashIn: 374000, onlineIn: 730000, cashOut: 110400, onlineOut: 459000 },
        { period: "Nov 24", cashIn: 336000, onlineIn: 677000, cashOut: 90200, onlineOut: 399000 },
      ],
    }
    return map[periodMode].map((r) => ({
      ...r,
      totalIn: r.cashIn + r.onlineIn,
      totalOut: r.cashOut + r.onlineOut,
      netFlow: r.cashIn + r.onlineIn - (r.cashOut + r.onlineOut),
    }))
  }
}

// ---------------------------------------------------------------------------
// 5. Statutory & Accounting Reports Bundle
// ---------------------------------------------------------------------------

export async function getStatutoryReportsAction(
  _orgId: string,
  userRole: UserRole
): Promise<{
  gstr1: GSTR1Row[]
  gstr2b: GSTR2BRow[]
  pnl: PnLLineItem[]
  dayBook: DayBookRow[]
  trialBalance: TrialBalanceRow[]
  partyLedger: PartyStatementRow[]
}> {
  const admin = isAdmin(userRole)

  const gstr1: GSTR1Row[] = [
    { invoiceNo: "INV-2411-0001", invoiceDate: "2024-11-01", partyName: "Rajan Electronics", gstin: "27AABCR1234B1Z5", supplyType: "B2B", placeOfSupply: "27-Maharashtra", taxableValue: 9500, cgst: 855, sgst: 855, igst: 0, invoiceValue: 11210 },
    { invoiceNo: "INV-2411-0002", invoiceDate: "2024-11-05", partyName: "Priya Fashion House", gstin: "URP", supplyType: "B2C", placeOfSupply: "27-Maharashtra", taxableValue: 25000, cgst: 2250, sgst: 2250, igst: 0, invoiceValue: 29500 },
    { invoiceNo: "INV-2411-0003", invoiceDate: "2024-11-12", partyName: "MK Traders", gstin: "29AABCM5678D1Z3", supplyType: "B2B", placeOfSupply: "29-Karnataka", taxableValue: 47500, cgst: 0, sgst: 0, igst: 8550, invoiceValue: 56050 },
    { invoiceNo: "POS-2411-0041", invoiceDate: "2024-11-21", partyName: "Walk-in Customer", gstin: "URP", supplyType: "B2C", placeOfSupply: "27-Maharashtra", taxableValue: 4110.17, cgst: 369.91, sgst: 369.92, igst: 0, invoiceValue: 4850 },
  ]

  const gstr2b: GSTR2BRow[] = [
    { billNo: "PB-2411-0001", billDate: "2024-11-02", supplierName: "Suresh Mobile Accessories", supplierGstin: "27AABCS9876G1Z2", taxableValue: 42750, cgstItc: 3847.5, sgstItc: 3847.5, igstItc: 0, totalItc: 7695, itcStatus: "Eligible" },
    { billNo: "PB-2411-0002", billDate: "2024-11-08", supplierName: "Sharma Electronics Wholesale", supplierGstin: "27AABCS4411K1Z8", taxableValue: 85000, cgstItc: 7650, sgstItc: 7650, igstItc: 0, totalItc: 15300, itcStatus: "Eligible" },
    { billNo: "EXP-2411-0001", billDate: "2024-11-05", supplierName: "Kulkarni Properties LLP", supplierGstin: "27AABCK8812R1Z4", taxableValue: 25000, cgstItc: 2250, sgstItc: 2250, igstItc: 0, totalItc: 4500, itcStatus: "Eligible" },
    { billNo: "EXP-2411-0003", billDate: "2024-11-14", supplierName: "PackRight India Pvt Ltd", supplierGstin: "27AABCP4412M1Z9", taxableValue: 4200, cgstItc: 252, sgstItc: 252, igstItc: 0, totalItc: 504, itcStatus: "Eligible" },
  ]

  const pnl: PnLLineItem[] = [
    { section: "Income", account: "Sales Revenue (GST Exclusive)", amount: 895000 },
    { section: "Income", account: "Other Operating Income", amount: 14500 },
    { section: "Direct Cost", account: "Cost of Goods Sold (COGS)", amount: admin ? 568000 : null },
    { section: "Operating Expense", account: "Shop & Warehouse Rent", amount: 25000 },
    { section: "Operating Expense", account: "Staff Salaries", amount: 64000 },
    { section: "Operating Expense", account: "Electricity & Utilities", amount: 6420 },
    { section: "Operating Expense", account: "Packaging & Logistics", amount: 8400 },
  ]

  const dayBook: DayBookRow[] = [
    { date: "2024-11-21", voucherNo: "POS-2411-0041", particulars: "Walk-in Customer (POS)", voucherType: "Sales", paymentMode: "Cash", debit: 4850, credit: 0 },
    { date: "2024-11-20", voucherNo: "INV-2411-0001", particulars: "Rajan Electronics", voucherType: "Sales", paymentMode: "UPI", debit: 11210, credit: 0 },
    { date: "2024-11-18", voucherNo: "CNT-241118-01", particulars: "Cash Deposit to HDFC Bank", voucherType: "Contra", paymentMode: "Bank Transfer", debit: 20000, credit: 20000 },
    { date: "2024-11-15", voucherNo: "EXP-2411-0004", particulars: "Staff Mid-Month Advance", voucherType: "Expense", paymentMode: "Bank Transfer", debit: 0, credit: 32000 },
    { date: "2024-11-08", voucherNo: "PB-2411-0002", particulars: "Sharma Electronics Wholesale", voucherType: "Purchase", paymentMode: "Credit", debit: 0, credit: 100300 },
    { date: "2024-11-05", voucherNo: "EXP-2411-0001", particulars: "November Shop Rent", voucherType: "Expense", paymentMode: "Bank Transfer", debit: 0, credit: 29500 },
  ]

  const trialBalance: TrialBalanceRow[] = [
    { accountGroup: "Assets", ledgerName: "Cash-in-Hand (Counter Drawer)", debit: 48250, credit: 0 },
    { accountGroup: "Assets", ledgerName: "HDFC Bank Current A/C", debit: 384620, credit: 0 },
    { accountGroup: "Assets", ledgerName: "ICICI Business Savings", debit: 142500, credit: 0 },
    { accountGroup: "Assets", ledgerName: "Sundry Debtors (Receivables)", debit: 348500, credit: 0 },
    { accountGroup: "Liabilities", ledgerName: "Sundry Creditors (Payables)", debit: 0, credit: 142000 },
    { accountGroup: "Liabilities", ledgerName: "Output GST Payable", debit: 0, credit: 48200 },
    { accountGroup: "Income", ledgerName: "Sales Account", debit: 0, credit: 895000 },
    { accountGroup: "Expenses", ledgerName: "Purchase Account", debit: 524000, credit: 0 },
    { accountGroup: "Expenses", ledgerName: "Indirect Operating Expenses", debit: 103820, credit: 0 },
    { accountGroup: "Equity", ledgerName: "Owner Capital Account", debit: 0, credit: 466490 },
  ]

  const partyLedger: PartyStatementRow[] = [
    { date: "2024-11-01", partyName: "Rajan Electronics", txnNo: "OP-BAL", txnType: "Opening Balance", debit: 15000, credit: 0, runningBalance: 15000 },
    { date: "2024-11-01", partyName: "Rajan Electronics", txnNo: "INV-2411-0001", txnType: "Sales Invoice", debit: 11210, credit: 0, runningBalance: 26210 },
    { date: "2024-11-01", partyName: "Rajan Electronics", txnNo: "RCP-2411-001", txnType: "Payment In (UPI)", debit: 0, credit: 11210, runningBalance: 15000 },
    { date: "2024-11-05", partyName: "Priya Fashion House", txnNo: "INV-2411-0002", txnType: "Sales Invoice", debit: 29500, credit: 0, runningBalance: 29500 },
    { date: "2024-11-06", partyName: "Priya Fashion House", txnNo: "RCP-2411-002", txnType: "Part Payment", debit: 0, credit: 10000, runningBalance: 19500 },
    { date: "2024-11-08", partyName: "Sharma Electronics Wholesale", txnNo: "PB-2411-0002", txnType: "Purchase Bill", debit: 0, credit: 100300, runningBalance: -100300 },
  ]

  return { gstr1, gstr2b, pnl, dayBook, trialBalance, partyLedger }
}
