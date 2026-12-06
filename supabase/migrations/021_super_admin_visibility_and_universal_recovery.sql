-- =============================================================================
-- Migration: 021_super_admin_visibility_and_universal_recovery.sql
-- Description:
--   1. Super Admin Stealth / Visibility Control (`can_view_super_admin` per
--      subordinate member, guarded strictly by `super_admin` trigger + RPC)
--   2. Full Staff Details Editing RPC (`update_staff_member_details`) with
--      Super Admin / Admin hierarchy enforcement & AGENTS.md Rule 2 guard
--   3. Fix `restore_soft_deleted_record`, `soft_delete_record`, and
--      `restore_org_from_snapshot` so restored `items` & `automated_bills`
--      re-enable `is_active = TRUE`, and `expenses`, `invoices`,
--      `purchase_bills`, `cheques`, `categories`, and `staff_invitations`
--      soft-delete and recover atomically with zero stock or ledger drift
--   4. Live `get_recycle_bin_records(p_org_id)` RPC so DataSafetyPanel &
--      module Recycle Bin drawers load real soft-deleted records from Postgres
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. SUPER ADMIN VISIBILITY & STAFF SOFT-DELETE COLUMNS
-- ---------------------------------------------------------------------------

ALTER TABLE organization_members
  ADD COLUMN IF NOT EXISTS email                TEXT,
  ADD COLUMN IF NOT EXISTS can_view_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS deleted_at           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by           UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS delete_reason        TEXT;

ALTER TABLE staff_invitations
  ADD COLUMN IF NOT EXISTS can_view_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS deleted_at           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by           UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS delete_reason        TEXT,
  ADD COLUMN IF NOT EXISTS updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Ensure existing super_admin rows always have can_view_super_admin = TRUE
UPDATE organization_members SET can_view_super_admin = TRUE WHERE role = 'super_admin';
UPDATE staff_invitations SET can_view_super_admin = TRUE WHERE role = 'super_admin';

-- Trigger: ONLY a `super_admin` may grant or change `can_view_super_admin` on subordinate members
CREATE OR REPLACE FUNCTION guard_super_admin_visibility_flag()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role user_role;
BEGIN
  IF NEW.role::TEXT = 'super_admin' THEN
    NEW.can_view_super_admin := TRUE;
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    v_caller_role := get_user_role_in_org(NEW.org_id);
    IF TG_OP = 'INSERT' THEN
      IF NEW.can_view_super_admin = TRUE AND COALESCE(v_caller_role::TEXT, '') <> 'super_admin' THEN
        NEW.can_view_super_admin := FALSE;
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF OLD.can_view_super_admin IS DISTINCT FROM NEW.can_view_super_admin
         AND COALESCE(v_caller_role::TEXT, '') <> 'super_admin' THEN
        RAISE EXCEPTION 'ACCESS_DENIED: Only Super Admin can control whether members can see Super Admin.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_org_member_sa_visibility ON organization_members;
CREATE TRIGGER trg_guard_org_member_sa_visibility
  BEFORE INSERT OR UPDATE ON organization_members
  FOR EACH ROW EXECUTE FUNCTION guard_super_admin_visibility_flag();

DROP TRIGGER IF EXISTS trg_guard_staff_inv_sa_visibility ON staff_invitations;
CREATE TRIGGER trg_guard_staff_inv_sa_visibility
  BEFORE INSERT OR UPDATE ON staff_invitations
  FOR EACH ROW EXECUTE FUNCTION guard_super_admin_visibility_flag();

-- Also guard custom_permissions on staff_invitations (Rule 2 parity with organization_members)
DROP TRIGGER IF EXISTS trg_guard_staff_inv_permissions ON staff_invitations;
CREATE TRIGGER trg_guard_staff_inv_permissions
  BEFORE INSERT OR UPDATE ON staff_invitations
  FOR EACH ROW EXECUTE FUNCTION guard_member_custom_permissions();

-- ---------------------------------------------------------------------------
-- 2. UPGRADE `accept_staff_invitation` TO COPY ALL PROFILE, PERMS & VISIBILITY FIELDS
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION accept_staff_invitation(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id    UUID;
  v_user_email TEXT;
  v_inv        RECORD;
  v_org_name   TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Please sign in or create an account to accept this invitation';
  END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_user_id;

  SELECT * INTO v_inv
  FROM staff_invitations
  WHERE invite_token = p_token
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation link is invalid or has been removed';
  END IF;

  IF v_inv.status = 'revoked' THEN
    RAISE EXCEPTION 'This invitation has been revoked by the organization admin';
  END IF;

  IF v_inv.status = 'accepted' THEN
    SELECT name INTO v_org_name FROM organizations WHERE id = v_inv.org_id;
    RETURN jsonb_build_object(
      'success', TRUE,
      'alreadyAccepted', TRUE,
      'orgId', v_inv.org_id,
      'orgName', v_org_name,
      'role', v_inv.role
    );
  END IF;

  IF v_inv.expires_at < NOW() THEN
    RAISE EXCEPTION 'This invitation link has expired. Ask your admin to send a new invite.';
  END IF;

  IF v_user_email IS NOT NULL AND LOWER(TRIM(v_user_email)) <> LOWER(TRIM(v_inv.email)) THEN
    RAISE EXCEPTION 'This invitation was issued to %. Please sign in with that email address.', v_inv.email;
  END IF;

  INSERT INTO organization_members (
    org_id, user_id, full_name, email, phone, role,
    staff_category_id, custom_permissions, can_view_super_admin,
    base_salary, hourly_rate, is_active
  )
  VALUES (
    v_inv.org_id,
    v_user_id,
    v_inv.full_name,
    v_inv.email,
    v_inv.phone,
    v_inv.role,
    v_inv.staff_category_id,
    COALESCE(v_inv.custom_permissions, '{}'::jsonb),
    COALESCE(v_inv.can_view_super_admin, FALSE),
    v_inv.base_salary,
    v_inv.hourly_rate,
    TRUE
  )
  ON CONFLICT (org_id, user_id) DO UPDATE
    SET full_name            = EXCLUDED.full_name,
        email                = EXCLUDED.email,
        phone                = EXCLUDED.phone,
        role                 = EXCLUDED.role,
        staff_category_id    = EXCLUDED.staff_category_id,
        custom_permissions   = EXCLUDED.custom_permissions,
        can_view_super_admin = EXCLUDED.can_view_super_admin,
        base_salary          = EXCLUDED.base_salary,
        hourly_rate          = EXCLUDED.hourly_rate,
        is_active            = TRUE,
        deleted_at           = NULL,
        deleted_by           = NULL,
        delete_reason        = NULL;

  UPDATE staff_invitations
  SET status      = 'accepted',
      accepted_at = NOW(),
      accepted_by = v_user_id,
      updated_at  = NOW()
  WHERE id = v_inv.id;

  SELECT name INTO v_org_name FROM organizations WHERE id = v_inv.org_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'alreadyAccepted', FALSE,
    'orgId', v_inv.org_id,
    'orgName', v_org_name,
    'role', v_inv.role
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. ATOMIC RPC: `update_staff_member_details(payload JSONB)`
--    Allows Super Admin / Admin to edit staff profile, salary, category,
--    custom permissions, active status, and (Super Admin only) Super Admin visibility.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION update_staff_member_details(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id               UUID := (payload->>'org_id')::UUID;
  v_member_id            UUID := (payload->>'member_id')::UUID;
  v_full_name            TEXT := NULLIF(TRIM(COALESCE(payload->>'full_name', '')), '');
  v_email                TEXT := NULLIF(LOWER(TRIM(COALESCE(payload->>'email', ''))), '');
  v_phone                TEXT := NULLIF(TRIM(COALESCE(payload->>'phone', '')), '');
  v_new_role             user_role := (payload->>'role')::user_role;
  v_staff_category_id    UUID := NULLIF(payload->>'staff_category_id', '')::UUID;
  v_custom_permissions   JSONB := COALESCE(payload->'custom_permissions', '{}'::jsonb);
  v_base_salary          NUMERIC(14, 2) := GREATEST(0, COALESCE((payload->>'base_salary')::NUMERIC, 0));
  v_hourly_rate          NUMERIC(12, 2) := GREATEST(0, COALESCE((payload->>'hourly_rate')::NUMERIC, 0));
  v_is_active            BOOLEAN := COALESCE((payload->>'is_active')::BOOLEAN, TRUE);
  v_has_sa_vis           BOOLEAN := (payload ? 'can_view_super_admin');
  v_can_view_super_admin BOOLEAN := COALESCE((payload->>'can_view_super_admin')::BOOLEAN, FALSE);
  v_caller_role          user_role;
  v_inv_row              staff_invitations%ROWTYPE;
  v_om_row               organization_members%ROWTYPE;
  v_current_role         user_role;
BEGIN
  v_caller_role := get_user_role_in_org(v_org_id);
  IF v_caller_role IS NULL OR v_caller_role::TEXT NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Admin or Super Admin can edit staff details.';
  END IF;

  IF v_full_name IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Staff full name is required.';
  END IF;

  SELECT * INTO v_inv_row
  FROM staff_invitations
  WHERE id = v_member_id AND org_id = v_org_id
  FOR UPDATE;

  IF FOUND THEN
    v_current_role := v_inv_row.role;
  ELSE
    SELECT * INTO v_om_row
    FROM organization_members
    WHERE id = v_member_id AND org_id = v_org_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Staff member not found in this organization.';
    END IF;
    v_current_role := v_om_row.role;
  END IF;

  -- Hierarchy Guard: Only Super Admin can edit Admin/Super Admin or assign Admin/Super Admin roles
  IF (v_current_role::TEXT IN ('super_admin', 'admin') OR v_new_role::TEXT IN ('super_admin', 'admin'))
     AND v_caller_role::TEXT <> 'super_admin' THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Super Admin can edit or assign Admin / Super Admin accounts.';
  END IF;

  -- Visibility Guard: Only Super Admin can change `can_view_super_admin`
  IF v_has_sa_vis AND v_caller_role::TEXT <> 'super_admin' THEN
    v_has_sa_vis := FALSE;
  END IF;

  -- Enforce AGENTS.md Rule 2: Non-admin roles never keep view_purchase_price = true
  IF v_new_role::TEXT NOT IN ('super_admin', 'admin') THEN
    v_custom_permissions := jsonb_set(v_custom_permissions, '{view_purchase_price}', 'false'::jsonb, TRUE);
  END IF;

  IF v_inv_row.id IS NOT NULL THEN
    UPDATE staff_invitations
    SET full_name            = v_full_name,
        email                = COALESCE(v_email, email),
        phone                = v_phone,
        role                 = v_new_role,
        staff_category_id    = v_staff_category_id,
        custom_permissions   = v_custom_permissions,
        base_salary          = v_base_salary,
        hourly_rate          = v_hourly_rate,
        can_view_super_admin = CASE
          WHEN v_new_role::TEXT = 'super_admin' THEN TRUE
          WHEN v_has_sa_vis THEN v_can_view_super_admin
          ELSE can_view_super_admin
        END,
        status               = CASE
          WHEN NOT v_is_active THEN 'revoked'
          WHEN status = 'revoked' AND accepted_at IS NOT NULL THEN 'accepted'
          WHEN status = 'revoked' THEN 'pending'
          ELSE status
        END,
        updated_at           = NOW()
    WHERE id = v_inv_row.id AND org_id = v_org_id;

    -- Sync accepted organization_members row if linked
    IF v_inv_row.accepted_by IS NOT NULL THEN
      UPDATE organization_members
      SET full_name            = v_full_name,
          email                = COALESCE(v_email, email),
          phone                = v_phone,
          role                 = v_new_role,
          staff_category_id    = v_staff_category_id,
          custom_permissions   = v_custom_permissions,
          base_salary          = v_base_salary,
          hourly_rate          = v_hourly_rate,
          is_active            = v_is_active,
          can_view_super_admin = CASE
            WHEN v_new_role::TEXT = 'super_admin' THEN TRUE
            WHEN v_has_sa_vis THEN v_can_view_super_admin
            ELSE can_view_super_admin
          END
      WHERE org_id = v_org_id AND user_id = v_inv_row.accepted_by;
    END IF;
  ELSE
    UPDATE organization_members
    SET full_name            = v_full_name,
        email                = COALESCE(v_email, email),
        phone                = v_phone,
        role                 = v_new_role,
        staff_category_id    = v_staff_category_id,
        custom_permissions   = v_custom_permissions,
        base_salary          = v_base_salary,
        hourly_rate          = v_hourly_rate,
        is_active            = v_is_active,
        can_view_super_admin = CASE
          WHEN v_new_role::TEXT = 'super_admin' THEN TRUE
          WHEN v_has_sa_vis THEN v_can_view_super_admin
          ELSE can_view_super_admin
        END
    WHERE id = v_om_row.id AND org_id = v_org_id;
  END IF;

  RETURN jsonb_build_object('success', TRUE, 'member_id', v_member_id);
END;
$$;

GRANT EXECUTE ON FUNCTION update_staff_member_details(JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. UPGRADE `soft_delete_record` & `restore_soft_deleted_record` FOR ZERO-DRIFT
--    ATOMIC SOFT-DELETE AND FULL RECOVERY ACROSS ALL MODULES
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
  v_caller_role user_role;
  v_clean_rsn   TEXT := COALESCE(NULLIF(TRIM(p_reason), ''), 'Archived by Admin');
  v_updated     INT := 0;
  v_exp         expenses%ROWTYPE;
  v_pb          purchase_bills%ROWTYPE;
  v_pbi         RECORD;
  v_chq         cheques%ROWTYPE;
  v_inv_staff   staff_invitations%ROWTYPE;
BEGIN
  v_caller_role := get_user_role_in_org(p_org_id);
  IF v_caller_role IS NULL OR v_caller_role::TEXT NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can soft-delete financial, inventory, or staff records';
  END IF;

  -- Sales Invoices use the dedicated atomic stock/loyalty/ledger reversal soft-delete
  IF p_table = 'invoices' THEN
    RETURN delete_sales_invoice(p_record_id);
  END IF;

  -- Items: mark deleted_at AND is_active = FALSE
  IF p_table = 'items' THEN
    UPDATE items
    SET deleted_at           = NOW(),
        deleted_by           = auth.uid(),
        delete_reason        = v_clean_rsn,
        is_active            = FALSE,
        is_public_storefront = FALSE,
        updated_at           = NOW()
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NULL;
    GET DIAGNOSTICS v_updated = ROW_COUNT;

  -- Expenses: refund linked Cash/Bank account balance atomically on soft-delete
  ELSIF p_table = 'expenses' THEN
    SELECT * INTO v_exp
    FROM expenses
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NULL
    FOR UPDATE;

    IF FOUND THEN
      IF v_exp.account_id IS NOT NULL THEN
        UPDATE bank_accounts
        SET current_balance = current_balance + COALESCE(v_exp.total_amount, 0),
            updated_at      = NOW()
        WHERE id = v_exp.account_id AND org_id = p_org_id;

        UPDATE bank_transactions
        SET deleted_at    = NOW(),
            deleted_by    = auth.uid(),
            delete_reason = 'Expense archived: ' || v_clean_rsn
        WHERE org_id = p_org_id
          AND reference_no = v_exp.expense_no
          AND txn_type = 'expense'
          AND deleted_at IS NULL;
      END IF;

      UPDATE expenses
      SET deleted_at    = NOW(),
          deleted_by    = auth.uid(),
          delete_reason = v_clean_rsn
      WHERE id = p_record_id AND org_id = p_org_id;
      v_updated := 1;
    END IF;

  -- Purchase Bills: reverse stock & supplier payable balance atomically
  ELSIF p_table = 'purchase_bills' THEN
    SELECT * INTO v_pb
    FROM purchase_bills
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NULL
    FOR UPDATE;

    IF FOUND THEN
      IF v_pb.status <> 'cancelled' AND v_pb.purchase_type <> 'purchase_order' THEN
        FOR v_pbi IN
          SELECT item_id, COALESCE(base_quantity, quantity * COALESCE(unit_conversion_factor, 1)) AS base_qty
          FROM purchase_bill_items
          WHERE bill_id = v_pb.id AND item_id IS NOT NULL
        LOOP
          IF v_pb.purchase_type = 'purchase_return' THEN
            UPDATE items
            SET current_stock = current_stock + v_pbi.base_qty,
                updated_at    = NOW()
            WHERE id = v_pbi.item_id AND org_id = p_org_id;
          ELSE
            UPDATE items
            SET current_stock = GREATEST(0, current_stock - v_pbi.base_qty),
                updated_at    = NOW()
            WHERE id = v_pbi.item_id AND org_id = p_org_id;
          END IF;
        END LOOP;
      END IF;

      IF v_pb.status <> 'cancelled' AND v_pb.party_id IS NOT NULL THEN
        IF v_pb.purchase_type IN ('purchase_bill', 'purchase_order') THEN
          UPDATE parties
          SET current_balance = current_balance + (COALESCE(v_pb.total_amount, 0) - COALESCE(v_pb.amount_paid, 0)),
              updated_at      = NOW()
          WHERE id = v_pb.party_id AND org_id = p_org_id;
        ELSIF v_pb.purchase_type = 'purchase_return' THEN
          UPDATE parties
          SET current_balance = current_balance - COALESCE(v_pb.total_amount, 0),
              updated_at      = NOW()
          WHERE id = v_pb.party_id AND org_id = p_org_id;
        END IF;
      END IF;

      UPDATE purchase_bills
      SET deleted_at    = NOW(),
          deleted_by    = auth.uid(),
          delete_reason = v_clean_rsn,
          status        = 'cancelled',
          updated_at    = NOW()
      WHERE id = p_record_id AND org_id = p_org_id;
      v_updated := 1;
    END IF;

  -- Automated Bills: disable schedule + set deleted_at
  ELSIF p_table = 'automated_bills' THEN
    UPDATE automated_bills
    SET deleted_at    = NOW(),
        deleted_by    = auth.uid(),
        delete_reason = v_clean_rsn,
        is_active     = FALSE,
        updated_at    = NOW()
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NULL;
    GET DIAGNOSTICS v_updated = ROW_COUNT;

  -- Cheques: reverse cleared bank impact if needed + set deleted_at
  ELSIF p_table = 'cheques' THEN
    SELECT * INTO v_chq
    FROM cheques
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NULL
    FOR UPDATE;

    IF FOUND THEN
      IF v_chq.status = 'cleared' AND v_chq.bank_account_id IS NOT NULL THEN
        UPDATE bank_accounts
        SET current_balance = current_balance + CASE
              WHEN v_chq.direction = 'received' THEN -COALESCE(v_chq.amount, 0)
              ELSE COALESCE(v_chq.amount, 0)
            END,
            updated_at = NOW()
        WHERE id = v_chq.bank_account_id AND org_id = p_org_id;
      END IF;

      UPDATE cheques
      SET deleted_at    = NOW(),
          deleted_by    = auth.uid(),
          delete_reason = v_clean_rsn
      WHERE id = p_record_id AND org_id = p_org_id;
      v_updated := 1;
    END IF;

  -- Staff Invitations / Members: enforce Super Admin guard for Admin rows
  ELSIF p_table = 'staff_invitations' THEN
    SELECT * INTO v_inv_staff
    FROM staff_invitations
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NULL
    FOR UPDATE;

    IF FOUND THEN
      IF v_inv_staff.role::TEXT IN ('super_admin', 'admin') AND v_caller_role::TEXT <> 'super_admin' THEN
        RAISE EXCEPTION 'ACCESS_DENIED: Only Super Admin can remove Admin accounts.';
      END IF;

      UPDATE staff_invitations
      SET deleted_at    = NOW(),
          deleted_by    = auth.uid(),
          delete_reason = v_clean_rsn,
          status        = 'revoked',
          updated_at    = NOW()
      WHERE id = p_record_id AND org_id = p_org_id;

      IF v_inv_staff.accepted_by IS NOT NULL THEN
        UPDATE organization_members
        SET is_active     = FALSE,
            deleted_at    = NOW(),
            deleted_by    = auth.uid(),
            delete_reason = v_clean_rsn
        WHERE org_id = p_org_id AND user_id = v_inv_staff.accepted_by;
      END IF;
      v_updated := 1;
    END IF;

  ELSIF p_table IN ('categories', 'parties') THEN
    EXECUTE format(
      'UPDATE %I
         SET deleted_at = NOW(),
             deleted_by = $1,
             delete_reason = $2
       WHERE id = $3 AND org_id = $4 AND deleted_at IS NULL',
      p_table
    ) USING auth.uid(), v_clean_rsn, p_record_id, p_org_id;
    GET DIAGNOSTICS v_updated = ROW_COUNT;

  ELSE
    RAISE EXCEPTION 'Table "%" is not eligible for soft_delete_record', p_table;
  END IF;

  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Record not found or already in Recycle Bin';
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
  v_caller_role user_role;
  v_updated     INT := 0;
  v_before      JSONB;
  v_exp         expenses%ROWTYPE;
  v_inv         invoices%ROWTYPE;
  v_inv_item    RECORD;
  v_pb          purchase_bills%ROWTYPE;
  v_pbi         RECORD;
  v_chq         cheques%ROWTYPE;
  v_inv_staff   staff_invitations%ROWTYPE;
  v_prev_status invoice_status;
BEGIN
  v_caller_role := get_user_role_in_org(p_org_id);
  IF v_caller_role IS NULL OR v_caller_role::TEXT NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can restore soft-deleted records';
  END IF;

  -- Look up most recent SOFT_DELETE snapshot in audit_logs (if present) for exact field restoration
  SELECT before_data INTO v_before
  FROM audit_logs
  WHERE org_id = p_org_id
    AND entity_table = p_table
    AND entity_id = p_record_id
    AND action = 'SOFT_DELETE'
  ORDER BY created_at DESC
  LIMIT 1;

  -- 1. ITEMS: Must restore `is_active = TRUE` so `get_items_for_role` returns the item again!
  IF p_table = 'items' THEN
    UPDATE items
    SET deleted_at           = NULL,
        deleted_by           = NULL,
        delete_reason        = NULL,
        is_active            = TRUE,
        is_public_storefront = COALESCE((v_before->>'is_public_storefront')::BOOLEAN, is_public_storefront),
        updated_at           = NOW()
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NOT NULL;
    GET DIAGNOSTICS v_updated = ROW_COUNT;

  -- 2. AUTOMATED BILLS: Re-enable `is_active = TRUE`
  ELSIF p_table = 'automated_bills' THEN
    UPDATE automated_bills
    SET deleted_at    = NULL,
        deleted_by    = NULL,
        delete_reason = NULL,
        is_active     = COALESCE((v_before->>'is_active')::BOOLEAN, TRUE),
        updated_at    = NOW()
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NOT NULL;
    GET DIAGNOSTICS v_updated = ROW_COUNT;

  -- 3. EXPENSES: Re-apply linked bank account debit & restore bank transaction
  ELSIF p_table = 'expenses' THEN
    SELECT * INTO v_exp
    FROM expenses
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NOT NULL
    FOR UPDATE;

    IF FOUND THEN
      IF v_exp.account_id IS NOT NULL THEN
        UPDATE bank_accounts
        SET current_balance = current_balance - COALESCE(v_exp.total_amount, 0),
            updated_at      = NOW()
        WHERE id = v_exp.account_id AND org_id = p_org_id;

        UPDATE bank_transactions
        SET deleted_at    = NULL,
            deleted_by    = NULL,
            delete_reason = NULL
        WHERE org_id = p_org_id
          AND reference_no = v_exp.expense_no
          AND txn_type = 'expense'
          AND deleted_at IS NOT NULL;
      END IF;

      UPDATE expenses
      SET deleted_at    = NULL,
          deleted_by    = NULL,
          delete_reason = NULL
      WHERE id = p_record_id AND org_id = p_org_id;
      v_updated := 1;
    END IF;

  -- 4. SALES INVOICES: Un-archive and re-apply stock/party balance/loyalty if it was active prior to delete
  ELSIF p_table = 'invoices' THEN
    SELECT * INTO v_inv
    FROM invoices
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NOT NULL
    FOR UPDATE;

    IF FOUND THEN
      BEGIN
        v_prev_status := COALESCE((v_before->>'status')::invoice_status, 'sent'::invoice_status);
      EXCEPTION WHEN OTHERS THEN
        v_prev_status := 'sent'::invoice_status;
      END;

      IF v_prev_status <> 'cancelled' AND v_inv.stock_reversed = TRUE THEN
        IF v_inv.invoice_type <> 'quotation' THEN
          FOR v_inv_item IN
            SELECT item_id, COALESCE(base_quantity, quantity * COALESCE(unit_conversion_factor, 1)) AS base_qty
            FROM invoice_items
            WHERE invoice_id = v_inv.id AND item_id IS NOT NULL
          LOOP
            IF v_inv.invoice_type = 'sales_return' THEN
              UPDATE items
              SET current_stock = current_stock + v_inv_item.base_qty,
                  updated_at    = NOW()
              WHERE id = v_inv_item.item_id AND org_id = p_org_id;
            ELSE
              UPDATE items
              SET current_stock = GREATEST(0, current_stock - v_inv_item.base_qty),
                  updated_at    = NOW()
              WHERE id = v_inv_item.item_id AND org_id = p_org_id;
            END IF;
          END LOOP;
        END IF;

        IF v_inv.party_id IS NOT NULL AND v_inv.invoice_type <> 'quotation' THEN
          IF v_inv.invoice_type = 'sales_return' THEN
            UPDATE parties
            SET current_balance = current_balance - COALESCE(v_inv.total_amount, 0),
                updated_at      = NOW()
            WHERE id = v_inv.party_id AND org_id = p_org_id;
          ELSE
            UPDATE parties
            SET current_balance = current_balance + (COALESCE(v_inv.total_amount, 0) - COALESCE((v_before->>'amount_paid')::NUMERIC, v_inv.amount_paid, 0)),
                loyalty_points  = GREATEST(0, loyalty_points + COALESCE(v_inv.loyalty_points_earned, 0) - COALESCE(v_inv.loyalty_points_redeemed, 0)),
                updated_at      = NOW()
            WHERE id = v_inv.party_id AND org_id = p_org_id;
          END IF;
        END IF;

        UPDATE invoices
        SET deleted_at     = NULL,
            deleted_by     = NULL,
            delete_reason  = NULL,
            status         = v_prev_status,
            stock_reversed = FALSE,
            updated_at     = NOW()
        WHERE id = p_record_id AND org_id = p_org_id;
      ELSE
        UPDATE invoices
        SET deleted_at    = NULL,
            deleted_by    = NULL,
            delete_reason = NULL,
            updated_at    = NOW()
        WHERE id = p_record_id AND org_id = p_org_id;
      END IF;
      v_updated := 1;
    END IF;

  -- 5. PURCHASE BILLS: Un-archive and re-apply stock & supplier payable balance
  ELSIF p_table = 'purchase_bills' THEN
    SELECT * INTO v_pb
    FROM purchase_bills
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NOT NULL
    FOR UPDATE;

    IF FOUND THEN
      BEGIN
        v_prev_status := COALESCE((v_before->>'status')::invoice_status,
          CASE WHEN COALESCE(v_pb.amount_paid, 0) >= COALESCE(v_pb.total_amount, 0) THEN 'paid'::invoice_status
               WHEN COALESCE(v_pb.amount_paid, 0) > 0 THEN 'partially_paid'::invoice_status
               ELSE 'draft'::invoice_status END);
      EXCEPTION WHEN OTHERS THEN
        v_prev_status := 'draft'::invoice_status;
      END;

      IF v_prev_status <> 'cancelled' AND v_pb.purchase_type <> 'purchase_order' THEN
        FOR v_pbi IN
          SELECT item_id, COALESCE(base_quantity, quantity * COALESCE(unit_conversion_factor, 1)) AS base_qty
          FROM purchase_bill_items
          WHERE bill_id = v_pb.id AND item_id IS NOT NULL
        LOOP
          IF v_pb.purchase_type = 'purchase_return' THEN
            UPDATE items
            SET current_stock = GREATEST(0, current_stock - v_pbi.base_qty),
                updated_at    = NOW()
            WHERE id = v_pbi.item_id AND org_id = p_org_id;
          ELSE
            UPDATE items
            SET current_stock = current_stock + v_pbi.base_qty,
                updated_at    = NOW()
            WHERE id = v_pbi.item_id AND org_id = p_org_id;
          END IF;
        END LOOP;
      END IF;

      IF v_prev_status <> 'cancelled' AND v_pb.party_id IS NOT NULL THEN
        IF v_pb.purchase_type IN ('purchase_bill', 'purchase_order') THEN
          UPDATE parties
          SET current_balance = current_balance - (COALESCE(v_pb.total_amount, 0) - COALESCE(v_pb.amount_paid, 0)),
              updated_at      = NOW()
          WHERE id = v_pb.party_id AND org_id = p_org_id;
        ELSIF v_pb.purchase_type = 'purchase_return' THEN
          UPDATE parties
          SET current_balance = current_balance + COALESCE(v_pb.total_amount, 0),
              updated_at      = NOW()
          WHERE id = v_pb.party_id AND org_id = p_org_id;
        END IF;
      END IF;

      UPDATE purchase_bills
      SET deleted_at    = NULL,
          deleted_by    = NULL,
          delete_reason = NULL,
          status        = v_prev_status,
          updated_at    = NOW()
      WHERE id = p_record_id AND org_id = p_org_id;
      v_updated := 1;
    END IF;

  -- 6. CHEQUES
  ELSIF p_table = 'cheques' THEN
    SELECT * INTO v_chq
    FROM cheques
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NOT NULL
    FOR UPDATE;

    IF FOUND THEN
      IF v_chq.status = 'cleared' AND v_chq.bank_account_id IS NOT NULL THEN
        UPDATE bank_accounts
        SET current_balance = current_balance + CASE
              WHEN v_chq.direction = 'received' THEN COALESCE(v_chq.amount, 0)
              ELSE -COALESCE(v_chq.amount, 0)
            END,
            updated_at = NOW()
        WHERE id = v_chq.bank_account_id AND org_id = p_org_id;
      END IF;

      UPDATE cheques
      SET deleted_at    = NULL,
          deleted_by    = NULL,
          delete_reason = NULL
      WHERE id = p_record_id AND org_id = p_org_id;
      v_updated := 1;
    END IF;

  -- 7. STAFF INVITATIONS / MEMBERS
  ELSIF p_table = 'staff_invitations' THEN
    SELECT * INTO v_inv_staff
    FROM staff_invitations
    WHERE id = p_record_id AND org_id = p_org_id AND deleted_at IS NOT NULL
    FOR UPDATE;

    IF FOUND THEN
      IF v_inv_staff.role::TEXT IN ('super_admin', 'admin') AND v_caller_role::TEXT <> 'super_admin' THEN
        RAISE EXCEPTION 'ACCESS_DENIED: Only Super Admin can restore Admin accounts.';
      END IF;

      UPDATE staff_invitations
      SET deleted_at    = NULL,
          deleted_by    = NULL,
          delete_reason = NULL,
          status        = CASE WHEN accepted_at IS NOT NULL THEN 'accepted' ELSE 'pending' END,
          updated_at    = NOW()
      WHERE id = p_record_id AND org_id = p_org_id;

      IF v_inv_staff.accepted_by IS NOT NULL THEN
        UPDATE organization_members
        SET is_active     = TRUE,
            deleted_at    = NULL,
            deleted_by    = NULL,
            delete_reason = NULL
        WHERE org_id = p_org_id AND user_id = v_inv_staff.accepted_by;
      END IF;
      v_updated := 1;
    END IF;

  -- 8. CATEGORIES & PARTIES
  ELSIF p_table IN ('categories', 'parties') THEN
    EXECUTE format(
      'UPDATE %I
         SET deleted_at = NULL,
             deleted_by = NULL,
             delete_reason = NULL
       WHERE id = $1 AND org_id = $2 AND deleted_at IS NOT NULL',
      p_table
    ) USING p_record_id, p_org_id;
    GET DIAGNOSTICS v_updated = ROW_COUNT;

  ELSE
    RAISE EXCEPTION 'Table "%" cannot be restored via restore_soft_deleted_record', p_table;
  END IF;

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

-- Also fix `restore_org_from_snapshot` so `items.is_active = TRUE` and `automated_bills.is_active = TRUE` are restored!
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

  v_safety_res := create_org_backup_snapshot(
    p_org_id,
    'pre_restore',
    'Pre-Restore Safety Snapshot (before restoring ' || v_snap.label || ')'
  );

  UPDATE items
  SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL, is_active = TRUE
  WHERE org_id = p_org_id AND deleted_at IS NOT NULL AND deleted_at > v_snap.pitr_timestamp;
  GET DIAGNOSTICS v_restored = ROW_COUNT;

  UPDATE categories
  SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL
  WHERE org_id = p_org_id AND deleted_at IS NOT NULL AND deleted_at > v_snap.pitr_timestamp;

  UPDATE parties
  SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL
  WHERE org_id = p_org_id AND deleted_at IS NOT NULL AND deleted_at > v_snap.pitr_timestamp;

  UPDATE expenses
  SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL
  WHERE org_id = p_org_id AND deleted_at IS NOT NULL AND deleted_at > v_snap.pitr_timestamp;

  UPDATE automated_bills
  SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL, is_active = TRUE
  WHERE org_id = p_org_id AND deleted_at IS NOT NULL AND deleted_at > v_snap.pitr_timestamp;

  UPDATE cheques
  SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL
  WHERE org_id = p_org_id AND deleted_at IS NOT NULL AND deleted_at > v_snap.pitr_timestamp;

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
-- 5. LIVE RECYCLE BIN QUERY RPC (`get_recycle_bin_records`)
--    Fetches all soft-deleted rows across every module for Admin / Super Admin
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_recycle_bin_records(p_org_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role user_role;
  v_rows JSONB;
BEGIN
  v_role := get_user_role_in_org(p_org_id);
  IF v_role IS NULL OR v_role::TEXT NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can view the Recycle Bin';
  END IF;

  WITH combined AS (
    SELECT
      id,
      org_id,
      'items'::TEXT AS entity_table,
      COALESCE(item_code || ' (' || name || ')', name) AS entity_label,
      'Stock: ' || COALESCE(current_stock, 0)::TEXT || ' ' || COALESCE(unit, 'PCS') ||
        ' • Sale: ₹' || COALESCE(sale_price, 0)::TEXT AS summary,
      deleted_at,
      COALESCE(delete_reason, 'Deleted from Inventory') AS delete_reason
    FROM items
    WHERE org_id = p_org_id AND deleted_at IS NOT NULL

    UNION ALL

    SELECT
      id,
      org_id,
      'categories'::TEXT,
      name || COALESCE(' (' || code || ')', ''),
      'Inventory Category',
      deleted_at,
      COALESCE(delete_reason, 'Deleted from Categories')
    FROM categories
    WHERE org_id = p_org_id AND deleted_at IS NOT NULL

    UNION ALL

    SELECT
      id,
      org_id,
      'parties'::TEXT,
      name || ' (' || INITCAP(type::TEXT) || ')',
      'Balance: ₹' || COALESCE(current_balance, 0)::TEXT,
      deleted_at,
      COALESCE(delete_reason, 'Deleted from Parties')
    FROM parties
    WHERE org_id = p_org_id AND deleted_at IS NOT NULL

    UNION ALL

    SELECT
      id,
      org_id,
      'invoices'::TEXT,
      invoice_no,
      'Total: ₹' || COALESCE(total_amount, 0)::TEXT || ' • Stock/Ledger Reversed',
      deleted_at,
      COALESCE(delete_reason, 'Deleted from Sales')
    FROM invoices
    WHERE org_id = p_org_id AND deleted_at IS NOT NULL

    UNION ALL

    SELECT
      id,
      org_id,
      'purchase_bills'::TEXT,
      bill_no,
      'Total: ₹' || COALESCE(total_amount, 0)::TEXT || ' • Stock/Payable Reversed',
      deleted_at,
      COALESCE(delete_reason, 'Deleted from Purchases')
    FROM purchase_bills
    WHERE org_id = p_org_id AND deleted_at IS NOT NULL

    UNION ALL

    SELECT
      id,
      org_id,
      'expenses'::TEXT,
      COALESCE(expense_no || ' (' || description || ')', description),
      '₹' || COALESCE(total_amount, 0)::TEXT || ' • ' || COALESCE(category, 'Expense'),
      deleted_at,
      COALESCE(delete_reason, 'Deleted from Expenses')
    FROM expenses
    WHERE org_id = p_org_id AND deleted_at IS NOT NULL

    UNION ALL

    SELECT
      id,
      org_id,
      'automated_bills'::TEXT,
      name,
      INITCAP(COALESCE(frequency::TEXT, 'monthly')) || ' Recurring Schedule',
      deleted_at,
      COALESCE(delete_reason, 'Deleted from Automated Bills')
    FROM automated_bills
    WHERE org_id = p_org_id AND deleted_at IS NOT NULL

    UNION ALL

    SELECT
      id,
      org_id,
      'cheques'::TEXT,
      'Cheque #' || cheque_no || ' (' || COALESCE(party_name, 'Party') || ')',
      '₹' || COALESCE(amount, 0)::TEXT || ' • ' || INITCAP(COALESCE(direction, 'received')),
      deleted_at,
      COALESCE(delete_reason, 'Deleted from Cheques')
    FROM cheques
    WHERE org_id = p_org_id AND deleted_at IS NOT NULL

    UNION ALL

    SELECT
      id,
      org_id,
      'staff_invitations'::TEXT,
      full_name || ' (' || email || ')',
      'Role: ' || REPLACE(role::TEXT, '_', ' '),
      deleted_at,
      COALESCE(delete_reason, 'Removed from Staff')
    FROM staff_invitations
    WHERE org_id = p_org_id
      AND deleted_at IS NOT NULL
      AND (v_role::TEXT = 'super_admin' OR role::TEXT <> 'super_admin')
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', id,
        'orgId', org_id,
        'entityTable', entity_table,
        'entityLabel', entity_label,
        'amountOrStockSummary', summary,
        'deletedAt', deleted_at,
        'deletedBy', 'Admin',
        'deleteReason', delete_reason
      )
      ORDER BY deleted_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM combined;

  RETURN v_rows;
END;
$$;

GRANT EXECUTE ON FUNCTION get_recycle_bin_records(UUID) TO authenticated;
