-- =============================================================================
-- Migration: 023_fix_bootstrap_organization.sql
-- Description:
--   Fixes `bootstrap_organization` RPC so "Create New Business" and new user
--   business sign-up succeed reliably:
--     1. Uses built-in `gen_random_uuid()` instead of `uuid_generate_v4()`
--     2. Removes invalid `ON CONFLICT (org_id)` on `shift_policies` (which has
--        no UNIQUE(org_id) constraint because an org can have multiple shifts)
--     3. Populates `account_code` (`RJT-RTL-XXXXXX`) and default Main Store
--        branch (`retailer_branches`) when 022 columns/tables exist
--     4. Assigns creator as `'admin'` (Retailer Shop Owner) so their Business
--        Dashboard opens immediately
-- Idempotent: Safe to run multiple times
-- =============================================================================

CREATE OR REPLACE FUNCTION bootstrap_organization(
  p_name            TEXT,
  p_gstin           TEXT DEFAULT NULL,
  p_phone           TEXT DEFAULT NULL,
  p_email           TEXT DEFAULT NULL,
  p_address         TEXT DEFAULT NULL,
  p_storefront_slug TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id   UUID;
  v_org_id    UUID;
  v_slug      TEXT;
  v_acct_code TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create an organization';
  END IF;

  IF NULLIF(TRIM(p_name), '') IS NULL THEN
    RAISE EXCEPTION 'Business name is required';
  END IF;

  -- Generate a safe unique storefront slug
  v_slug := LOWER(REGEXP_REPLACE(COALESCE(NULLIF(TRIM(p_storefront_slug), ''), p_name), '[^a-zA-Z0-9]+', '-', 'g'));
  v_slug := TRIM(BOTH '-' FROM v_slug);
  IF v_slug = '' THEN
    v_slug := 'store';
  END IF;
  IF EXISTS (SELECT 1 FROM organizations WHERE storefront_slug = v_slug) THEN
    v_slug := v_slug || '-' || SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6);
  END IF;

  v_acct_code := 'RJT-RTL-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'organizations'
      AND column_name = 'account_code'
  ) THEN
    INSERT INTO organizations (
      account_code,
      name,
      gstin,
      phone,
      email,
      address,
      storefront_slug,
      storefront_enabled
    )
    VALUES (
      v_acct_code,
      TRIM(p_name),
      NULLIF(UPPER(TRIM(COALESCE(p_gstin, ''))), ''),
      NULLIF(TRIM(COALESCE(p_phone, '')), ''),
      NULLIF(TRIM(COALESCE(p_email, '')), ''),
      NULLIF(TRIM(COALESCE(p_address, '')), ''),
      v_slug,
      TRUE
    )
    RETURNING id INTO v_org_id;
  ELSE
    INSERT INTO organizations (
      name,
      gstin,
      phone,
      email,
      address,
      storefront_slug,
      storefront_enabled
    )
    VALUES (
      TRIM(p_name),
      NULLIF(UPPER(TRIM(COALESCE(p_gstin, ''))), ''),
      NULLIF(TRIM(COALESCE(p_phone, '')), ''),
      NULLIF(TRIM(COALESCE(p_email, '')), ''),
      NULLIF(TRIM(COALESCE(p_address, '')), ''),
      v_slug,
      TRUE
    )
    RETURNING id INTO v_org_id;
  END IF;

  -- Assign creator as Retailer Admin ('admin') atomically
  INSERT INTO organization_members (org_id, user_id, role, is_active)
  VALUES (v_org_id, v_user_id, 'admin', TRUE)
  ON CONFLICT (org_id, user_id) DO UPDATE SET role = 'admin', is_active = TRUE;

  -- Create default Main Store branch if retailer_branches exists
  IF to_regclass('public.retailer_branches') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM retailer_branches WHERE org_id = v_org_id) THEN
      INSERT INTO retailer_branches (
        org_id, branch_code, name, address, phone, is_main_branch, is_active
      ) VALUES (
        v_org_id,
        'BR-MAIN',
        TRIM(p_name) || ' — Main Store',
        NULLIF(TRIM(COALESCE(p_address, '')), ''),
        NULLIF(TRIM(COALESCE(p_phone, '')), ''),
        TRUE,
        TRUE
      );
    END IF;
  END IF;

  -- Seed default shift policy without invalid ON CONFLICT (org_id)
  IF to_regclass('public.shift_policies') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM shift_policies WHERE org_id = v_org_id) THEN
      INSERT INTO shift_policies (org_id, name, is_default)
      VALUES (v_org_id, 'Standard Day Shift', TRUE);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'id', v_org_id,
    'name', TRIM(p_name),
    'gstin', NULLIF(UPPER(TRIM(COALESCE(p_gstin, ''))), ''),
    'storefront_slug', v_slug,
    'storefront_enabled', TRUE,
    'role', 'admin'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION bootstrap_organization(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
