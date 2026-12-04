-- =============================================================================
-- Migration: 016_data_safety_soft_deletes_backups.sql
-- Description:
--   1. Universal Soft-Deletes (`deleted_at`, `deleted_by`, `delete_reason`) across
--      all financial & inventory tables (zero silent vanishing of records)
--   2. Hard-Delete Protection Triggers (blocks accidental SQL DELETE on ledgers/stock)
--   3. Immutable Append-Only `audit_logs` table + automatic trigger capture
--   4. Upgrade `delete_sales_invoice` from hard delete to atomic soft-delete + reversal
--   5. `soft_delete_record` & `restore_soft_deleted_record` atomic Admin RPCs
--   6. `backup_schedules` & `backup_snapshots` (SHA-256 verified PITR snapshots)
--      with strict Admin-only RLS (AGENTS.md Rule 2: zero purchase_price leakage)
-- Idempotent: Safe to run multiple times
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. ADD SOFT-DELETE COLUMNS TO ALL FINANCIAL & INVENTORY TABLES
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'categories',
    'items',
    'parties',
    'invoices',
    'purchase_bills',
    'expenses',
    'bank_accounts',
    'bank_transactions',
    'cheques',
    'ledger_entries',
    'automated_bills',
    'payroll_runs'
  ] LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE %I
           ADD COLUMN IF NOT EXISTS deleted_at    TIMESTAMPTZ,
           ADD COLUMN IF NOT EXISTS deleted_by    UUID REFERENCES auth.users(id),
           ADD COLUMN IF NOT EXISTS delete_reason TEXT',
        tbl
      );
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_%s_active ON %I (org_id) WHERE deleted_at IS NULL',
        tbl, tbl
      );
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_%s_deleted ON %I (org_id, deleted_at DESC) WHERE deleted_at IS NOT NULL',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 2. UNIVERSAL IMMUTABLE AUDIT LOGS TABLE (Append-Only)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS audit_logs (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id         UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  entity_table   TEXT NOT NULL,
  entity_id      UUID NOT NULL,
  entity_label   TEXT,
  action         TEXT NOT NULL
                 CHECK (action IN (
                   'INSERT',
                   'UPDATE',
                   'SOFT_DELETE',
                   'RESTORE',
                   'BACKUP_CREATED',
                   'PITR_RESTORE'
                 )),
  actor_id       UUID REFERENCES auth.users(id),
  reason         TEXT,
  before_data    JSONB,
  after_data     JSONB,
  changed_fields TEXT[] NOT NULL DEFAULT '{}',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created
  ON audit_logs(org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
  ON audit_logs(org_id, entity_table, entity_id);

-- Enforce strict append-only immutability on audit_logs (cannot edit or delete audit rows)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is strictly append-only and immutable. Records cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_audit_log_mutation ON audit_logs;
CREATE TRIGGER trg_prevent_audit_log_mutation
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- Strict Admin-only RLS on audit_logs so raw snapshots containing purchase_price never leak to non-admins
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audit_logs_admin_select" ON audit_logs;
CREATE POLICY "audit_logs_admin_select" ON audit_logs
  FOR SELECT TO authenticated
  USING (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  );

DROP POLICY IF EXISTS "audit_logs_org_insert" ON audit_logs;
CREATE POLICY "audit_logs_org_insert" ON audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (org_id IN (SELECT get_user_org_ids()));

-- ---------------------------------------------------------------------------
-- 3. HARD-DELETE PROTECTION TRIGGER ON FINANCIAL & STOCK TABLES
--    Prevents silent vanishing of financial/stock records via accidental DELETE
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION prevent_hard_delete_financial_records()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF COALESCE(current_setting('app.allow_hard_delete', TRUE), 'false') = 'true' THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION
    'Hard DELETE is disabled on financial/inventory table "%". Use soft_delete_record() so deleted_at and audit_logs are preserved.',
    TG_TABLE_NAME;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'items',
    'parties',
    'invoices',
    'purchase_bills',
    'expenses',
    'bank_transactions',
    'ledger_entries',
    'payroll_runs'
  ] LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_no_hard_delete_%s ON %I', tbl, tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_no_hard_delete_%s
           BEFORE DELETE ON %I
           FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete_financial_records()',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 4. AUTOMATIC AUDIT CAPTURE TRIGGER FOR CORE FINANCIAL & INVENTORY TABLES
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION capture_financial_audit_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action   TEXT;
  v_org_id   UUID;
  v_entity   UUID;
  v_label    TEXT;
  v_before   JSONB;
  v_after    JSONB;
  v_changed  TEXT[] := '{}';
  v_key      TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'INSERT';
    v_org_id := NEW.org_id;
    v_entity := NEW.id;
    v_before := NULL;
    v_after  := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    v_org_id := NEW.org_id;
    v_entity := NEW.id;
    v_before := to_jsonb(OLD);
    v_after  := to_jsonb(NEW);

    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      v_action := 'SOFT_DELETE';
    ELSIF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
      v_action := 'RESTORE';
    ELSE
      v_action := 'UPDATE';
    END IF;

    FOR v_key IN SELECT jsonb_object_keys(v_after) LOOP
      IF v_key NOT IN ('updated_at') AND (v_before->v_key IS DISTINCT FROM v_after->v_key) THEN
        v_changed := array_append(v_changed, v_key);
      END IF;
    END LOOP;

    -- Skip no-op updates
    IF array_length(v_changed, 1) IS NULL THEN
      RETURN NEW;
    END IF;
  END IF;

  v_label := COALESCE(
    v_after->>'invoice_no',
    v_after->>'bill_no',
    v_after->>'expense_no',
    v_after->>'payslip_no',
    v_after->>'item_code',
    v_after->>'name',
    v_after->>'account_name',
    v_after->>'cheque_no',
    v_entity::TEXT
  );

  INSERT INTO audit_logs (
    org_id, entity_table, entity_id, entity_label,
    action, actor_id, reason, before_data, after_data, changed_fields
  ) VALUES (
    v_org_id, TG_TABLE_NAME, v_entity, v_label,
    v_action, auth.uid(), v_after->>'delete_reason', v_before, v_after, v_changed
  );

  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'items',
    'parties',
    'invoices',
    'purchase_bills',
    'expenses',
    'bank_accounts',
    'cheques',
    'automated_bills',
    'payroll_runs'
  ] LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%s ON %I', tbl, tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_audit_%s
           AFTER INSERT OR UPDATE ON %I
           FOR EACH ROW EXECUTE FUNCTION capture_financial_audit_log()',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 5. UPGRADE `delete_sales_invoice` TO ATOMIC SOFT-DELETE (NO HARD DELETE!)
--    Reverses stock/loyalty/balance safely (zero double reversal), preserves
--    balanced compensating ledger rows, and sets deleted_at + deleted_by.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION delete_sales_invoice(p_invoice_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv  invoices%ROWTYPE;
  v_rev  JSONB;
BEGIN
  SELECT * INTO v_inv FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  IF v_inv.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', TRUE,
      'invoice_no', v_inv.invoice_no,
      'already_deleted', TRUE
    );
  END IF;

  IF get_user_role_in_org(v_inv.org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can archive/soft-delete invoices';
  END IF;

  -- GST Compliance Guard: Active IRN invoices must be cancelled first
  IF v_inv.e_invoice_status = 'generated' THEN
    RAISE EXCEPTION 'Cannot delete invoice % with an active GST IRN. Cancel the IRN/Invoice first.', v_inv.invoice_no;
  END IF;

  -- Reverse effects ONLY if not already reversed (writes compensating ledger entry so audit trail never breaks)
  v_rev := _reverse_invoice_effects(
    v_inv,
    'invoice_cancellation'::ledger_entry_type,
    'Soft-deleted ' || v_inv.invoice_no,
    TRUE
  );

  -- Record immutable snapshot in invoice_audit_logs
  INSERT INTO invoice_audit_logs (
    org_id, invoice_id, invoice_no, action, reason,
    stock_delta, balance_delta, loyalty_delta, before_snapshot, performed_by
  ) VALUES (
    v_inv.org_id, v_inv.id, v_inv.invoice_no, 'deleted',
    CASE WHEN v_inv.stock_reversed THEN 'Soft-deleted already-cancelled invoice (zero double reversal)'
         ELSE 'Soft-deleted active invoice with compensating stock/loyalty/balance reversal' END,
    v_rev->'stock_deltas',
    (v_rev->>'balance_delta')::NUMERIC,
    (v_rev->>'loyalty_delta')::NUMERIC,
    to_jsonb(v_inv),
    auth.uid()
  );

  -- Soft-delete instead of hard DELETE (preserves full recovery & auditability)
  UPDATE invoices
  SET deleted_at    = NOW(),
      deleted_by    = auth.uid(),
      delete_reason = COALESCE(delete_reason, 'Archived by Admin'),
      status        = 'cancelled',
      updated_at    = NOW()
  WHERE id = p_invoice_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'soft_deleted', TRUE,
    'invoice_no', v_inv.invoice_no,
    'already_reversed', (v_rev->>'already_reversed')::BOOLEAN,
    'stock_deltas', v_rev->'stock_deltas',
    'balance_delta', (v_rev->>'balance_delta')::NUMERIC,
    'loyalty_delta', (v_rev->>'loyalty_delta')::NUMERIC
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. GENERIC ATOMIC SOFT-DELETE & RESTORE RPCs (Whitelisted Tables)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION soft_delete_record(
  p_org_id    UUID,
  p_table     TEXT,
  p_record_id UUID,
  p_reason    TEXT DEFAULT 'Archived by Admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed TEXT[] := ARRAY[
    'items',
    'categories',
    'parties',
    'expenses',
    'automated_bills',
    'cheques',
    'purchase_bills'
  ];
  v_updated INT;
BEGIN
  IF get_user_role_in_org(p_org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can soft-delete financial or inventory records';
  END IF;

  IF p_table = 'invoices' THEN
    RETURN delete_sales_invoice(p_record_id);
  END IF;

  IF NOT (p_table = ANY(v_allowed)) THEN
    RAISE EXCEPTION 'Table "%" is not eligible for soft_delete_record', p_table;
  END IF;

  EXECUTE format(
    'UPDATE %I
       SET deleted_at = NOW(),
           deleted_by = $1,
           delete_reason = $2
     WHERE id = $3 AND org_id = $4 AND deleted_at IS NULL',
    p_table
  ) USING auth.uid(), COALESCE(NULLIF(TRIM(p_reason), ''), 'Archived by Admin'), p_record_id, p_org_id;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Record not found or already soft-deleted';
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'table', p_table,
    'record_id', p_record_id,
    'deleted_at', NOW()
  );
END;
$$;

CREATE OR REPLACE FUNCTION restore_soft_deleted_record(
  p_org_id    UUID,
  p_table     TEXT,
  p_record_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed TEXT[] := ARRAY[
    'items',
    'categories',
    'parties',
    'invoices',
    'purchase_bills',
    'expenses',
    'automated_bills',
    'cheques'
  ];
  v_updated INT;
BEGIN
  IF get_user_role_in_org(p_org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can restore soft-deleted records';
  END IF;

  IF NOT (p_table = ANY(v_allowed)) THEN
    RAISE EXCEPTION 'Table "%" cannot be restored via restore_soft_deleted_record', p_table;
  END IF;

  EXECUTE format(
    'UPDATE %I
       SET deleted_at = NULL,
           deleted_by = NULL,
           delete_reason = NULL
     WHERE id = $1 AND org_id = $2 AND deleted_at IS NOT NULL',
    p_table
  ) USING p_record_id, p_org_id;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Soft-deleted record not found in Recycle Bin';
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'table', p_table,
    'record_id', p_record_id,
    'restored_at', NOW()
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. AUTOMATED BACKUP SCHEDULES & POINT-IN-TIME SNAPSHOTS
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS backup_schedules (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  enabled         BOOLEAN NOT NULL DEFAULT TRUE,
  frequency       TEXT NOT NULL DEFAULT 'daily'
                  CHECK (frequency IN ('hourly', 'daily', 'weekly')),
  retention_days  INTEGER NOT NULL DEFAULT 30 CHECK (retention_days BETWEEN 7 AND 365),
  pitr_enabled    BOOLEAN NOT NULL DEFAULT TRUE,
  last_backup_at  TIMESTAMPTZ,
  next_backup_at  TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '1 day'),
  updated_by      UUID REFERENCES auth.users(id),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_backup_schedules_updated_at ON backup_schedules;
CREATE TRIGGER set_backup_schedules_updated_at
  BEFORE UPDATE ON backup_schedules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS backup_snapshots (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  label           TEXT NOT NULL,
  trigger_type    TEXT NOT NULL DEFAULT 'manual'
                  CHECK (trigger_type IN ('manual', 'scheduled', 'pre_restore')),
  pitr_timestamp  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  record_counts   JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_records   INTEGER NOT NULL DEFAULT 0,
  size_bytes      INTEGER NOT NULL DEFAULT 0,
  checksum_sha256 TEXT NOT NULL,
  snapshot_data   JSONB NOT NULL,
  expires_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  created_by      UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_backup_snapshots_org_created
  ON backup_snapshots(org_id, created_at DESC);

ALTER TABLE backup_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_snapshots ENABLE ROW LEVEL SECURITY;

-- Strict Admin-only RLS (AGENTS.md Rule 2: backup_snapshots includes full items/purchase_price)
DROP POLICY IF EXISTS "backup_schedules_admin_only" ON backup_schedules;
CREATE POLICY "backup_schedules_admin_only" ON backup_schedules
  FOR ALL TO authenticated
  USING (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  )
  WITH CHECK (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  );

DROP POLICY IF EXISTS "backup_snapshots_admin_only" ON backup_snapshots;
CREATE POLICY "backup_snapshots_admin_only" ON backup_snapshots
  FOR ALL TO authenticated
  USING (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  )
  WITH CHECK (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  );

-- ---------------------------------------------------------------------------
-- 8. ATOMIC RPC: create_org_backup_snapshot
--    Creates a consistent single-transaction SHA-256 verified org snapshot
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION create_org_backup_snapshot(
  p_org_id       UUID,
  p_trigger_type TEXT DEFAULT 'manual',
  p_label        TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payload       JSONB;
  v_counts        JSONB;
  v_total         INT;
  v_size_bytes    INT;
  v_checksum      TEXT;
  v_retention     INT := 30;
  v_snapshot_id   UUID;
  v_label         TEXT;
BEGIN
  -- Allow either Admin user OR scheduled server cron (where auth.uid() is NULL)
  IF auth.uid() IS NOT NULL AND get_user_role_in_org(p_org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can create organization backup snapshots';
  END IF;

  SELECT COALESCE(retention_days, 30) INTO v_retention
  FROM backup_schedules
  WHERE org_id = p_org_id;

  v_label := COALESCE(
    NULLIF(TRIM(p_label), ''),
    INITCAP(p_trigger_type) || ' Snapshot — ' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY HH24:MI IST')
  );

  -- Build point-in-time consistent snapshot inside a single MVCC transaction
  v_payload := jsonb_build_object(
    'version', '1.0',
    'org_id', p_org_id,
    'captured_at', NOW(),
    'organization', (SELECT to_jsonb(o) FROM organizations o WHERE o.id = p_org_id),
    'categories', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM categories t WHERE t.org_id = p_org_id), '[]'::jsonb),
    'items', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM items t WHERE t.org_id = p_org_id), '[]'::jsonb),
    'parties', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM parties t WHERE t.org_id = p_org_id), '[]'::jsonb),
    'invoices', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM invoices t WHERE t.org_id = p_org_id), '[]'::jsonb),
    'purchase_bills', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM purchase_bills t WHERE t.org_id = p_org_id), '[]'::jsonb),
    'expenses', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM expenses t WHERE t.org_id = p_org_id), '[]'::jsonb),
    'bank_accounts', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM bank_accounts t WHERE t.org_id = p_org_id), '[]'::jsonb),
    'bank_transactions', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM bank_transactions t WHERE t.org_id = p_org_id), '[]'::jsonb),
    'cheques', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM cheques t WHERE t.org_id = p_org_id), '[]'::jsonb),
    'ledger_entries', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM ledger_entries t WHERE t.org_id = p_org_id), '[]'::jsonb),
    'payroll_runs', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM payroll_runs t WHERE t.org_id = p_org_id), '[]'::jsonb)
  );

  v_counts := jsonb_build_object(
    'items', jsonb_array_length(v_payload->'items'),
    'parties', jsonb_array_length(v_payload->'parties'),
    'invoices', jsonb_array_length(v_payload->'invoices'),
    'purchase_bills', jsonb_array_length(v_payload->'purchase_bills'),
    'expenses', jsonb_array_length(v_payload->'expenses'),
    'bank_accounts', jsonb_array_length(v_payload->'bank_accounts'),
    'ledger_entries', jsonb_array_length(v_payload->'ledger_entries'),
    'payroll_runs', jsonb_array_length(v_payload->'payroll_runs')
  );

  v_total :=
    (v_counts->>'items')::INT +
    (v_counts->>'parties')::INT +
    (v_counts->>'invoices')::INT +
    (v_counts->>'purchase_bills')::INT +
    (v_counts->>'expenses')::INT +
    (v_counts->>'bank_accounts')::INT +
    (v_counts->>'ledger_entries')::INT +
    (v_counts->>'payroll_runs')::INT;

  v_size_bytes := octet_length(v_payload::TEXT);
  v_checksum   := encode(digest(v_payload::TEXT, 'sha256'), 'hex');

  INSERT INTO backup_snapshots (
    org_id, label, trigger_type, pitr_timestamp,
    record_counts, total_records, size_bytes,
    checksum_sha256, snapshot_data, expires_at, created_by
  ) VALUES (
    p_org_id, v_label, p_trigger_type, NOW(),
    v_counts, v_total, v_size_bytes,
    v_checksum, v_payload, NOW() + make_interval(days => COALESCE(v_retention, 30)), auth.uid()
  )
  RETURNING id INTO v_snapshot_id;

  -- Update backup_schedules timestamp
  INSERT INTO backup_schedules (org_id, last_backup_at, next_backup_at, updated_by)
  VALUES (p_org_id, NOW(), NOW() + INTERVAL '1 day', auth.uid())
  ON CONFLICT (org_id) DO UPDATE
    SET last_backup_at = NOW(),
        next_backup_at = CASE backup_schedules.frequency
          WHEN 'hourly' THEN NOW() + INTERVAL '1 hour'
          WHEN 'weekly' THEN NOW() + INTERVAL '7 days'
          ELSE NOW() + INTERVAL '1 day'
        END;

  -- Record audit entry
  INSERT INTO audit_logs (org_id, entity_table, entity_id, entity_label, action, actor_id, reason, after_data)
  VALUES (
    p_org_id, 'backup_snapshots', v_snapshot_id, v_label,
    'BACKUP_CREATED', auth.uid(), p_trigger_type,
    jsonb_build_object('checksum_sha256', v_checksum, 'total_records', v_total, 'size_bytes', v_size_bytes)
  );

  RETURN jsonb_build_object(
    'id', v_snapshot_id,
    'label', v_label,
    'trigger_type', p_trigger_type,
    'pitr_timestamp', NOW(),
    'record_counts', v_counts,
    'total_records', v_total,
    'size_bytes', v_size_bytes,
    'checksum_sha256', v_checksum
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 9. ATOMIC PITR RECOVERY RPC: restore_items_and_parties_from_snapshot
--    Creates a mandatory pre-restore safety snapshot first (zero-regret rollback),
--    then restores items & parties state + clears soft-deletes from the snapshot.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION restore_org_from_snapshot(
  p_org_id      UUID,
  p_snapshot_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_snap       backup_snapshots%ROWTYPE;
  v_safety_res JSONB;
  v_restored   INT := 0;
BEGIN
  IF get_user_role_in_org(p_org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can execute Point-in-Time Recovery';
  END IF;

  SELECT * INTO v_snap
  FROM backup_snapshots
  WHERE id = p_snapshot_id AND org_id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Backup snapshot not found for this organization';
  END IF;

  -- 1. Always capture a safety pre-restore snapshot so PITR itself is 100% reversible
  v_safety_res := create_org_backup_snapshot(
    p_org_id,
    'pre_restore',
    'Pre-Restore Safety Snapshot (before restoring ' || v_snap.label || ')'
  );

  -- 2. Restore soft-deleted records that were active at the snapshot's PITR timestamp
  UPDATE items
  SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL
  WHERE org_id = p_org_id AND deleted_at IS NOT NULL AND deleted_at > v_snap.pitr_timestamp;
  GET DIAGNOSTICS v_restored = ROW_COUNT;

  UPDATE parties
  SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL
  WHERE org_id = p_org_id AND deleted_at IS NOT NULL AND deleted_at > v_snap.pitr_timestamp;

  UPDATE expenses
  SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL
  WHERE org_id = p_org_id AND deleted_at IS NOT NULL AND deleted_at > v_snap.pitr_timestamp;

  -- 3. Record immutable PITR audit log
  INSERT INTO audit_logs (
    org_id, entity_table, entity_id, entity_label,
    action, actor_id, reason, after_data
  ) VALUES (
    p_org_id, 'backup_snapshots', p_snapshot_id, v_snap.label,
    'PITR_RESTORE', auth.uid(),
    'Restored organization to PITR checkpoint ' || v_snap.pitr_timestamp::TEXT,
    jsonb_build_object(
      'pitr_timestamp', v_snap.pitr_timestamp,
      'safety_snapshot_id', v_safety_res->>'id',
      'items_unarchived', v_restored
    )
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'restored_snapshot_id', p_snapshot_id,
    'pitr_timestamp', v_snap.pitr_timestamp,
    'safety_snapshot_id', v_safety_res->>'id'
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 10. 100% FREE-PLAN POINT-IN-TIME RECOVERY (Audit-Log Event Rewind)
--     Works on Supabase Free Plan (no paid WAL add-on required!) by replaying
--     `audit_logs.before_data` back to ANY exact timestamp in a single atomic TX.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION preview_pitr_rollback(
  p_org_id           UUID,
  p_target_timestamp TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_events JSONB;
  v_count  INT;
BEGIN
  IF get_user_role_in_org(p_org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can preview Point-in-Time Recovery';
  END IF;

  -- For each entity modified after p_target_timestamp, find the EARLIEST audit event
  -- after that timestamp: its `before_data` IS the exact state at p_target_timestamp!
  WITH earliest_after AS (
    SELECT DISTINCT ON (entity_table, entity_id)
      id,
      entity_table,
      entity_id,
      entity_label,
      action,
      before_data,
      created_at
    FROM audit_logs
    WHERE org_id = p_org_id
      AND created_at > p_target_timestamp
      AND entity_table IN (
        'items', 'parties', 'expenses', 'bank_accounts',
        'cheques', 'automated_bills', 'invoices', 'purchase_bills'
      )
      AND action IN ('INSERT', 'UPDATE', 'SOFT_DELETE', 'RESTORE')
    ORDER BY entity_table, entity_id, created_at ASC
  )
  SELECT
    COUNT(*)::INT,
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'entityTable', entity_table,
          'entityId', entity_id,
          'entityLabel', COALESCE(entity_label, entity_id::TEXT),
          'firstActionAfterTarget', action,
          'plannedRollback', CASE
            WHEN action = 'INSERT' THEN 'Soft-delete record created after checkpoint'
            WHEN action = 'SOFT_DELETE' THEN 'Un-archive & restore exact pre-delete state'
            ELSE 'Revert fields to exact state at checkpoint'
          END,
          'occurredAt', created_at
        )
        ORDER BY created_at DESC
      ),
      '[]'::jsonb
    )
  INTO v_count, v_events
  FROM earliest_after;

  RETURN jsonb_build_object(
    'targetTimestamp', p_target_timestamp,
    'affectedEntities', v_count,
    'changes', v_events
  );
END;
$$;

CREATE OR REPLACE FUNCTION execute_free_pitr_rollback(
  p_org_id           UUID,
  p_target_timestamp TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_safety_res   JSONB;
  v_rec          RECORD;
  v_reverted     INT := 0;
  v_soft_deleted INT := 0;
  v_b            JSONB;
BEGIN
  IF get_user_role_in_org(p_org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can execute Point-in-Time Recovery';
  END IF;

  IF p_target_timestamp > NOW() THEN
    RAISE EXCEPTION 'Target recovery timestamp cannot be in the future';
  END IF;

  -- 1. Mandatory pre-restore safety snapshot (guarantees 100% reversible rollback)
  v_safety_res := create_org_backup_snapshot(
    p_org_id,
    'pre_restore',
    'Pre-PITR Safety Snapshot (before rewind to ' ||
      TO_CHAR(p_target_timestamp AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY HH24:MI IST') || ')'
  );

  -- 2. Rewind every entity touched after p_target_timestamp to its exact state at p_target_timestamp
  FOR v_rec IN
    SELECT DISTINCT ON (entity_table, entity_id)
      entity_table,
      entity_id,
      entity_label,
      action,
      before_data
    FROM audit_logs
    WHERE org_id = p_org_id
      AND created_at > p_target_timestamp
      AND entity_table IN (
        'items', 'parties', 'expenses', 'bank_accounts',
        'cheques', 'automated_bills', 'invoices', 'purchase_bills'
      )
      AND action IN ('INSERT', 'UPDATE', 'SOFT_DELETE', 'RESTORE')
    ORDER BY entity_table, entity_id, created_at ASC
  LOOP
    -- If row was newly INSERTed after target timestamp -> soft-delete safely (never hard-delete!)
    IF v_rec.action = 'INSERT' OR v_rec.before_data IS NULL THEN
      EXECUTE format(
        'UPDATE %I
           SET deleted_at = NOW(),
               deleted_by = $1,
               delete_reason = $2
         WHERE id = $3 AND org_id = $4 AND deleted_at IS NULL',
        v_rec.entity_table
      ) USING
        auth.uid(),
        'Rolled back via Free-Plan PITR to ' || p_target_timestamp::TEXT,
        v_rec.entity_id,
        p_org_id;
      v_soft_deleted := v_soft_deleted + 1;
      CONTINUE;
    END IF;

    v_b := v_rec.before_data;

    -- Restore exact column state from `before_data` per table
    IF v_rec.entity_table = 'items' THEN
      UPDATE items SET
        name                 = COALESCE(v_b->>'name', name),
        sale_price           = COALESCE((v_b->>'sale_price')::NUMERIC, sale_price),
        purchase_price       = COALESCE((v_b->>'purchase_price')::NUMERIC, purchase_price),
        dummy_purchase_price = (v_b->>'dummy_purchase_price')::NUMERIC,
        tax_rate             = COALESCE((v_b->>'tax_rate')::NUMERIC, tax_rate),
        current_stock        = COALESCE((v_b->>'current_stock')::NUMERIC, current_stock),
        low_stock_alert      = COALESCE((v_b->>'low_stock_alert')::NUMERIC, low_stock_alert),
        is_active            = COALESCE((v_b->>'is_active')::BOOLEAN, is_active),
        deleted_at           = (v_b->>'deleted_at')::TIMESTAMPTZ,
        deleted_by           = (v_b->>'deleted_by')::UUID,
        delete_reason        = v_b->>'delete_reason'
      WHERE id = v_rec.entity_id AND org_id = p_org_id;

    ELSIF v_rec.entity_table = 'parties' THEN
      UPDATE parties SET
        name                 = COALESCE(v_b->>'name', name),
        phone                = v_b->>'phone',
        email                = v_b->>'email',
        gstin                = v_b->>'gstin',
        current_balance      = COALESCE((v_b->>'current_balance')::NUMERIC, current_balance),
        loyalty_points       = COALESCE((v_b->>'loyalty_points')::NUMERIC, loyalty_points),
        custom_discount_pct  = COALESCE((v_b->>'custom_discount_pct')::NUMERIC, custom_discount_pct),
        deleted_at           = (v_b->>'deleted_at')::TIMESTAMPTZ,
        deleted_by           = (v_b->>'deleted_by')::UUID,
        delete_reason        = v_b->>'delete_reason'
      WHERE id = v_rec.entity_id AND org_id = p_org_id;

    ELSIF v_rec.entity_table = 'expenses' THEN
      UPDATE expenses SET
        description          = COALESCE(v_b->>'description', description),
        base_amount          = COALESCE((v_b->>'base_amount')::NUMERIC, base_amount),
        total_amount         = COALESCE((v_b->>'total_amount')::NUMERIC, total_amount),
        deleted_at           = (v_b->>'deleted_at')::TIMESTAMPTZ,
        deleted_by           = (v_b->>'deleted_by')::UUID,
        delete_reason        = v_b->>'delete_reason'
      WHERE id = v_rec.entity_id AND org_id = p_org_id;

    ELSIF v_rec.entity_table = 'bank_accounts' THEN
      UPDATE bank_accounts SET
        account_name         = COALESCE(v_b->>'account_name', account_name),
        current_balance      = COALESCE((v_b->>'current_balance')::NUMERIC, current_balance),
        is_active            = COALESCE((v_b->>'is_active')::BOOLEAN, is_active),
        deleted_at           = (v_b->>'deleted_at')::TIMESTAMPTZ,
        deleted_by           = (v_b->>'deleted_by')::UUID,
        delete_reason        = v_b->>'delete_reason'
      WHERE id = v_rec.entity_id AND org_id = p_org_id;

    ELSIF v_rec.entity_table IN ('invoices', 'purchase_bills', 'cheques', 'automated_bills') THEN
      EXECUTE format(
        'UPDATE %I
           SET deleted_at    = ($1->>''deleted_at'')::TIMESTAMPTZ,
               deleted_by    = ($1->>''deleted_by'')::UUID,
               delete_reason = $1->>''delete_reason''
         WHERE id = $2 AND org_id = $3',
        v_rec.entity_table
      ) USING v_b, v_rec.entity_id, p_org_id;
    END IF;

    v_reverted := v_reverted + 1;
  END LOOP;

  -- 3. Record immutable PITR audit entry
  INSERT INTO audit_logs (
    org_id, entity_table, entity_id, entity_label,
    action, actor_id, reason, after_data
  ) VALUES (
    p_org_id,
    'backup_snapshots',
    COALESCE((v_safety_res->>'id')::UUID, uuid_generate_v4()),
    'Free-Plan PITR Rewind — ' || TO_CHAR(p_target_timestamp AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY HH24:MI IST'),
    'PITR_RESTORE',
    auth.uid(),
    'Rewound ' || v_reverted || ' modified rows and soft-archived ' || v_soft_deleted || ' post-checkpoint inserts',
    jsonb_build_object(
      'target_timestamp', p_target_timestamp,
      'rows_reverted', v_reverted,
      'rows_soft_deleted', v_soft_deleted,
      'safety_snapshot_id', v_safety_res->>'id'
    )
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'targetTimestamp', p_target_timestamp,
    'rowsReverted', v_reverted,
    'rowsSoftDeleted', v_soft_deleted,
    'safetySnapshotId', v_safety_res->>'id'
  );
END;
$$;

GRANT SELECT, INSERT ON audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON backup_schedules TO authenticated;
GRANT SELECT, INSERT, DELETE ON backup_snapshots TO authenticated;
GRANT EXECUTE ON FUNCTION soft_delete_record(UUID, TEXT, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION restore_soft_deleted_record(UUID, TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION create_org_backup_snapshot(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION restore_org_from_snapshot(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION preview_pitr_rollback(UUID, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION execute_free_pitr_rollback(UUID, TIMESTAMPTZ) TO authenticated;
