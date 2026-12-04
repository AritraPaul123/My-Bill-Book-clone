-- =============================================================================
-- Migration: 015_payroll_payouts_schema.sql
-- Description: Real Indian Payroll Payout Infrastructure:
--   1. `staff_payout_accounts` (employee UPI ID + Bank A/C + IFSC + RazorpayX IDs)
--   2. `payroll_payout_transactions` (live UPI QR / RazorpayX IMPS-NEFT-UPI / NEFT / Cheque / Cash audit log)
--   3. Extended `payroll_runs` columns (`utr_number`, `gateway_payout_id`, `payout_channel`, `payout_status`)
--   4. Atomic RPCs: `record_verified_payroll_payout` & `update_payout_status_from_webhook`
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. TABLE: staff_payout_accounts (Employee Bank & UPI Details)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS staff_payout_accounts (
  id                        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id                    UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  member_id                 UUID NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
  account_holder_name       TEXT NOT NULL,
  upi_id                    TEXT,
  bank_account_number       TEXT,
  bank_ifsc                 TEXT,
  bank_name                 TEXT,
  preferred_channel         TEXT NOT NULL DEFAULT 'upi_qr'
                            CHECK (preferred_channel IN ('upi_qr', 'razorpayx_imps', 'razorpayx_neft', 'razorpayx_upi', 'neft_manual', 'cheque', 'cash')),
  razorpayx_contact_id      TEXT,
  razorpayx_fund_account_id TEXT,
  is_verified               BOOLEAN NOT NULL DEFAULT FALSE,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_staff_payout_accounts_org
  ON staff_payout_accounts(org_id);

DROP TRIGGER IF EXISTS set_staff_payout_accounts_updated_at ON staff_payout_accounts;
CREATE TRIGGER set_staff_payout_accounts_updated_at
  BEFORE UPDATE ON staff_payout_accounts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. EXTEND `payroll_runs` WITH UTR & GATEWAY TRACKING
-- ---------------------------------------------------------------------------

ALTER TABLE payroll_runs
  ADD COLUMN IF NOT EXISTS utr_number        TEXT,
  ADD COLUMN IF NOT EXISTS gateway_payout_id TEXT,
  ADD COLUMN IF NOT EXISTS payout_channel    TEXT DEFAULT 'neft_manual',
  ADD COLUMN IF NOT EXISTS payout_status     TEXT DEFAULT 'processed'
    CHECK (payout_status IN ('initiated', 'queued', 'processing', 'processed', 'reversed', 'failed'));

-- ---------------------------------------------------------------------------
-- 3. TABLE: payroll_payout_transactions (Immutable Payout Audit Log)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS payroll_payout_transactions (
  id                       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id                   UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  payroll_run_id           UUID REFERENCES payroll_runs(id) ON DELETE SET NULL,
  member_id                UUID NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
  payslip_no               TEXT NOT NULL,
  amount                   NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  channel                  TEXT NOT NULL
                           CHECK (channel IN ('upi_qr', 'razorpayx_imps', 'razorpayx_neft', 'razorpayx_upi', 'neft_manual', 'cheque', 'cash')),
  gateway_provider         TEXT NOT NULL DEFAULT 'upi_direct'
                           CHECK (gateway_provider IN ('razorpayx', 'upi_direct', 'bank_manual', 'cheque', 'cash')),
  gateway_payout_id        TEXT UNIQUE,
  utr_number               TEXT,
  cheque_no                TEXT,
  recipient_upi            TEXT,
  recipient_account_masked TEXT,
  recipient_ifsc           TEXT,
  status                   TEXT NOT NULL DEFAULT 'processed'
                           CHECK (status IN ('initiated', 'queued', 'processing', 'processed', 'reversed', 'failed')),
  failure_reason           TEXT,
  raw_gateway_response     JSONB,
  created_by               UUID REFERENCES auth.users(id),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settled_at               TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payroll_payout_txns_org
  ON payroll_payout_transactions(org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payroll_payout_txns_gateway_id
  ON payroll_payout_transactions(gateway_payout_id)
  WHERE gateway_payout_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 4. RLS POLICIES (Admin-only for sensitive employee bank details)
-- ---------------------------------------------------------------------------

ALTER TABLE staff_payout_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_payout_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_payout_accounts_admin_only" ON staff_payout_accounts;
CREATE POLICY "staff_payout_accounts_admin_only" ON staff_payout_accounts
  FOR ALL TO authenticated
  USING (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  )
  WITH CHECK (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  );

DROP POLICY IF EXISTS "payroll_payout_txns_org_isolation" ON payroll_payout_transactions;
CREATE POLICY "payroll_payout_txns_org_isolation" ON payroll_payout_transactions
  FOR ALL TO authenticated
  USING (org_id IN (SELECT get_user_org_ids()))
  WITH CHECK (org_id IN (SELECT get_user_org_ids()));

-- ---------------------------------------------------------------------------
-- 5. ATOMIC RPC: record_verified_payroll_payout
--    Checks sufficient balance, posts expense + bank debit + payroll_runs + payout log
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION record_verified_payroll_payout(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id         UUID := (payload->>'org_id')::UUID;
  v_member_id      UUID := (payload->>'member_id')::UUID;
  v_account_id     UUID := NULLIF(payload->>'account_id', '')::UUID;
  v_net_pay        NUMERIC(14, 2) := (payload->>'net_pay')::NUMERIC;
  v_acc_balance    NUMERIC(14, 2);
  v_disburse_res   JSONB;
  v_payroll_id     UUID;
  v_payslip_no     TEXT;
  v_expense_no     TEXT;
  v_payout_txn_id  UUID;
  v_status         TEXT := COALESCE(NULLIF(payload->>'payout_status', ''), 'processed');
  v_utr            TEXT := NULLIF(TRIM(COALESCE(payload->>'utr_number', '')), '');
  v_gateway_id     TEXT := NULLIF(TRIM(COALESCE(payload->>'gateway_payout_id', '')), '');
  v_channel        TEXT := COALESCE(NULLIF(payload->>'payout_channel', ''), 'neft_manual');
BEGIN
  IF get_user_role_in_org(v_org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can disburse salary payouts';
  END IF;

  IF v_net_pay <= 0 THEN
    RAISE EXCEPTION 'Net payable salary must be greater than zero';
  END IF;

  -- Sufficient balance check on source Cash/Bank account
  IF v_account_id IS NOT NULL THEN
    SELECT current_balance INTO v_acc_balance
    FROM bank_accounts
    WHERE id = v_account_id AND org_id = v_org_id
    FOR UPDATE;

    IF FOUND AND v_acc_balance < v_net_pay THEN
      RAISE EXCEPTION 'Insufficient balance in selected account (Available: ₹%, Required: ₹%)',
        v_acc_balance, v_net_pay;
    END IF;
  END IF;

  -- Execute atomic expense + bank debit + payroll_runs upsert
  v_disburse_res := disburse_staff_payroll(payload);
  v_payroll_id   := (v_disburse_res->>'payroll_run_id')::UUID;
  v_payslip_no   := v_disburse_res->>'payslip_no';
  v_expense_no   := v_disburse_res->>'expense_no';

  -- Stamp UTR, gateway payout ID, and payout status onto payroll_runs
  UPDATE payroll_runs
  SET utr_number        = v_utr,
      gateway_payout_id = v_gateway_id,
      payout_channel    = v_channel,
      payout_status     = v_status
  WHERE id = v_payroll_id;

  -- Record immutable payout audit entry
  INSERT INTO payroll_payout_transactions (
    org_id,
    payroll_run_id,
    member_id,
    payslip_no,
    amount,
    channel,
    gateway_provider,
    gateway_payout_id,
    utr_number,
    cheque_no,
    recipient_upi,
    recipient_account_masked,
    recipient_ifsc,
    status,
    raw_gateway_response,
    created_by,
    settled_at
  ) VALUES (
    v_org_id,
    v_payroll_id,
    v_member_id,
    v_payslip_no,
    v_net_pay,
    v_channel,
    COALESCE(NULLIF(payload->>'gateway_provider', ''), 'upi_direct'),
    v_gateway_id,
    v_utr,
    NULLIF(TRIM(COALESCE(payload->>'cheque_no', '')), ''),
    NULLIF(TRIM(COALESCE(payload->>'recipient_upi', '')), ''),
    NULLIF(TRIM(COALESCE(payload->>'recipient_account_masked', '')), ''),
    NULLIF(UPPER(TRIM(COALESCE(payload->>'recipient_ifsc', ''))), ''),
    v_status,
    payload->'raw_gateway_response',
    auth.uid(),
    CASE WHEN v_status = 'processed' THEN NOW() ELSE NULL END
  )
  RETURNING id INTO v_payout_txn_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'payroll_run_id', v_payroll_id,
    'payout_txn_id', v_payout_txn_id,
    'payslip_no', v_payslip_no,
    'expense_no', v_expense_no,
    'utr_number', v_utr,
    'gateway_payout_id', v_gateway_id,
    'payout_status', v_status
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. WEBHOOK RPC: update_payout_status_from_webhook (RazorpayX settlement)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION update_payout_status_from_webhook(
  p_gateway_payout_id TEXT,
  p_status            TEXT,
  p_utr               TEXT DEFAULT NULL,
  p_failure_reason    TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_txn RECORD;
BEGIN
  UPDATE payroll_payout_transactions
  SET status         = p_status,
      utr_number     = COALESCE(NULLIF(TRIM(COALESCE(p_utr, '')), ''), utr_number),
      failure_reason = COALESCE(NULLIF(TRIM(COALESCE(p_failure_reason, '')), ''), failure_reason),
      settled_at     = CASE WHEN p_status = 'processed' THEN NOW() ELSE settled_at END
  WHERE gateway_payout_id = p_gateway_payout_id
  RETURNING * INTO v_txn;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('updated', FALSE, 'reason', 'payout_id_not_found');
  END IF;

  IF v_txn.payroll_run_id IS NOT NULL THEN
    UPDATE payroll_runs
    SET payout_status = p_status,
        utr_number    = COALESCE(v_txn.utr_number, utr_number)
    WHERE id = v_txn.payroll_run_id;
  END IF;

  RETURN jsonb_build_object(
    'updated', TRUE,
    'payout_txn_id', v_txn.id,
    'status', v_txn.status,
    'utr_number', v_txn.utr_number
  );
END;
$$;

GRANT SELECT, INSERT, UPDATE ON staff_payout_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON payroll_payout_transactions TO authenticated;
GRANT EXECUTE ON FUNCTION record_verified_payroll_payout(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION update_payout_status_from_webhook(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
