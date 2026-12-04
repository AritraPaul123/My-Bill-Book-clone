-- =============================================================================
-- Migration: 014_auth_invites_and_sql_fixes.sql
-- Description:
--   1. Auth bootstrap RPC (`bootstrap_organization`) fixing signup RLS deadlock
--   2. Invite tokens + atomic `get_staff_invitation_by_token` & `accept_staff_invitation`
--   3. Missing `online_orders` table & public storefront org RPC (`get_public_storefront_org`)
--   4. Missing columns on `parties` (`shipping_address`, `credit_limit`, `custom_price_overrides`)
--      and `organizations` (`email`, `state_code`, bank/UPI fields)
--   5. Security hardening: set `search_path = public` on all SECURITY DEFINER RPCs
-- Idempotent: Safe to run multiple times
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. FIX MISSING COLUMNS ON `parties` AND `organizations`
--    (Prevents runtime PostgREST errors in savePartyAction / saveOrgSettingsAction)
-- ---------------------------------------------------------------------------

ALTER TABLE parties
  ADD COLUMN IF NOT EXISTS shipping_address TEXT,
  ADD COLUMN IF NOT EXISTS credit_limit NUMERIC(14, 2),
  ADD COLUMN IF NOT EXISTS custom_price_overrides JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS state_code TEXT,
  ADD COLUMN IF NOT EXISTS bank_name TEXT,
  ADD COLUMN IF NOT EXISTS bank_account_number TEXT,
  ADD COLUMN IF NOT EXISTS bank_ifsc TEXT,
  ADD COLUMN IF NOT EXISTS upi_id TEXT;

-- ---------------------------------------------------------------------------
-- 2. FIX MISSING `online_orders` TABLE (referenced by storefront checkout)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS online_orders (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id            UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_number      TEXT NOT NULL,
  customer_name     TEXT NOT NULL,
  customer_phone    TEXT NOT NULL,
  customer_email    TEXT,
  delivery_address  TEXT NOT NULL,
  customer_notes    TEXT,
  payment_method    TEXT NOT NULL DEFAULT 'cod',
  total_amount      NUMERIC(14, 2) NOT NULL DEFAULT 0,
  items             JSONB NOT NULL DEFAULT '[]'::jsonb,
  status            TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_online_orders_org_id
  ON online_orders(org_id, created_at DESC);

DROP TRIGGER IF EXISTS set_online_orders_updated_at ON online_orders;
CREATE TRIGGER set_online_orders_updated_at
  BEFORE UPDATE ON online_orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE online_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "online_orders_org_isolation" ON online_orders;
CREATE POLICY "online_orders_org_isolation" ON online_orders
  FOR ALL TO authenticated
  USING (org_id IN (SELECT get_user_org_ids()))
  WITH CHECK (org_id IN (SELECT get_user_org_ids()));

DROP POLICY IF EXISTS "online_orders_public_checkout_insert" ON online_orders;
CREATE POLICY "online_orders_public_checkout_insert" ON online_orders
  FOR INSERT TO anon
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM organizations o
      WHERE o.id = online_orders.org_id
        AND o.storefront_enabled = TRUE
    )
  );

GRANT SELECT, INSERT, UPDATE ON online_orders TO authenticated;
GRANT INSERT ON online_orders TO anon;

-- Safe public storefront lookup (exposes ONLY public catalog header fields to anon)
CREATE OR REPLACE FUNCTION get_public_storefront_org(p_slug TEXT)
RETURNS TABLE (
  id                 UUID,
  name               TEXT,
  gstin              TEXT,
  address            TEXT,
  phone              TEXT,
  logo_url           TEXT,
  storefront_slug    TEXT,
  storefront_enabled BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    o.id,
    o.name,
    o.gstin,
    o.address,
    o.phone,
    o.logo_url,
    o.storefront_slug,
    o.storefront_enabled
  FROM organizations o
  WHERE o.storefront_slug = p_slug
    AND o.storefront_enabled = TRUE
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION get_public_storefront_org(TEXT) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. ATOMIC ORG BOOTSTRAP RPC (Fixes new-user org creation RLS deadlock)
-- ---------------------------------------------------------------------------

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
  v_user_id UUID;
  v_org_id  UUID;
  v_slug    TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create an organization';
  END IF;

  IF NULLIF(TRIM(p_name), '') IS NULL THEN
    RAISE EXCEPTION 'Business name is required';
  END IF;

  -- Generate a safe unique storefront slug if not supplied
  v_slug := LOWER(REGEXP_REPLACE(COALESCE(NULLIF(TRIM(p_storefront_slug), ''), p_name), '[^a-zA-Z0-9]+', '-', 'g'));
  v_slug := TRIM(BOTH '-' FROM v_slug);
  IF v_slug = '' THEN
    v_slug := 'store';
  END IF;
  IF EXISTS (SELECT 1 FROM organizations WHERE storefront_slug = v_slug) THEN
    v_slug := v_slug || '-' || SUBSTRING(REPLACE(uuid_generate_v4()::TEXT, '-', '') FROM 1 FOR 6);
  END IF;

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

  -- Assign creator as super_admin atomically
  INSERT INTO organization_members (org_id, user_id, role, is_active)
  VALUES (v_org_id, v_user_id, 'super_admin', TRUE)
  ON CONFLICT (org_id, user_id) DO UPDATE SET role = 'super_admin', is_active = TRUE;

  -- Seed default shift policy if shift_policies table exists
  IF to_regclass('public.shift_policies') IS NOT NULL THEN
    INSERT INTO shift_policies (org_id, name)
    VALUES (v_org_id, 'Standard Day Shift')
    ON CONFLICT (org_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'id', v_org_id,
    'name', TRIM(p_name),
    'gstin', NULLIF(UPPER(TRIM(COALESCE(p_gstin, ''))), ''),
    'storefront_slug', v_slug,
    'storefront_enabled', TRUE,
    'role', 'super_admin'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION bootstrap_organization(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. STAFF INVITATION TOKENS & ACCEPTANCE RPCs
-- ---------------------------------------------------------------------------

ALTER TABLE staff_invitations
  ADD COLUMN IF NOT EXISTS invite_token TEXT,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS accepted_by UUID REFERENCES auth.users(id);

-- Backfill tokens for existing rows and set default + unique index
UPDATE staff_invitations
SET invite_token = encode(gen_random_bytes(24), 'hex')
WHERE invite_token IS NULL;

ALTER TABLE staff_invitations
  ALTER COLUMN invite_token SET DEFAULT encode(gen_random_bytes(24), 'hex'),
  ALTER COLUMN invite_token SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_invitations_token
  ON staff_invitations(invite_token);

-- Preview an invitation safely by token (no internal salary/financial leakage to unauthenticated callers)
CREATE OR REPLACE FUNCTION get_staff_invitation_by_token(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv RECORD;
BEGIN
  SELECT
    si.id,
    si.org_id,
    o.name AS org_name,
    o.gstin AS org_gstin,
    si.full_name,
    si.email,
    si.role,
    si.status,
    si.expires_at,
    si.created_at
  INTO v_inv
  FROM staff_invitations si
  JOIN organizations o ON o.id = si.org_id
  WHERE si.invite_token = p_token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', FALSE);
  END IF;

  RETURN jsonb_build_object(
    'found', TRUE,
    'id', v_inv.id,
    'orgId', v_inv.org_id,
    'orgName', v_inv.org_name,
    'orgGstin', v_inv.org_gstin,
    'fullName', v_inv.full_name,
    'email', v_inv.email,
    'role', v_inv.role,
    'status', CASE
      WHEN v_inv.status = 'pending' AND v_inv.expires_at < NOW() THEN 'expired'
      ELSE v_inv.status
    END,
    'expiresAt', v_inv.expires_at,
    'createdAt', v_inv.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION get_staff_invitation_by_token(TEXT) TO anon, authenticated;

-- Atomically accept an invitation and attach auth.uid() to organization_members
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
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation link is invalid or does not exist';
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

  INSERT INTO organization_members (org_id, user_id, role, base_salary, hourly_rate, is_active)
  VALUES (v_inv.org_id, v_user_id, v_inv.role, v_inv.base_salary, v_inv.hourly_rate, TRUE)
  ON CONFLICT (org_id, user_id) DO UPDATE
    SET role = EXCLUDED.role,
        base_salary = EXCLUDED.base_salary,
        hourly_rate = EXCLUDED.hourly_rate,
        is_active = TRUE;

  UPDATE staff_invitations
  SET status = 'accepted',
      accepted_at = NOW(),
      accepted_by = v_user_id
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

GRANT EXECUTE ON FUNCTION accept_staff_invitation(TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. HARDEN ALL EXISTING SECURITY DEFINER FUNCTIONS WITH search_path = public
--    (Fixes Supabase Security Advisor mutable search_path warnings across 002-013)
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  fn RECORD;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = TRUE
      AND (p.proconfig IS NULL OR NOT EXISTS (
        SELECT 1 FROM unnest(p.proconfig) cfg WHERE cfg LIKE 'search_path=%'
      ))
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public', fn.sig);
  END LOOP;
END $$;
