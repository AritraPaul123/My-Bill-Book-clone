-- =============================================================================
-- Migration: 025_fix_onboard_retailer_uuid.sql
-- Description:
--   Replaces `gen_random_bytes(3)` with built-in `gen_random_uuid()` inside
--   `onboard_retailer_account(JSONB)` so it never fails when `pgcrypto` is in
--   the `extensions` schema instead of `public`.
-- =============================================================================

CREATE OR REPLACE FUNCTION onboard_retailer_account(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_msa       BOOLEAN := is_main_super_admin();
  v_asa_id       UUID    := get_current_area_super_admin_id();
  v_area_id      UUID    := NULLIF(payload->>'area_id', '')::UUID;
  v_assigned_sa  UUID    := COALESCE(NULLIF(payload->>'super_admin_id', '')::UUID, v_asa_id);
  v_shop_name    TEXT    := NULLIF(TRIM(COALESCE(payload->>'shop_name', '')), '');
  v_owner_name   TEXT    := NULLIF(TRIM(COALESCE(payload->>'owner_name', '')), '');
  v_owner_email  TEXT    := NULLIF(LOWER(TRIM(COALESCE(payload->>'owner_email', ''))), '');
  v_owner_phone  TEXT    := NULLIF(TRIM(COALESCE(payload->>'owner_phone', '')), '');
  v_gstin        TEXT    := NULLIF(UPPER(TRIM(COALESCE(payload->>'gstin', ''))), '');
  v_address      TEXT    := NULLIF(TRIM(COALESCE(payload->>'address', '')), '');
  v_plan         TEXT    := COALESCE(NULLIF(payload->>'subscription_plan', ''), 'growth');
  v_fee          NUMERIC := GREATEST(0, COALESCE((payload->>'monthly_fee_inr')::NUMERIC, 999));
  v_org_id       UUID;
  v_branch_id    UUID;
  v_inv_token    TEXT;
  v_acct_code    TEXT;
  v_own_code     TEXT;
  v_slug         TEXT;
BEGIN
  IF NOT v_is_msa AND v_asa_id IS NULL THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Main Super Admin or an active Area Super Admin can onboard Retailers.';
  END IF;

  IF NOT v_is_msa AND v_area_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM super_admin_areas
      WHERE super_admin_id = v_asa_id AND area_id = v_area_id
    ) THEN
      RAISE EXCEPTION 'ACCESS_DENIED: You cannot onboard a Retailer outside your assigned Area(s).';
    END IF;
  END IF;

  IF v_shop_name IS NULL OR v_owner_name IS NULL OR v_owner_email IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Shop name, owner name, and owner email are required.';
  END IF;

  v_acct_code := 'RJT-RTL-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));
  v_own_code  := 'RJT-OWN-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));
  v_slug      := LOWER(REGEXP_REPLACE(v_shop_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || LOWER(SUBSTRING(v_acct_code FROM 9 FOR 4));

  INSERT INTO organizations (
    account_code, name, owner_name, gstin, phone, email, address,
    area_id, onboarded_by_super_admin_id, account_status,
    subscription_plan, subscription_status, monthly_fee_inr,
    storefront_slug, storefront_enabled
  ) VALUES (
    v_acct_code, v_shop_name, v_owner_name, v_gstin, v_owner_phone, v_owner_email, v_address,
    v_area_id, v_assigned_sa, 'active',
    v_plan, CASE WHEN v_plan = 'trial' THEN 'trial' ELSE 'active' END, v_fee,
    v_slug, TRUE
  )
  RETURNING id INTO v_org_id;

  INSERT INTO retailer_branches (
    org_id, branch_code, name, address, phone, manager_name, is_main_branch, is_active
  ) VALUES (
    v_org_id, 'BR-MAIN', v_shop_name || ' — Main Store', v_address, v_owner_phone, v_owner_name, TRUE, TRUE
  )
  RETURNING id INTO v_branch_id;

  INSERT INTO staff_invitations (
    org_id, account_code, branch_id, full_name, email, phone, role, can_view_super_admin
  ) VALUES (
    v_org_id, v_own_code, v_branch_id, v_owner_name, v_owner_email, v_owner_phone, 'admin', FALSE
  )
  RETURNING invite_token INTO v_inv_token;

  INSERT INTO user_activity_logs (
    org_id, area_id, actor_user_id, actor_name, actor_role, event_type, module, summary
  ) VALUES (
    v_org_id,
    v_area_id,
    auth.uid(),
    COALESCE(payload->>'actor_name', 'Super Admin'),
    CASE WHEN v_is_msa THEN 'main_super_admin' ELSE 'super_admin' END,
    'RETAILER_ONBOARDED',
    'platform',
    'Onboarded Retailer "' || v_shop_name || '" (' || v_acct_code || ') — Owner: ' || v_owner_name
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'org_id', v_org_id,
    'account_code', v_acct_code,
    'branch_id', v_branch_id,
    'invite_token', v_inv_token
  );
END;
$$;

GRANT EXECUTE ON FUNCTION onboard_retailer_account(JSONB) TO authenticated;
