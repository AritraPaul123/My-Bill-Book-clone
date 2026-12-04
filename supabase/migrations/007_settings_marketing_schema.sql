-- =============================================================================
-- Migration: 007_settings_marketing_schema.sql
-- Description: Granular Role Permissions, Unlimited Staff Invitations with
--              Super Admin Guard, and SMS/WhatsApp Marketing Campaigns.
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- TABLE: role_permissions (Granular checkboxes per role per org)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS role_permissions (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id      UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role        user_role NOT NULL,
  permissions JSONB NOT NULL DEFAULT '{}',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, role)
);

DROP TRIGGER IF EXISTS set_role_permissions_updated_at ON role_permissions;
CREATE TRIGGER set_role_permissions_updated_at
  BEFORE UPDATE ON role_permissions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- TABLE: staff_invitations (Unlimited Staff Invites per org)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS staff_invitations (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id       UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  full_name    TEXT NOT NULL,
  email        TEXT NOT NULL,
  phone        TEXT,
  role         user_role NOT NULL DEFAULT 'salesman',
  base_salary  NUMERIC(14, 2) NOT NULL DEFAULT 0,
  hourly_rate  NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  invited_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_invitations_org_id ON staff_invitations(org_id);

-- ---------------------------------------------------------------------------
-- TABLE: marketing_campaigns (SMS / WhatsApp Bulk Campaigns)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS marketing_campaigns (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  channel         TEXT NOT NULL CHECK (channel IN ('sms', 'whatsapp')),
  audience_filter TEXT NOT NULL,
  template_body   TEXT NOT NULL,
  webhook_url     TEXT,
  recipient_count INT NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('draft', 'sent', 'failed')),
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by      UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_org_id ON marketing_campaigns(org_id, sent_at DESC);

-- ---------------------------------------------------------------------------
-- RLS POLICIES
-- ---------------------------------------------------------------------------

ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "role_permissions_org_isolation" ON role_permissions;
DROP POLICY IF EXISTS "staff_invitations_org_isolation" ON staff_invitations;
DROP POLICY IF EXISTS "marketing_campaigns_org_isolation" ON marketing_campaigns;

CREATE POLICY "role_permissions_org_isolation" ON role_permissions
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "staff_invitations_org_isolation" ON staff_invitations
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "marketing_campaigns_org_isolation" ON marketing_campaigns
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

-- ---------------------------------------------------------------------------
-- ATOMIC RPC: manage_member_role
-- Enforces strict hierarchy: ONLY super_admin can create/promote/demote admin
-- or super_admin accounts.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION manage_member_role(
  p_org_id           UUID,
  p_target_member_id UUID,
  p_new_role         user_role
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_caller_role user_role;
  v_target_role user_role;
BEGIN
  v_caller_role := get_user_role_in_org(p_org_id);
  IF v_caller_role NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Insufficient privileges to change member roles';
  END IF;

  SELECT role INTO v_target_role
  FROM organization_members
  WHERE id = p_target_member_id AND org_id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organization member not found';
  END IF;

  -- Strict Super Admin Guard
  IF (v_target_role IN ('super_admin', 'admin') OR p_new_role IN ('super_admin', 'admin'))
     AND v_caller_role != 'super_admin' THEN
    RAISE EXCEPTION 'Only a Super Admin can create, promote, or demote Admin accounts';
  END IF;

  UPDATE organization_members
    SET role = p_new_role
    WHERE id = p_target_member_id AND org_id = p_org_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'member_id', p_target_member_id,
    'new_role', p_new_role
  );
END;
$$;

GRANT SELECT, INSERT, UPDATE ON role_permissions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON staff_invitations TO authenticated;
GRANT SELECT, INSERT ON marketing_campaigns TO authenticated;
GRANT EXECUTE ON FUNCTION manage_member_role(UUID, UUID, user_role) TO authenticated;
