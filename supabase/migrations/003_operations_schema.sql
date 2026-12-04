-- =============================================================================
-- Migration: 003_operations_schema.sql
-- Description: Connected Operational Modules — POS Billing (Split Payments &
--              Held Bills), Cash & Bank (Accounts, Cheques, Contra Transfers),
--              and Expenses (Categories, GST ITC, Payment Mode).
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- ENUMS
-- ---------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE bank_account_type AS ENUM ('cash', 'bank');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE cheque_status AS ENUM ('pending', 'cleared', 'bounced');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE cheque_direction AS ENUM ('received', 'issued');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE bank_txn_type AS ENUM (
    'pos_sale',
    'sales_receipt',
    'purchase_payment',
    'expense',
    'contra_in',
    'contra_out',
    'cheque_in',
    'cheque_out',
    'opening_balance',
    'adjustment'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE expense_category AS ENUM (
    'Rent',
    'Electricity',
    'Packaging',
    'Salaries',
    'Internet & Phone',
    'Logistics & Freight',
    'Office Supplies',
    'Maintenance',
    'Marketing',
    'Other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- TABLE: bank_accounts (Cash-in-Hand + Multiple Bank Accounts)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS bank_accounts (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  account_name    TEXT NOT NULL,
  account_type    bank_account_type NOT NULL DEFAULT 'bank',
  bank_name       TEXT,
  account_number  TEXT,
  ifsc_code       TEXT,
  upi_id          TEXT,
  opening_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  current_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  is_default      BOOLEAN NOT NULL DEFAULT FALSE,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_bank_accounts_updated_at ON bank_accounts;
CREATE TRIGGER set_bank_accounts_updated_at
  BEFORE UPDATE ON bank_accounts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_bank_accounts_org_id ON bank_accounts(org_id);

-- ---------------------------------------------------------------------------
-- TABLE: bank_transactions (Unified Cash & Bank Ledger)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS bank_transactions (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  account_id      UUID NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
  txn_type        bank_txn_type NOT NULL,
  direction       TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  amount          NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
  running_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  payment_mode    payment_mode,
  reference_no    TEXT,
  description     TEXT,
  counterparty_account_id UUID REFERENCES bank_accounts(id) ON DELETE SET NULL,
  txn_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by      UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bank_transactions_org_id ON bank_transactions(org_id);
CREATE INDEX IF NOT EXISTS idx_bank_transactions_account_id ON bank_transactions(account_id, txn_date DESC);

-- ---------------------------------------------------------------------------
-- TABLE: cheques (Cheque Clearing Tracker)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS cheques (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  cheque_no       TEXT NOT NULL,
  direction       cheque_direction NOT NULL DEFAULT 'received',
  party_id        UUID REFERENCES parties(id) ON DELETE SET NULL,
  party_name      TEXT NOT NULL,
  bank_account_id UUID REFERENCES bank_accounts(id) ON DELETE SET NULL,
  drawer_bank     TEXT,
  amount          NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  cheque_date     DATE NOT NULL DEFAULT CURRENT_DATE,
  clearing_date   DATE,
  status          cheque_status NOT NULL DEFAULT 'pending',
  notes           TEXT,
  created_by      UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_cheques_updated_at ON cheques;
CREATE TRIGGER set_cheques_updated_at
  BEFORE UPDATE ON cheques
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_cheques_org_id ON cheques(org_id);
CREATE INDEX IF NOT EXISTS idx_cheques_status ON cheques(status);

-- ---------------------------------------------------------------------------
-- TABLE: expenses (Operational Expenses with GST Input Tax Credit)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS expenses (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  expense_no      TEXT NOT NULL,
  category        expense_category NOT NULL DEFAULT 'Other',
  description     TEXT NOT NULL,
  vendor_name     TEXT,
  vendor_gstin    TEXT,
  base_amount     NUMERIC(14, 2) NOT NULL CHECK (base_amount >= 0),
  has_gst_itc     BOOLEAN NOT NULL DEFAULT FALSE,
  gst_rate        NUMERIC(5, 2) NOT NULL DEFAULT 0,
  gst_amount      NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount    NUMERIC(14, 2) NOT NULL CHECK (total_amount >= 0),
  payment_mode    payment_mode NOT NULL DEFAULT 'Cash',
  account_id      UUID REFERENCES bank_accounts(id) ON DELETE SET NULL,
  expense_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  receipt_ref     TEXT,
  notes           TEXT,
  created_by      UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, expense_no)
);

DROP TRIGGER IF EXISTS set_expenses_updated_at ON expenses;
CREATE TRIGGER set_expenses_updated_at
  BEFORE UPDATE ON expenses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_expenses_org_id ON expenses(org_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses(category);

-- ---------------------------------------------------------------------------
-- TABLE: pos_held_bills (Hold / Resume Carts in POS)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS pos_held_bills (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id            UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  hold_label        TEXT NOT NULL,
  party_id          UUID REFERENCES parties(id) ON DELETE SET NULL,
  party_name        TEXT,
  cart_items        JSONB NOT NULL DEFAULT '[]',
  loyalty_redeemed  NUMERIC(10, 2) NOT NULL DEFAULT 0,
  notes             TEXT,
  held_by           UUID REFERENCES auth.users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pos_held_bills_org_id ON pos_held_bills(org_id);

-- ---------------------------------------------------------------------------
-- RLS POLICIES
-- ---------------------------------------------------------------------------

ALTER TABLE bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE cheques ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos_held_bills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bank_accounts_org_isolation" ON bank_accounts;
DROP POLICY IF EXISTS "bank_transactions_org_isolation" ON bank_transactions;
DROP POLICY IF EXISTS "cheques_org_isolation" ON cheques;
DROP POLICY IF EXISTS "expenses_org_isolation" ON expenses;
DROP POLICY IF EXISTS "pos_held_bills_org_isolation" ON pos_held_bills;

CREATE POLICY "bank_accounts_org_isolation" ON bank_accounts
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "bank_transactions_org_isolation" ON bank_transactions
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "cheques_org_isolation" ON cheques
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "expenses_org_isolation" ON expenses
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "pos_held_bills_org_isolation" ON pos_held_bills
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

-- ---------------------------------------------------------------------------
-- ATOMIC RPC: create_pos_checkout(payload JSONB)
-- Creates POS Sales Invoice + decrements stock + handles loyalty + splits
-- payment across Cash-in-Hand and Bank/UPI/Card accounts in one transaction.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION create_pos_checkout(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id          UUID;
  v_inv_result      JSONB;
  v_invoice_id      UUID;
  v_invoice_no      TEXT;
  v_split           JSONB;
  v_account_id      UUID;
  v_split_amount    NUMERIC(14, 2);
  v_split_mode      payment_mode;
  v_new_balance     NUMERIC(14, 2);
BEGIN
  v_org_id := (payload->>'org_id')::UUID;

  -- 1. Delegate core invoice + stock + loyalty + ledger creation to atomic RPC
  v_inv_result := create_sales_invoice(payload);
  v_invoice_id := (v_inv_result->>'invoice_id')::UUID;
  v_invoice_no := v_inv_result->>'invoice_no';

  -- 2. Apply split payments to Cash / Bank accounts
  IF payload ? 'payment_splits' AND jsonb_array_length(payload->'payment_splits') > 0 THEN
    FOR v_split IN SELECT * FROM jsonb_array_elements(payload->'payment_splits')
    LOOP
      v_split_amount := COALESCE((v_split->>'amount')::NUMERIC, 0);
      IF v_split_amount <= 0 THEN CONTINUE; END IF;

      v_account_id := NULLIF(v_split->>'account_id', '')::UUID;
      BEGIN
        v_split_mode := (v_split->>'mode')::payment_mode;
      EXCEPTION WHEN invalid_text_representation THEN
        v_split_mode := 'Cash'::payment_mode;
      END;

      IF v_account_id IS NOT NULL THEN
        UPDATE bank_accounts
          SET current_balance = current_balance + v_split_amount,
              updated_at      = NOW()
          WHERE id = v_account_id AND org_id = v_org_id
          RETURNING current_balance INTO v_new_balance;

        INSERT INTO bank_transactions (
          org_id, account_id, txn_type, direction, amount,
          running_balance, payment_mode, reference_no, description,
          txn_date, created_by
        ) VALUES (
          v_org_id, v_account_id, 'pos_sale', 'in', v_split_amount,
          COALESCE(v_new_balance, 0), v_split_mode, v_invoice_no,
          'POS Checkout ' || v_invoice_no,
          COALESCE((payload->>'invoice_date')::DATE, CURRENT_DATE),
          auth.uid()
        );
      END IF;
    END LOOP;
  END IF;

  RETURN v_inv_result;
END;
$$;

-- ---------------------------------------------------------------------------
-- ATOMIC RPC: create_contra_transfer(payload JSONB)
-- Transfers funds atomically between Cash-in-Hand and Bank Accounts (or Bank<->Bank).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION create_contra_transfer(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id          UUID;
  v_from_id         UUID;
  v_to_id           UUID;
  v_amount          NUMERIC(14, 2);
  v_txn_date        DATE;
  v_ref_no          TEXT;
  v_notes           TEXT;
  v_from_balance    NUMERIC(14, 2);
  v_to_balance      NUMERIC(14, 2);
BEGIN
  v_org_id   := (payload->>'org_id')::UUID;
  v_from_id  := (payload->>'from_account_id')::UUID;
  v_to_id    := (payload->>'to_account_id')::UUID;
  v_amount   := (payload->>'amount')::NUMERIC;
  v_txn_date := COALESCE((payload->>'txn_date')::DATE, CURRENT_DATE);
  v_ref_no   := COALESCE(NULLIF(payload->>'reference_no', ''), 'CNT-' || TO_CHAR(NOW(), 'YYMMDD-HH24MI'));
  v_notes    := NULLIF(payload->>'notes', '');

  IF v_from_id = v_to_id THEN
    RAISE EXCEPTION 'Source and destination accounts must be different';
  END IF;
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Transfer amount must be positive';
  END IF;

  -- Debit source
  UPDATE bank_accounts
    SET current_balance = current_balance - v_amount, updated_at = NOW()
    WHERE id = v_from_id AND org_id = v_org_id
    RETURNING current_balance INTO v_from_balance;

  -- Credit destination
  UPDATE bank_accounts
    SET current_balance = current_balance + v_amount, updated_at = NOW()
    WHERE id = v_to_id AND org_id = v_org_id
    RETURNING current_balance INTO v_to_balance;

  -- Outflow entry
  INSERT INTO bank_transactions (
    org_id, account_id, txn_type, direction, amount, running_balance,
    payment_mode, reference_no, description, counterparty_account_id, txn_date, created_by
  ) VALUES (
    v_org_id, v_from_id, 'contra_out', 'out', v_amount, v_from_balance,
    'Bank_Transfer', v_ref_no, COALESCE(v_notes, 'Contra transfer out'), v_to_id, v_txn_date, auth.uid()
  );

  -- Inflow entry
  INSERT INTO bank_transactions (
    org_id, account_id, txn_type, direction, amount, running_balance,
    payment_mode, reference_no, description, counterparty_account_id, txn_date, created_by
  ) VALUES (
    v_org_id, v_to_id, 'contra_in', 'in', v_amount, v_to_balance,
    'Bank_Transfer', v_ref_no, COALESCE(v_notes, 'Contra transfer in'), v_from_id, v_txn_date, auth.uid()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'reference_no', v_ref_no,
    'from_balance', v_from_balance,
    'to_balance', v_to_balance
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- ATOMIC RPC: update_cheque_status(p_cheque_id UUID, p_new_status cheque_status)
-- Updates cheque status and credits/debits linked bank account when cleared.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION update_cheque_status(
  p_cheque_id  UUID,
  p_new_status cheque_status
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_chq         cheques%ROWTYPE;
  v_new_balance NUMERIC(14, 2);
BEGIN
  SELECT * INTO v_chq FROM cheques WHERE id = p_cheque_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cheque not found';
  END IF;

  IF v_chq.status = 'cleared' THEN
    RAISE EXCEPTION 'Cheque is already cleared';
  END IF;

  UPDATE cheques
    SET status        = p_new_status,
        clearing_date = CASE WHEN p_new_status = 'cleared' THEN CURRENT_DATE ELSE clearing_date END,
        updated_at    = NOW()
    WHERE id = p_cheque_id;

  IF p_new_status = 'cleared' AND v_chq.bank_account_id IS NOT NULL THEN
    IF v_chq.direction = 'received' THEN
      UPDATE bank_accounts
        SET current_balance = current_balance + v_chq.amount, updated_at = NOW()
        WHERE id = v_chq.bank_account_id
        RETURNING current_balance INTO v_new_balance;

      INSERT INTO bank_transactions (
        org_id, account_id, txn_type, direction, amount, running_balance,
        payment_mode, reference_no, description, txn_date, created_by
      ) VALUES (
        v_chq.org_id, v_chq.bank_account_id, 'cheque_in', 'in', v_chq.amount, v_new_balance,
        'Cheque', v_chq.cheque_no, 'Cheque cleared from ' || v_chq.party_name, CURRENT_DATE, auth.uid()
      );
    ELSE
      UPDATE bank_accounts
        SET current_balance = current_balance - v_chq.amount, updated_at = NOW()
        WHERE id = v_chq.bank_account_id
        RETURNING current_balance INTO v_new_balance;

      INSERT INTO bank_transactions (
        org_id, account_id, txn_type, direction, amount, running_balance,
        payment_mode, reference_no, description, txn_date, created_by
      ) VALUES (
        v_chq.org_id, v_chq.bank_account_id, 'cheque_out', 'out', v_chq.amount, v_new_balance,
        'Cheque', v_chq.cheque_no, 'Cheque cleared to ' || v_chq.party_name, CURRENT_DATE, auth.uid()
      );
    END IF;
  END IF;

  RETURN jsonb_build_object('success', TRUE, 'status', p_new_status, 'new_balance', v_new_balance);
END;
$$;

-- ---------------------------------------------------------------------------
-- ATOMIC RPC: create_expense_entry(payload JSONB)
-- Records expense with GST ITC calculation and debits linked Cash/Bank account.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION create_expense_entry(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id       UUID;
  v_account_id   UUID;
  v_base         NUMERIC(14, 2);
  v_has_itc      BOOLEAN;
  v_gst_rate     NUMERIC(5, 2);
  v_gst_amt      NUMERIC(14, 2);
  v_total        NUMERIC(14, 2);
  v_count        INT;
  v_expense_no   TEXT;
  v_expense_id   UUID;
  v_new_balance  NUMERIC(14, 2);
BEGIN
  v_org_id     := (payload->>'org_id')::UUID;
  v_account_id := NULLIF(payload->>'account_id', '')::UUID;
  v_base       := COALESCE((payload->>'base_amount')::NUMERIC, 0);
  v_has_itc    := COALESCE((payload->>'has_gst_itc')::BOOLEAN, FALSE);
  v_gst_rate   := CASE WHEN v_has_itc THEN COALESCE((payload->>'gst_rate')::NUMERIC, 0) ELSE 0 END;
  v_gst_amt    := ROUND(v_base * v_gst_rate / 100, 2);
  v_total      := v_base + v_gst_amt;

  SELECT COUNT(*) + 1 INTO v_count FROM expenses WHERE org_id = v_org_id;
  v_expense_no := 'EXP-' || TO_CHAR(CURRENT_DATE, 'YYMM') || '-' || LPAD(v_count::TEXT, 4, '0');

  INSERT INTO expenses (
    org_id, expense_no, category, description, vendor_name, vendor_gstin,
    base_amount, has_gst_itc, gst_rate, gst_amount, total_amount,
    payment_mode, account_id, expense_date, receipt_ref, notes, created_by
  ) VALUES (
    v_org_id,
    v_expense_no,
    COALESCE((payload->>'category')::expense_category, 'Other'),
    payload->>'description',
    NULLIF(payload->>'vendor_name', ''),
    NULLIF(payload->>'vendor_gstin', ''),
    v_base, v_has_itc, v_gst_rate, v_gst_amt, v_total,
    COALESCE((payload->>'payment_mode')::payment_mode, 'Cash'),
    v_account_id,
    COALESCE((payload->>'expense_date')::DATE, CURRENT_DATE),
    NULLIF(payload->>'receipt_ref', ''),
    NULLIF(payload->>'notes', ''),
    auth.uid()
  )
  RETURNING id INTO v_expense_id;

  IF v_account_id IS NOT NULL THEN
    UPDATE bank_accounts
      SET current_balance = current_balance - v_total, updated_at = NOW()
      WHERE id = v_account_id AND org_id = v_org_id
      RETURNING current_balance INTO v_new_balance;

    INSERT INTO bank_transactions (
      org_id, account_id, txn_type, direction, amount, running_balance,
      payment_mode, reference_no, description, txn_date, created_by
    ) VALUES (
      v_org_id, v_account_id, 'expense', 'out', v_total, COALESCE(v_new_balance, 0),
      COALESCE((payload->>'payment_mode')::payment_mode, 'Cash'),
      v_expense_no,
      (payload->>'category') || ': ' || (payload->>'description'),
      COALESCE((payload->>'expense_date')::DATE, CURRENT_DATE),
      auth.uid()
    );
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'expense_id', v_expense_id,
    'expense_no', v_expense_no,
    'total_amount', v_total,
    'gst_amount', v_gst_amt
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- GRANTS
-- ---------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE, DELETE ON bank_accounts TO authenticated;
GRANT SELECT, INSERT ON bank_transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON cheques TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON expenses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON pos_held_bills TO authenticated;

GRANT EXECUTE ON FUNCTION create_pos_checkout(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION create_contra_transfer(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION update_cheque_status(UUID, cheque_status) TO authenticated;
GRANT EXECUTE ON FUNCTION create_expense_entry(JSONB) TO authenticated;
