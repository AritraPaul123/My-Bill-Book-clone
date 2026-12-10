"use server"

import { createClient } from "@/lib/supabase/server"
import type { UserRole } from "@/components/layout/layout-store"
import type {
  DashboardSummary,
  DateRangePreset,
  LatestTransaction,
  SalesChartPoint,
} from "../types"

function isAdminRole(role: UserRole): boolean {
  return role === "main_super_admin" || role === "super_admin" || role === "admin"
}

function emptySummary(adminAllowed: boolean): DashboardSummary {
  return {
    toCollect: 0,
    receivableCount: 0,
    toPay: 0,
    payableCount: 0,
    cashBalance: 0,
    bankBalance: 0,
    totalCashBank: 0,
    totalStockValue: adminAllowed ? 0 : null,
    invoicesMadeTotal: 0,
    invoicesMadeMonth: 0,
    checklist: {
      overdueInvoicesCount: 0,
      overdueInvoicesAmount: 0,
      lowStockItemsCount: 0,
      pendingChequesCount: 0,
      pendingChequesAmount: 0,
    },
  }
}

/**
 * Fetches Main Dashboard KPI Summary via Postgres RPC `get_dashboard_summary`.
 * Enforces AGENTS.md Rule 2: `totalStockValue` is strictly `null` for non-admin roles.
 */
export async function getDashboardSummaryAction(
  orgId: string,
  userRole: UserRole = "admin"
): Promise<DashboardSummary> {
  const adminAllowed = isAdminRole(userRole)
  if (!orgId) return emptySummary(adminAllowed)

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("get_dashboard_summary", {
      p_org_id: orgId,
    })

    if (error || !data) return emptySummary(adminAllowed)

    return {
      toCollect: Number(data.to_collect ?? 0),
      receivableCount: Number(data.receivable_count ?? 0),
      toPay: Number(data.to_pay ?? 0),
      payableCount: Number(data.payable_count ?? 0),
      cashBalance: Number(data.cash_balance ?? 0),
      bankBalance: Number(data.bank_balance ?? 0),
      totalCashBank: Number(data.total_cash_bank ?? 0),
      totalStockValue:
        adminAllowed && data.total_stock_value !== null && data.total_stock_value !== undefined
          ? Number(data.total_stock_value)
          : null,
      invoicesMadeTotal: Number(data.invoices_made_total ?? 0),
      invoicesMadeMonth: Number(data.invoices_made_month ?? 0),
      checklist: {
        overdueInvoicesCount: Number(data.checklist?.overdue_invoices_count ?? 0),
        overdueInvoicesAmount: Number(data.checklist?.overdue_invoices_amount ?? 0),
        lowStockItemsCount: Number(data.checklist?.low_stock_items_count ?? 0),
        pendingChequesCount: Number(data.checklist?.pending_cheques_count ?? 0),
        pendingChequesAmount: Number(data.checklist?.pending_cheques_amount ?? 0),
      },
    }
  } catch {
    return emptySummary(adminAllowed)
  }
}

/**
 * Fetches time-series Sales Overview data via Postgres RPC `get_sales_overview_series`.
 */
export async function getSalesOverviewSeriesAction(
  orgId: string,
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string
): Promise<SalesChartPoint[]> {
  if (!orgId) return []
  const { startDate, endDate, granularity } = resolveDateRange(preset, customStart, customEnd)

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("get_sales_overview_series", {
      p_org_id: orgId,
      p_start_date: startDate,
      p_end_date: endDate,
      p_granularity: granularity,
    })

    if (error || !data) return []

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.map((row: any) => ({
      date: row.bucket_date,
      label: row.bucket_label,
      sales: Number(row.sales_total ?? 0),
      purchases: Number(row.purchase_total ?? 0),
      invoices: Number(row.invoice_count ?? 0),
    }))
  } catch {
    return []
  }
}

export interface VisibleSuperAdminInfo {
  id: string
  fullName: string
  email: string
  phone?: string
}

/**
 * Returns the onboarding Area Super Admin / Main Super Admin ONLY when the signed-in
 * user has `can_view_super_admin = TRUE` (enforced inside `get_org_super_admin_if_visible`).
 */
export async function getVisibleSuperAdminAction(
  orgId: string
): Promise<VisibleSuperAdminInfo | null> {
  if (!orgId) return null
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("get_org_super_admin_if_visible", {
      p_org_id: orgId,
    })
    if (error || !data || typeof data !== "object" || !("email" in data)) {
      return null
    }
    const row = data as VisibleSuperAdminInfo
    return {
      id: String(row.id),
      fullName: String(row.fullName),
      email: String(row.email),
      phone: row.phone ? String(row.phone) : undefined,
    }
  } catch {
    return null
  }
}

/**
 * Fetches Latest Transactions via Postgres RPC `get_latest_transactions`.
 */
export async function getLatestTransactionsAction(
  orgId: string,
  limit = 10
): Promise<LatestTransaction[]> {
  if (!orgId) return []

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("get_latest_transactions", {
      p_org_id: orgId,
      p_limit: limit,
    })

    if (error || !data) return []

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.map((row: any) => ({
      id: row.txn_id,
      date: row.txn_date,
      txnNo: row.txn_no,
      partyName: row.party_name,
      type: row.txn_type,
      amount: Number(row.amount ?? 0),
      status: row.status,
    }))
  } catch {
    return []
  }
}

function resolveDateRange(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string
): { startDate: string; endDate: string; granularity: "day" | "week" | "month" | "quarter" } {
  const end = customEnd ? new Date(customEnd) : new Date()
  const start = new Date(end)
  let granularity: "day" | "week" | "month" | "quarter" = "month"

  switch (preset) {
    case "daily":
      start.setDate(end.getDate() - 7)
      granularity = "day"
      break
    case "weekly":
      start.setDate(end.getDate() - 42)
      granularity = "week"
      break
    case "monthly":
      start.setMonth(end.getMonth() - 6)
      granularity = "month"
      break
    case "quarterly":
      start.setFullYear(end.getFullYear() - 1)
      granularity = "quarter"
      break
    case "last_90_days":
      start.setDate(end.getDate() - 90)
      granularity = "week"
      break
    case "last_180_days":
      start.setDate(end.getDate() - 180)
      granularity = "month"
      break
    case "last_3_months":
      start.setMonth(end.getMonth() - 3)
      granularity = "week"
      break
    case "last_6_months":
      start.setMonth(end.getMonth() - 6)
      granularity = "month"
      break
    case "last_1_year":
      start.setFullYear(end.getFullYear() - 1)
      granularity = "month"
      break
    case "custom":
      if (customStart) start.setTime(new Date(customStart).getTime())
      else start.setDate(end.getDate() - 30)
      granularity = "day"
      break
  }

  return {
    startDate: start.toISOString().split("T")[0],
    endDate: end.toISOString().split("T")[0],
    granularity,
  }
}
