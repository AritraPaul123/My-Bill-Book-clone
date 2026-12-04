-- =============================================================================
-- Migration: 008_invoice_reversals.sql
-- Description: Atomic Edit, Cancel, and Delete RPCs for saved Sales Invoices
--              with strict double-reversal guards, stock/loyalty/ledger
--              restoration, cross-party edit support, and immutable audit logs.
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. ADD REVERSAL & REVISION TRACKING COLUMNS TO invoices
-- ---------------------------------------------------------------------------

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS stock_reversed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS revision_no    INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS cancelled_at   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason  TEXT;

-- Add reversal ledger_entry_type values safely
DO $$ BEGIN
  ALTER TYPE ledger_entry_type ADD VALUE IF NOT EXISTS 'invoice_cancellation';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TYPE ledger_entry_type ADD VALUE IF NOT EXISTS 'invoice_amendment_reversal';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- 2. IMMUTABLE AUDIT LOG TABLE: invoice_audit_logs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS invoice_audit_logs (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id      UUID, -- intentionally nullable so logs survive hard delete
  invoice_no      TEXT NOT NULL,
  action          TEXT NOT NULL CHECK (action IN ('edited', 'cancelled', 'deleted')),
  reason          TEXT,
  stock_delta     JSONB NOT NULL DEFAULT '[]',
  balance_delta   NUMERIC(14, 2) NOT NULL DEFAULT 0,
  loyalty_delta   NUMERIC(10, 2) NOT NULL DEFAULT 0,
  before_snapshot JSONB,
  after_snapshot  JSONB,
  performed_by    UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_audit_logs_org_id
  ON invoice_audit_logs(org_id, created_at DESC);

ALTER TABLE invoice_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invoice_audit_logs_org_isolation" ON invoice_audit_logs;
CREATE POLICY "invoice_audit_logs_org_isolation" ON invoice_audit_logs
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

-- ---------------------------------------------------------------------------
-- 3. INTERNAL HELPER: _reverse_invoice_effects
--    Atomically reverses stock, party balance, and loyalty points for a locked
--    invoice row ONLY IF it has not already been reversed (zero double-counting).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION _reverse_invoice_effects(
  p_inv                   invoices,
  p_ledger_type           ledger_entry_type,
  p_reason                TEXT,
  p_write_reversal_ledger BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_line             RECORD;
  v_stock_deltas     JSONB := '[]'::JSONB;
  v_balance_delta    NUMERIC(14, 2) := 0;
  v_loyalty_delta    NUMERIC(10, 2) := 0;
  v_new_party_bal    NUMERIC(14, 2) := 0;
  v_qty_delta        NUMERIC(12, 3);
BEGIN
  -- Idempotency guard: if already reversed or already cancelled, DO NOTHING!
  IF p_inv.stock_reversed = TRUE OR p_inv.status = 'cancelled' THEN
    RETURN jsonb_build_object(
      'already_reversed', TRUE,
      'stock_deltas', '[]'::JSONB,
      'balance_delta', 0,
      'loyalty_delta', 0
    );
  END IF;

  -- Quotations never affect stock, balance, or loyalty
  IF p_inv.invoice_type = 'quotation' THEN
    RETURN jsonb_build_object(
      'already_reversed', FALSE,
      'stock_deltas', '[]'::JSONB,
      'balance_delta', 0,
      'loyalty_delta', 0
    );
  END IF;

  -- 1. Reverse item stock for every line item
  FOR v_line IN
    SELECT item_id, item_name, quantity
    FROM invoice_items
    WHERE invoice_id = p_inv.id
  LOOP
    IF v_line.item_id IS NOT NULL THEN
      -- Sales Invoice / Delivery Challan originally decremented stock -> add back (+)
      -- Sales Return originally incremented stock -> subtract back (-)
      v_qty_delta := CASE
        WHEN p_inv.invoice_type = 'sales_return' THEN -v_line.quantity
        ELSE v_line.quantity
      END;

      UPDATE items
        SET current_stock = current_stock + v_qty_delta,
            updated_at    = NOW()
        WHERE id = v_line.item_id AND org_id = p_inv.org_id;

      v_stock_deltas := v_stock_deltas || jsonb_build_object(
        'item_id', v_line.item_id,
        'item_name', v_line.item_name,
        'qty_delta', v_qty_delta
      );
    END IF;
  END LOOP;

  -- 2. Reverse party current_balance & loyalty_points
  IF p_inv.party_id IS NOT NULL THEN
    -- Sales Invoice / DC originally added +total_amount to receivable -> subtract (-total_amount)
    -- Sales Return originally subtracted -total_amount -> add back (+total_amount)
    v_balance_delta := CASE
      WHEN p_inv.invoice_type = 'sales_return' THEN p_inv.total_amount
      ELSE -p_inv.total_amount
    END;

    -- Loyalty originally did: loyalty_points = loyalty_points - redeemed + earned
    -- Exact inverse is:       loyalty_points = loyalty_points + redeemed - earned
    IF p_inv.invoice_type IN ('sales_invoice', 'delivery_challan') THEN
      v_loyalty_delta := COALESCE(p_inv.loyalty_points_redeemed, 0)
                       - COALESCE(p_inv.loyalty_points_earned, 0);
    END IF;

    UPDATE parties
      SET current_balance = current_balance + v_balance_delta,
          loyalty_points  = GREATEST(0, loyalty_points + v_loyalty_delta),
          updated_at      = NOW()
      WHERE id = p_inv.party_id AND org_id = p_inv.org_id
      RETURNING current_balance INTO v_new_party_bal;

    -- 3. Post explicit reversal ledger entry (maintains continuous audit trail)
    IF p_write_reversal_ledger THEN
      INSERT INTO ledger_entries (
        org_id, party_id, invoice_id,
        entry_type, entry_date,
        debit, credit, running_balance,
        payment_mode, reference_no, notes, created_by
      ) VALUES (
        p_inv.org_id,
        p_inv.party_id,
        p_inv.id,
        p_ledger_type,
        CURRENT_DATE,
        CASE WHEN v_balance_delta > 0 THEN v_balance_delta ELSE 0 END,
        CASE WHEN v_balance_delta < 0 THEN ABS(v_balance_delta) ELSE 0 END,
        COALESCE(v_new_party_bal, 0),
        p_inv.payment_mode,
        p_inv.invoice_no,
        COALESCE(p_reason, 'Reversal of ' || p_inv.invoice_no),
        auth.uid()
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'already_reversed', FALSE,
    'stock_deltas', v_stock_deltas,
    'balance_delta', v_balance_delta,
    'loyalty_delta', v_loyalty_delta
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. ATOMIC RPC: cancel_sales_invoice(p_invoice_id UUID, p_reason TEXT)
--    Reverses stock, loyalty, and party ledger ONCE; marks invoice cancelled.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cancel_sales_invoice(
  p_invoice_id UUID,
  p_reason     TEXT DEFAULT 'Cancelled by user'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_inv      invoices%ROWTYPE;
  v_rev      JSONB;
BEGIN
  -- Lock invoice row to prevent race conditions / double cancellation
  SELECT * INTO v_inv FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  IF get_user_role_in_org(v_inv.org_id) NOT IN ('super_admin', 'admin', 'partner') THEN
    RAISE EXCEPTION 'Insufficient privileges to cancel invoices';
  END IF;

  IF v_inv.status = 'cancelled' THEN
    RAISE EXCEPTION 'Invoice % is already cancelled (no double-reversal allowed)', v_inv.invoice_no;
  END IF;

  -- Reverse stock, loyalty, and post reversal ledger entry
  v_rev := _reverse_invoice_effects(
    v_inv,
    'invoice_cancellation'::ledger_entry_type,
    'Cancelled ' || v_inv.invoice_no || ': ' || COALESCE(NULLIF(p_reason, ''), 'User cancelled'),
    TRUE
  );

  -- Mark invoice cancelled & stock_reversed = TRUE
  UPDATE invoices
    SET status           = 'cancelled'::invoice_status,
        stock_reversed   = TRUE,
        cancelled_at     = NOW(),
        cancel_reason    = NULLIF(p_reason, ''),
        amount_paid      = 0,
        e_invoice_status = CASE WHEN e_invoice_status = 'generated' THEN 'cancelled'::e_invoice_status ELSE e_invoice_status END,
        updated_at       = NOW()
    WHERE id = p_invoice_id;

  -- Record immutable audit log
  INSERT INTO invoice_audit_logs (
    org_id, invoice_id, invoice_no, action, reason,
    stock_delta, balance_delta, loyalty_delta, before_snapshot, performed_by
  ) VALUES (
    v_inv.org_id, v_inv.id, v_inv.invoice_no, 'cancelled', p_reason,
    v_rev->'stock_deltas',
    (v_rev->>'balance_delta')::NUMERIC,
    (v_rev->>'loyalty_delta')::NUMERIC,
    to_jsonb(v_inv),
    auth.uid()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'invoice_id', v_inv.id,
    'invoice_no', v_inv.invoice_no,
    'stock_deltas', v_rev->'stock_deltas',
    'balance_delta', (v_rev->>'balance_delta')::NUMERIC,
    'loyalty_delta', (v_rev->>'loyalty_delta')::NUMERIC
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. ATOMIC RPC: delete_sales_invoice(p_invoice_id UUID)
--    Safely reverses active invoice effects (skipping if already cancelled so
--    cancel -> delete NEVER double-counts), cleans ledger rows, and deletes.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION delete_sales_invoice(p_invoice_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_inv  invoices%ROWTYPE;
  v_rev  JSONB;
BEGIN
  SELECT * INTO v_inv FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  IF get_user_role_in_org(v_inv.org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can permanently delete invoices';
  END IF;

  -- GST Compliance Guard: Active IRN invoices must be cancelled, never hard-deleted
  IF v_inv.e_invoice_status = 'generated' THEN
    RAISE EXCEPTION 'Cannot delete invoice % with an active GST IRN. Cancel the IRN/Invoice instead.', v_inv.invoice_no;
  END IF;

  -- Reverse effects ONLY if not already reversed/cancelled (zero double-counting!)
  v_rev := _reverse_invoice_effects(
    v_inv,
    'invoice_cancellation'::ledger_entry_type,
    'Deleted ' || v_inv.invoice_no,
    FALSE -- ledger rows for this invoice will be cleanly removed below
  );

  -- Record immutable audit snapshot BEFORE hard delete
  INSERT INTO invoice_audit_logs (
    org_id, invoice_id, invoice_no, action, reason,
    stock_delta, balance_delta, loyalty_delta, before_snapshot, performed_by
  ) VALUES (
    v_inv.org_id, v_inv.id, v_inv.invoice_no, 'deleted',
    CASE WHEN v_inv.stock_reversed THEN 'Deleted already-cancelled invoice (zero double reversal)'
         ELSE 'Deleted active invoice with full stock/loyalty/balance reversal' END,
    v_rev->'stock_deltas',
    (v_rev->>'balance_delta')::NUMERIC,
    (v_rev->>'loyalty_delta')::NUMERIC,
    to_jsonb(v_inv),
    auth.uid()
  );

  -- Remove ledger entries referencing this invoice so ledger never holds orphan debits/credits
  DELETE FROM ledger_entries WHERE invoice_id = p_invoice_id;

  -- Cascade deletes invoice_items automatically
  DELETE FROM invoices WHERE id = p_invoice_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'invoice_no', v_inv.invoice_no,
    'already_reversed', (v_rev->>'already_reversed')::BOOLEAN,
    'stock_deltas', v_rev->'stock_deltas',
    'balance_delta', (v_rev->>'balance_delta')::NUMERIC,
    'loyalty_delta', (v_rev->>'loyalty_delta')::NUMERIC
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. ATOMIC RPC: update_sales_invoice(p_invoice_id UUID, payload JSONB)
--    Single-transaction Reverse-Then-Repost:
--    (1) Reverses old line stock, old party balance, old loyalty points
--    (2) Replaces line items & recalculates GST/totals
--    (3) Applies new stock, new party balance, new loyalty points
--    (4) Logs amendment reversal + new ledger entry + audit snapshot
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION update_sales_invoice(
  p_invoice_id UUID,
  payload      JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_old_inv             invoices%ROWTYPE;
  v_rev                 JSONB;
  v_org_id              UUID;
  v_new_party_id        UUID;
  v_inv_type            invoice_type;
  v_is_interstate       BOOLEAN;
  v_payment_mode        payment_mode;
  v_loyalty_redeemed    NUMERIC(10, 2);

  v_subtotal            NUMERIC(14, 2) := 0;
  v_discount_amount     NUMERIC(14, 2) := 0;
  v_taxable_amount      NUMERIC(14, 2) := 0;
  v_cgst_amount         NUMERIC(14, 2) := 0;
  v_sgst_amount         NUMERIC(14, 2) := 0;
  v_igst_amount         NUMERIC(14, 2) := 0;
  v_total_tax           NUMERIC(14, 2) := 0;
  v_total_amount        NUMERIC(14, 2) := 0;
  v_loyalty_discount    NUMERIC(14, 2) := 0;
  v_loyalty_earned      NUMERIC(10, 2) := 0;
  v_amount_paid         NUMERIC(14, 2) := 0;

  v_item                JSONB;
  v_line_sub            NUMERIC(14, 2);
  v_line_disc           NUMERIC(14, 2);
  v_line_taxable        NUMERIC(14, 2);
  v_cgst_r              NUMERIC(5, 2);
  v_sgst_r              NUMERIC(5, 2);
  v_igst_r              NUMERIC(5, 2);
  v_cgst_a              NUMERIC(14, 2);
  v_sgst_a              NUMERIC(14, 2);
  v_igst_a              NUMERIC(14, 2);
  v_tax_a               NUMERIC(14, 2);
  v_line_tot            NUMERIC(14, 2);
  v_sort_order          INT := 0;
  v_new_party_bal       NUMERIC(14, 2);
  v_new_revision        INT;
BEGIN
  -- 1. Lock existing invoice
  SELECT * INTO v_old_inv FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  v_org_id := v_old_inv.org_id;
  IF get_user_role_in_org(v_org_id) NOT IN ('super_admin', 'admin', 'partner') THEN
    RAISE EXCEPTION 'Insufficient privileges to edit saved invoices';
  END IF;

  IF v_old_inv.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot edit a cancelled invoice (%). Create a new invoice instead.', v_old_inv.invoice_no;
  END IF;

  IF v_old_inv.e_invoice_status = 'generated' THEN
    RAISE EXCEPTION 'Cannot edit invoice % with an active GST IRN. Cancel IRN first.', v_old_inv.invoice_no;
  END IF;

  -- 2. STEP A — Reverse ALL prior stock, balance, and loyalty effects cleanly
  v_rev := _reverse_invoice_effects(
    v_old_inv,
    'invoice_amendment_reversal'::ledger_entry_type,
    'Amendment Reversal for ' || v_old_inv.invoice_no || ' (Rev ' || v_old_inv.revision_no || ')',
    TRUE
  );

  -- Clear old line items before inserting updated snapshot
  DELETE FROM invoice_items WHERE invoice_id = p_invoice_id;

  -- 3. STEP B — Compute & apply new invoice lines
  v_new_party_id     := NULLIF(payload->>'party_id', '')::UUID;
  v_inv_type         := COALESCE((payload->>'invoice_type')::invoice_type, v_old_inv.invoice_type);
  v_is_interstate    := COALESCE((payload->>'is_interstate')::BOOLEAN, FALSE);
  v_loyalty_redeemed := COALESCE((payload->>'loyalty_points_redeemed')::NUMERIC, 0);
  v_new_revision     := v_old_inv.revision_no + 1;

  BEGIN
    v_payment_mode := (payload->>'payment_mode')::payment_mode;
  EXCEPTION WHEN invalid_text_representation THEN
    v_payment_mode := NULL;
  END;

  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    v_sort_order   := v_sort_order + 1;
    v_line_sub     := ROUND((v_item->>'quantity')::NUMERIC * (v_item->>'unit_price')::NUMERIC, 2);
    v_line_disc    := ROUND(v_line_sub * COALESCE((v_item->>'discount_pct')::NUMERIC, 0) / 100, 2);
    v_line_taxable := v_line_sub - v_line_disc;

    IF v_is_interstate THEN
      v_cgst_r := 0; v_sgst_r := 0;
      v_igst_r := COALESCE((v_item->>'tax_rate')::NUMERIC, 0);
      v_cgst_a := 0; v_sgst_a := 0;
      v_igst_a := ROUND(v_line_taxable * v_igst_r / 100, 2);
    ELSE
      v_cgst_r := ROUND(COALESCE((v_item->>'tax_rate')::NUMERIC, 0) / 2, 2);
      v_sgst_r := v_cgst_r;
      v_igst_r := 0;
      v_cgst_a := ROUND(v_line_taxable * v_cgst_r / 100, 2);
      v_sgst_a := v_cgst_a;
      v_igst_a := 0;
    END IF;

    v_tax_a    := v_cgst_a + v_sgst_a + v_igst_a;
    v_line_tot := v_line_taxable + v_tax_a;

    v_subtotal        := v_subtotal        + v_line_sub;
    v_discount_amount := v_discount_amount + v_line_disc;
    v_taxable_amount  := v_taxable_amount  + v_line_taxable;
    v_cgst_amount     := v_cgst_amount     + v_cgst_a;
    v_sgst_amount     := v_sgst_amount     + v_sgst_a;
    v_igst_amount     := v_igst_amount     + v_igst_a;
    v_total_tax       := v_total_tax       + v_tax_a;
    v_total_amount    := v_total_amount    + v_line_tot;

    INSERT INTO invoice_items (
      invoice_id, item_id, item_name, item_code, hsn_sac, unit,
      quantity, unit_price, discount_pct, taxable_amount,
      cgst_rate, sgst_rate, igst_rate,
      cgst_amount, sgst_amount, igst_amount,
      total_tax_amount, total_amount, sort_order
    ) VALUES (
      p_invoice_id,
      NULLIF(v_item->>'item_id', '')::UUID,
      v_item->>'item_name',
      NULLIF(v_item->>'item_code', ''),
      NULLIF(v_item->>'hsn_sac', ''),
      COALESCE(NULLIF(v_item->>'unit', ''), 'Pcs'),
      (v_item->>'quantity')::NUMERIC,
      (v_item->>'unit_price')::NUMERIC,
      COALESCE((v_item->>'discount_pct')::NUMERIC, 0),
      v_line_taxable,
      v_cgst_r, v_sgst_r, v_igst_r,
      v_cgst_a, v_sgst_a, v_igst_a,
      v_tax_a, v_line_tot,
      v_sort_order
    );

    -- Apply new stock mutation (skip quotations)
    IF v_inv_type != 'quotation' AND NULLIF(v_item->>'item_id', '') IS NOT NULL THEN
      IF v_inv_type = 'sales_return' THEN
        UPDATE items
          SET current_stock = current_stock + (v_item->>'quantity')::NUMERIC, updated_at = NOW()
          WHERE id = (v_item->>'item_id')::UUID AND org_id = v_org_id;
      ELSE
        UPDATE items
          SET current_stock = current_stock - (v_item->>'quantity')::NUMERIC, updated_at = NOW()
          WHERE id = (v_item->>'item_id')::UUID AND org_id = v_org_id;
      END IF;
    END IF;
  END LOOP;

  -- Loyalty math
  v_loyalty_discount := LEAST(v_loyalty_redeemed, v_total_amount);
  v_total_amount     := v_total_amount - v_loyalty_discount;
  v_amount_paid      := CASE WHEN v_payment_mode IS NOT NULL AND v_payment_mode != 'Credit' THEN v_total_amount ELSE 0 END;
  v_loyalty_earned   := CASE WHEN v_inv_type = 'sales_invoice' THEN FLOOR(v_total_amount * 0.01) ELSE 0 END;

  -- Update invoice header
  UPDATE invoices
    SET party_id                = v_new_party_id,
        invoice_type            = v_inv_type,
        invoice_date            = COALESCE((payload->>'invoice_date')::DATE, v_old_inv.invoice_date),
        due_date                = NULLIF(payload->>'due_date', '')::DATE,
        payment_mode            = v_payment_mode,
        status                  = CASE WHEN v_amount_paid >= v_total_amount THEN 'paid'::invoice_status
                                       WHEN v_amount_paid > 0 THEN 'partially_paid'::invoice_status
                                       ELSE 'draft'::invoice_status END,
        subtotal                = v_subtotal,
        discount_amount         = v_discount_amount,
        taxable_amount          = v_taxable_amount,
        cgst_amount             = v_cgst_amount,
        sgst_amount             = v_sgst_amount,
        igst_amount             = v_igst_amount,
        total_tax_amount        = v_total_tax,
        total_amount            = v_total_amount,
        amount_paid             = v_amount_paid,
        loyalty_points_redeemed = v_loyalty_redeemed,
        loyalty_discount_amount = v_loyalty_discount,
        loyalty_points_earned   = v_loyalty_earned,
        is_interstate           = v_is_interstate,
        place_of_supply         = NULLIF(payload->>'place_of_supply', ''),
        reverse_charge          = COALESCE((payload->>'reverse_charge')::BOOLEAN, FALSE),
        notes                   = NULLIF(payload->>'notes', ''),
        terms_conditions        = NULLIF(payload->>'terms_conditions', ''),
        reference_no            = NULLIF(payload->>'reference_no', ''),
        revision_no             = v_new_revision,
        stock_reversed          = FALSE,
        updated_at              = NOW()
    WHERE id = p_invoice_id;

  -- Apply new party balance, loyalty, and amended ledger entry
  IF v_new_party_id IS NOT NULL AND v_inv_type != 'quotation' THEN
    IF v_inv_type = 'sales_return' THEN
      UPDATE parties
        SET current_balance = current_balance - v_total_amount, updated_at = NOW()
        WHERE id = v_new_party_id AND org_id = v_org_id
        RETURNING current_balance INTO v_new_party_bal;
    ELSE
      UPDATE parties
        SET current_balance = current_balance + v_total_amount,
            loyalty_points  = GREATEST(0, loyalty_points - v_loyalty_redeemed + v_loyalty_earned),
            updated_at      = NOW()
        WHERE id = v_new_party_id AND org_id = v_org_id
        RETURNING current_balance INTO v_new_party_bal;
    END IF;

    INSERT INTO ledger_entries (
      org_id, party_id, invoice_id,
      entry_type, entry_date,
      debit, credit, running_balance,
      payment_mode, reference_no, notes, created_by
    ) VALUES (
      v_org_id, v_new_party_id, p_invoice_id,
      v_inv_type::TEXT::ledger_entry_type,
      COALESCE((payload->>'invoice_date')::DATE, CURRENT_DATE),
      CASE WHEN v_inv_type != 'sales_return' THEN v_total_amount ELSE 0 END,
      CASE WHEN v_inv_type = 'sales_return' THEN v_total_amount ELSE 0 END,
      COALESCE(v_new_party_bal, 0),
      v_payment_mode,
      v_old_inv.invoice_no,
      'Amended ' || v_old_inv.invoice_no || ' (Rev ' || v_new_revision || ')',
      auth.uid()
    );
  END IF;

  -- Record audit log
  INSERT INTO invoice_audit_logs (
    org_id, invoice_id, invoice_no, action, reason,
    stock_delta, balance_delta, loyalty_delta, before_snapshot, after_snapshot, performed_by
  ) VALUES (
    v_org_id, p_invoice_id, v_old_inv.invoice_no, 'edited',
    'Amended to Rev ' || v_new_revision,
    v_rev->'stock_deltas',
    v_total_amount - v_old_inv.total_amount,
    (v_loyalty_earned - v_loyalty_redeemed) - (v_old_inv.loyalty_points_earned - v_old_inv.loyalty_points_redeemed),
    to_jsonb(v_old_inv),
    jsonb_build_object('total_amount', v_total_amount, 'revision_no', v_new_revision),
    auth.uid()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'invoice_id', p_invoice_id,
    'invoice_no', v_old_inv.invoice_no,
    'revision_no', v_new_revision,
    'total_amount', v_total_amount,
    'previous_total', v_old_inv.total_amount,
    'loyalty_earned', v_loyalty_earned
  );
END;
$$;

GRANT SELECT ON invoice_audit_logs TO authenticated;
GRANT EXECUTE ON FUNCTION cancel_sales_invoice(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION delete_sales_invoice(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION update_sales_invoice(UUID, JSONB) TO authenticated;
