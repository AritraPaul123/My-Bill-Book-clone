"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts"
import {
  FileSpreadsheet,
  Flame,
  ArchiveX,
  Trophy,
  Banknote,
  BookOpen,
  Lock,
  Search,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { DataTable } from "@/components/ui/data-table"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import { ReportToolbar } from "./report-toolbar"
import { FYCarryForwardPanel } from "./fy-carry-forward-panel"
import {
  exportToCSV,
  exportToExcel,
  exportToPDF,
  type ExportColumn,
} from "../lib/export-utils"
import {
  getCategoryProfitStockReportAction,
  getHotSellingItemsAction,
  getDeadStockItemsAction,
  getTopCustomersReportAction,
  getPaymentModeBreakdownAction,
  getStatutoryReportsAction,
} from "../actions"
import type {
  CategoryProfitStockRow,
  DeadStockRow,
  DeadStockWindow,
  HotSellingRow,
  HotSellingWindow,
  PaymentModeBreakdownRow,
  PaymentPeriodMode,
  ReportDatePreset,
  TopCustomerRow,
  TierPerformanceRow,
  GSTR1Row,
  GSTR2BRow,
  PnLLineItem,
  DayBookRow,
  TrialBalanceRow,
  PartyStatementRow,
} from "../types"

type MainTab =
  | "category-profit"
  | "hot-dead-stock"
  | "top-customers"
  | "payment-mode"
  | "statutory"

type StatutorySubTab = "gstr1" | "gstr2b" | "pnl" | "daybook" | "trial-balance" | "party-ledger" | "fy-carry-forward"

interface ReportsHubProps {
  defaultTab?: MainTab
}

export function ReportsHub({ defaultTab = "category-profit" }: ReportsHubProps) {
  const { activeBusiness, activeRole } = useLayoutStore()
  const isAdmin =
    activeRole === "main_super_admin" ||
    activeRole === "super_admin" ||
    activeRole === "admin"

  const [activeTab, setActiveTab] = React.useState<MainTab>(defaultTab)
  const [preset, setPreset] = React.useState<ReportDatePreset>("monthly")
  const [startDate, setStartDate] = React.useState("2024-10-01")
  const [endDate, setEndDate] = React.useState("2024-11-22")
  const [exportingPdf, setExportingPdf] = React.useState(false)

  // Section 1: Category Profit & Stock filters
  const [catRows, setCatRows] = React.useState<CategoryProfitStockRow[]>([])
  const [catFilter, setCatFilter] = React.useState("All")
  const [subcatFilter, setSubcatFilter] = React.useState("All")
  const [itemCodeFilter, setItemCodeFilter] = React.useState("")

  // Section 2: Hot Selling & Dead Stock
  const [stockSubTab, setStockSubTab] = React.useState<"hot" | "dead">("hot")
  const [hotWindow, setHotWindow] = React.useState<HotSellingWindow>("1m")
  const [deadWindow, setDeadWindow] = React.useState<DeadStockWindow>("6m")
  const [hotRows, setHotRows] = React.useState<HotSellingRow[]>([])
  const [deadRows, setDeadRows] = React.useState<DeadStockRow[]>([])

  // Section 3: Top Customers & Tiers
  const [customerRankBy, setCustomerRankBy] = React.useState<"sales" | "profit">("sales")
  const [topCustomers, setTopCustomers] = React.useState<TopCustomerRow[]>([])
  const [tierPerf, setTierPerf] = React.useState<TierPerformanceRow[]>([])

  // Section 4: Payment Mode Breakdown
  const [payPeriod, setPayPeriod] = React.useState<PaymentPeriodMode>("daily")
  const [payRows, setPayRows] = React.useState<PaymentModeBreakdownRow[]>([])

  // Section 5: Statutory & Accounting
  const [statSubTab, setStatSubTab] = React.useState<StatutorySubTab>("gstr1")
  const [statutory, setStatutory] = React.useState<{
    gstr1: GSTR1Row[]
    gstr2b: GSTR2BRow[]
    pnl: PnLLineItem[]
    dayBook: DayBookRow[]
    trialBalance: TrialBalanceRow[]
    partyLedger: PartyStatementRow[]
  }>({ gstr1: [], gstr2b: [], pnl: [], dayBook: [], trialBalance: [], partyLedger: [] })

  // Fetch data reactively when org, role, or filters change
  React.useEffect(() => {
    let mounted = true
    Promise.all([
      getCategoryProfitStockReportAction(activeBusiness.id, activeRole, startDate, endDate),
      getTopCustomersReportAction(activeBusiness.id, activeRole),
      getStatutoryReportsAction(activeBusiness.id, activeRole),
    ]).then(([cRows, custData, statData]) => {
      if (!mounted) return
      setCatRows(cRows)
      setTopCustomers(custData.customers)
      setTierPerf(custData.tiers)
      setStatutory(statData)
    })
    return () => {
      mounted = false
    }
  }, [activeBusiness.id, activeRole, startDate, endDate, preset])

  React.useEffect(() => {
    let mounted = true
    getHotSellingItemsAction(activeBusiness.id, hotWindow).then((rows) => {
      if (mounted) setHotRows(rows)
    })
    return () => {
      mounted = false
    }
  }, [activeBusiness.id, hotWindow])

  React.useEffect(() => {
    let mounted = true
    getDeadStockItemsAction(activeBusiness.id, activeRole, deadWindow).then((rows) => {
      if (mounted) setDeadRows(rows)
    })
    return () => {
      mounted = false
    }
  }, [activeBusiness.id, activeRole, deadWindow])

  React.useEffect(() => {
    let mounted = true
    getPaymentModeBreakdownAction(activeBusiness.id, payPeriod, startDate, endDate).then((rows) => {
      if (mounted) setPayRows(rows)
    })
    return () => {
      mounted = false
    }
  }, [activeBusiness.id, payPeriod, startDate, endDate])

  // Cascading Category -> Subcategory -> Item Code filter
  const categories = React.useMemo(
    () => ["All", ...Array.from(new Set(catRows.map((r) => r.category)))],
    [catRows]
  )
  const subcategories = React.useMemo(() => {
    const base = catFilter === "All" ? catRows : catRows.filter((r) => r.category === catFilter)
    return ["All", ...Array.from(new Set(base.map((r) => r.subcategory)))]
  }, [catRows, catFilter])

  const filteredCatRows = React.useMemo(() => {
    const codeQ = itemCodeFilter.trim().toLowerCase()
    return catRows.filter((r) => {
      const catOk = catFilter === "All" || r.category === catFilter
      const subOk = subcatFilter === "All" || r.subcategory === subcatFilter
      const codeOk = !codeQ || r.itemCode.toLowerCase().includes(codeQ)
      return catOk && subOk && codeOk
    })
  }, [catRows, catFilter, subcatFilter, itemCodeFilter])

  const rankedCustomers = React.useMemo(() => {
    const copy = [...topCustomers]
    if (customerRankBy === "profit" && isAdmin) {
      return copy.sort((a, b) => (b.totalProfit ?? 0) - (a.totalProfit ?? 0))
    }
    return copy.sort((a, b) => b.totalSales - a.totalSales)
  }, [topCustomers, customerRankBy, isAdmin])

  // Unified Export Dispatcher for Active Tab
  const getActiveExportPayload = (): {
    filename: string
    title: string
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    columns: ExportColumn<any>[]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rows: any[]
  } => {
    if (activeTab === "category-profit") {
      const cols: ExportColumn<CategoryProfitStockRow>[] = [
        { header: "Item Code", accessor: (r) => r.itemCode },
        { header: "Item Name", accessor: (r) => r.itemName },
        { header: "Category", accessor: (r) => r.category },
        { header: "Subcategory", accessor: (r) => r.subcategory },
        { header: "Stock", accessor: (r) => r.currentStock },
        { header: "Qty Sold", accessor: (r) => r.qtySold },
        { header: "Sales (INR)", accessor: (r) => formatINR(r.salesRevenue) },
        ...(isAdmin
          ? [
              { header: "Stock Value", accessor: (r: CategoryProfitStockRow) => formatINR(r.stockValue) },
              { header: "Net Profit", accessor: (r: CategoryProfitStockRow) => formatINR(r.netProfit) },
            ]
          : []),
      ]
      return { filename: "category-profit-stock", title: "Category Profit & Stock Report", columns: cols, rows: filteredCatRows }
    }
    if (activeTab === "hot-dead-stock") {
      if (stockSubTab === "hot") {
        return {
          filename: `hot-selling-${hotWindow}`,
          title: `Hot Selling Items (${hotWindow})`,
          columns: [
            { header: "Code", accessor: (r: HotSellingRow) => r.itemCode },
            { header: "Item", accessor: (r: HotSellingRow) => r.itemName },
            { header: "Category", accessor: (r: HotSellingRow) => r.category },
            { header: "Qty Sold", accessor: (r: HotSellingRow) => r.qtySold },
            { header: "Revenue", accessor: (r: HotSellingRow) => formatINR(r.revenue) },
          ],
          rows: hotRows,
        }
      }
      return {
        filename: `dead-stock-${deadWindow}`,
        title: `Dead Stock Analysis (${deadWindow})`,
        columns: [
          { header: "Code", accessor: (r: DeadStockRow) => r.itemCode },
          { header: "Item", accessor: (r: DeadStockRow) => r.itemName },
          { header: "Current Stock", accessor: (r: DeadStockRow) => r.currentStock },
          { header: "Days Unsold", accessor: (r: DeadStockRow) => r.daysUnsold },
          ...(isAdmin ? [{ header: "Blocked Value", accessor: (r: DeadStockRow) => formatINR(r.blockedValue) }] : []),
        ],
        rows: deadRows,
      }
    }
    if (activeTab === "top-customers") {
      return {
        filename: "top-customers-report",
        title: "Top Customers Performance",
        columns: [
          { header: "Customer", accessor: (r: TopCustomerRow) => r.partyName },
          { header: "Tier", accessor: (r: TopCustomerRow) => r.tier },
          { header: "Invoices", accessor: (r: TopCustomerRow) => r.invoiceCount },
          { header: "Total Sales", accessor: (r: TopCustomerRow) => formatINR(r.totalSales) },
          ...(isAdmin ? [{ header: "Net Profit", accessor: (r: TopCustomerRow) => formatINR(r.totalProfit) }] : []),
        ],
        rows: rankedCustomers,
      }
    }
    if (activeTab === "payment-mode") {
      return {
        filename: `payment-mode-${payPeriod}`,
        title: `Payment Mode Breakdown (${payPeriod})`,
        columns: [
          { header: "Period", accessor: (r: PaymentModeBreakdownRow) => r.period },
          { header: "Cash In", accessor: (r: PaymentModeBreakdownRow) => formatINR(r.cashIn) },
          { header: "Online In", accessor: (r: PaymentModeBreakdownRow) => formatINR(r.onlineIn) },
          { header: "Cash Out", accessor: (r: PaymentModeBreakdownRow) => formatINR(r.cashOut) },
          { header: "Online Out", accessor: (r: PaymentModeBreakdownRow) => formatINR(r.onlineOut) },
          { header: "Net Flow", accessor: (r: PaymentModeBreakdownRow) => formatINR(r.netFlow) },
        ],
        rows: payRows,
      }
    }
    // Statutory sub-tabs
    if (statSubTab === "gstr1") {
      return {
        filename: "gstr-1-report",
        title: "GSTR-1 Outward Supplies",
        columns: [
          { header: "Invoice No", accessor: (r: GSTR1Row) => r.invoiceNo },
          { header: "Date", accessor: (r: GSTR1Row) => r.invoiceDate },
          { header: "Party", accessor: (r: GSTR1Row) => r.partyName },
          { header: "GSTIN", accessor: (r: GSTR1Row) => r.gstin },
          { header: "Taxable", accessor: (r: GSTR1Row) => formatINR(r.taxableValue) },
          { header: "CGST", accessor: (r: GSTR1Row) => formatINR(r.cgst) },
          { header: "SGST", accessor: (r: GSTR1Row) => formatINR(r.sgst) },
          { header: "IGST", accessor: (r: GSTR1Row) => formatINR(r.igst) },
          { header: "Total", accessor: (r: GSTR1Row) => formatINR(r.invoiceValue) },
        ],
        rows: statutory.gstr1,
      }
    }
    if (statSubTab === "gstr2b") {
      return {
        filename: "gstr-2b-itc",
        title: "GSTR-2B Input Tax Credit",
        columns: [
          { header: "Bill No", accessor: (r: GSTR2BRow) => r.billNo },
          { header: "Supplier", accessor: (r: GSTR2BRow) => r.supplierName },
          { header: "GSTIN", accessor: (r: GSTR2BRow) => r.supplierGstin },
          { header: "Taxable", accessor: (r: GSTR2BRow) => formatINR(r.taxableValue) },
          { header: "Total ITC", accessor: (r: GSTR2BRow) => formatINR(r.totalItc) },
          { header: "Status", accessor: (r: GSTR2BRow) => r.itcStatus },
        ],
        rows: statutory.gstr2b,
      }
    }
    if (statSubTab === "pnl") {
      return {
        filename: "profit-and-loss",
        title: "Profit & Loss Statement",
        columns: [
          { header: "Section", accessor: (r: PnLLineItem) => r.section },
          { header: "Account", accessor: (r: PnLLineItem) => r.account },
          { header: "Amount", accessor: (r: PnLLineItem) => (r.amount !== null ? formatINR(r.amount) : "Restricted") },
        ],
        rows: statutory.pnl,
      }
    }
    if (statSubTab === "daybook") {
      return {
        filename: "day-book",
        title: "Day Book",
        columns: [
          { header: "Date", accessor: (r: DayBookRow) => r.date },
          { header: "Voucher", accessor: (r: DayBookRow) => r.voucherNo },
          { header: "Particulars", accessor: (r: DayBookRow) => r.particulars },
          { header: "Type", accessor: (r: DayBookRow) => r.voucherType },
          { header: "Debit", accessor: (r: DayBookRow) => formatINR(r.debit) },
          { header: "Credit", accessor: (r: DayBookRow) => formatINR(r.credit) },
        ],
        rows: statutory.dayBook,
      }
    }
    if (statSubTab === "trial-balance") {
      return {
        filename: "trial-balance",
        title: "Trial Balance",
        columns: [
          { header: "Group", accessor: (r: TrialBalanceRow) => r.accountGroup },
          { header: "Ledger", accessor: (r: TrialBalanceRow) => r.ledgerName },
          { header: "Debit", accessor: (r: TrialBalanceRow) => formatINR(r.debit) },
          { header: "Credit", accessor: (r: TrialBalanceRow) => formatINR(r.credit) },
        ],
        rows: statutory.trialBalance,
      }
    }
    return {
      filename: "party-ledger-statement",
      title: "Party Ledger Statement",
      columns: [
        { header: "Date", accessor: (r: PartyStatementRow) => r.date },
        { header: "Party", accessor: (r: PartyStatementRow) => r.partyName },
        { header: "Txn No", accessor: (r: PartyStatementRow) => r.txnNo },
        { header: "Type", accessor: (r: PartyStatementRow) => r.txnType },
        { header: "Debit", accessor: (r: PartyStatementRow) => formatINR(r.debit) },
        { header: "Credit", accessor: (r: PartyStatementRow) => formatINR(r.credit) },
        { header: "Balance", accessor: (r: PartyStatementRow) => formatINR(r.runningBalance) },
      ],
      rows: statutory.partyLedger,
    }
  }

  const handleExportCSV = () => {
    const p = getActiveExportPayload()
    exportToCSV(p.filename, p.columns, p.rows)
  }

  const handleExportExcel = () => {
    const p = getActiveExportPayload()
    exportToExcel(p.filename, p.title, p.columns, p.rows)
  }

  const handleExportPDF = async () => {
    setExportingPdf(true)
    try {
      const p = getActiveExportPayload()
      await exportToPDF(
        p.filename,
        p.title,
        `${activeBusiness.name} • Period: ${startDate} to ${endDate}`,
        p.columns,
        p.rows
      )
    } finally {
      setExportingPdf(false)
    }
  }

  // ===================== COLUMN DEFINITIONS =====================

  const catProfitCols: ColumnDef<CategoryProfitStockRow>[] = [
    {
      accessorKey: "itemCode",
      header: "Item Code",
      cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.itemCode}</span>,
    },
    {
      accessorKey: "itemName",
      header: "Item",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-sm">{row.original.itemName}</div>
          <div className="text-xs text-muted-foreground">
            {row.original.category} → {row.original.subcategory}
          </div>
        </div>
      ),
    },
    { accessorKey: "currentStock", header: "Stock", cell: ({ row }) => <span className="tabular-nums">{row.original.currentStock}</span> },
    { accessorKey: "qtySold", header: "Qty Sold", cell: ({ row }) => <span className="tabular-nums">{row.original.qtySold}</span> },
    {
      accessorKey: "salesRevenue",
      header: "Sales",
      cell: ({ row }) => <span className="font-semibold tabular-nums">{formatINR(row.original.salesRevenue)}</span>,
    },
    {
      accessorKey: "stockValue",
      header: "Stock Value",
      cell: ({ row }) =>
        row.original.stockValue !== null ? (
          <span className="tabular-nums">{formatINR(row.original.stockValue)}</span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Lock className="h-3 w-3" /> ***
          </span>
        ),
    },
    {
      accessorKey: "netProfit",
      header: "Net Profit",
      cell: ({ row }) =>
        row.original.netProfit !== null ? (
          <div>
            <div className="font-semibold text-emerald-600 tabular-nums">
              {formatINR(row.original.netProfit)}
            </div>
            {row.original.marginPct !== null && (
              <div className="text-[11px] text-muted-foreground">{row.original.marginPct}% margin</div>
            )}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Lock className="h-3 w-3" /> Restricted
          </span>
        ),
    },
  ]

  const hotCols: ColumnDef<HotSellingRow>[] = [
    { accessorKey: "itemCode", header: "Code", cell: ({ row }) => <span className="font-mono text-xs">{row.original.itemCode}</span> },
    { accessorKey: "itemName", header: "Product", cell: ({ row }) => <span className="font-medium text-sm">{row.original.itemName}</span> },
    { accessorKey: "category", header: "Category", cell: ({ row }) => <Badge variant="secondary" className="text-xs">{row.original.category}</Badge> },
    { accessorKey: "qtySold", header: "Units Sold", cell: ({ row }) => <span className="font-bold text-primary tabular-nums">{row.original.qtySold}</span> },
    { accessorKey: "revenue", header: "Revenue", cell: ({ row }) => <span className="font-semibold text-emerald-600 tabular-nums">{formatINR(row.original.revenue)}</span> },
    { accessorKey: "currentStock", header: "In Stock", cell: ({ row }) => <span className="tabular-nums">{row.original.currentStock}</span> },
  ]

  const deadCols: ColumnDef<DeadStockRow>[] = [
    { accessorKey: "itemCode", header: "Code", cell: ({ row }) => <span className="font-mono text-xs">{row.original.itemCode}</span> },
    { accessorKey: "itemName", header: "Product", cell: ({ row }) => <span className="font-medium text-sm">{row.original.itemName}</span> },
    { accessorKey: "category", header: "Category", cell: ({ row }) => <Badge variant="outline" className="text-xs">{row.original.category}</Badge> },
    { accessorKey: "currentStock", header: "Unsold Qty", cell: ({ row }) => <span className="font-semibold text-amber-600 tabular-nums">{row.original.currentStock}</span> },
    {
      accessorKey: "lastSoldDate",
      header: "Last Sold",
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {row.original.lastSoldDate
            ? `${new Date(row.original.lastSoldDate).toLocaleDateString("en-IN")} (${row.original.daysUnsold}d ago)`
            : "Never sold"}
        </span>
      ),
    },
    {
      accessorKey: "blockedValue",
      header: "Blocked Capital",
      cell: ({ row }) =>
        row.original.blockedValue !== null ? (
          <span className="font-semibold text-destructive tabular-nums">{formatINR(row.original.blockedValue)}</span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Lock className="h-3 w-3" /> ***
          </span>
        ),
    },
  ]

  const customerCols: ColumnDef<TopCustomerRow>[] = [
    { accessorKey: "partyName", header: "Customer", cell: ({ row }) => <span className="font-medium text-sm">{row.original.partyName}</span> },
    { accessorKey: "tier", header: "Tier", cell: ({ row }) => <Badge variant="secondary" className="text-xs">{row.original.tier}</Badge> },
    { accessorKey: "invoiceCount", header: "Invoices", cell: ({ row }) => <span className="tabular-nums">{row.original.invoiceCount}</span> },
    { accessorKey: "totalSales", header: "Total Sales", cell: ({ row }) => <span className="font-semibold tabular-nums">{formatINR(row.original.totalSales)}</span> },
    {
      accessorKey: "totalProfit",
      header: "Net Profit",
      cell: ({ row }) =>
        row.original.totalProfit !== null ? (
          <div>
            <div className="font-semibold text-emerald-600 tabular-nums">{formatINR(row.original.totalProfit)}</div>
            <div className="text-[11px] text-muted-foreground">{row.original.avgMarginPct}% margin</div>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Lock className="h-3 w-3" /> Restricted
          </span>
        ),
    },
  ]

  const payCols: ColumnDef<PaymentModeBreakdownRow>[] = [
    { accessorKey: "period", header: "Period", cell: ({ row }) => <span className="font-medium text-sm">{row.original.period}</span> },
    { accessorKey: "cashIn", header: "Cash In", cell: ({ row }) => <span className="text-emerald-600 tabular-nums">{formatINR(row.original.cashIn)}</span> },
    { accessorKey: "onlineIn", header: "Online In (UPI/Bank/Card)", cell: ({ row }) => <span className="text-blue-600 tabular-nums">{formatINR(row.original.onlineIn)}</span> },
    { accessorKey: "cashOut", header: "Cash Out", cell: ({ row }) => <span className="text-amber-600 tabular-nums">{formatINR(row.original.cashOut)}</span> },
    { accessorKey: "onlineOut", header: "Online Out", cell: ({ row }) => <span className="text-orange-600 tabular-nums">{formatINR(row.original.onlineOut)}</span> },
    {
      accessorKey: "netFlow",
      header: "Net Cashflow",
      cell: ({ row }) => (
        <span className={`font-bold tabular-nums ${row.original.netFlow >= 0 ? "text-emerald-600" : "text-destructive"}`}>
          {formatINR(row.original.netFlow)}
        </span>
      ),
    },
  ]

  const MAIN_TABS: { id: MainTab; label: string; icon: React.ElementType }[] = [
    { id: "category-profit", label: "Category Profit & Stock", icon: FileSpreadsheet },
    { id: "hot-dead-stock", label: "Hot & Dead Stock", icon: Flame },
    { id: "top-customers", label: "Top Customers & Tiers", icon: Trophy },
    { id: "payment-mode", label: "Cash vs Online", icon: Banknote },
    { id: "statutory", label: "Statutory & Accounting", icon: BookOpen },
  ]

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <FileSpreadsheet className="h-6 w-6 text-primary" />
            Reports &amp; Accounting Solutions
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Profitability, Inventory Intelligence, Payment Splits &amp; Statutory GST Statements
          </p>
        </div>
        {!isAdmin && (
          <Badge variant="outline" className="gap-1.5 text-amber-700 border-amber-300 bg-amber-50 self-start">
            <Lock className="h-3.5 w-3.5" /> Profit &amp; Cost Columns Masked ({activeRole})
          </Badge>
        )}
      </div>

      {/* Main Module Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-muted">
        {MAIN_TABS.map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === t.id
                  ? "bg-background shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Shared Date Preset Bar + CSV / Excel / PDF Export */}
      <ReportToolbar
        preset={preset}
        onPresetChange={setPreset}
        startDate={startDate}
        endDate={endDate}
        onDateChange={(s, e) => {
          setStartDate(s)
          setEndDate(e)
        }}
        onExportCSV={handleExportCSV}
        onExportExcel={handleExportExcel}
        onExportPDF={handleExportPDF}
        exportingPdf={exportingPdf}
      />

      {/* ===================== TAB 1: CATEGORY PROFIT & STOCK ===================== */}
      {activeTab === "category-profit" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border bg-card p-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Category</label>
              <select
                value={catFilter}
                onChange={(e) => {
                  setCatFilter(e.target.value)
                  setSubcatFilter("All")
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Subcategory</label>
              <select
                value={subcatFilter}
                onChange={(e) => setSubcatFilter(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                {subcategories.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Item Code</label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={itemCodeFilter}
                  onChange={(e) => setItemCodeFilter(e.target.value)}
                  placeholder="e.g. ITM-MBP-01"
                  className="pl-8 h-9 text-sm"
                />
              </div>
            </div>
          </div>

          <DataTable
            columns={catProfitCols}
            data={filteredCatRows}
            searchPlaceholder="Search item name, category, code…"
          />
        </div>
      )}

      {/* ===================== TAB 2: HOT SELLING & DEAD STOCK ===================== */}
      {activeTab === "hot-dead-stock" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex gap-1 p-1 rounded-lg bg-muted">
              <button
                onClick={() => setStockSubTab("hot")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  stockSubTab === "hot" ? "bg-background shadow-sm" : "text-muted-foreground"
                }`}
              >
                <Flame className="h-3.5 w-3.5 text-orange-500" /> Hot Selling
              </button>
              <button
                onClick={() => setStockSubTab("dead")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  stockSubTab === "dead" ? "bg-background shadow-sm" : "text-muted-foreground"
                }`}
              >
                <ArchiveX className="h-3.5 w-3.5 text-red-500" /> Dead Stock
              </button>
            </div>

            {stockSubTab === "hot" ? (
              <div className="flex flex-wrap gap-1.5">
                {(["7d", "15d", "1m", "3m", "6m", "1y"] as HotSellingWindow[]).map((w) => (
                  <button
                    key={w}
                    onClick={() => setHotWindow(w)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                      hotWindow === w ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {w.toUpperCase()}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { v: "6m", label: "Zero Sales 6 Months+" },
                    { v: "1y", label: "Zero Sales 1 Year+" },
                    { v: "2y", label: "Zero Sales 2 Years+" },
                  ] as { v: DeadStockWindow; label: string }[]
                ).map((w) => (
                  <button
                    key={w.v}
                    onClick={() => setDeadWindow(w.v)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                      deadWindow === w.v ? "bg-destructive text-destructive-foreground" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {stockSubTab === "hot" ? (
            <DataTable columns={hotCols} data={hotRows} searchPlaceholder="Search hot selling items…" />
          ) : (
            <DataTable columns={deadCols} data={deadRows} searchPlaceholder="Search dead stock items…" />
          )}
        </div>
      )}

      {/* ===================== TAB 3: TOP CUSTOMERS & TIERS ===================== */}
      {activeTab === "top-customers" && (
        <div className="space-y-6">
          {/* Tier Performance Breakdown Cards + Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 grid grid-cols-2 gap-3">
              {tierPerf.map((t) => (
                <div key={t.tier} className="rounded-xl border bg-card p-4 shadow-sm space-y-1">
                  <div className="flex items-center justify-between">
                    <Badge variant="secondary">{t.tier}</Badge>
                    <span className="text-xs text-muted-foreground">{t.salesSharePct}% share</span>
                  </div>
                  <div className="text-lg font-bold tabular-nums pt-1">
                    {formatINR(t.totalSales, { showDecimals: false })}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Profit:{" "}
                    {t.totalProfit !== null ? (
                      <strong className="text-emerald-600">
                        {formatINR(t.totalProfit, { showDecimals: false })}
                      </strong>
                    ) : (
                      <span>*** (Admin only)</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="lg:col-span-7 rounded-xl border bg-card p-4 shadow-sm h-[230px]">
              <div className="text-xs font-semibold text-muted-foreground mb-2">
                Customer Tier Performance (Sales {isAdmin ? "vs Profit" : ""})
              </div>
              <ResponsiveContainer width="100%" height="88%">
                <BarChart data={tierPerf}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="tier" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} />
                  <Tooltip formatter={(v) => formatINR(Number(v ?? 0), { showDecimals: false })} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="totalSales" name="Total Sales" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  {isAdmin && (
                    <Bar dataKey="totalProfit" name="Net Profit" fill="#10b981" radius={[4, 4, 0, 0]} />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Ranked Customers</h3>
            <div className="inline-flex gap-1 p-1 rounded-lg bg-muted">
              <button
                onClick={() => setCustomerRankBy("sales")}
                className={`px-3 py-1 rounded-md text-xs font-medium ${
                  customerRankBy === "sales" ? "bg-background shadow-sm" : "text-muted-foreground"
                }`}
              >
                Rank by Max Sales
              </button>
              <button
                onClick={() => setCustomerRankBy("profit")}
                disabled={!isAdmin}
                className={`px-3 py-1 rounded-md text-xs font-medium disabled:opacity-50 ${
                  customerRankBy === "profit" ? "bg-background shadow-sm" : "text-muted-foreground"
                }`}
              >
                Rank by Max Profit {!isAdmin && "(Admin)"}
              </button>
            </div>
          </div>

          <DataTable columns={customerCols} data={rankedCustomers} searchPlaceholder="Search customers…" />
        </div>
      )}

      {/* ===================== TAB 4: PAYMENT MODE BREAKDOWN ===================== */}
      {activeTab === "payment-mode" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Cash vs Online (UPI / Bank / Card) Collections &amp; Payouts</h3>
            <div className="inline-flex gap-1 p-1 rounded-lg bg-muted">
              {(
                [
                  { v: "daily", l: "Daily" },
                  { v: "weekly", l: "Weekly" },
                  { v: "15d", l: "15-Day" },
                  { v: "monthly", l: "Monthly" },
                ] as { v: PaymentPeriodMode; l: string }[]
              ).map((p) => (
                <button
                  key={p.v}
                  onClick={() => setPayPeriod(p.v)}
                  className={`px-3 py-1 rounded-md text-xs font-medium ${
                    payPeriod === p.v ? "bg-background shadow-sm" : "text-muted-foreground"
                  }`}
                >
                  {p.l}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border bg-card p-4 shadow-sm h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={payRows}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}K`} />
                <Tooltip formatter={(v) => formatINR(Number(v ?? 0), { showDecimals: false })} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="cashIn" name="Cash In" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="onlineIn" name="Online In" fill="#2563eb" radius={[3, 3, 0, 0]} />
                <Bar dataKey="cashOut" name="Cash Out" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                <Bar dataKey="onlineOut" name="Online Out" fill="#ef4444" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <DataTable columns={payCols} data={payRows} searchPlaceholder="Search period…" />
        </div>
      )}

      {/* ===================== TAB 5: STATUTORY & ACCOUNTING ===================== */}
      {activeTab === "statutory" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "gstr1", label: "GSTR-1" },
                { id: "gstr2b", label: "GSTR-2B (ITC)" },
                { id: "pnl", label: "Profit & Loss" },
                { id: "daybook", label: "Day Book" },
                { id: "trial-balance", label: "Trial Balance" },
                { id: "party-ledger", label: "Party Ledger Statement" },
                { id: "fy-carry-forward", label: "FY Opening Carry-Forward" },
              ] as { id: StatutorySubTab; label: string }[]
            ).map((s) => (
              <button
                key={s.id}
                onClick={() => setStatSubTab(s.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  statSubTab === s.id
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {statSubTab === "gstr1" && (
            <DataTable
              columns={[
                { accessorKey: "invoiceNo", header: "Invoice No", cell: ({ row }) => <span className="font-mono text-xs">{row.original.invoiceNo}</span> },
                { accessorKey: "invoiceDate", header: "Date" },
                { accessorKey: "partyName", header: "Recipient" },
                { accessorKey: "gstin", header: "GSTIN", cell: ({ row }) => <span className="font-mono text-xs">{row.original.gstin}</span> },
                { accessorKey: "supplyType", header: "Type", cell: ({ row }) => <Badge variant="outline" className="text-xs">{row.original.supplyType}</Badge> },
                { accessorKey: "taxableValue", header: "Taxable", cell: ({ row }) => formatINR(row.original.taxableValue) },
                { accessorKey: "cgst", header: "CGST", cell: ({ row }) => formatINR(row.original.cgst) },
                { accessorKey: "sgst", header: "SGST", cell: ({ row }) => formatINR(row.original.sgst) },
                { accessorKey: "igst", header: "IGST", cell: ({ row }) => formatINR(row.original.igst) },
                { accessorKey: "invoiceValue", header: "Invoice Val", cell: ({ row }) => <span className="font-semibold">{formatINR(row.original.invoiceValue)}</span> },
              ]}
              data={statutory.gstr1}
              searchPlaceholder="Search GSTR-1 invoices, GSTIN…"
            />
          )}

          {statSubTab === "gstr2b" && (
            <DataTable
              columns={[
                { accessorKey: "billNo", header: "Bill No", cell: ({ row }) => <span className="font-mono text-xs">{row.original.billNo}</span> },
                { accessorKey: "billDate", header: "Date" },
                { accessorKey: "supplierName", header: "Supplier" },
                { accessorKey: "supplierGstin", header: "GSTIN", cell: ({ row }) => <span className="font-mono text-xs">{row.original.supplierGstin}</span> },
                { accessorKey: "taxableValue", header: "Taxable", cell: ({ row }) => formatINR(row.original.taxableValue) },
                { accessorKey: "cgstItc", header: "CGST ITC", cell: ({ row }) => formatINR(row.original.cgstItc) },
                { accessorKey: "sgstItc", header: "SGST ITC", cell: ({ row }) => formatINR(row.original.sgstItc) },
                { accessorKey: "totalItc", header: "Total ITC", cell: ({ row }) => <span className="font-semibold text-emerald-600">{formatINR(row.original.totalItc)}</span> },
              ]}
              data={statutory.gstr2b}
              searchPlaceholder="Search GSTR-2B bills, suppliers…"
            />
          )}

          {statSubTab === "pnl" && (
            <DataTable
              columns={[
                { accessorKey: "section", header: "Section", cell: ({ row }) => <Badge variant="secondary" className="text-xs">{row.original.section}</Badge> },
                { accessorKey: "account", header: "Account Head", cell: ({ row }) => <span className="font-medium text-sm">{row.original.account}</span> },
                {
                  accessorKey: "amount",
                  header: "Amount",
                  cell: ({ row }) =>
                    row.original.amount !== null ? (
                      <span className="font-semibold tabular-nums">{formatINR(row.original.amount)}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Lock className="h-3 w-3" /> Admin Only
                      </span>
                    ),
                },
              ]}
              data={statutory.pnl}
              searchPlaceholder="Search P&L accounts…"
            />
          )}

          {statSubTab === "daybook" && (
            <DataTable
              columns={[
                { accessorKey: "date", header: "Date" },
                { accessorKey: "voucherNo", header: "Voucher No", cell: ({ row }) => <span className="font-mono text-xs">{row.original.voucherNo}</span> },
                { accessorKey: "particulars", header: "Particulars" },
                { accessorKey: "voucherType", header: "Type", cell: ({ row }) => <Badge variant="outline" className="text-xs">{row.original.voucherType}</Badge> },
                { accessorKey: "paymentMode", header: "Mode" },
                { accessorKey: "debit", header: "Debit (In)", cell: ({ row }) => <span className="text-emerald-600 tabular-nums">{formatINR(row.original.debit)}</span> },
                { accessorKey: "credit", header: "Credit (Out)", cell: ({ row }) => <span className="text-destructive tabular-nums">{formatINR(row.original.credit)}</span> },
              ]}
              data={statutory.dayBook}
              searchPlaceholder="Search Day Book vouchers…"
            />
          )}

          {statSubTab === "trial-balance" && (
            <DataTable
              columns={[
                { accessorKey: "accountGroup", header: "Group", cell: ({ row }) => <Badge variant="secondary" className="text-xs">{row.original.accountGroup}</Badge> },
                { accessorKey: "ledgerName", header: "Ledger Account", cell: ({ row }) => <span className="font-medium text-sm">{row.original.ledgerName}</span> },
                { accessorKey: "debit", header: "Debit Balance", cell: ({ row }) => <span className="tabular-nums">{row.original.debit > 0 ? formatINR(row.original.debit) : "—"}</span> },
                { accessorKey: "credit", header: "Credit Balance", cell: ({ row }) => <span className="tabular-nums">{row.original.credit > 0 ? formatINR(row.original.credit) : "—"}</span> },
              ]}
              data={statutory.trialBalance}
              searchPlaceholder="Search Trial Balance ledgers…"
            />
          )}

          {statSubTab === "party-ledger" && (
            <DataTable
              columns={[
                { accessorKey: "date", header: "Date" },
                { accessorKey: "partyName", header: "Party", cell: ({ row }) => <span className="font-medium text-sm">{row.original.partyName}</span> },
                { accessorKey: "txnNo", header: "Txn No", cell: ({ row }) => <span className="font-mono text-xs">{row.original.txnNo}</span> },
                { accessorKey: "txnType", header: "Type" },
                { accessorKey: "debit", header: "Debit", cell: ({ row }) => <span className="tabular-nums">{row.original.debit > 0 ? formatINR(row.original.debit) : "—"}</span> },
                { accessorKey: "credit", header: "Credit", cell: ({ row }) => <span className="tabular-nums">{row.original.credit > 0 ? formatINR(row.original.credit) : "—"}</span> },
                {
                  accessorKey: "runningBalance",
                  header: "Running Balance",
                  cell: ({ row }) => (
                    <span className={`font-semibold tabular-nums ${row.original.runningBalance >= 0 ? "text-emerald-600" : "text-amber-600"}`}>
                      {formatINR(Math.abs(row.original.runningBalance))} {row.original.runningBalance >= 0 ? "Dr" : "Cr"}
                    </span>
                  ),
                },
              ]}
              data={statutory.partyLedger}
              searchPlaceholder="Search party ledger statement…"
            />
          )}

          {statSubTab === "fy-carry-forward" && <FYCarryForwardPanel />}
        </div>
      )}
    </div>
  )
}
