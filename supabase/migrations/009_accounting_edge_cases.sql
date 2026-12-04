-- =============================================================================
-- Migration: 009_accounting_edge_cases.sql
-- Description: Partial Payments (with overpayment-to-advance guard),
--              GST-Compliant Credit & Debit Notes (with optional stock reversal),
--              SEZ/UTGST metadata, and Idempotent Financial Year Opening Balance
--              Carry-Forward RPC.
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. EXTEND invoices WITH GST SUPPLY CATEGORY (Regular / SEZ / Export)
-- ---------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE gst_supply_category AS ENUM ('regular', 'sez_with_tax', 'sez_without_tax', 'export');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS supply_category gst_supply_category NOT NULL DEFAULT 'regular';

-- ---------------------------------------------------------------------------
-- 2. TABLE: invoice_payments (Partial & Split Receipts Against Invoices)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS invoice_payments (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id      UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  party_id        UUID REFERENCES parties(id) ON DELETE SET NULL,
  account_id      UUID REFERENCES bank_accounts(id) ON DELETE SET NULL,
  receipt_no      TEXT NOT NULL,
  payment_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_mode    payment_mode NOT NULL DEFAULT 'UPI',
  applied_amount  NUMERIC(14, 2) NOT NULL CHECK (applied_amount > 0),
  excess_advance  NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (excess_advance >= 0),
  reference_no    TEXT,
  notes           TEXT,
  created_by      UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice ON invoice_payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_org ON invoice_payments(org_id, payment_date DESC);

-- ---------------------------------------------------------------------------
-- 3. TABLE: credit_debit_notes (GST Section 34 Credit & Debit Notes)
-- ---------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE note_kind AS ENUM ('credit_note', 'debit_note');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS credit_debit_notes (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  note_no             TEXT NOT NULL,
  note_type           note_kind NOT NULL,
  original_invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
  party_id            UUID NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  note_date           DATE NOT NULL DEFAULT CURRENT_DATE,
  reason              TEXT NOT NULL,
  affects_stock       BOOLEAN NOT NULL DEFAULT FALSE,
  is_interstate       BOOLEAN NOT NULL DEFAULT FALSE,
  taxable_amount      NUMERIC(14, 2) NOT NULL CHECK (taxable_amount > 0),
  gst_rate            NUMERIC(5, 2) NOT NULL DEFAULT 0,
  cgst_amount         NUMERIC(14, 2) NOT NULL DEFAULT 0,
  sgst_amount         NUMERIC(14, 2) NOT NULL DEFAULT 0,
  igst_amount         NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount        NUMERIC(14, 2) NOT NULL CHECK (total_amount > 0),
  line_items          JSONB NOT NULL DEFAULT '[]',
  notes               TEXT,
  created_by          UUID REFERENCES auth.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, note_no)
);

CREATE INDEX IF NOT EXISTS idx_credit_debit_notes_org ON credit_debit_notes(org_id, note_date DESC);

-- ---------------------------------------------------------------------------
-- 4. TABLE: financial_year_closes (Idempotent Opening Balance Carry-Forwards)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS financial_year_closes (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  from_fy             TEXT NOT NULL, -- e.g. 'FY 2024-25'
  to_fy               TEXT NOT NULL, -- e.g. 'FY 2025-26'
  close_date          DATE NOT NULL, -- e.g. '2025-03-31'
  new_fy_start_date   DATE NOT NULL, -- e.g. '2025-04-01'
  parties_carried     INT NOT NULL DEFAULT 0,
  accounts_carried    INT NOT NULL DEFAULT 0,
  total_receivables   NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_payables      NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_cash_bank     NUMERIC(14, 2) NOT NULL DEFAULT 0,
  closing_snapshot    JSONB NOT NULL DEFAULT '{}',
  is_locked           BOOLEAN NOT NULL DEFAULT TRUE,
  closed_by           UUID REFERENCES auth.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, from_fy, to_fy)
);

-- ---------------------------------------------------------------------------
-- 5. RLS POLICIES
-- ---------------------------------------------------------------------------

ALTER TABLE invoice_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_debit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_year_closes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invoice_payments_org_isolation" ON invoice_payments;
DROP POLICY IF EXISTS "credit_debit_notes_org_isolation" ON credit_debit_notes;
DROP POLICY IF EXISTS "financial_year_closes_org_isolation" ON financial_year_closes;

CREATE POLICY "invoice_payments_org_isolation" ON invoice_payments
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "credit_debit_notes_org_isolation" ON credit_debit_notes
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "financial_year_closes_org_isolation" ON financial_year_closes
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

-- ---------------------------------------------------------------------------
-- 6. ATOMIC RPC: record_invoice_payment(payload JSONB)
--    Handles partial payments, exact balance settlement, overpayment-to-advance
--    guard, Cash/Bank account credit, and continuous party ledger entry.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION record_invoice_payment(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_invoice_id      UUID := (payload->>'invoice_id')::UUID;
  v_account_id      UUID := NULLIF(payload->>'account_id', '')::UUID;
  v_amount          NUMERIC(14, 2) := (payload->>'amount')::NUMERIC;
  v_allow_excess    BOOLEAN := COALESCE((payload->>'allow_excess_as_advance')::BOOLEAN, FALSE);
  v_pay_date        DATE := COALESCE((payload->>'payment_date')::DATE, CURRENT_DATE);
  v_mode            payment_mode := COALESCE((payload->>'payment_mode')::payment_mode, 'UPI');
  v_ref_no          TEXT := NULLIF(payload->>'reference_no', '');
  v_notes           TEXT := NULLIF(payload->>'notes', '');

  v_inv             invoices%ROWTYPE;
  v_applied         NUMERIC(14, 2);
  v_excess          NUMERIC(14, 2) := 0;
  v_new_paid        NUMERIC(14, 2);
  v_new_status      invoice_status;
  v_receipt_no      TEXT;
  v_new_party_bal   NUMERIC(14, 2);
  v_new_bank_bal    NUMERIC(14, 2);
  v_cnt             INT;
BEGIN
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  SELECT * INTO v_inv FROM invoices WHERE id = v_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  IF get_user_role_in_org(v_inv.org_id) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_inv.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot record payment against a cancelled invoice (%)', v_inv.invoice_no;
  END IF;

  IF v_inv.balance_due <= 0 THEN
    RAISE EXCEPTION 'Invoice % is already fully paid (balance due is ₹0.00)', v_inv.invoice_no;
  END IF;

  -- Overpayment edge-case handling
  IF v_amount > v_inv.balance_due THEN
    IF NOT v_allow_excess THEN
      RAISE EXCEPTION 'Payment ₹% exceeds remaining balance due ₹%. Enable "Credit excess as Advance" to record overpayment.',
        v_amount, v_inv.balance_due;
    END IF;
    v_applied := v_inv.balance_due;
    v_excess  := ROUND(v_amount - v_inv.balance_due, 2);
  ELSE
    v_applied := v_amount;
    v_excess  := 0;
  END IF;

  SELECT COUNT(*) + 1 INTO v_cnt FROM invoice_payments WHERE org_id = v_inv.org_id;
  v_receipt_no := 'RCP-' || TO_CHAR(v_pay_date, 'YYMM') || '-' || LPAD(v_cnt::TEXT, 4, '0');

  -- 1. Update invoice amount_paid & status
  v_new_paid := ROUND(v_inv.amount_paid + v_applied, 2);
  v_new_status := CASE
    WHEN v_new_paid >= v_inv.total_amount THEN 'paid'::invoice_status
    ELSE 'partially_paid'::invoice_status
  END;

  UPDATE invoices
    SET amount_paid  = v_new_paid,
        status       = v_new_status,
        payment_mode = v_mode,
        updated_at   = NOW()
    WHERE id = v_invoice_id;

  -- 2. Record payment voucher
  INSERT INTO invoice_payments (
    org_id, invoice_id, party_id, account_id, receipt_no,
    payment_date, payment_mode, applied_amount, excess_advance,
    reference_no, notes, created_by
  ) VALUES (
    v_inv.org_id, v_invoice_id, v_inv.party_id, v_account_id, v_receipt_no,
    v_pay_date, v_mode, v_applied, v_excess, v_ref_no, v_notes, auth.uid()
  );

  -- 3. Credit party balance by full received amount (invoice settlement + advance)
  IF v_inv.party_id IS NOT NULL THEN
    UPDATE parties
      SET current_balance = current_balance - v_amount,
          updated_at      = NOW()
      WHERE id = v_inv.party_id AND org_id = v_inv.org_id
      RETURNING current_balance INTO v_new_party_bal;

    INSERT INTO ledger_entries (
      org_id, party_id, invoice_id,
      entry_type, entry_date, debit, credit, running_balance,
      payment_mode, reference_no, notes, created_by
    ) VALUES (
      v_inv.org_id, v_inv.party_id, v_invoice_id,
      'payment_in'::ledger_entry_type, v_pay_date, 0, v_amount, COALESCE(v_new_party_bal, 0),
      v_mode, v_receipt_no,
      'Payment received for ' || v_inv.invoice_no ||
        CASE WHEN v_excess > 0 THEN ' (incl. ₹' || v_excess || ' excess advance)' ELSE '' END,
      auth.uid()
    );
  END IF;

  -- 4. Credit Cash / Bank account atomically
  IF v_account_id IS NOT NULL THEN
    UPDATE bank_accounts
      SET current_balance = current_balance + v_amount,
          updated_at      = NOW()
      WHERE id = v_account_id AND org_id = v_inv.org_id
      RETURNING current_balance INTO v_new_bank_bal;

    INSERT INTO bank_transactions (
      org_id, account_id, txn_type, direction, amount, running_balance,
      payment_mode, reference_no, description, txn_date, created_by
    ) VALUES (
      v_inv.org_id, v_account_id, 'sales_receipt', 'in', v_amount, COALESCE(v_new_bank_bal, 0),
      v_mode, v_receipt_no, 'Receipt for ' || v_inv.invoice_no, v_pay_date, auth.uid()
    );
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'receipt_no', v_receipt_no,
    'applied_amount', v_applied,
    'excess_advance', v_excess,
    'new_amount_paid', v_new_paid,
    'new_balance_due', ROUND(v_inv.total_amount - v_new_paid, 2),
    'new_status', v_new_status
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. ATOMIC RPC: issue_credit_debit_note(payload JSONB)
--    Enforces GST tax-regime inheritance from original invoice, caps Credit Notes
--    at original invoice total, supports non-stock (discount/rate diff) vs stock
--    notes, and updates party balance & ledger with exact zero-paisa-drift math.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION issue_credit_debit_note(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id         UUID := (payload->>'org_id')::UUID;
  v_note_type      note_kind := (payload->>'note_type')::note_kind;
  v_orig_inv_id    UUID := NULLIF(payload->>'original_invoice_id', '')::UUID;
  v_party_id       UUID := (payload->>'party_id')::UUID;
  v_note_date      DATE := COALESCE((payload->>'note_date')::DATE, CURRENT_DATE);
  v_reason         TEXT := COALESCE(NULLIF(payload->>'reason', ''), 'Rate Difference');
  v_affects_stock  BOOLEAN := COALESCE((payload->>'affects_stock')::BOOLEAN, FALSE);
  v_is_interstate  BOOLEAN := COALESCE((payload->>'is_interstate')::BOOLEAN, FALSE);
  v_taxable        NUMERIC(14, 2) := ROUND((payload->>'taxable_amount')::NUMERIC, 2);
  v_gst_rate       NUMERIC(5, 2) := COALESCE((payload->>'gst_rate')::NUMERIC, 0);

  v_total_tax      NUMERIC(14, 2);
  v_cgst           NUMERIC(14, 2) := 0;
  v_sgst           NUMERIC(14, 2) := 0;
  v_igst           NUMERIC(14, 2) := 0;
  v_total          NUMERIC(14, 2);
  v_orig_inv       invoices%ROWTYPE;
  v_prior_cn_sum   NUMERIC(14, 2) := 0;
  v_note_no        TEXT;
  v_note_id        UUID;
  v_cnt            INT;
  v_bal_delta      NUMERIC(14, 2);
  v_new_party_bal  NUMERIC(14, 2);
  v_item           JSONB;
BEGIN
  IF get_user_role_in_org(v_org_id) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_taxable <= 0 THEN
    RAISE EXCEPTION 'Taxable amount must be greater than zero';
  END IF;

  -- If linked to an original invoice, inherit its GST interstate regime & validate cap
  IF v_orig_inv_id IS NOT NULL THEN
    SELECT * INTO v_orig_inv FROM invoices WHERE id = v_orig_inv_id AND org_id = v_org_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Original invoice not found';
    END IF;
    IF v_orig_inv.status = 'cancelled' THEN
      RAISE EXCEPTION 'Cannot issue note against cancelled invoice %', v_orig_inv.invoice_no;
    END IF;
    -- Enforce GST Section 34 mirror: IGST vs CGST+SGST must match original invoice
    v_is_interstate := v_orig_inv.is_interstate OR v_orig_inv.supply_category IN ('sez_with_tax', 'export');
  END IF;

  -- Zero-paisa-drift GST split: cgst + sgst ALWAYS equals total_tax
  v_total_tax := ROUND(v_taxable * v_gst_rate / 100.0, 2);
  IF v_is_interstate THEN
    v_igst := v_total_tax;
  ELSE
    v_cgst := ROUND(v_total_tax / 2.0, 2);
    v_sgst := ROUND(v_total_tax - v_cgst, 2);
  END IF;
  v_total := ROUND(v_taxable + v_total_tax, 2);

  -- Cap cumulative credit notes against original invoice total
  IF v_note_type = 'credit_note' AND v_orig_inv_id IS NOT NULL THEN
    SELECT COALESCE(SUM(total_amount), 0) INTO v_prior_cn_sum
    FROM credit_debit_notes
    WHERE original_invoice_id = v_orig_inv_id AND note_type = 'credit_note';

    IF (v_prior_cn_sum + v_total) > v_orig_inv.total_amount THEN
      RAISE EXCEPTION 'Credit Note total (₹%) plus prior credit notes (₹%) exceeds original invoice % total (₹%)',
        v_total, v_prior_cn_sum, v_orig_inv.invoice_no, v_orig_inv.total_amount;
    END IF;
  END IF;

  SELECT COUNT(*) + 1 INTO v_cnt
  FROM credit_debit_notes WHERE org_id = v_org_id AND note_type = v_note_type;

  v_note_no := (CASE WHEN v_note_type = 'credit_note' THEN 'CN-' ELSE 'DN-' END)
            || TO_CHAR(v_note_date, 'YYMM') || '-' || LPAD(v_cnt::TEXT, 4, '0');

  INSERT INTO credit_debit_notes (
    org_id, note_no, note_type, original_invoice_id, party_id, note_date,
    reason, affects_stock, is_interstate, taxable_amount, gst_rate,
    cgst_amount, sgst_amount, igst_amount, total_amount, line_items, notes, created_by
  ) VALUES (
    v_org_id, v_note_no, v_note_type, v_orig_inv_id, v_party_id, v_note_date,
    v_reason, v_affects_stock, v_is_interstate, v_taxable, v_gst_rate,
    v_cgst, v_sgst, v_igst, v_total, COALESCE(payload->'line_items', '[]'::JSONB),
    NULLIF(payload->>'notes', ''), auth.uid()
  )
  RETURNING id INTO v_note_id;

  -- Optional stock adjustment ONLY when physically returning goods (NOT for rate diff/discount)
  IF v_affects_stock AND payload ? 'line_items' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'line_items')
    LOOP
      IF NULLIF(v_item->>'item_id', '') IS NOT NULL THEN
        UPDATE items
          SET current_stock = current_stock + (
                CASE WHEN v_note_type = 'credit_note'
                  THEN COALESCE((v_item->>'quantity')::NUMERIC, 0)
                  ELSE -COALESCE((v_item->>'quantity')::NUMERIC, 0)
                END
              ),
              updated_at = NOW()
          WHERE id = (v_item->>'item_id')::UUID AND org_id = v_org_id;
      END IF;
    END LOOP;
  END IF;

  -- Update party balance: Credit Note reduces receivable (-), Debit Note increases receivable / reduces payable (+)
  v_bal_delta := CASE WHEN v_note_type = 'credit_note' THEN -v_total ELSE v_total END;

  UPDATE parties
    SET current_balance = current_balance + v_bal_delta,
        updated_at      = NOW()
    WHERE id = v_party_id AND org_id = v_org_id
    RETURNING current_balance INTO v_new_party_bal;

  -- Post ledger entry
  INSERT INTO ledger_entries (
    org_id, party_id, invoice_id,
    entry_type, entry_date,
    debit, credit, running_balance,
    reference_no, notes, created_by
  ) VALUES (
    v_org_id, v_party_id, v_orig_inv_id,
    v_note_type::TEXT::ledger_entry_type, v_note_date,
    CASE WHEN v_bal_delta > 0 THEN v_bal_delta ELSE 0 END,
    CASE WHEN v_bal_delta < 0 THEN ABS(v_bal_delta) ELSE 0 END,
    COALESCE(v_new_party_bal, 0),
    v_note_no,
    (CASE WHEN v_note_type = 'credit_note' THEN 'Credit Note: ' ELSE 'Debit Note: ' END)
      || v_reason || CASE WHEN v_affects_stock THEN ' (Stock adjusted)' ELSE ' (Financial only)' END,
    auth.uid()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'note_id', v_note_id,
    'note_no', v_note_no,
    'cgst_amount', v_cgst,
    'sgst_amount', v_sgst,
    'igst_amount', v_igst,
    'total_amount', v_total,
    'new_party_balance', v_new_party_bal
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. ATOMIC RPC: carry_forward_financial_year
--    Idempotent Indian Financial Year rollover (e.g. FY 2024-25 -> FY 2025-26).
--    Snapshots & carries forward every Party and Cash/Bank closing balance as
--    next FY's opening_balance without double-counting live balances!
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION carry_forward_financial_year(
  p_org_id     UUID,
  p_from_fy    TEXT,
  p_to_fy      TEXT,
  p_close_date DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_new_start        DATE := p_close_date + INTERVAL '1 day';
  v_parties_cnt      INT := 0;
  v_accounts_cnt     INT := 0;
  v_tot_receivable   NUMERIC(14, 2) := 0;
  v_tot_payable      NUMERIC(14, 2) := 0;
  v_tot_cash_bank    NUMERIC(14, 2) := 0;
  v_party            RECORD;
  v_acc              RECORD;
  v_party_snaps      JSONB := '[]'::JSONB;
  v_acc_snaps        JSONB := '[]'::JSONB;
BEGIN
  IF get_user_role_in_org(p_org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can execute Financial Year closing & opening balance carry-forward';
  END IF;

  -- Idempotency check: prevent duplicate rollover of same financial year
  IF EXISTS (
    SELECT 1 FROM financial_year_closes
    WHERE org_id = p_org_id AND from_fy = p_from_fy AND to_fy = p_to_fy
  ) THEN
    RAISE EXCEPTION 'Financial year rollover % -> % has already been executed (duplicate carry-forward blocked).',
      p_from_fy, p_to_fy;
  END IF;

  -- 1. Carry forward every Party's closing balance into next FY opening_balance
  FOR v_party IN
    SELECT id, name, current_balance
    FROM parties
    WHERE org_id = p_org_id
    FOR UPDATE
  LOOP
    v_parties_cnt := v_parties_cnt + 1;
    IF v_party.current_balance > 0 THEN
      v_tot_receivable := v_tot_receivable + v_party.current_balance;
    ELSE
      v_tot_payable := v_tot_payable + ABS(v_party.current_balance);
    END IF;

    -- Set opening_balance for the new FY to exact closing balance (current_balance remains continuous!)
    UPDATE parties
      SET opening_balance = v_party.current_balance,
          updated_at      = NOW()
      WHERE id = v_party.id;

    -- Post dated opening_balance marker on April 1 (zero net mutation to current_balance)
    IF v_party.current_balance != 0 THEN
      INSERT INTO ledger_entries (
        org_id, party_id, entry_type, entry_date,
        debit, credit, running_balance, reference_no, notes, created_by
      ) VALUES (
        p_org_id, v_party.id, 'opening_balance'::ledger_entry_type, v_new_start,
        CASE WHEN v_party.current_balance > 0 THEN v_party.current_balance ELSE 0 END,
        CASE WHEN v_party.current_balance < 0 THEN ABS(v_party.current_balance) ELSE 0 END,
        v_party.current_balance,
        'OB-' || REPLACE(p_to_fy, ' ', ''),
        'Opening Balance carried forward from ' || p_from_fy,
        auth.uid()
      );
    END IF;

    v_party_snaps := v_party_snaps || jsonb_build_object(
      'party_id', v_party.id,
      'name', v_party.name,
      'carried_balance', v_party.current_balance
    );
  END LOOP;

  -- 2. Carry forward Cash & Bank accounts closing balances
  FOR v_acc IN
    SELECT id, account_name, current_balance
    FROM bank_accounts
    WHERE org_id = p_org_id AND is_active = TRUE
    FOR UPDATE
  LOOP
    v_accounts_cnt  := v_accounts_cnt + 1;
    v_tot_cash_bank := v_tot_cash_bank + v_acc.current_balance;

    UPDATE bank_accounts
      SET opening_balance = v_acc.current_balance,
          updated_at      = NOW()
      WHERE id = v_acc.id;

    v_acc_snaps := v_acc_snaps || jsonb_build_object(
      'account_id', v_acc.id,
      'account_name', v_acc.account_name,
      'carried_balance', v_acc.current_balance
    );
  END LOOP;

  -- 3. Lock financial year close record
  INSERT INTO financial_year_closes (
    org_id, from_fy, to_fy, close_date, new_fy_start_date,
    parties_carried, accounts_carried, total_receivables, total_payables,
    total_cash_bank, closing_snapshot, is_locked, closed_by
  ) VALUES (
    p_org_id, p_from_fy, p_to_fy, p_close_date, v_new_start,
    v_parties_cnt, v_accounts_cnt, v_tot_receivable, v_tot_payable,
    v_tot_cash_bank,
    jsonb_build_object('parties', v_party_snaps, 'accounts', v_acc_snaps),
    TRUE, auth.uid()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'from_fy', p_from_fy,
    'to_fy', p_to_fy,
    'new_fy_start_date', v_new_start,
    'parties_carried', v_parties_cnt,
    'accounts_carried', v_accounts_cnt,
    'total_receivables', v_tot_receivable,
    'total_payables', v_tot_payable,
    'total_cash_bank', v_tot_cash_bank
  );
END;
$$;

GRANT SELECT, INSERT ON invoice_payments TO authenticated;
GRANT SELECT, INSERT ON credit_debit_notes TO authenticated;
GRANT SELECT, INSERT ON financial_year_closes TO authenticated;
GRANT EXECUTE ON FUNCTION record_invoice_payment(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION issue_credit_debit_note(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION carry_forward_financial_year(UUID, TEXT, TEXT, DATE) TO authenticated;
