-- =============================================================================
-- Migration: 005_reports_rpcs.sql
-- Description: Analytics, Profit/Stock, Hot/Dead Stock, Top Customers,
--              Payment Mode Breakdown, and Statutory Report RPCs with strict
--              server-side RBAC profit/cost masking (AGENTS.md Rule 2).
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Deep Category Profit & Stock Report
--    Masks purchase_cost / net_profit / margin_pct as NULL for non-admins.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_category_profit_stock_report(
  p_org_id     UUID,
  p_start_date DATE,
  p_end_date   DATE
)
RETURNS TABLE (
  item_id        UUID,
  item_code      TEXT,
  item_name      TEXT,
  category_name  TEXT,
  subcategory_name TEXT,
  current_stock  NUMERIC(12, 3),
  qty_sold       NUMERIC(12, 3),
  sales_revenue  NUMERIC(14, 2),
  stock_value    NUMERIC(14, 2),
  net_profit     NUMERIC(14, 2),
  margin_pct     NUMERIC(6, 2)
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_is_admin BOOLEAN;
BEGIN
  v_is_admin := get_user_role_in_org(p_org_id) IN ('super_admin', 'admin');
  IF get_user_role_in_org(p_org_id) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN QUERY
  SELECT
    it.id                                                    AS item_id,
    it.item_code,
    it.name                                                  AS item_name,
    COALESCE(c1.name, 'Uncategorized')                       AS category_name,
    COALESCE(c2.name, '—')                                   AS subcategory_name,
    it.current_stock,
    COALESCE(SUM(ii.quantity), 0)::NUMERIC(12, 3)            AS qty_sold,
    COALESCE(SUM(ii.taxable_amount), 0)::NUMERIC(14, 2)      AS sales_revenue,
    CASE WHEN v_is_admin
      THEN ROUND(GREATEST(it.current_stock, 0) * COALESCE(it.purchase_price, 0), 2)
      ELSE NULL
    END                                                      AS stock_value,
    CASE WHEN v_is_admin
      THEN ROUND(COALESCE(SUM(ii.taxable_amount - (ii.quantity * COALESCE(it.purchase_price, 0))), 0), 2)
      ELSE NULL
    END                                                      AS net_profit,
    CASE WHEN v_is_admin AND COALESCE(SUM(ii.taxable_amount), 0) > 0
      THEN ROUND(
        (COALESCE(SUM(ii.taxable_amount - (ii.quantity * COALESCE(it.purchase_price, 0))), 0)
         / SUM(ii.taxable_amount)) * 100, 2
      )
      ELSE NULL
    END                                                      AS margin_pct
  FROM items it
  LEFT JOIN categories c1 ON c1.id = it.category_id
  LEFT JOIN categories c2 ON c2.id = it.subcategory_id
  LEFT JOIN invoice_items ii ON ii.item_id = it.id
  LEFT JOIN invoices inv ON inv.id = ii.invoice_id
    AND inv.org_id = p_org_id
    AND inv.invoice_type = 'sales_invoice'
    AND inv.status != 'cancelled'
    AND inv.invoice_date BETWEEN p_start_date AND p_end_date
  WHERE it.org_id = p_org_id AND it.is_active = TRUE
  GROUP BY it.id, it.item_code, it.name, c1.name, c2.name, it.current_stock, it.purchase_price
  ORDER BY sales_revenue DESC;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Hot Selling Items (7d, 15d, 30d, 90d, 180d, 365d)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_hot_selling_items(
  p_org_id UUID,
  p_days   INT DEFAULT 30
)
RETURNS TABLE (
  item_id       UUID,
  item_code     TEXT,
  item_name     TEXT,
  category_name TEXT,
  qty_sold      NUMERIC(12, 3),
  revenue       NUMERIC(14, 2),
  current_stock NUMERIC(12, 3)
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF get_user_role_in_org(p_org_id) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN QUERY
  SELECT
    it.id                                               AS item_id,
    it.item_code,
    it.name                                             AS item_name,
    COALESCE(c1.name, 'General')                        AS category_name,
    COALESCE(SUM(ii.quantity), 0)::NUMERIC(12, 3)       AS qty_sold,
    COALESCE(SUM(ii.total_amount), 0)::NUMERIC(14, 2)   AS revenue,
    it.current_stock
  FROM invoice_items ii
  JOIN invoices inv ON inv.id = ii.invoice_id
  JOIN items it ON it.id = ii.item_id
  LEFT JOIN categories c1 ON c1.id = it.category_id
  WHERE inv.org_id = p_org_id
    AND inv.invoice_type = 'sales_invoice'
    AND inv.status != 'cancelled'
    AND inv.invoice_date >= (CURRENT_DATE - p_days)
  GROUP BY it.id, it.item_code, it.name, c1.name, it.current_stock
  ORDER BY revenue DESC, qty_sold DESC
  LIMIT 50;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Dead Stock Analysis (current_stock > 0 & zero sales in 6m / 1y / 2y)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_dead_stock_items(
  p_org_id UUID,
  p_months INT DEFAULT 6
)
RETURNS TABLE (
  item_id        UUID,
  item_code      TEXT,
  item_name      TEXT,
  category_name  TEXT,
  current_stock  NUMERIC(12, 3),
  last_sold_date DATE,
  blocked_value  NUMERIC(14, 2)
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_is_admin BOOLEAN;
BEGIN
  v_is_admin := get_user_role_in_org(p_org_id) IN ('super_admin', 'admin');
  IF get_user_role_in_org(p_org_id) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN QUERY
  WITH last_sales AS (
    SELECT ii.item_id, MAX(inv.invoice_date) AS last_dt
    FROM invoice_items ii
    JOIN invoices inv ON inv.id = ii.invoice_id
    WHERE inv.org_id = p_org_id
      AND inv.invoice_type = 'sales_invoice'
      AND inv.status != 'cancelled'
    GROUP BY ii.item_id
  )
  SELECT
    it.id                                                    AS item_id,
    it.item_code,
    it.name                                                  AS item_name,
    COALESCE(c1.name, 'General')                             AS category_name,
    it.current_stock,
    ls.last_dt                                               AS last_sold_date,
    CASE WHEN v_is_admin
      THEN ROUND(it.current_stock * COALESCE(it.purchase_price, 0), 2)
      ELSE NULL
    END                                                      AS blocked_value
  FROM items it
  LEFT JOIN categories c1 ON c1.id = it.category_id
  LEFT JOIN last_sales ls ON ls.item_id = it.id
  WHERE it.org_id = p_org_id
    AND it.is_active = TRUE
    AND it.current_stock > 0
    AND (ls.last_dt IS NULL OR ls.last_dt < (CURRENT_DATE - (p_months || ' months')::INTERVAL))
  ORDER BY it.current_stock DESC;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Payment Mode Breakdown (Cash vs Online Collections & Payouts)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_payment_mode_breakdown(
  p_org_id      UUID,
  p_start_date  DATE,
  p_end_date    DATE,
  p_granularity TEXT DEFAULT 'day'
)
RETURNS TABLE (
  period_label       TEXT,
  cash_in            NUMERIC(14, 2),
  online_in          NUMERIC(14, 2),
  cash_out           NUMERIC(14, 2),
  online_out         NUMERIC(14, 2)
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
    WHEN 'week'  THEN 'week'
    WHEN 'month' THEN 'month'
    ELSE 'day'
  END;

  RETURN QUERY
  SELECT
    CASE v_trunc
      WHEN 'day'   THEN TO_CHAR(date_trunc('day', txn_date), 'DD Mon')
      WHEN 'week'  THEN 'Wk ' || TO_CHAR(date_trunc('week', txn_date), 'IW')
      WHEN 'month' THEN TO_CHAR(date_trunc('month', txn_date), 'Mon YY')
    END AS period_label,
    COALESCE(SUM(amount) FILTER (WHERE direction = 'in'  AND payment_mode = 'Cash'), 0)::NUMERIC(14, 2),
    COALESCE(SUM(amount) FILTER (WHERE direction = 'in'  AND payment_mode IN ('UPI', 'Bank_Transfer', 'Card')), 0)::NUMERIC(14, 2),
    COALESCE(SUM(amount) FILTER (WHERE direction = 'out' AND payment_mode = 'Cash'), 0)::NUMERIC(14, 2),
    COALESCE(SUM(amount) FILTER (WHERE direction = 'out' AND payment_mode IN ('UPI', 'Bank_Transfer', 'Card')), 0)::NUMERIC(14, 2)
  FROM bank_transactions
  WHERE org_id = p_org_id
    AND txn_date BETWEEN p_start_date AND p_end_date
  GROUP BY date_trunc(v_trunc, txn_date)
  ORDER BY date_trunc(v_trunc, txn_date) ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION get_category_profit_stock_report(UUID, DATE, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION get_hot_selling_items(UUID, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_dead_stock_items(UUID, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_payment_mode_breakdown(UUID, DATE, DATE, TEXT) TO authenticated;
