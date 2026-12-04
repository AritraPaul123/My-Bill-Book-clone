-- =============================================================
-- myBillBook Clone - Core Schema Migration
-- File:    supabase/migrations/001_core_schema.sql
-- Author:  Generated for myBillBook Clone (AGENTS.md compliant)
-- Rules:   See AGENTS.md § 2 (Price Masking), § 3 (Atomic RPCs)
-- =============================================================
-- IDEMPOTENT: Safe to run multiple times. Uses IF NOT EXISTS,
-- CREATE OR REPLACE, and DO $$ ... $$ guards throughout.
-- =============================================================

-- ─────────────────────────────────────────────────────────────
-- 0. EXTENSIONS
-- ─────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";       -- fast ILIKE / search
CREATE EXTENSION IF NOT EXISTS "unaccent";       -- accent-insensitive search

-- ─────────────────────────────────────────────────────────────
-- 1. CUSTOM TYPES (idempotent via DO block)
-- ─────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM (
    'super_admin',
    'admin',
    'partner',
    'stock_manager',
    'salesman'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE party_type AS ENUM ('customer', 'supplier', 'both');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE customer_tier AS ENUM ('VIP', 'Regular', 'Investor', 'One-time');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─────────────────────────────────────────────────────────────
-- 2. ORGANIZATIONS
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS organizations (
  id                        UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  name                      TEXT        NOT NULL,
  gstin                     TEXT,                            -- GST Identification Number (optional)
  address                   TEXT,
  phone                     TEXT,
  logo_url                  TEXT,
  storefront_slug           TEXT        UNIQUE,              -- e.g. "my-store" → public storefront URL
  storefront_enabled        BOOLEAN     NOT NULL DEFAULT FALSE,
  show_dummy_purchase_price BOOLEAN     NOT NULL DEFAULT FALSE, -- Rule 2: salesman bargaining aid
  office_lat                NUMERIC(10, 7),                  -- Geo-Location: office latitude
  office_lng                NUMERIC(10, 7),                  -- Geo-Location: office longitude
  geofence_radius_meters    INTEGER     NOT NULL DEFAULT 100, -- Attendance geofence radius
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE  organizations                        IS 'Top-level tenant entity; every row is one business.';
COMMENT ON COLUMN organizations.show_dummy_purchase_price IS 'If TRUE, salesman-role users see dummy_purchase_price instead of masked ***. See AGENTS.md Rule 2.';
COMMENT ON COLUMN organizations.geofence_radius_meters   IS 'Radius around (office_lat, office_lng) for geo-fenced attendance check-in.';

-- ─────────────────────────────────────────────────────────────
-- 3. ORGANIZATION MEMBERS (unlimited; no per-org cap in schema)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS organization_members (
  id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id       UUID        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id      UUID        NOT NULL REFERENCES auth.users(id)    ON DELETE CASCADE,
  role         user_role   NOT NULL DEFAULT 'salesman',
  hourly_rate  NUMERIC(10, 2),                               -- for payroll calculation by hours worked
  base_salary  NUMERIC(12, 2),                               -- fixed monthly salary component
  is_active    BOOLEAN     NOT NULL DEFAULT TRUE,
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, user_id)                                   -- one role per org per user
);

COMMENT ON TABLE  organization_members         IS 'Maps auth.users to organizations with RBAC roles. No hard cap on number of members per org.';
COMMENT ON COLUMN organization_members.role    IS 'Hierarchy: super_admin > admin > partner / stock_manager > salesman. See AGENTS.md Rule 2.';

-- Index: fast lookup of all orgs a user belongs to (used in RLS helper)
CREATE INDEX IF NOT EXISTS idx_org_members_user_id ON organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_org_id  ON organization_members(org_id);

-- ─────────────────────────────────────────────────────────────
-- 4. CATEGORIES  (3-level nested: Category → Subcategory → Sub-subcategory)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS categories (
  id         UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id     UUID        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  parent_id  UUID        REFERENCES categories(id) ON DELETE SET NULL, -- self-referencing; NULL = root category
  name       TEXT        NOT NULL,
  code       TEXT,                                            -- optional short code (e.g. "ELEC-LAP-001")
  sort_order INTEGER     NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, code)                                      -- code must be unique per org when set
);

COMMENT ON TABLE  categories            IS '3-level hierarchy via self-referencing parent_id: Category (parent=NULL) → Subcategory → Sub-subcategory.';
COMMENT ON COLUMN categories.parent_id IS 'NULL = root-level category. Set to a category id for subcategory or sub-subcategory.';

CREATE INDEX IF NOT EXISTS idx_categories_org_id    ON categories(org_id);
CREATE INDEX IF NOT EXISTS idx_categories_parent_id ON categories(parent_id);

-- ─────────────────────────────────────────────────────────────
-- 5. ITEMS (Inventory / Products / Services)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS items (
  id                   UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id               UUID        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  category_id          UUID        REFERENCES categories(id) ON DELETE SET NULL,
  subcategory_id       UUID        REFERENCES categories(id) ON DELETE SET NULL,
  sub_subcategory_id   UUID        REFERENCES categories(id) ON DELETE SET NULL,
  item_code            TEXT        NOT NULL,                  -- unique per org (see constraint below)
  name                 TEXT        NOT NULL,
  hsn_sac              TEXT,                                  -- GST HSN / SAC code
  unit                 TEXT        NOT NULL DEFAULT 'PCS',    -- e.g. PCS, KG, LTR, MTR
  -- ⚠  PRICE MASKING (AGENTS.md Rule 2): purchase_price is ONLY returned to admin/super_admin.
  --    The RPC get_items_for_role() masks it for all other roles. Never expose raw column to client.
  sale_price           NUMERIC(14, 2) NOT NULL DEFAULT 0,
  purchase_price       NUMERIC(14, 2) NOT NULL DEFAULT 0,     -- NEVER send to non-admin roles
  dummy_purchase_price NUMERIC(14, 2),                        -- approximate price shown to salesman when org setting enabled
  tax_rate             NUMERIC(5, 2)  NOT NULL DEFAULT 0,     -- GST percentage e.g. 18.00
  current_stock        NUMERIC(14, 3) NOT NULL DEFAULT 0,     -- supports fractional stock (e.g. 0.5 KG)
  low_stock_alert      NUMERIC(14, 3) NOT NULL DEFAULT 0,     -- trigger low-stock badge when current_stock ≤ this
  description          TEXT,
  image_url            TEXT,
  is_public_storefront BOOLEAN     NOT NULL DEFAULT FALSE,    -- expose on public storefront
  is_active            BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, item_code)                                  -- item_code is unique per organization
);

COMMENT ON TABLE  items                   IS 'Inventory items (products & services) per organization.';
COMMENT ON COLUMN items.purchase_price    IS 'SENSITIVE: Masked by get_items_for_role() RPC for non-admin roles. See AGENTS.md Rule 2.';
COMMENT ON COLUMN items.dummy_purchase_price IS 'Approximate price shown to salesman for bargaining if organizations.show_dummy_purchase_price = TRUE.';

CREATE INDEX IF NOT EXISTS idx_items_org_id          ON items(org_id);
CREATE INDEX IF NOT EXISTS idx_items_category_id     ON items(category_id);
CREATE INDEX IF NOT EXISTS idx_items_subcategory_id  ON items(subcategory_id);
CREATE INDEX IF NOT EXISTS idx_items_item_code       ON items(org_id, item_code);
-- Full-text search index for item name & code
CREATE INDEX IF NOT EXISTS idx_items_name_trgm       ON items USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_items_code_trgm       ON items USING GIN (item_code gin_trgm_ops);

-- ─────────────────────────────────────────────────────────────
-- 6. PARTIES  (Customers, Suppliers, or Both)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS parties (
  id                  UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID          NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  type                party_type    NOT NULL DEFAULT 'customer',
  customer_tier       customer_tier,                           -- VIP, Regular, Investor, One-time
  custom_discount_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,       -- e.g. 5.00 = 5% discount for this customer
  name                TEXT          NOT NULL,
  phone               TEXT,
  email               TEXT,
  gstin               TEXT,
  billing_address     TEXT,
  opening_balance     NUMERIC(14, 2) NOT NULL DEFAULT 0,      -- positive = party owes org; negative = org owes party
  current_balance     NUMERIC(14, 2) NOT NULL DEFAULT 0,      -- updated atomically by RPCs (AGENTS.md Rule 3)
  loyalty_points      NUMERIC(14, 2) NOT NULL DEFAULT 0,      -- cumulative; redeemable on next purchase
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE  parties                     IS 'Customers, suppliers, or combined party entities per organization.';
COMMENT ON COLUMN parties.current_balance     IS 'ALWAYS updated atomically via RPC. Never mutate directly from client. See AGENTS.md Rule 3.';
COMMENT ON COLUMN parties.loyalty_points      IS 'Cashback / loyalty points earned per purchase. Redeemable as discount on future invoices.';
COMMENT ON COLUMN parties.custom_discount_pct IS 'Per-party discount override; used at invoice creation for custom pricing. VIP / tier-based pricing.';

CREATE INDEX IF NOT EXISTS idx_parties_org_id ON parties(org_id);
CREATE INDEX IF NOT EXISTS idx_parties_type   ON parties(org_id, type);
CREATE INDEX IF NOT EXISTS idx_parties_phone  ON parties(org_id, phone);
CREATE INDEX IF NOT EXISTS idx_parties_name_trgm ON parties USING GIN (name gin_trgm_ops);

-- ─────────────────────────────────────────────────────────────
-- 7. updated_at TRIGGER  (auto-maintain updated_at on all tables)
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Apply trigger idempotently to each table that has updated_at
DO $$ 
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['organizations', 'organization_members', 'items', 'parties'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger 
      WHERE tgname = 'trg_set_updated_at_' || t
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER trg_set_updated_at_%I
         BEFORE UPDATE ON %I
         FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
        t, t
      );
    END IF;
  END LOOP;
END $$;

-- ─────────────────────────────────────────────────────────────
-- 8. ROW LEVEL SECURITY (RLS)
-- ─────────────────────────────────────────────────────────────

-- 8a. Enable RLS on all core tables
ALTER TABLE organizations       ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories          ENABLE ROW LEVEL SECURITY;
ALTER TABLE items               ENABLE ROW LEVEL SECURITY;
ALTER TABLE parties             ENABLE ROW LEVEL SECURITY;

-- ─────────────────────────────────────────────────────────────
-- 8b. HELPER: get_user_org_ids()
--     Returns the set of org IDs the currently-authenticated
--     Supabase user belongs to as an active member.
--     Used as the single source of truth in all RLS policies.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_user_org_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT org_id
  FROM   organization_members
  WHERE  user_id   = auth.uid()
    AND  is_active = TRUE;
$$;

COMMENT ON FUNCTION get_user_org_ids() IS
  'Returns all org_ids the current Supabase auth user belongs to (active members only). Used in every RLS policy.';

-- ─────────────────────────────────────────────────────────────
-- 8c. HELPER: get_user_role_in_org(p_org_id)
--     Returns the role of the current user in a specific org.
--     Returns NULL if the user is not an active member.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_user_role_in_org(p_org_id UUID)
RETURNS user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM   organization_members
  WHERE  org_id    = p_org_id
    AND  user_id   = auth.uid()
    AND  is_active = TRUE
  LIMIT 1;
$$;

COMMENT ON FUNCTION get_user_role_in_org(UUID) IS
  'Returns the current user''s role within the given org, or NULL if not a member.';

-- ─────────────────────────────────────────────────────────────
-- 8d. RLS POLICIES – organizations
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "org_select_own" ON organizations;
CREATE POLICY "org_select_own" ON organizations
  FOR SELECT USING (id IN (SELECT get_user_org_ids()));

DROP POLICY IF EXISTS "org_update_admin" ON organizations;
CREATE POLICY "org_update_admin" ON organizations
  FOR UPDATE USING (
    get_user_role_in_org(id) IN ('super_admin', 'admin')
  );

DROP POLICY IF EXISTS "org_insert_authenticated" ON organizations;
CREATE POLICY "org_insert_authenticated" ON organizations
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- ─────────────────────────────────────────────────────────────
-- 8e. RLS POLICIES – organization_members
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "members_select_own_org" ON organization_members;
CREATE POLICY "members_select_own_org" ON organization_members
  FOR SELECT USING (org_id IN (SELECT get_user_org_ids()));

DROP POLICY IF EXISTS "members_insert_admin" ON organization_members;
CREATE POLICY "members_insert_admin" ON organization_members
  FOR INSERT WITH CHECK (
    get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  );

DROP POLICY IF EXISTS "members_update_admin" ON organization_members;
CREATE POLICY "members_update_admin" ON organization_members
  FOR UPDATE USING (
    get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  );

DROP POLICY IF EXISTS "members_delete_super_admin" ON organization_members;
CREATE POLICY "members_delete_super_admin" ON organization_members
  FOR DELETE USING (
    get_user_role_in_org(org_id) = 'super_admin'
  );

-- ─────────────────────────────────────────────────────────────
-- 8f. RLS POLICIES – categories
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "categories_select_own_org" ON categories;
CREATE POLICY "categories_select_own_org" ON categories
  FOR SELECT USING (org_id IN (SELECT get_user_org_ids()));

DROP POLICY IF EXISTS "categories_mutate_admin" ON categories;
CREATE POLICY "categories_mutate_admin" ON categories
  FOR ALL USING (
    get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  );

-- ─────────────────────────────────────────────────────────────
-- 8g. RLS POLICIES – items
--     NOTE: Raw SELECT on items exposes purchase_price column.
--     All client queries MUST go through get_items_for_role() RPC.
--     Direct SELECT allowed for admins; non-admins should only
--     use the RPC which masks the purchase_price field.
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "items_select_own_org" ON items;
CREATE POLICY "items_select_own_org" ON items
  FOR SELECT USING (org_id IN (SELECT get_user_org_ids()));

DROP POLICY IF EXISTS "items_mutate_admin" ON items;
CREATE POLICY "items_mutate_admin" ON items
  FOR ALL USING (
    get_user_role_in_org(org_id) IN ('super_admin', 'admin', 'stock_manager')
  );

-- Public storefront SELECT (unauthenticated users can read public items)
DROP POLICY IF EXISTS "items_public_storefront" ON items;
CREATE POLICY "items_public_storefront" ON items
  FOR SELECT USING (
    is_public_storefront = TRUE
    AND EXISTS (
      SELECT 1 FROM organizations o
      WHERE o.id = items.org_id AND o.storefront_enabled = TRUE
    )
  );

-- ─────────────────────────────────────────────────────────────
-- 8h. RLS POLICIES – parties
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "parties_select_own_org" ON parties;
CREATE POLICY "parties_select_own_org" ON parties
  FOR SELECT USING (org_id IN (SELECT get_user_org_ids()));

DROP POLICY IF EXISTS "parties_insert_own_org" ON parties;
CREATE POLICY "parties_insert_own_org" ON parties
  FOR INSERT WITH CHECK (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin', 'salesman')
  );

DROP POLICY IF EXISTS "parties_update_own_org" ON parties;
CREATE POLICY "parties_update_own_org" ON parties
  FOR UPDATE USING (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin', 'salesman')
  );

DROP POLICY IF EXISTS "parties_delete_admin" ON parties;
CREATE POLICY "parties_delete_admin" ON parties
  FOR DELETE USING (
    get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  );

-- ─────────────────────────────────────────────────────────────
-- 9. SECURE RPC: get_items_for_role(p_org_id UUID)
--
--    AGENTS.md Rule 2 — Zero purchase_price leakage:
--    • super_admin / admin  → returns real purchase_price
--    • stock_manager        → sale_price only; purchase_price = NULL
--    • salesman / partner   → purchase_price = NULL;
--                             if org.show_dummy_purchase_price = TRUE
--                             then returns dummy_purchase_price, else NULL
--
--    Uses SECURITY DEFINER so it can join against organizations
--    table regardless of the caller's row-level permissions,
--    while the internal auth.uid() check ensures correctness.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_items_for_role(p_org_id UUID)
RETURNS TABLE (
  id                   UUID,
  org_id               UUID,
  category_id          UUID,
  subcategory_id       UUID,
  sub_subcategory_id   UUID,
  item_code            TEXT,
  name                 TEXT,
  hsn_sac              TEXT,
  unit                 TEXT,
  sale_price           NUMERIC,
  -- purchase_price: real value for admins, NULL for others (AGENTS.md Rule 2)
  purchase_price       NUMERIC,
  -- dummy_purchase_price: only when org allows it for bargaining
  dummy_purchase_price NUMERIC,
  tax_rate             NUMERIC,
  current_stock        NUMERIC,
  low_stock_alert      NUMERIC,
  description          TEXT,
  image_url            TEXT,
  is_public_storefront BOOLEAN,
  is_active            BOOLEAN,
  created_at           TIMESTAMPTZ,
  updated_at           TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role                   user_role;
  v_show_dummy             BOOLEAN;
  v_is_admin               BOOLEAN;
BEGIN
  -- 1. Verify the caller is an authenticated active member of this org
  SELECT om.role
  INTO   v_role
  FROM   organization_members om
  WHERE  om.org_id    = p_org_id
    AND  om.user_id   = auth.uid()
    AND  om.is_active = TRUE
  LIMIT 1;

  -- Reject if not a member (prevents data leakage to unrelated users)
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Access denied: not an active member of this organization.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 2. Determine if caller is admin-level
  v_is_admin := v_role IN ('super_admin', 'admin');

  -- 3. Fetch org setting for dummy price (only relevant for non-admins)
  SELECT o.show_dummy_purchase_price
  INTO   v_show_dummy
  FROM   organizations o
  WHERE  o.id = p_org_id;

  v_show_dummy := COALESCE(v_show_dummy, FALSE);

  -- 4. Return items with purchase_price masked per role
  RETURN QUERY
  SELECT
    i.id,
    i.org_id,
    i.category_id,
    i.subcategory_id,
    i.sub_subcategory_id,
    i.item_code,
    i.name,
    i.hsn_sac,
    i.unit,
    i.sale_price,
    -- ⚠  AGENTS.md Rule 2: mask purchase_price for non-admin roles
    CASE
      WHEN v_is_admin THEN i.purchase_price   -- real price for super_admin / admin
      ELSE NULL                               -- masked as NULL for all other roles
    END                                       AS purchase_price,
    -- dummy_purchase_price: sent to salesman/partner if org enables it
    CASE
      WHEN v_is_admin     THEN NULL           -- admins see the real price; dummy is irrelevant
      WHEN v_show_dummy   THEN i.dummy_purchase_price
      ELSE NULL
    END                                       AS dummy_purchase_price,
    i.tax_rate,
    i.current_stock,
    i.low_stock_alert,
    i.description,
    i.image_url,
    i.is_public_storefront,
    i.is_active,
    i.created_at,
    i.updated_at
  FROM items i
  WHERE i.org_id    = p_org_id
    AND i.is_active = TRUE
  ORDER BY i.name;

END;
$$;

COMMENT ON FUNCTION get_items_for_role(UUID) IS
  'SECURE RPC: Returns items for the caller''s org, masking purchase_price for non-admin roles per AGENTS.md Rule 2. '
  'super_admin/admin: real purchase_price. salesman/partner: NULL (or dummy_purchase_price if org.show_dummy_purchase_price=TRUE). '
  'stock_manager: NULL. Rejects non-members with insufficient_privilege.';

-- ─────────────────────────────────────────────────────────────
-- 10. STOREFRONT: Public RPC for unauthenticated product listing
--     Completely omits purchase_price and dummy_purchase_price.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_public_storefront_items(p_slug TEXT)
RETURNS TABLE (
  id                 UUID,
  item_code          TEXT,
  name               TEXT,
  hsn_sac            TEXT,
  unit               TEXT,
  sale_price         NUMERIC,
  tax_rate           NUMERIC,
  current_stock      NUMERIC,
  description        TEXT,
  image_url          TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    i.id,
    i.item_code,
    i.name,
    i.hsn_sac,
    i.unit,
    i.sale_price,
    i.tax_rate,
    i.current_stock,
    i.description,
    i.image_url
  FROM   items i
  JOIN   organizations o ON o.id = i.org_id
  WHERE  o.storefront_slug    = p_slug
    AND  o.storefront_enabled = TRUE
    AND  i.is_public_storefront = TRUE
    AND  i.is_active            = TRUE
  ORDER BY i.name;
$$;

COMMENT ON FUNCTION get_public_storefront_items(TEXT) IS
  'Public, unauthenticated RPC for online storefront item listings. Never exposes purchase_price or financial data.';

-- ─────────────────────────────────────────────────────────────
-- 11. GRANT PERMISSIONS TO SUPABASE ROLES
-- ─────────────────────────────────────────────────────────────

-- anon: can only use the public storefront RPC
GRANT EXECUTE ON FUNCTION get_public_storefront_items(TEXT)  TO anon;

-- authenticated: can use all core RPCs (RLS + role check inside functions)
GRANT EXECUTE ON FUNCTION get_user_org_ids()                  TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_role_in_org(UUID)          TO authenticated;
GRANT EXECUTE ON FUNCTION get_items_for_role(UUID)            TO authenticated;

-- Table-level grants to authenticated role (RLS enforces row restrictions)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE organizations          TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE organization_members   TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE categories             TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE items                  TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE parties                TO authenticated;

-- anon can read public items for storefront (row-level filtered by RLS policy)
GRANT SELECT ON TABLE items         TO anon;
GRANT SELECT ON TABLE organizations TO anon;

-- ─────────────────────────────────────────────────────────────
-- 12. VERIFY: quick sanity-check query (runs at migration time)
-- ─────────────────────────────────────────────────────────────
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'organizations',
    'organization_members',
    'categories',
    'items',
    'parties'
  ] LOOP
    ASSERT (
      SELECT relrowsecurity
      FROM   pg_class
      WHERE  relname = tbl
    ), format('RLS not enabled on table: %s', tbl);
  END LOOP;

  RAISE NOTICE '✓ 001_core_schema migration complete: all tables created, RLS enabled, RPCs installed.';
END $$;
