-- =============================================================================
-- Migration: 020_delivery_custom_staff_bulk_pack_units.sql
-- Description:
--   1. Delivery Boy user role (`delivery_boy`) added to `user_role` enum
--   2. Custom Staff Category Builder (`staff_categories`) & per-staff
--      selectable access (`custom_permissions`, `staff_category_id`) on
--      `organization_members` and `staff_invitations` (Rule 2 enforced!)
--   3. Pack-to-Unit Bulk Purchase -> Individual Unit Sale columns on `items`,
--      `purchase_bill_items`, and `invoice_items` (`purchase_unit`,
--      `units_per_pack`, admin-masked `pack_purchase_price`,
--      `unit_conversion_factor`, `base_quantity`)
--   4. Multiple Phone Numbers (`additional_phones` JSONB) on `parties`
--   5. Updated `get_items_for_role()`, `create_purchase_bill()`, and
--      `create_sales_invoice()` for atomic pack-to-unit stock conversion
--   6. Atomic Bulk Item RPCs: `bulk_upsert_items()`, `bulk_update_items()`,
--      and `bulk_soft_delete_items()`
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. ADD `delivery_boy` ROLE TO `user_role` ENUM
-- ---------------------------------------------------------------------------
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'delivery_boy';

-- ---------------------------------------------------------------------------
-- 2. CUSTOM STAFF CATEGORY BUILDER & SELECTABLE PER-STAFF ACCESS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS staff_categories (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id      UUID        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name        TEXT        NOT NULL,
  description TEXT,
  base_role   user_role   NOT NULL DEFAULT 'salesman',
  permissions JSONB       NOT NULL DEFAULT '{}'::jsonb,
  color       TEXT        NOT NULL DEFAULT 'indigo',
  is_system   BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, name)
);

CREATE INDEX IF NOT EXISTS idx_staff_categories_org_id ON staff_categories(org_id);

ALTER TABLE staff_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view staff_categories" ON staff_categories;
CREATE POLICY "Org members can view staff_categories"
  ON staff_categories FOR SELECT
  USING (org_id IN (SELECT get_user_org_ids()));

DROP POLICY IF EXISTS "Admins can manage staff_categories" ON staff_categories;
CREATE POLICY "Admins can manage staff_categories"
  ON staff_categories FOR ALL
  USING (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id)::TEXT IN ('super_admin', 'admin')
  )
  WITH CHECK (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id)::TEXT IN ('super_admin', 'admin')
  );

-- Enforce AGENTS.md Rule 2 at DB trigger level: non-admin custom categories can
-- NEVER grant `view_purchase_price = true`.
CREATE OR REPLACE FUNCTION guard_staff_category_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.base_role::TEXT NOT IN ('super_admin', 'admin') THEN
    NEW.permissions := jsonb_set(
      COALESCE(NEW.permissions, '{}'::jsonb),
      '{view_purchase_price}',
      'false'::jsonb,
      TRUE
    );
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_staff_category_security ON staff_categories;
CREATE TRIGGER trg_guard_staff_category_security
  BEFORE INSERT OR UPDATE ON staff_categories
  FOR EACH ROW EXECUTE FUNCTION guard_staff_category_security();

-- Extend organization_members & staff_invitations with category + per-staff permissions
ALTER TABLE organization_members
  ADD COLUMN IF NOT EXISTS staff_category_id  UUID REFERENCES staff_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custom_permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS full_name          TEXT,
  ADD COLUMN IF NOT EXISTS phone              TEXT;

ALTER TABLE staff_invitations
  ADD COLUMN IF NOT EXISTS staff_category_id  UUID REFERENCES staff_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custom_permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS phone              TEXT;

-- Guard per-staff custom_permissions so Rule 2 can NEVER be bypassed
CREATE OR REPLACE FUNCTION guard_member_custom_permissions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role::TEXT NOT IN ('super_admin', 'admin') THEN
    NEW.custom_permissions := jsonb_set(
      COALESCE(NEW.custom_permissions, '{}'::jsonb),
      '{view_purchase_price}',
      'false'::jsonb,
      TRUE
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_org_member_permissions ON organization_members;
CREATE TRIGGER trg_guard_org_member_permissions
  BEFORE INSERT OR UPDATE ON organization_members
  FOR EACH ROW EXECUTE FUNCTION guard_member_custom_permissions();

-- ---------------------------------------------------------------------------
-- 3. PACK-TO-UNIT (BULK PURCHASE -> INDIVIDUAL SALE) COLUMNS
-- ---------------------------------------------------------------------------
ALTER TABLE items
  ADD COLUMN IF NOT EXISTS purchase_unit       TEXT,
  ADD COLUMN IF NOT EXISTS units_per_pack      NUMERIC(12, 3) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS pack_purchase_price NUMERIC(14, 2);

DO $$ BEGIN
  ALTER TABLE items
    ADD CONSTRAINT chk_items_units_per_pack_positive CHECK (units_per_pack > 0) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN items.purchase_unit       IS 'Optional bulk/pack purchase unit (e.g. BOX, CARTON, PACK, CASE, DOZEN). Stock is always stored in base selling `unit`.';
COMMENT ON COLUMN items.units_per_pack      IS 'Number of base selling units inside 1 purchase_unit (e.g. 12 PCS per 1 BOX).';
COMMENT ON COLUMN items.pack_purchase_price IS 'SENSITIVE (AGENTS.md Rule 2): Bulk purchase cost per pack. Strictly masked to NULL for non-admins.';

ALTER TABLE purchase_bill_items
  ADD COLUMN IF NOT EXISTS unit_conversion_factor NUMERIC(12, 3) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS base_quantity          NUMERIC(14, 3);

ALTER TABLE invoice_items
  ADD COLUMN IF NOT EXISTS unit_conversion_factor NUMERIC(12, 3) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS base_quantity          NUMERIC(14, 3);

-- ---------------------------------------------------------------------------
-- 4. MULTIPLE PHONE NUMBERS ON PARTIES (CUSTOMERS & SUPPLIERS)
-- ---------------------------------------------------------------------------
ALTER TABLE parties
  ADD COLUMN IF NOT EXISTS additional_phones JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN parties.additional_phones IS 'Array of additional contact numbers [{ "label": "WhatsApp", "number": "+91 ..." }].';

-- ---------------------------------------------------------------------------
-- 5. RECREATE `get_items_for_role(p_org_id UUID)` WITH PACK FIELDS + RULE 2 MASKING
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS get_items_for_role(UUID);

CREATE OR REPLACE FUNCTION get_items_for_role(p_org_id UUID)
RETURNS TABLE (
  id                   UUID,
  org_id               UUID,
  category_id          UUID,
  subcategory_id       UUID,
  sub_subcategory_id   UUID,
  item_code            TEXT,
  name                 TEXT,
  hsn_sac              TEXT,
  unit                 TEXT,
  purchase_unit        TEXT,
  units_per_pack       NUMERIC,
  sale_price           NUMERIC,
  purchase_price       NUMERIC,
  pack_purchase_price  NUMERIC,
  dummy_purchase_price NUMERIC,
  tax_rate             NUMERIC,
  current_stock        NUMERIC,
  low_stock_alert      NUMERIC,
  description          TEXT,
  image_url            TEXT,
  is_public_storefront BOOLEAN,
  is_active            BOOLEAN,
  created_at           TIMESTAMPTZ,
  updated_at           TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role       user_role;
  v_show_dummy BOOLEAN;
  v_is_admin   BOOLEAN;
BEGIN
  SELECT om.role
  INTO   v_role
  FROM   organization_members om
  WHERE  om.org_id    = p_org_id
    AND  om.user_id   = auth.uid()
    AND  om.is_active = TRUE
  LIMIT 1;

  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Access denied: not an active member of this organization.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_is_admin := v_role::TEXT IN ('super_admin', 'admin');

  SELECT COALESCE(o.show_dummy_purchase_price, FALSE)
  INTO   v_show_dummy
  FROM   organizations o
  WHERE  o.id = p_org_id;

  RETURN QUERY
  SELECT
    i.id,
    i.org_id,
    i.category_id,
    i.subcategory_id,
    i.sub_subcategory_id,
    i.item_code,
    i.name,
    i.hsn_sac,
    i.unit,
    i.purchase_unit,
    COALESCE(i.units_per_pack, 1) AS units_per_pack,
    i.sale_price,
    -- AGENTS.md Rule 2: strictly mask both purchase_price and pack_purchase_price
    CASE WHEN v_is_admin THEN i.purchase_price ELSE NULL END      AS purchase_price,
    CASE WHEN v_is_admin THEN i.pack_purchase_price ELSE NULL END AS pack_purchase_price,
    CASE
      WHEN v_is_admin   THEN NULL
      WHEN v_show_dummy THEN i.dummy_purchase_price
      ELSE NULL
    END                                                           AS dummy_purchase_price,
    i.tax_rate,
    i.current_stock,
    i.low_stock_alert,
    i.description,
    i.image_url,
    i.is_public_storefront,
    i.is_active,
    i.created_at,
    i.updated_at
  FROM items i
  WHERE i.org_id     = p_org_id
    AND i.is_active  = TRUE
    AND i.deleted_at IS NULL
  ORDER BY i.name;
END;
$$;

GRANT EXECUTE ON FUNCTION get_items_for_role(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. ATOMIC PACK-AWARE `create_purchase_bill(payload JSONB)`
--    Converts bulk pack purchases (e.g. 5 BOX × 12 PCS/BOX) into +60 PCS
--    base stock atomically with deadlock-free sorted `FOR UPDATE` row locks.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_purchase_bill(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id          UUID;
  v_party_id        UUID;
  v_pur_type        purchase_type;
  v_is_interstate   BOOLEAN;
  v_payment_mode    payment_mode;
  v_caller_role     user_role;

  v_subtotal        NUMERIC(14, 2) := 0;
  v_discount_amount NUMERIC(14, 2) := 0;
  v_taxable_amount  NUMERIC(14, 2) := 0;
  v_cgst_amount     NUMERIC(14, 2) := 0;
  v_sgst_amount     NUMERIC(14, 2) := 0;
  v_igst_amount     NUMERIC(14, 2) := 0;
  v_total_tax       NUMERIC(14, 2) := 0;
  v_total_amount    NUMERIC(14, 2) := 0;
  v_amount_paid     NUMERIC(14, 2) := 0;

  v_bill_id         UUID;
  v_bill_no         TEXT;
  v_prefix          TEXT;
  v_item            JSONB;
  v_stock_req       RECORD;
  v_item_qty        NUMERIC(12, 3);
  v_conv_factor     NUMERIC(12, 3);
  v_base_qty        NUMERIC(14, 3);
  v_item_taxable    NUMERIC(14, 2);
  v_item_cgst_rate  NUMERIC(5, 2);
  v_item_sgst_rate  NUMERIC(5, 2);
  v_item_igst_rate  NUMERIC(5, 2);
  v_item_cgst       NUMERIC(14, 2);
  v_item_sgst       NUMERIC(14, 2);
  v_item_igst       NUMERIC(14, 2);
  v_item_tax_total  NUMERIC(14, 2);
  v_item_total      NUMERIC(14, 2);
  v_item_line_sub   NUMERIC(14, 2);
  v_item_disc       NUMERIC(14, 2);

  v_party_balance   NUMERIC(14, 2);
  v_running_balance NUMERIC(14, 2);
  v_sort_order      INT := 0;
  v_count           INT;
BEGIN
  v_org_id        := (payload->>'org_id')::UUID;
  v_party_id      := NULLIF(payload->>'party_id', '')::UUID;
  v_pur_type      := COALESCE((payload->>'purchase_type')::purchase_type, 'purchase_bill');
  v_is_interstate := COALESCE((payload->>'is_interstate')::BOOLEAN, FALSE);

  IF auth.uid() IS NOT NULL THEN
    v_caller_role := get_user_role_in_org(v_org_id);
    IF v_caller_role IS NULL OR v_caller_role::TEXT NOT IN ('super_admin', 'admin', 'partner', 'stock_manager') THEN
      RAISE EXCEPTION 'ACCESS_DENIED: Your role is not authorized to record purchase bills.';
    END IF;
    PERFORM _validate_financial_line_items(payload->'items', v_caller_role);
  ELSE
    PERFORM _validate_financial_line_items(payload->'items', 'admin');
  END IF;

  BEGIN
    v_payment_mode := (payload->>'payment_mode')::payment_mode;
  EXCEPTION WHEN invalid_text_representation THEN
    v_payment_mode := NULL;
  END;

  -- Deadlock-free sorted row locks & pack-to-unit stock mutations
  IF v_pur_type <> 'purchase_order' THEN
    FOR v_stock_req IN
      SELECT
        (elem->>'item_id')::UUID AS item_id,
        SUM(
          (elem->>'quantity')::NUMERIC
          * GREATEST(COALESCE((elem->>'unit_conversion_factor')::NUMERIC, 1), 0.001)
        ) AS total_base_qty,
        MAX(GREATEST(COALESCE((elem->>'unit_conversion_factor')::NUMERIC, 1), 0.001)) AS max_factor,
        MAX((elem->>'unit_price')::NUMERIC) AS latest_price
      FROM jsonb_array_elements(payload->'items') AS elem
      WHERE NULLIF(elem->>'item_id', '') IS NOT NULL
      GROUP BY (elem->>'item_id')::UUID
      ORDER BY (elem->>'item_id')::UUID ASC
    LOOP
      PERFORM id FROM items
      WHERE id = v_stock_req.item_id AND org_id = v_org_id AND deleted_at IS NULL
      FOR UPDATE;

      IF FOUND THEN
        IF v_pur_type = 'purchase_return' THEN
          UPDATE items
          SET current_stock = GREATEST(0, current_stock - v_stock_req.total_base_qty),
              version       = version + 1,
              updated_at    = NOW()
          WHERE id = v_stock_req.item_id AND org_id = v_org_id;
        ELSE
          UPDATE items
          SET current_stock       = current_stock + v_stock_req.total_base_qty,
              purchase_price      = CASE
                WHEN v_stock_req.latest_price > 0
                  THEN ROUND(v_stock_req.latest_price / v_stock_req.max_factor, 2)
                ELSE purchase_price
              END,
              pack_purchase_price = CASE
                WHEN v_stock_req.max_factor > 1 AND v_stock_req.latest_price > 0
                  THEN v_stock_req.latest_price
                ELSE pack_purchase_price
              END,
              version             = version + 1,
              updated_at          = NOW()
          WHERE id = v_stock_req.item_id AND org_id = v_org_id;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- Auto bill number
  v_prefix := CASE v_pur_type
    WHEN 'purchase_bill'   THEN 'PB'
    WHEN 'purchase_order'  THEN 'PO'
    WHEN 'purchase_return' THEN 'PRN'
    ELSE 'PB'
  END;
  SELECT COUNT(*) + 1 INTO v_count FROM purchase_bills
    WHERE org_id = v_org_id AND purchase_type = v_pur_type;
  v_bill_no := v_prefix || '-' || TO_CHAR(CURRENT_DATE, 'YYMM') || '-' || LPAD(v_count::TEXT, 4, '0');

  -- Compute monetary totals (price is per purchased unit — e.g. per BOX when buying packs)
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    v_item_qty      := (v_item->>'quantity')::NUMERIC;
    v_item_line_sub := ROUND(v_item_qty * (v_item->>'unit_price')::NUMERIC, 2);
    v_item_disc     := ROUND(v_item_line_sub * COALESCE((v_item->>'discount_pct')::NUMERIC, 0) / 100, 2);
    v_item_taxable  := v_item_line_sub - v_item_disc;

    IF v_is_interstate THEN
      v_item_cgst_rate := 0; v_item_sgst_rate := 0;
      v_item_igst_rate := COALESCE((v_item->>'tax_rate')::NUMERIC, 0);
      v_item_cgst := 0; v_item_sgst := 0;
      v_item_igst := ROUND(v_item_taxable * v_item_igst_rate / 100, 2);
    ELSE
      v_item_cgst_rate := ROUND(COALESCE((v_item->>'tax_rate')::NUMERIC, 0) / 2, 2);
      v_item_sgst_rate := v_item_cgst_rate;
      v_item_igst_rate := 0;
      v_item_cgst := ROUND(v_item_taxable * v_item_cgst_rate / 100, 2);
      v_item_sgst := v_item_cgst;
      v_item_igst := 0;
    END IF;

    v_item_tax_total := v_item_cgst + v_item_sgst + v_item_igst;
    v_item_total     := v_item_taxable + v_item_tax_total;

    v_subtotal        := v_subtotal        + v_item_line_sub;
    v_discount_amount := v_discount_amount + v_item_disc;
    v_taxable_amount  := v_taxable_amount  + v_item_taxable;
    v_cgst_amount     := v_cgst_amount     + v_item_cgst;
    v_sgst_amount     := v_sgst_amount     + v_item_sgst;
    v_igst_amount     := v_igst_amount     + v_item_igst;
    v_total_tax       := v_total_tax       + v_item_tax_total;
    v_total_amount    := v_total_amount    + v_item_total;
  END LOOP;

  IF v_payment_mode IS NOT NULL AND v_payment_mode != 'Credit' THEN
    v_amount_paid := v_total_amount;
  ELSE
    v_amount_paid := 0;
  END IF;

  INSERT INTO purchase_bills (
    org_id, bill_no, purchase_type, party_id,
    summary_note, bill_date, due_date,
    supplier_invoice_no, payment_mode, status,
    subtotal, discount_amount, taxable_amount,
    cgst_amount, sgst_amount, igst_amount,
    total_tax_amount, total_amount, amount_paid,
    is_interstate, place_of_supply, reverse_charge,
    notes, reference_no, created_by
  )
  VALUES (
    v_org_id, v_bill_no, v_pur_type, v_party_id,
    NULLIF(payload->>'summary_note', ''),
    COALESCE((payload->>'bill_date')::DATE, CURRENT_DATE),
    NULLIF(payload->>'due_date', '')::DATE,
    NULLIF(payload->>'supplier_invoice_no', ''),
    v_payment_mode,
    CASE WHEN v_amount_paid >= v_total_amount THEN 'paid'::invoice_status
         WHEN v_amount_paid > 0 THEN 'partially_paid'::invoice_status
         ELSE 'draft'::invoice_status END,
    v_subtotal, v_discount_amount, v_taxable_amount,
    v_cgst_amount, v_sgst_amount, v_igst_amount,
    v_total_tax, v_total_amount, v_amount_paid,
    v_is_interstate,
    NULLIF(payload->>'place_of_supply', ''),
    COALESCE((payload->>'reverse_charge')::BOOLEAN, FALSE),
    NULLIF(payload->>'notes', ''),
    NULLIF(payload->>'reference_no', ''),
    auth.uid()
  )
  RETURNING id INTO v_bill_id;

  -- Insert purchase line items with pack conversion factor & base quantity
  v_sort_order := 0;
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    v_sort_order  := v_sort_order + 1;
    v_item_qty    := (v_item->>'quantity')::NUMERIC;
    v_conv_factor := GREATEST(COALESCE((v_item->>'unit_conversion_factor')::NUMERIC, 1), 0.001);
    v_base_qty    := ROUND(v_item_qty * v_conv_factor, 3);

    v_item_line_sub := ROUND(v_item_qty * (v_item->>'unit_price')::NUMERIC, 2);
    v_item_disc     := ROUND(v_item_line_sub * COALESCE((v_item->>'discount_pct')::NUMERIC, 0) / 100, 2);
    v_item_taxable  := v_item_line_sub - v_item_disc;

    IF v_is_interstate THEN
      v_item_cgst_rate := 0; v_item_sgst_rate := 0;
      v_item_igst_rate := COALESCE((v_item->>'tax_rate')::NUMERIC, 0);
      v_item_cgst := 0; v_item_sgst := 0;
      v_item_igst := ROUND(v_item_taxable * v_item_igst_rate / 100, 2);
    ELSE
      v_item_cgst_rate := ROUND(COALESCE((v_item->>'tax_rate')::NUMERIC, 0) / 2, 2);
      v_item_sgst_rate := v_item_cgst_rate;
      v_item_igst_rate := 0;
      v_item_cgst := ROUND(v_item_taxable * v_item_cgst_rate / 100, 2);
      v_item_sgst := v_item_cgst;
      v_item_igst := 0;
    END IF;

    v_item_tax_total := v_item_cgst + v_item_sgst + v_item_igst;
    v_item_total     := v_item_taxable + v_item_tax_total;

    INSERT INTO purchase_bill_items (
      bill_id, item_id, item_name, item_code, hsn_sac, unit,
      quantity, unit_conversion_factor, base_quantity,
      unit_price, discount_pct, taxable_amount,
      cgst_rate, sgst_rate, igst_rate,
      cgst_amount, sgst_amount, igst_amount,
      total_tax_amount, total_amount, sort_order
    )
    VALUES (
      v_bill_id,
      NULLIF(v_item->>'item_id', '')::UUID,
      v_item->>'item_name',
      NULLIF(v_item->>'item_code', ''),
      NULLIF(v_item->>'hsn_sac', ''),
      COALESCE(NULLIF(v_item->>'unit', ''), 'PCS'),
      v_item_qty, v_conv_factor, v_base_qty,
      (v_item->>'unit_price')::NUMERIC,
      COALESCE((v_item->>'discount_pct')::NUMERIC, 0),
      v_item_taxable,
      v_item_cgst_rate, v_item_sgst_rate, v_item_igst_rate,
      v_item_cgst, v_item_sgst, v_item_igst,
      v_item_tax_total, v_item_total,
      v_sort_order
    );
  END LOOP;

  -- Update supplier balance & ledger with row lock
  IF v_party_id IS NOT NULL THEN
    SELECT current_balance INTO v_party_balance
    FROM parties WHERE id = v_party_id AND org_id = v_org_id
    FOR UPDATE;

    IF v_pur_type IN ('purchase_bill', 'purchase_order') THEN
      UPDATE parties
        SET current_balance = current_balance - (v_total_amount - v_amount_paid),
            version         = version + 1,
            updated_at      = NOW()
        WHERE id = v_party_id AND org_id = v_org_id
        RETURNING current_balance INTO v_running_balance;
    ELSIF v_pur_type = 'purchase_return' THEN
      UPDATE parties
        SET current_balance = current_balance + v_total_amount,
            version         = version + 1,
            updated_at      = NOW()
        WHERE id = v_party_id AND org_id = v_org_id
        RETURNING current_balance INTO v_running_balance;
    ELSE
      v_running_balance := COALESCE(v_party_balance, 0);
    END IF;

    INSERT INTO ledger_entries (
      org_id, party_id, purchase_bill_id,
      entry_type, entry_date,
      debit, credit, running_balance,
      payment_mode, notes, created_by
    )
    VALUES (
      v_org_id, v_party_id, v_bill_id,
      CASE v_pur_type
        WHEN 'purchase_bill'   THEN 'purchase_bill'::ledger_entry_type
        WHEN 'purchase_order'  THEN 'purchase_bill'::ledger_entry_type
        WHEN 'purchase_return' THEN 'purchase_return'::ledger_entry_type
      END,
      COALESCE((payload->>'bill_date')::DATE, CURRENT_DATE),
      CASE WHEN v_pur_type = 'purchase_return' THEN v_total_amount ELSE v_amount_paid END,
      CASE WHEN v_pur_type != 'purchase_return' THEN v_total_amount ELSE 0 END,
      COALESCE(v_running_balance, 0),
      v_payment_mode,
      COALESCE(NULLIF(payload->>'notes', ''), 'Purchase ' || v_bill_no),
      auth.uid()
    );
  END IF;

  RETURN jsonb_build_object(
    'success',      TRUE,
    'bill_id',      v_bill_id,
    'bill_no',      v_bill_no,
    'total_amount', v_total_amount
  );
END;
$$;

GRANT EXECUTE ON FUNCTION create_purchase_bill(JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. PACK-AWARE `create_sales_invoice(payload JSONB)`
--    Supports selling individual pieces (`unit_conversion_factor = 1`, default)
--    OR full packs (`unit_conversion_factor = units_per_pack`), with sorted
--    FOR UPDATE row locks, conditional stock guard, and idempotency key!
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_sales_invoice(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id                   UUID;
  v_party_id                 UUID;
  v_inv_type                 invoice_type;
  v_is_interstate            BOOLEAN;
  v_payment_mode             payment_mode;
  v_loyalty_redeemed         NUMERIC(10, 2);
  v_loyalty_rate             NUMERIC(5, 4) := 0.01;
  v_loyalty_points_per_rupee NUMERIC(5, 4) := 1.0;
  v_idem_key                 TEXT;
  v_existing_inv             RECORD;
  v_allow_negative_stock     BOOLEAN := FALSE;

  v_subtotal                 NUMERIC(14, 2) := 0;
  v_discount_amount          NUMERIC(14, 2) := 0;
  v_taxable_amount           NUMERIC(14, 2) := 0;
  v_cgst_amount              NUMERIC(14, 2) := 0;
  v_sgst_amount              NUMERIC(14, 2) := 0;
  v_igst_amount              NUMERIC(14, 2) := 0;
  v_total_tax                NUMERIC(14, 2) := 0;
  v_total_amount             NUMERIC(14, 2) := 0;
  v_loyalty_discount         NUMERIC(14, 2) := 0;
  v_loyalty_earned           NUMERIC(10, 2) := 0;
  v_amount_paid              NUMERIC(14, 2) := 0;

  v_invoice_id               UUID;
  v_invoice_no               TEXT;
  v_prefix                   TEXT;
  v_item                     JSONB;
  v_stock_req                RECORD;
  v_locked_item              RECORD;
  v_after_stock              NUMERIC(14, 3);
  v_item_qty                 NUMERIC(12, 3);
  v_conv_factor              NUMERIC(12, 3);
  v_base_qty                 NUMERIC(14, 3);
  v_item_taxable             NUMERIC(14, 2);
  v_item_cgst_rate           NUMERIC(5, 2);
  v_item_sgst_rate           NUMERIC(5, 2);
  v_item_igst_rate           NUMERIC(5, 2);
  v_item_cgst                NUMERIC(14, 2);
  v_item_sgst                NUMERIC(14, 2);
  v_item_igst                NUMERIC(14, 2);
  v_item_tax_total           NUMERIC(14, 2);
  v_item_total               NUMERIC(14, 2);
  v_item_line_subtotal       NUMERIC(14, 2);
  v_item_disc_amount         NUMERIC(14, 2);

  v_party_row                RECORD;
  v_party_balance            NUMERIC(14, 2);
  v_running_balance          NUMERIC(14, 2);
  v_sort_order               INT := 0;
BEGIN
  v_org_id           := (payload->>'org_id')::UUID;
  v_party_id         := NULLIF(payload->>'party_id', '')::UUID;
  v_inv_type         := COALESCE((payload->>'invoice_type')::invoice_type, 'sales_invoice');
  v_is_interstate    := COALESCE((payload->>'is_interstate')::BOOLEAN, FALSE);
  v_loyalty_redeemed := GREATEST(0, COALESCE((payload->>'loyalty_points_redeemed')::NUMERIC, 0));
  v_idem_key         := NULLIF(TRIM(COALESCE(payload->>'idempotency_key', '')), '');

  -- 1. Idempotency Guard
  IF v_idem_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext(v_org_id::TEXT || ':inv:' || v_idem_key));

    SELECT id, invoice_no, total_amount, loyalty_points_earned
    INTO v_existing_inv
    FROM invoices
    WHERE org_id = v_org_id AND idempotency_key = v_idem_key
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'invoice_id', v_existing_inv.id,
        'invoice_no', v_existing_inv.invoice_no,
        'total_amount', v_existing_inv.total_amount,
        'loyalty_earned', v_existing_inv.loyalty_points_earned,
        'idempotent_replay', TRUE
      );
    END IF;
  END IF;

  SELECT COALESCE(allow_negative_stock, FALSE)
  INTO v_allow_negative_stock
  FROM organizations
  WHERE id = v_org_id;

  BEGIN
    v_payment_mode := (payload->>'payment_mode')::payment_mode;
  EXCEPTION WHEN invalid_text_representation THEN
    v_payment_mode := NULL;
  END;

  -- 2. Sorted FOR UPDATE locks & pack-aware atomic stock decrement
  IF v_inv_type <> 'quotation' THEN
    FOR v_stock_req IN
      SELECT
        (elem->>'item_id')::UUID AS item_id,
        SUM(
          (elem->>'quantity')::NUMERIC
          * GREATEST(COALESCE((elem->>'unit_conversion_factor')::NUMERIC, 1), 0.001)
        ) AS total_base_qty
      FROM jsonb_array_elements(payload->'items') AS elem
      WHERE NULLIF(elem->>'item_id', '') IS NOT NULL
      GROUP BY (elem->>'item_id')::UUID
      ORDER BY (elem->>'item_id')::UUID ASC
    LOOP
      SELECT id, name, current_stock
      INTO v_locked_item
      FROM items
      WHERE id = v_stock_req.item_id
        AND org_id = v_org_id
        AND deleted_at IS NULL
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'ITEM_NOT_FOUND: Item % does not exist or has been archived.', v_stock_req.item_id;
      END IF;

      IF v_inv_type = 'sales_return' THEN
        UPDATE items
        SET current_stock = current_stock + v_stock_req.total_base_qty,
            version       = version + 1,
            updated_at    = NOW()
        WHERE id = v_stock_req.item_id AND org_id = v_org_id;
      ELSE
        UPDATE items
        SET current_stock = current_stock - v_stock_req.total_base_qty,
            version       = version + 1,
            updated_at    = NOW()
        WHERE id = v_stock_req.item_id
          AND org_id = v_org_id
          AND deleted_at IS NULL
          AND (v_allow_negative_stock OR current_stock >= v_stock_req.total_base_qty)
        RETURNING current_stock INTO v_after_stock;

        IF NOT FOUND THEN
          RAISE EXCEPTION
            'INSUFFICIENT_STOCK: Only % base unit(s) available for "%" (requested %). Another cashier just billed the remaining stock.',
            v_locked_item.current_stock,
            v_locked_item.name,
            v_stock_req.total_base_qty;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- 3. Lock Party row
  IF v_party_id IS NOT NULL THEN
    SELECT id, current_balance, loyalty_points
    INTO v_party_row
    FROM parties
    WHERE id = v_party_id AND org_id = v_org_id AND deleted_at IS NULL
    FOR UPDATE;

    IF FOUND AND v_loyalty_redeemed > v_party_row.loyalty_points THEN
      RAISE EXCEPTION
        'INSUFFICIENT_LOYALTY: Party only has % loyalty points available (requested %).',
        v_party_row.loyalty_points,
        v_loyalty_redeemed;
    END IF;
  END IF;

  -- 4. Atomic sequence invoice number
  v_prefix := CASE v_inv_type
    WHEN 'sales_invoice'    THEN 'INV'
    WHEN 'quotation'        THEN 'QUO'
    WHEN 'delivery_challan' THEN 'DC'
    WHEN 'sales_return'     THEN 'SRN'
    ELSE 'INV'
  END;
  v_invoice_no := get_next_invoice_no(v_org_id, v_prefix, v_inv_type);

  -- 5. Compute line totals
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    v_sort_order := v_sort_order + 1;
    v_item_line_subtotal := ROUND((v_item->>'quantity')::NUMERIC * (v_item->>'unit_price')::NUMERIC, 2);
    v_item_disc_amount   := ROUND(v_item_line_subtotal * COALESCE((v_item->>'discount_pct')::NUMERIC, 0) / 100, 2);
    v_item_taxable       := v_item_line_subtotal - v_item_disc_amount;

    IF v_is_interstate THEN
      v_item_cgst_rate := 0; v_item_sgst_rate := 0;
      v_item_igst_rate := COALESCE((v_item->>'tax_rate')::NUMERIC, 0);
      v_item_cgst := 0; v_item_sgst := 0;
      v_item_igst := ROUND(v_item_taxable * v_item_igst_rate / 100, 2);
    ELSE
      v_item_cgst_rate := ROUND(COALESCE((v_item->>'tax_rate')::NUMERIC, 0) / 2, 2);
      v_item_sgst_rate := v_item_cgst_rate;
      v_item_igst_rate := 0;
      v_item_cgst := ROUND(v_item_taxable * v_item_cgst_rate / 100, 2);
      v_item_sgst := ROUND(v_item_taxable * v_item_sgst_rate / 100, 2);
      v_item_igst := 0;
    END IF;

    v_item_tax_total := v_item_cgst + v_item_sgst + v_item_igst;
    v_item_total     := v_item_taxable + v_item_tax_total;

    v_subtotal        := v_subtotal        + v_item_line_subtotal;
    v_discount_amount := v_discount_amount + v_item_disc_amount;
    v_taxable_amount  := v_taxable_amount  + v_item_taxable;
    v_cgst_amount     := v_cgst_amount     + v_item_cgst;
    v_sgst_amount     := v_sgst_amount     + v_item_sgst;
    v_igst_amount     := v_igst_amount     + v_item_igst;
    v_total_tax       := v_total_tax       + v_item_tax_total;
    v_total_amount    := v_total_amount    + v_item_total;
  END LOOP;

  v_loyalty_discount := LEAST(v_loyalty_redeemed * v_loyalty_points_per_rupee, v_total_amount);
  v_total_amount     := v_total_amount - v_loyalty_discount;

  IF v_payment_mode IS NOT NULL AND v_payment_mode != 'Credit' THEN
    v_amount_paid := v_total_amount;
  ELSE
    v_amount_paid := 0;
  END IF;

  IF v_inv_type = 'sales_invoice' THEN
    v_loyalty_earned := FLOOR(v_total_amount * v_loyalty_rate);
  END IF;

  INSERT INTO invoices (
    org_id, invoice_no, invoice_type, party_id,
    invoice_date, due_date, payment_mode, status,
    subtotal, discount_amount, taxable_amount,
    cgst_amount, sgst_amount, igst_amount,
    total_tax_amount, total_amount, amount_paid,
    loyalty_points_redeemed, loyalty_discount_amount, loyalty_points_earned,
    is_interstate, place_of_supply, reverse_charge,
    notes, terms_conditions, reference_no, idempotency_key,
    created_by
  )
  VALUES (
    v_org_id, v_invoice_no, v_inv_type, v_party_id,
    COALESCE((payload->>'invoice_date')::DATE, CURRENT_DATE),
    NULLIF(payload->>'due_date', '')::DATE,
    v_payment_mode,
    CASE WHEN v_amount_paid >= v_total_amount THEN 'paid'::invoice_status
         WHEN v_amount_paid > 0 THEN 'partially_paid'::invoice_status
         ELSE 'draft'::invoice_status END,
    v_subtotal, v_discount_amount, v_taxable_amount,
    v_cgst_amount, v_sgst_amount, v_igst_amount,
    v_total_tax, v_total_amount, v_amount_paid,
    v_loyalty_redeemed, v_loyalty_discount, v_loyalty_earned,
    v_is_interstate,
    NULLIF(payload->>'place_of_supply', ''),
    COALESCE((payload->>'reverse_charge')::BOOLEAN, FALSE),
    NULLIF(payload->>'notes', ''),
    NULLIF(payload->>'terms_conditions', ''),
    NULLIF(payload->>'reference_no', ''),
    v_idem_key,
    auth.uid()
  )
  RETURNING id INTO v_invoice_id;

  -- Insert invoice line items with conversion factor & base quantity
  v_sort_order := 0;
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    v_sort_order  := v_sort_order + 1;
    v_item_qty    := (v_item->>'quantity')::NUMERIC;
    v_conv_factor := GREATEST(COALESCE((v_item->>'unit_conversion_factor')::NUMERIC, 1), 0.001);
    v_base_qty    := ROUND(v_item_qty * v_conv_factor, 3);

    v_item_line_subtotal := ROUND(v_item_qty * (v_item->>'unit_price')::NUMERIC, 2);
    v_item_disc_amount   := ROUND(v_item_line_subtotal * COALESCE((v_item->>'discount_pct')::NUMERIC, 0) / 100, 2);
    v_item_taxable       := v_item_line_subtotal - v_item_disc_amount;

    IF v_is_interstate THEN
      v_item_cgst_rate := 0; v_item_sgst_rate := 0;
      v_item_igst_rate := COALESCE((v_item->>'tax_rate')::NUMERIC, 0);
      v_item_cgst := 0; v_item_sgst := 0;
      v_item_igst := ROUND(v_item_taxable * v_item_igst_rate / 100, 2);
    ELSE
      v_item_cgst_rate := ROUND(COALESCE((v_item->>'tax_rate')::NUMERIC, 0) / 2, 2);
      v_item_sgst_rate := v_item_cgst_rate;
      v_item_igst_rate := 0;
      v_item_cgst := ROUND(v_item_taxable * v_item_cgst_rate / 100, 2);
      v_item_sgst := ROUND(v_item_taxable * v_item_sgst_rate / 100, 2);
      v_item_igst := 0;
    END IF;
    v_item_tax_total := v_item_cgst + v_item_sgst + v_item_igst;
    v_item_total     := v_item_taxable + v_item_tax_total;

    INSERT INTO invoice_items (
      invoice_id, item_id, item_name, item_code, hsn_sac, unit,
      quantity, unit_conversion_factor, base_quantity,
      unit_price, discount_pct, taxable_amount,
      cgst_rate, sgst_rate, igst_rate,
      cgst_amount, sgst_amount, igst_amount,
      total_tax_amount, total_amount, sort_order
    ) VALUES (
      v_invoice_id,
      NULLIF(v_item->>'item_id', '')::UUID,
      v_item->>'item_name',
      NULLIF(v_item->>'item_code', ''),
      NULLIF(v_item->>'hsn_sac', ''),
      COALESCE(NULLIF(v_item->>'unit', ''), 'PCS'),
      v_item_qty, v_conv_factor, v_base_qty,
      (v_item->>'unit_price')::NUMERIC,
      COALESCE((v_item->>'discount_pct')::NUMERIC, 0),
      v_item_taxable,
      v_item_cgst_rate, v_item_sgst_rate, v_item_igst_rate,
      v_item_cgst, v_item_sgst, v_item_igst,
      v_item_tax_total, v_item_total, v_sort_order
    );
  END LOOP;

  -- 6. Update party balance & loyalty + write ledger entry
  IF v_party_id IS NOT NULL AND v_inv_type IN ('sales_invoice', 'sales_return') THEN
    IF v_inv_type = 'sales_return' THEN
      UPDATE parties
      SET current_balance = current_balance - v_total_amount,
          version         = version + 1,
          updated_at      = NOW()
      WHERE id = v_party_id AND org_id = v_org_id
      RETURNING current_balance INTO v_running_balance;

      INSERT INTO ledger_entries (
        org_id, party_id, entry_type, invoice_id,
        entry_date, debit, credit, running_balance, notes, created_by
      ) VALUES (
        v_org_id, v_party_id, 'sales_return', v_invoice_id,
        COALESCE((payload->>'invoice_date')::DATE, CURRENT_DATE),
        0, v_total_amount, COALESCE(v_running_balance, 0),
        'Sales Return ' || v_invoice_no, auth.uid()
      );
    ELSE
      v_party_balance := v_total_amount - v_amount_paid;
      UPDATE parties
      SET current_balance = current_balance + v_party_balance,
          loyalty_points  = GREATEST(0, loyalty_points - v_loyalty_redeemed + v_loyalty_earned),
          version         = version + 1,
          updated_at      = NOW()
      WHERE id = v_party_id AND org_id = v_org_id
      RETURNING current_balance INTO v_running_balance;

      INSERT INTO ledger_entries (
        org_id, party_id, entry_type, invoice_id,
        entry_date, debit, credit, running_balance, notes, created_by
      ) VALUES (
        v_org_id, v_party_id, 'sales_invoice', v_invoice_id,
        COALESCE((payload->>'invoice_date')::DATE, CURRENT_DATE),
        v_total_amount, v_amount_paid, COALESCE(v_running_balance, 0),
        'Sales Invoice ' || v_invoice_no, auth.uid()
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'invoice_id', v_invoice_id,
    'invoice_no', v_invoice_no,
    'total_amount', v_total_amount,
    'loyalty_earned', v_loyalty_earned,
    'idempotent_replay', FALSE
  );
END;
$$;

GRANT EXECUTE ON FUNCTION create_sales_invoice(JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. ATOMIC BULK ITEM OPERATIONS (BULK ADD, BULK EDIT, BULK SOFT-DELETE)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION bulk_upsert_items(
  p_org_id UUID,
  p_items  JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role           user_role;
  v_is_admin       BOOLEAN;
  v_item           JSONB;
  v_inserted_count INT := 0;
  v_units_per_pack NUMERIC(12, 3);
  v_pack_price     NUMERIC(14, 2);
  v_unit_purchase  NUMERIC(14, 2);
BEGIN
  v_role := get_user_role_in_org(p_org_id);
  IF v_role IS NULL OR v_role::TEXT NOT IN ('super_admin', 'admin', 'stock_manager') THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Admin or Stock Manager can bulk-add inventory items.';
  END IF;
  v_is_admin := v_role::TEXT IN ('super_admin', 'admin');

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: Provide at least one item to bulk add.';
  END IF;
  IF jsonb_array_length(p_items) > 500 THEN
    RAISE EXCEPTION 'INVALID_INPUT: Maximum 500 items per bulk upload batch.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_units_per_pack := GREATEST(COALESCE((v_item->>'units_per_pack')::NUMERIC, 1), 0.001);
    v_pack_price     := CASE
      WHEN v_is_admin AND NULLIF(v_item->>'pack_purchase_price', '') IS NOT NULL
        THEN GREATEST(0, (v_item->>'pack_purchase_price')::NUMERIC)
      ELSE NULL
    END;
    v_unit_purchase  := CASE
      WHEN NOT v_is_admin THEN 0
      WHEN NULLIF(v_item->>'purchase_price', '') IS NOT NULL AND (v_item->>'purchase_price')::NUMERIC > 0
        THEN (v_item->>'purchase_price')::NUMERIC
      WHEN v_pack_price IS NOT NULL AND v_units_per_pack > 0
        THEN ROUND(v_pack_price / v_units_per_pack, 2)
      ELSE 0
    END;

    INSERT INTO items (
      org_id, item_code, name, hsn_sac,
      unit, purchase_unit, units_per_pack,
      sale_price, purchase_price, pack_purchase_price, dummy_purchase_price,
      tax_rate, current_stock, low_stock_alert,
      description, is_public_storefront, is_active, deleted_at
    ) VALUES (
      p_org_id,
      COALESCE(NULLIF(TRIM(v_item->>'item_code'), ''), 'SKU-' || UPPER(SUBSTRING(uuid_generate_v4()::TEXT FROM 1 FOR 6))),
      TRIM(v_item->>'name'),
      NULLIF(TRIM(COALESCE(v_item->>'hsn_sac', '')), ''),
      COALESCE(NULLIF(TRIM(v_item->>'unit'), ''), 'PCS'),
      NULLIF(TRIM(COALESCE(v_item->>'purchase_unit', '')), ''),
      v_units_per_pack,
      GREATEST(0, COALESCE((v_item->>'sale_price')::NUMERIC, 0)),
      v_unit_purchase,
      v_pack_price,
      CASE WHEN NULLIF(v_item->>'dummy_purchase_price', '') IS NOT NULL
           THEN GREATEST(0, (v_item->>'dummy_purchase_price')::NUMERIC)
           ELSE NULL END,
      LEAST(28, GREATEST(0, COALESCE((v_item->>'tax_rate')::NUMERIC, 18))),
      GREATEST(0, COALESCE((v_item->>'current_stock')::NUMERIC, 0)),
      GREATEST(0, COALESCE((v_item->>'low_stock_alert')::NUMERIC, 5)),
      NULLIF(TRIM(COALESCE(v_item->>'description', '')), ''),
      COALESCE((v_item->>'is_public_storefront')::BOOLEAN, FALSE),
      TRUE,
      NULL
    )
    ON CONFLICT (org_id, item_code) DO UPDATE SET
      name                 = EXCLUDED.name,
      hsn_sac              = COALESCE(EXCLUDED.hsn_sac, items.hsn_sac),
      unit                 = EXCLUDED.unit,
      purchase_unit        = EXCLUDED.purchase_unit,
      units_per_pack       = EXCLUDED.units_per_pack,
      sale_price           = EXCLUDED.sale_price,
      purchase_price       = CASE WHEN v_is_admin THEN EXCLUDED.purchase_price ELSE items.purchase_price END,
      pack_purchase_price  = CASE WHEN v_is_admin THEN EXCLUDED.pack_purchase_price ELSE items.pack_purchase_price END,
      tax_rate             = EXCLUDED.tax_rate,
      current_stock        = EXCLUDED.current_stock,
      low_stock_alert      = EXCLUDED.low_stock_alert,
      is_public_storefront = EXCLUDED.is_public_storefront,
      is_active            = TRUE,
      deleted_at           = NULL,
      version              = items.version + 1,
      updated_at           = NOW();

    v_inserted_count := v_inserted_count + 1;
  END LOOP;

  RETURN jsonb_build_object('success', TRUE, 'count', v_inserted_count);
END;
$$;

CREATE OR REPLACE FUNCTION bulk_update_items(
  p_org_id   UUID,
  p_item_ids UUID[],
  p_updates  JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role           user_role;
  v_updated_count  INT := 0;
  v_sale_adj_pct   NUMERIC;
BEGIN
  v_role := get_user_role_in_org(p_org_id);
  IF v_role IS NULL OR v_role::TEXT NOT IN ('super_admin', 'admin', 'stock_manager') THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Admin or Stock Manager can bulk-edit items.';
  END IF;

  IF p_item_ids IS NULL OR array_length(p_item_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Select at least one item to update.';
  END IF;

  v_sale_adj_pct := NULLIF(p_updates->>'sale_price_adjust_pct', '')::NUMERIC;
  IF v_sale_adj_pct IS NOT NULL AND (v_sale_adj_pct < -90 OR v_sale_adj_pct > 500) THEN
    RAISE EXCEPTION 'INVALID_INPUT: Sale price adjustment must be between -90%% and +500%%.';
  END IF;

  UPDATE items
  SET
    tax_rate = CASE
      WHEN p_updates ? 'tax_rate' AND NULLIF(p_updates->>'tax_rate', '') IS NOT NULL
        THEN LEAST(28, GREATEST(0, (p_updates->>'tax_rate')::NUMERIC))
      ELSE tax_rate
    END,
    low_stock_alert = CASE
      WHEN p_updates ? 'low_stock_alert' AND NULLIF(p_updates->>'low_stock_alert', '') IS NOT NULL
        THEN GREATEST(0, (p_updates->>'low_stock_alert')::NUMERIC)
      ELSE low_stock_alert
    END,
    is_public_storefront = CASE
      WHEN p_updates ? 'is_public_storefront' AND NULLIF(p_updates->>'is_public_storefront', '') IS NOT NULL
        THEN (p_updates->>'is_public_storefront')::BOOLEAN
      ELSE is_public_storefront
    END,
    purchase_unit = CASE
      WHEN p_updates ? 'purchase_unit'
        THEN NULLIF(TRIM(COALESCE(p_updates->>'purchase_unit', '')), '')
      ELSE purchase_unit
    END,
    units_per_pack = CASE
      WHEN p_updates ? 'units_per_pack' AND NULLIF(p_updates->>'units_per_pack', '') IS NOT NULL
        THEN GREATEST(0.001, (p_updates->>'units_per_pack')::NUMERIC)
      ELSE units_per_pack
    END,
    sale_price = CASE
      WHEN v_sale_adj_pct IS NOT NULL
        THEN GREATEST(0, ROUND(sale_price * (1 + v_sale_adj_pct / 100.0), 2))
      ELSE sale_price
    END,
    version    = version + 1,
    updated_at = NOW()
  WHERE org_id     = p_org_id
    AND id         = ANY(p_item_ids)
    AND deleted_at IS NULL;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;

  RETURN jsonb_build_object('success', TRUE, 'count', v_updated_count);
END;
$$;

CREATE OR REPLACE FUNCTION bulk_soft_delete_items(
  p_org_id   UUID,
  p_item_ids UUID[],
  p_reason   TEXT DEFAULT 'Bulk deleted by admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role          user_role;
  v_deleted_count INT := 0;
BEGIN
  v_role := get_user_role_in_org(p_org_id);
  IF v_role IS NULL OR v_role::TEXT NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Admin or Super Admin can delete inventory items.';
  END IF;

  IF p_item_ids IS NULL OR array_length(p_item_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Select at least one item to delete.';
  END IF;

  UPDATE items
  SET deleted_at           = NOW(),
      deleted_by           = auth.uid(),
      delete_reason        = COALESCE(NULLIF(TRIM(p_reason), ''), 'Bulk deleted by admin'),
      is_active            = FALSE,
      is_public_storefront = FALSE,
      version              = version + 1,
      updated_at           = NOW()
  WHERE org_id     = p_org_id
    AND id         = ANY(p_item_ids)
    AND deleted_at IS NULL;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  RETURN jsonb_build_object('success', TRUE, 'count', v_deleted_count);
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE staff_categories TO authenticated;
GRANT EXECUTE ON FUNCTION bulk_upsert_items(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION bulk_update_items(UUID, UUID[], JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION bulk_soft_delete_items(UUID, UUID[], TEXT) TO authenticated;
