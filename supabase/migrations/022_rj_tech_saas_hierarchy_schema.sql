-- =============================================================================
-- Migration: 022_rj_tech_saas_hierarchy_schema.sql
-- Description:
--   RJ Tech — Multi-Tenant SaaS Billing, Inventory & Business Management Platform
--   4-Level Hierarchical RBAC & Tenant Isolation:
--     Level 1: Main Super Admin (Platform Owner — `main_super_admin`)
--     Level 2: Super Admin (Area / Territory Sales Manager — `super_admin`)
--     Level 3: Retailer Admin (Shop Owner — `admin`)
--     Level 4: Shop Staff (`partner`, `store_manager`, `stock_manager`,
--              `salesman`, `delivery_boy` + unlimited Custom Roles)
--
--   Includes:
--     1. `main_super_admin` & `store_manager` added to `user_role` enum
--     2. `platform_areas` & `super_admin_areas` (multi-area assignment per Super Admin)
--     3. `platform_admins` (Main Super Admin & Area Super Admins with unique IDs & suspension)
--     4. Retailer SaaS columns on `organizations` (`account_code`, `area_id`,
--        `onboarded_by_super_admin_id`, `account_status`, subscription fields)
--     5. `retailer_branches` (Multi-Store / Multi-Branch management per Retailer)
--     6. `subscription_payments` & `platform_settings`
--     7. `user_activity_logs` (Login history & granular action audit trail)
--     8. Strict Row-Level Security (RLS):
--        - Main Super Admin: global platform visibility
--        - Area Super Admin: strictly isolated to assigned Areas & own Retailers
--        - Retailer Admin & Staff: strictly isolated to their own Retailer (`org_id`)
--          and immediately blocked when `account_status = 'suspended'` or `is_active = FALSE`
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. EXTEND `user_role` ENUM FOR 4-TIER HIERARCHY
-- ---------------------------------------------------------------------------
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'main_super_admin';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'store_manager';

-- ---------------------------------------------------------------------------
-- 2. PLATFORM AREAS / TERRITORIES (`platform_areas`)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_areas (
  id             UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  area_code      TEXT        NOT NULL UNIQUE,
  name           TEXT        NOT NULL,
  district       TEXT        NOT NULL,
  state          TEXT        NOT NULL DEFAULT 'West Bengal',
  pincode_prefix TEXT,
  is_active      BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_platform_areas_active
  ON platform_areas(state, district) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- 3. PLATFORM ADMINS (`platform_admins`: Main Super Admin & Area Super Admins)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_admins (
  id            UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID        UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  account_code  TEXT        NOT NULL UNIQUE,
  full_name     TEXT        NOT NULL,
  email         TEXT        NOT NULL UNIQUE,
  phone         TEXT,
  platform_role TEXT        NOT NULL CHECK (platform_role IN ('main_super_admin', 'super_admin')),
  status        TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  notes         TEXT,
  last_login_at TIMESTAMPTZ,
  created_by    UUID        REFERENCES auth.users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_platform_admins_role
  ON platform_admins(platform_role, status) WHERE deleted_at IS NULL;

-- Multi-Area Assignment Join Table (One Super Admin can manage 1 or MANY Areas)
CREATE TABLE IF NOT EXISTS super_admin_areas (
  super_admin_id UUID        NOT NULL REFERENCES platform_admins(id) ON DELETE CASCADE,
  area_id        UUID        NOT NULL REFERENCES platform_areas(id) ON DELETE CASCADE,
  assigned_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (super_admin_id, area_id)
);

CREATE INDEX IF NOT EXISTS idx_super_admin_areas_area
  ON super_admin_areas(area_id);

-- ---------------------------------------------------------------------------
-- 4. EXTEND `organizations` (RETAILERS) & `organization_members` / `staff_invitations`
-- ---------------------------------------------------------------------------
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS account_code                TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS owner_name                  TEXT,
  ADD COLUMN IF NOT EXISTS area_id                     UUID REFERENCES platform_areas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS onboarded_by_super_admin_id UUID REFERENCES platform_admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS account_status              TEXT NOT NULL DEFAULT 'active'
                           CHECK (account_status IN ('active', 'suspended', 'onboarding')),
  ADD COLUMN IF NOT EXISTS subscription_plan           TEXT NOT NULL DEFAULT 'growth'
                           CHECK (subscription_plan IN ('trial', 'starter', 'growth', 'enterprise')),
  ADD COLUMN IF NOT EXISTS subscription_status         TEXT NOT NULL DEFAULT 'active'
                           CHECK (subscription_status IN ('active', 'trial', 'past_due', 'expired', 'cancelled')),
  ADD COLUMN IF NOT EXISTS subscription_expires_at     TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '365 days'),
  ADD COLUMN IF NOT EXISTS monthly_fee_inr             NUMERIC(12, 2) NOT NULL DEFAULT 999;

CREATE INDEX IF NOT EXISTS idx_organizations_area_id
  ON organizations(area_id);
CREATE INDEX IF NOT EXISTS idx_organizations_onboarded_by
  ON organizations(onboarded_by_super_admin_id);

-- Backfill unique `account_code` on existing organizations if missing
UPDATE organizations
SET account_code = 'RJT-RTL-' || UPPER(SUBSTRING(REPLACE(id::TEXT, '-', '') FROM 1 FOR 6))
WHERE account_code IS NULL;

-- ---------------------------------------------------------------------------
-- 5. MULTI-STORE / MULTI-BRANCH PER RETAILER (`retailer_branches`)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS retailer_branches (
  id             UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id         UUID        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_code    TEXT        NOT NULL,
  name           TEXT        NOT NULL,
  address        TEXT,
  phone          TEXT,
  gstin_suffix   TEXT,
  manager_name   TEXT,
  is_main_branch BOOLEAN     NOT NULL DEFAULT FALSE,
  is_active      BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at     TIMESTAMPTZ,
  UNIQUE (org_id, branch_code)
);

CREATE INDEX IF NOT EXISTS idx_retailer_branches_org
  ON retailer_branches(org_id) WHERE deleted_at IS NULL;

ALTER TABLE organization_members
  ADD COLUMN IF NOT EXISTS account_code  TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS branch_id     UUID REFERENCES retailer_branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at    TIMESTAMPTZ;

ALTER TABLE staff_invitations
  ADD COLUMN IF NOT EXISTS account_code  TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS branch_id     UUID REFERENCES retailer_branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deleted_at    TIMESTAMPTZ;

-- ---------------------------------------------------------------------------
-- 6. SUBSCRIPTION PAYMENTS & GLOBAL PLATFORM SETTINGS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS subscription_payments (
  id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id       UUID        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  receipt_no   TEXT        NOT NULL UNIQUE,
  plan_name    TEXT        NOT NULL,
  billing_cycle TEXT       NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'quarterly', 'yearly')),
  amount       NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  payment_mode TEXT        NOT NULL DEFAULT 'UPI',
  status       TEXT        NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending', 'failed', 'refunded')),
  paid_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes        TEXT,
  recorded_by  UUID        REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_payments_org
  ON subscription_payments(org_id, paid_at DESC);

CREATE TABLE IF NOT EXISTS platform_settings (
  id                   INT         PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  platform_name        TEXT        NOT NULL DEFAULT 'RJ Tech',
  platform_tagline     TEXT        NOT NULL DEFAULT 'Multi-Tenant SaaS Billing & Inventory Platform',
  support_email        TEXT        NOT NULL DEFAULT 'support@rjtech.in',
  support_phone        TEXT        NOT NULL DEFAULT '+91 98300 00000',
  default_trial_days   INT         NOT NULL DEFAULT 14 CHECK (default_trial_days BETWEEN 1 AND 90),
  starter_plan_inr     NUMERIC(10, 2) NOT NULL DEFAULT 499,
  growth_plan_inr      NUMERIC(10, 2) NOT NULL DEFAULT 999,
  enterprise_plan_inr  NUMERIC(10, 2) NOT NULL DEFAULT 2499,
  allow_self_signup    BOOLEAN     NOT NULL DEFAULT TRUE,
  maintenance_mode     BOOLEAN     NOT NULL DEFAULT FALSE,
  announcement_banner  TEXT,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 7. LOGIN ACTIVITY & WORK HISTORY LOGS (`user_activity_logs`)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_activity_logs (
  id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id       UUID        REFERENCES organizations(id) ON DELETE CASCADE,
  area_id      UUID        REFERENCES platform_areas(id) ON DELETE SET NULL,
  actor_user_id UUID       REFERENCES auth.users(id) ON DELETE SET NULL,
  account_code TEXT,
  actor_name   TEXT        NOT NULL,
  actor_role   TEXT        NOT NULL,
  event_type   TEXT        NOT NULL,
  module       TEXT        NOT NULL DEFAULT 'system',
  summary      TEXT        NOT NULL,
  metadata     JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_activity_logs_created
  ON user_activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_activity_logs_org
  ON user_activity_logs(org_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 8. HIERARCHICAL SECURITY HELPER FUNCTIONS (DB-ENFORCED TENANT & AREA ISOLATION)
-- ---------------------------------------------------------------------------

-- Check if current authenticated user is an active Main Super Admin (Platform Owner)
CREATE OR REPLACE FUNCTION is_main_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM platform_admins pa
    WHERE pa.user_id = auth.uid()
      AND pa.platform_role = 'main_super_admin'
      AND pa.status = 'active'
      AND pa.deleted_at IS NULL
  );
$$;

-- Get current authenticated user's active `platform_admins.id` if they are an Area Super Admin
CREATE OR REPLACE FUNCTION get_current_area_super_admin_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pa.id
  FROM platform_admins pa
  WHERE pa.user_id = auth.uid()
    AND pa.platform_role = 'super_admin'
    AND pa.status = 'active'
    AND pa.deleted_at IS NULL
  LIMIT 1;
$$;

-- Get Area IDs assigned to the current Area Super Admin
CREATE OR REPLACE FUNCTION get_my_assigned_area_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT saa.area_id
  FROM super_admin_areas saa
  JOIN platform_admins pa ON pa.id = saa.super_admin_id
  WHERE pa.user_id = auth.uid()
    AND pa.platform_role = 'super_admin'
    AND pa.status = 'active'
    AND pa.deleted_at IS NULL;
$$;

-- Upgrade `get_user_org_ids()` so suspended Retailer accounts or suspended members
-- lose data access IMMEDIATELY at the Postgres RLS layer!
CREATE OR REPLACE FUNCTION get_user_org_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- 1. Active Retailer members whose Retailer organization is NOT suspended
  SELECT om.org_id
  FROM organization_members om
  JOIN organizations o ON o.id = om.org_id
  WHERE om.user_id = auth.uid()
    AND om.is_active = TRUE
    AND om.deleted_at IS NULL
    AND COALESCE(o.account_status, 'active') <> 'suspended'

  UNION

  -- 2. Main Super Admin has platform-wide oversight
  SELECT o.id
  FROM organizations o
  WHERE is_main_super_admin()

  UNION

  -- 3. Area Super Admin ONLY sees Retailers in their assigned Areas or onboarded by them
  SELECT o.id
  FROM organizations o
  WHERE get_current_area_super_admin_id() IS NOT NULL
    AND (
      o.onboarded_by_super_admin_id = get_current_area_super_admin_id()
      OR o.area_id IN (SELECT get_my_assigned_area_ids())
    );
$$;

-- ---------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY POLICIES FOR PLATFORM & BRANCH TABLES
-- ---------------------------------------------------------------------------
ALTER TABLE platform_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE super_admin_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE retailer_branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_activity_logs ENABLE ROW LEVEL SECURITY;

-- platform_areas: Main Super Admin sees/manages all; Area Super Admin sees ONLY assigned areas
DROP POLICY IF EXISTS "platform_areas_msa_all" ON platform_areas;
CREATE POLICY "platform_areas_msa_all" ON platform_areas
  FOR ALL TO authenticated
  USING (is_main_super_admin())
  WITH CHECK (is_main_super_admin());

DROP POLICY IF EXISTS "platform_areas_asa_assigned_select" ON platform_areas;
CREATE POLICY "platform_areas_asa_assigned_select" ON platform_areas
  FOR SELECT TO authenticated
  USING (id IN (SELECT get_my_assigned_area_ids()));

-- platform_admins: Main Super Admin manages all; Area Super Admin sees ONLY their own row!
DROP POLICY IF EXISTS "platform_admins_msa_all" ON platform_admins;
CREATE POLICY "platform_admins_msa_all" ON platform_admins
  FOR ALL TO authenticated
  USING (is_main_super_admin())
  WITH CHECK (is_main_super_admin());

DROP POLICY IF EXISTS "platform_admins_self_select" ON platform_admins;
CREATE POLICY "platform_admins_self_select" ON platform_admins
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- super_admin_areas: Main Super Admin manages all; Area Super Admin sees ONLY their own mappings
DROP POLICY IF EXISTS "super_admin_areas_msa_all" ON super_admin_areas;
CREATE POLICY "super_admin_areas_msa_all" ON super_admin_areas
  FOR ALL TO authenticated
  USING (is_main_super_admin())
  WITH CHECK (is_main_super_admin());

DROP POLICY IF EXISTS "super_admin_areas_self_select" ON super_admin_areas;
CREATE POLICY "super_admin_areas_self_select" ON super_admin_areas
  FOR SELECT TO authenticated
  USING (super_admin_id = get_current_area_super_admin_id());

-- retailer_branches: Strictly isolated per Retailer (`org_id IN (SELECT get_user_org_ids())`)
DROP POLICY IF EXISTS "retailer_branches_org_isolation" ON retailer_branches;
CREATE POLICY "retailer_branches_org_isolation" ON retailer_branches
  FOR ALL TO authenticated
  USING (org_id IN (SELECT get_user_org_ids()))
  WITH CHECK (org_id IN (SELECT get_user_org_ids()));

-- subscription_payments: Main Super Admin manages all; Retailer/Area Super Admin can view own org's
DROP POLICY IF EXISTS "subscription_payments_msa_all" ON subscription_payments;
CREATE POLICY "subscription_payments_msa_all" ON subscription_payments
  FOR ALL TO authenticated
  USING (is_main_super_admin())
  WITH CHECK (is_main_super_admin());

DROP POLICY IF EXISTS "subscription_payments_org_select" ON subscription_payments;
CREATE POLICY "subscription_payments_org_select" ON subscription_payments
  FOR SELECT TO authenticated
  USING (org_id IN (SELECT get_user_org_ids()));

-- platform_settings: Readable by authenticated users, editable ONLY by Main Super Admin
DROP POLICY IF EXISTS "platform_settings_read" ON platform_settings;
CREATE POLICY "platform_settings_read" ON platform_settings
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "platform_settings_msa_write" ON platform_settings;
CREATE POLICY "platform_settings_msa_write" ON platform_settings
  FOR UPDATE TO authenticated
  USING (is_main_super_admin())
  WITH CHECK (is_main_super_admin());

-- user_activity_logs: Main Super Admin sees all; Area Super Admin & Retailer Admin see own orgs
DROP POLICY IF EXISTS "user_activity_logs_select" ON user_activity_logs;
CREATE POLICY "user_activity_logs_select" ON user_activity_logs
  FOR SELECT TO authenticated
  USING (
    is_main_super_admin()
    OR (org_id IS NOT NULL AND org_id IN (SELECT get_user_org_ids()))
    OR (area_id IS NOT NULL AND area_id IN (SELECT get_my_assigned_area_ids()))
  );

DROP POLICY IF EXISTS "user_activity_logs_insert" ON user_activity_logs;
CREATE POLICY "user_activity_logs_insert" ON user_activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    is_main_super_admin()
    OR org_id IS NULL
    OR org_id IN (SELECT get_user_org_ids())
  );

-- ---------------------------------------------------------------------------
-- 10. ATOMIC RPC: `onboard_retailer_account` (Used by Area Super Admin & Main Super Admin)
--     Atomically creates Retailer Organization + Main Store Branch + Shop Owner Invite + Audit Log
-- ---------------------------------------------------------------------------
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
  v_slug         TEXT;
BEGIN
  IF NOT v_is_msa AND v_asa_id IS NULL THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Main Super Admin or an active Area Super Admin can onboard Retailers.';
  END IF;

  -- Area Isolation Guard: Area Super Admin can ONLY onboard into their own assigned Area!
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

  v_acct_code := 'RJT-RTL-' || UPPER(SUBSTRING(encode(gen_random_bytes(3), 'hex') FROM 1 FOR 6));
  v_slug := LOWER(REGEXP_REPLACE(v_shop_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || LOWER(SUBSTRING(v_acct_code FROM 9 FOR 4));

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

  -- Create default Main Store Branch for the Retailer
  INSERT INTO retailer_branches (
    org_id, branch_code, name, address, phone, manager_name, is_main_branch, is_active
  ) VALUES (
    v_org_id, 'BR-MAIN', v_shop_name || ' — Main Store', v_address, v_owner_phone, v_owner_name, TRUE, TRUE
  )
  RETURNING id INTO v_branch_id;

  -- Issue Shop Owner (`admin`) login invitation
  INSERT INTO staff_invitations (
    org_id, account_code, branch_id, full_name, email, phone, role, can_view_super_admin
  ) VALUES (
    v_org_id,
    'RJT-OWN-' || UPPER(SUBSTRING(encode(gen_random_bytes(3), 'hex') FROM 1 FOR 6)),
    v_branch_id,
    v_owner_name,
    v_owner_email,
    v_owner_phone,
    'admin',
    FALSE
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

GRANT SELECT, INSERT, UPDATE ON platform_areas TO authenticated;
GRANT SELECT, INSERT, UPDATE ON platform_admins TO authenticated;
GRANT SELECT, INSERT, DELETE ON super_admin_areas TO authenticated;
GRANT SELECT, INSERT, UPDATE ON retailer_branches TO authenticated;
GRANT SELECT, INSERT ON subscription_payments TO authenticated;
GRANT SELECT, UPDATE ON platform_settings TO authenticated;
GRANT SELECT, INSERT ON user_activity_logs TO authenticated;
GRANT EXECUTE ON FUNCTION is_main_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION get_current_area_super_admin_id() TO authenticated;
GRANT EXECUTE ON FUNCTION get_my_assigned_area_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION onboard_retailer_account(JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 11. UPGRADE `get_staff_invitation_by_token` TO DETECT EXISTING REGISTERED USERS
--     Allows `/invite/[token]` to automatically show "Log In with Password" for
--     existing RJ Tech users vs. "Create New Password" for unregistered users.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_staff_invitation_by_token(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv           RECORD;
  v_is_registered BOOLEAN := FALSE;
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
    AND si.deleted_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', FALSE);
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE LOWER(TRIM(u.email)) = LOWER(TRIM(v_inv.email))
  )
  INTO v_is_registered;

  RETURN jsonb_build_object(
    'found', TRUE,
    'id', v_inv.id,
    'orgId', v_inv.org_id,
    'orgName', v_inv.org_name,
    'orgGstin', v_inv.org_gstin,
    'fullName', v_inv.full_name,
    'email', v_inv.email,
    'role', v_inv.role,
    'isRegisteredUser', v_is_registered,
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
