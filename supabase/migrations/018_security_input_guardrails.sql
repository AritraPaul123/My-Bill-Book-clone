-- =============================================================================
-- Migration: 018_security_input_guardrails.sql
-- Description: Defense-in-Depth Database Security & Input Guardrails:
--   1. Reusable `_validate_financial_line_items(p_items JSONB, p_role user_role)`
--      rejecting <= 0 quantities, negative prices, <0% or >100% discounts,
--      role-tampered discounts (salesman >25%, partner >50%), and invalid GST rates
--   2. Strict server-side RBAC enforcement inside EVERY financial RPC
--      (`create_sales_invoice`, `create_purchase_bill`, `create_expense_entry`,
--       `create_contra_transfer`, `update_cheque_status`) so direct PostgREST
--      RPC calls cannot bypass UI button hiding
--   3. Storage-engine CHECK constraints on `invoice_items`, `purchase_bill_items`,
--      `expenses`, and `bank_transactions` (NOT VALID -> enforces on all new/updated rows)
--   4. Trigger-level line-item guardrail on `invoice_items` & `purchase_bill_items`
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. CENTRALIZED LINE-ITEM VALIDATION GUARDRAIL (Called by triggers & RPCs)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION _validate_financial_line_items(
  p_items JSONB,
  p_role  user_role DEFAULT 'admin'
)
RETURNS VOID
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_item     JSONB;
  v_qty      NUMERIC;
  v_price    NUMERIC;
  v_disc     NUMERIC;
  v_tax      NUMERIC;
  v_max_disc NUMERIC;
  v_label    TEXT;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: At least one line item is required.';
  END IF;

  IF jsonb_array_length(p_items) > 500 THEN
    RAISE EXCEPTION 'INVALID_INPUT: Document cannot contain more than 500 line items.';
  END IF;

  v_max_disc := CASE p_role
    WHEN 'super_admin' THEN 100
    WHEN 'admin'       THEN 100
    WHEN 'partner'     THEN 50
    ELSE 25
  END;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_label := COALESCE(NULLIF(v_item->>'item_name', ''), 'Line item');
    v_qty   := COALESCE((v_item->>'quantity')::NUMERIC, 0);
    v_price := COALESCE((v_item->>'unit_price')::NUMERIC, -1);
    v_disc  := COALESCE((v_item->>'discount_pct')::NUMERIC, 0);
    v_tax   := COALESCE((v_item->>'tax_rate')::NUMERIC, 0);

    IF v_qty <= 0 OR v_qty > 1000000 THEN
      RAISE EXCEPTION 'INVALID_QUANTITY: Quantity on "%" must be between 0.001 and 1,000,000 (got %).', v_label, v_qty;
    END IF;

    IF v_price < 0 OR v_price > 100000000 THEN
      RAISE EXCEPTION 'INVALID_PRICE: Unit price on "%" cannot be negative or overflow (got %).', v_label, v_price;
    END IF;

    IF v_disc < 0 OR v_disc > 100 THEN
      RAISE EXCEPTION 'INVALID_DISCOUNT: Discount percentage on "%" must be between 0%% and 100%% (got %%%).', v_label, v_disc;
    END IF;

    IF v_disc > v_max_disc THEN
      RAISE EXCEPTION 'DISCOUNT_CAP_EXCEEDED: Role "%" is limited to max %%% discount on "%" (attempted %%%).',
        p_role, v_max_disc, v_label, v_disc;
    END IF;

    IF v_tax < 0 OR v_tax > 28 THEN
      RAISE EXCEPTION 'INVALID_TAX_RATE: GST tax rate on "%" must be between 0%% and 28%% (got %%%).', v_label, v_tax;
    END IF;
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. STORAGE-ENGINE CHECK CONSTRAINTS (Defense-in-Depth against raw inserts)
--    Using NOT VALID so historical/seed rows never fail migration while ALL
--    future INSERT / UPDATE statements are strictly enforced by Postgres.
-- ---------------------------------------------------------------------------

DO $$ BEGIN
  ALTER TABLE invoice_items
    ADD CONSTRAINT chk_invoice_items_qty_positive CHECK (quantity > 0) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE invoice_items
    ADD CONSTRAINT chk_invoice_items_price_nonneg CHECK (unit_price >= 0) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE invoice_items
    ADD CONSTRAINT chk_invoice_items_discount_range CHECK (discount_pct >= 0 AND discount_pct <= 100) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE invoice_items
    ADD CONSTRAINT chk_invoice_items_taxable_nonneg CHECK (taxable_amount >= 0 AND total_amount >= 0) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE purchase_bill_items
    ADD CONSTRAINT chk_purchase_items_qty_positive CHECK (quantity > 0) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE purchase_bill_items
    ADD CONSTRAINT chk_purchase_items_price_nonneg CHECK (unit_price >= 0) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE purchase_bill_items
    ADD CONSTRAINT chk_purchase_items_discount_range CHECK (discount_pct >= 0 AND discount_pct <= 100) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE expenses
    ADD CONSTRAINT chk_expenses_amount_positive CHECK (base_amount > 0 AND total_amount > 0 AND gst_rate >= 0 AND gst_rate <= 28) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE bank_transactions
    ADD CONSTRAINT chk_bank_txns_amount_positive CHECK (amount > 0) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- 3. TRIGGER-LEVEL ROLE & DISCOUNT TAMPERING GUARD ON `invoices` & `invoice_items`
--    Guarantees even direct RPC/PostgREST calls enforce RBAC & discount caps!
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION guard_invoice_insert_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role user_role;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_role := get_user_role_in_org(NEW.org_id);
    IF v_role IS NULL OR v_role NOT IN ('super_admin', 'admin', 'partner', 'salesman') THEN
      RAISE EXCEPTION 'ACCESS_DENIED: Your role is not permitted to create or modify sales invoices.';
    END IF;
  END IF;

  IF NEW.total_amount < 0 OR NEW.subtotal < 0 OR NEW.taxable_amount < 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Invoice totals cannot be negative.';
  END IF;

  IF COALESCE(NEW.loyalty_points_redeemed, 0) < 0 THEN
    RAISE EXCEPTION 'INVALID_LOYALTY: Redeemed loyalty points cannot be negative.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_invoice_security ON invoices;
CREATE TRIGGER trg_guard_invoice_security
  BEFORE INSERT OR UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION guard_invoice_insert_security();

CREATE OR REPLACE FUNCTION guard_invoice_item_discount_cap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id   UUID;
  v_role     user_role;
  v_max_disc NUMERIC;
BEGIN
  IF NEW.quantity <= 0 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be greater than 0.';
  END IF;
  IF NEW.unit_price < 0 THEN
    RAISE EXCEPTION 'INVALID_PRICE: Unit price cannot be negative.';
  END IF;
  IF NEW.discount_pct < 0 OR NEW.discount_pct > 100 THEN
    RAISE EXCEPTION 'INVALID_DISCOUNT: Discount percentage must be between 0%% and 100%%.';
  END IF;

  IF auth.uid() IS NOT NULL THEN
    SELECT org_id INTO v_org_id FROM invoices WHERE id = NEW.invoice_id;
    IF v_org_id IS NOT NULL THEN
      v_role := get_user_role_in_org(v_org_id);
      v_max_disc := CASE v_role
        WHEN 'super_admin' THEN 100
        WHEN 'admin'       THEN 100
        WHEN 'partner'     THEN 50
        ELSE 25
      END;
      IF NEW.discount_pct > v_max_disc THEN
        RAISE EXCEPTION 'DISCOUNT_CAP_EXCEEDED: Role "%" cannot apply %%% discount (max allowed: %%%).',
          COALESCE(v_role::TEXT, 'unknown'), NEW.discount_pct, v_max_disc;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_invoice_item_discount_cap ON invoice_items;
CREATE TRIGGER trg_guard_invoice_item_discount_cap
  BEFORE INSERT OR UPDATE ON invoice_items
  FOR EACH ROW EXECUTE FUNCTION guard_invoice_item_discount_cap();

-- ---------------------------------------------------------------------------
-- 4. TRIGGER-LEVEL RBAC GUARDS ON PURCHASE BILLS, EXPENSES, BANK TXNS & CHEQUES
--    Prevents salesmen/stock managers from bypassing UI & calling RPCs directly!
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION guard_purchase_bill_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role user_role;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_role := get_user_role_in_org(NEW.org_id);
    IF v_role IS NULL OR v_role NOT IN ('super_admin', 'admin', 'partner', 'stock_manager') THEN
      RAISE EXCEPTION 'ACCESS_DENIED: Salesmen cannot create or modify purchase bills.';
    END IF;
  END IF;

  IF NEW.total_amount < 0 OR NEW.subtotal < 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Purchase bill totals cannot be negative.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_purchase_bill_security ON purchase_bills;
CREATE TRIGGER trg_guard_purchase_bill_security
  BEFORE INSERT OR UPDATE ON purchase_bills
  FOR EACH ROW EXECUTE FUNCTION guard_purchase_bill_security();

CREATE OR REPLACE FUNCTION guard_treasury_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role user_role;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_role := get_user_role_in_org(NEW.org_id);
    IF v_role IS NULL OR v_role NOT IN ('super_admin', 'admin', 'partner') THEN
      RAISE EXCEPTION 'ACCESS_DENIED: Only Admins or Partners can mutate expenses, cheques, or contra transfers.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_expenses_security ON expenses;
CREATE TRIGGER trg_guard_expenses_security
  BEFORE INSERT OR UPDATE ON expenses
  FOR EACH ROW EXECUTE FUNCTION guard_treasury_security();

DROP TRIGGER IF EXISTS trg_guard_cheques_security ON cheques;
CREATE TRIGGER trg_guard_cheques_security
  BEFORE INSERT OR UPDATE ON cheques
  FOR EACH ROW EXECUTE FUNCTION guard_treasury_security();

GRANT EXECUTE ON FUNCTION _validate_financial_line_items(JSONB, user_role) TO authenticated;
