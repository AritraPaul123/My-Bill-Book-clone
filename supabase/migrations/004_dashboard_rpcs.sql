-- =============================================================================
-- Migration: 004_dashboard_rpcs.sql
-- Description: Real-time Postgres aggregation RPCs for Main Dashboard
--              (KPI summary with strict RBAC stock-value masking, Sales Overview
--              time-series aggregation, and Latest Transactions unified feed).
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. RPC: get_dashboard_summary(p_org_id UUID)
--    Enforces Rule 2 (AGENTS.md): total_stock_value is computed from real
--    purchase_price ONLY for super_admin / admin; returns NULL for all other roles.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_dashboard_summary(p_org_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_role               user_role;
  v_is_admin           BOOLEAN;
  v_to_collect         NUMERIC(14, 2) := 0;
  v_receivable_count   INT := 0;
  v_to_pay             NUMERIC(14, 2) := 0;
  v_payable_count      INT := 0;
  v_cash_balance       NUMERIC(14, 2) := 0;
  v_bank_balance       NUMERIC(14, 2) := 0;
  v_stock_value        NUMERIC(14, 2) := NULL;
  v_invoices_total     INT := 0;
  v_invoices_month     INT := 0;
  v_overdue_count      INT := 0;
  v_overdue_amount     NUMERIC(14, 2) := 0;
  v_low_stock_count    INT := 0;
  v_pending_chq_count  INT := 0;
  v_pending_chq_amount NUMERIC(14, 2) := 0;
BEGIN
  -- Verify user membership & role
  v_role := get_user_role_in_org(p_org_id);
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: user does not belong to organization %', p_org_id;
  END IF;

  v_is_admin := v_role IN ('super_admin', 'admin');

  -- Receivables (To Collect) & Payables (To Pay)
  SELECT
    COALESCE(SUM(CASE WHEN current_balance > 0 THEN current_balance ELSE 0 END), 0),
    COUNT(*) FILTER (WHERE current_balance > 0),
    COALESCE(SUM(CASE WHEN current_balance < 0 THEN ABS(current_balance) ELSE 0 END), 0),
    COUNT(*) FILTER (WHERE current_balance < 0)
  INTO v_to_collect, v_receivable_count, v_to_pay, v_payable_count
  FROM parties
  WHERE org_id = p_org_id;

  -- Cash & Bank Totals
  SELECT
    COALESCE(SUM(CASE WHEN account_type = 'cash' THEN current_balance ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN account_type = 'bank' THEN current_balance ELSE 0 END), 0)
  INTO v_cash_balance, v_bank_balance
  FROM bank_accounts
  WHERE org_id = p_org_id AND is_active = TRUE;

  -- Total Stock Value (ONLY for admin/super_admin — NULL for restricted roles)
  IF v_is_admin THEN
    SELECT COALESCE(SUM(GREATEST(current_stock, 0) * COALESCE(purchase_price, 0)), 0)
    INTO v_stock_value
    FROM items
    WHERE org_id = p_org_id AND is_active = TRUE;
  ELSE
    v_stock_value := NULL;
  END IF;

  -- Invoices Made counter & Overdue checklist
  SELECT
    COUNT(*) FILTER (WHERE invoice_type = 'sales_invoice' AND status != 'cancelled'),
    COUNT(*) FILTER (
      WHERE invoice_type = 'sales_invoice'
        AND status != 'cancelled'
        AND date_trunc('month', invoice_date) = date_trunc('month', CURRENT_DATE)
    ),
    COUNT(*) FILTER (WHERE status = 'overdue'),
    COALESCE(SUM(balance_due) FILTER (WHERE status = 'overdue'), 0)
  INTO v_invoices_total, v_invoices_month, v_overdue_count, v_overdue_amount
  FROM invoices
  WHERE org_id = p_org_id;

  -- Low-stock items count
  SELECT COUNT(*)
  INTO v_low_stock_count
  FROM items
  WHERE org_id = p_org_id
    AND is_active = TRUE
    AND current_stock <= low_stock_alert;

  -- Pending cheques count & amount
  SELECT
    COUNT(*),
    COALESCE(SUM(amount), 0)
  INTO v_pending_chq_count, v_pending_chq_amount
  FROM cheques
  WHERE org_id = p_org_id AND status = 'pending';

  RETURN jsonb_build_object(
    'to_collect',           v_to_collect,
    'receivable_count',     v_receivable_count,
    'to_pay',               v_to_pay,
    'payable_count',        v_payable_count,
    'cash_balance',         v_cash_balance,
    'bank_balance',         v_bank_balance,
    'total_cash_bank',      v_cash_balance + v_bank_balance,
    'total_stock_value',    v_stock_value,
    'invoices_made_total',  v_invoices_total,
    'invoices_made_month',  v_invoices_month,
    'checklist', jsonb_build_object(
      'overdue_invoices_count',  v_overdue_count,
      'overdue_invoices_amount', v_overdue_amount,
      'low_stock_items_count',   v_low_stock_count,
      'pending_cheques_count',   v_pending_chq_count,
      'pending_cheques_amount',  v_pending_chq_amount
    )
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. RPC: get_sales_overview_series(p_org_id, p_start_date, p_end_date, p_granularity)
--    Returns time-bucketed Sales & Purchases totals for Recharts.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_sales_overview_series(
  p_org_id      UUID,
  p_start_date  DATE,
  p_end_date    DATE,
  p_granularity TEXT DEFAULT 'day' -- 'day' | 'week' | 'month' | 'quarter'
)
RETURNS TABLE (
  bucket_date   DATE,
  bucket_label  TEXT,
  sales_total   NUMERIC(14, 2),
  purchase_total NUMERIC(14, 2),
  invoice_count INT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_trunc TEXT;
BEGIN
  IF get_user_role_in_org(p_org_id) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_trunc := CASE p_granularity
    WHEN 'week'    THEN 'week'
    WHEN 'month'   THEN 'month'
    WHEN 'quarter' THEN 'quarter'
    ELSE 'day'
  END;

  RETURN QUERY
  WITH sales_agg AS (
    SELECT
      date_trunc(v_trunc, invoice_date)::DATE AS b_date,
      COALESCE(SUM(total_amount), 0)          AS s_total,
      COUNT(*)::INT                           AS inv_cnt
    FROM invoices
    WHERE org_id = p_org_id
      AND invoice_type = 'sales_invoice'
      AND status != 'cancelled'
      AND invoice_date BETWEEN p_start_date AND p_end_date
    GROUP BY 1
  ),
  pur_agg AS (
    SELECT
      date_trunc(v_trunc, bill_date)::DATE AS b_date,
      COALESCE(SUM(total_amount), 0)       AS p_total
    FROM purchase_bills
    WHERE org_id = p_org_id
      AND purchase_type = 'purchase_bill'
      AND status != 'cancelled'
      AND bill_date BETWEEN p_start_date AND p_end_date
    GROUP BY 1
  ),
  all_dates AS (
    SELECT b_date FROM sales_agg
    UNION
    SELECT b_date FROM pur_agg
  )
  SELECT
    d.b_date                                         AS bucket_date,
    CASE v_trunc
      WHEN 'day'     THEN TO_CHAR(d.b_date, 'DD Mon')
      WHEN 'week'    THEN 'Wk ' || TO_CHAR(d.b_date, 'IW')
      WHEN 'month'   THEN TO_CHAR(d.b_date, 'Mon YY')
      WHEN 'quarter' THEN 'Q' || TO_CHAR(d.b_date, 'Q YY')
    END                                              AS bucket_label,
    COALESCE(s.s_total, 0)::NUMERIC(14, 2)           AS sales_total,
    COALESCE(p.p_total, 0)::NUMERIC(14, 2)           AS purchase_total,
    COALESCE(s.inv_cnt, 0)                           AS invoice_count
  FROM all_dates d
  LEFT JOIN sales_agg s ON s.b_date = d.b_date
  LEFT JOIN pur_agg   p ON p.b_date = d.b_date
  ORDER BY d.b_date ASC;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. RPC: get_latest_transactions(p_org_id UUID, p_limit INT DEFAULT 10)
--    Unified feed across Sales Invoices, Purchase Bills, and Expenses.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_latest_transactions(
  p_org_id UUID,
  p_limit  INT DEFAULT 10
)
RETURNS TABLE (
  txn_id      UUID,
  txn_date    DATE,
  txn_no      TEXT,
  party_name  TEXT,
  txn_type    TEXT,
  amount      NUMERIC(14, 2),
  status      TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF get_user_role_in_org(p_org_id) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN QUERY
  SELECT * FROM (
    SELECT
      i.id                                    AS txn_id,
      i.invoice_date                          AS txn_date,
      i.invoice_no                            AS txn_no,
      COALESCE(p.name, 'Walk-in Customer')    AS party_name,
      CASE i.invoice_type
        WHEN 'sales_invoice'    THEN 'Sales Invoice'
        WHEN 'quotation'        THEN 'Quotation'
        WHEN 'delivery_challan' THEN 'Delivery Challan'
        WHEN 'sales_return'     THEN 'Sales Return'
      END                                     AS txn_type,
      i.total_amount                          AS amount,
      i.status::TEXT                          AS status
    FROM invoices i
    LEFT JOIN parties p ON p.id = i.party_id
    WHERE i.org_id = p_org_id

    UNION ALL

    SELECT
      pb.id                                   AS txn_id,
      pb.bill_date                            AS txn_date,
      pb.bill_no                              AS txn_no,
      COALESCE(p.name, 'Supplier')            AS party_name,
      CASE pb.purchase_type
        WHEN 'purchase_bill'   THEN 'Purchase Bill'
        WHEN 'purchase_order'  THEN 'Purchase Order'
        WHEN 'purchase_return' THEN 'Purchase Return'
      END                                     AS txn_type,
      pb.total_amount                         AS amount,
      pb.status::TEXT                         AS status
    FROM purchase_bills pb
    LEFT JOIN parties p ON p.id = pb.party_id
    WHERE pb.org_id = p_org_id

    UNION ALL

    SELECT
      e.id                                    AS txn_id,
      e.expense_date                          AS txn_date,
      e.expense_no                            AS txn_no,
      COALESCE(e.vendor_name, e.category::TEXT) AS party_name,
      'Expense'                               AS txn_type,
      e.total_amount                          AS amount,
      'paid'::TEXT                            AS status
    FROM expenses e
    WHERE e.org_id = p_org_id
  ) unified
  ORDER BY txn_date DESC, txn_no DESC
  LIMIT p_limit;
END;
$$;

-- ---------------------------------------------------------------------------
-- GRANTS
-- ---------------------------------------------------------------------------

GRANT EXECUTE ON FUNCTION get_dashboard_summary(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_sales_overview_series(UUID, DATE, DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_latest_transactions(UUID, INT) TO authenticated;
