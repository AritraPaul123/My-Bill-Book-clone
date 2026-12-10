-- =============================================================================
-- Migration: 024_super_admin_invitations.sql
-- Description:
--   Enables invite-link onboarding for Area Super Admins (`platform_admins`):
--     1. Adds `invite_token` to `platform_admins`
--     2. Upgrades `get_staff_invitation_by_token(p_token)` to also resolve
--        `platform_admins` invites and detect `isRegisteredUser`
--     3. Upgrades `accept_staff_invitation(p_token)` to link `auth.uid()` to
--        `platform_admins.user_id` and activate their Area Super Admin access
-- Idempotent: Safe to run multiple times
-- =============================================================================

ALTER TABLE platform_admins
  ADD COLUMN IF NOT EXISTS invite_token TEXT;

UPDATE platform_admins
SET invite_token = encode(gen_random_bytes(24), 'hex')
WHERE invite_token IS NULL;

ALTER TABLE platform_admins
  ALTER COLUMN invite_token SET DEFAULT encode(gen_random_bytes(24), 'hex'),
  ALTER COLUMN invite_token SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_admins_invite_token
  ON platform_admins(invite_token);

CREATE OR REPLACE FUNCTION get_staff_invitation_by_token(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv           RECORD;
  v_pa            RECORD;
  v_is_registered BOOLEAN := FALSE;
BEGIN
  -- 1. Check Retailer Staff / Owner invitations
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

  IF FOUND THEN
    SELECT EXISTS (
      SELECT 1 FROM auth.users u
      WHERE LOWER(TRIM(u.email)) = LOWER(TRIM(v_inv.email))
    ) INTO v_is_registered;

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
  END IF;

  -- 2. Check Area Super Admin invitations (`platform_admins`)
  SELECT
    pa.id,
    pa.full_name,
    pa.email,
    pa.platform_role,
    pa.status,
    pa.user_id,
    pa.created_at
  INTO v_pa
  FROM platform_admins pa
  WHERE pa.invite_token = p_token
    AND pa.deleted_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    SELECT EXISTS (
      SELECT 1 FROM auth.users u
      WHERE LOWER(TRIM(u.email)) = LOWER(TRIM(v_pa.email))
    ) INTO v_is_registered;

    RETURN jsonb_build_object(
      'found', TRUE,
      'id', v_pa.id,
      'orgId', '',
      'orgName', 'RJ Tech Platform (Area Territory)',
      'orgGstin', NULL,
      'fullName', v_pa.full_name,
      'email', v_pa.email,
      'role', v_pa.platform_role,
      'isRegisteredUser', v_is_registered,
      'status', CASE
        WHEN v_pa.status = 'suspended' THEN 'revoked'
        WHEN v_pa.user_id IS NOT NULL THEN 'accepted'
        ELSE 'pending'
      END,
      'createdAt', v_pa.created_at
    );
  END IF;

  RETURN jsonb_build_object('found', FALSE);
END;
$$;

GRANT EXECUTE ON FUNCTION get_staff_invitation_by_token(TEXT) TO anon, authenticated;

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
  v_pa         RECORD;
  v_org_name   TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Please sign in or create an account to accept this invitation';
  END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_user_id;

  -- 1. Check `platform_admins` invite first
  SELECT * INTO v_pa
  FROM platform_admins
  WHERE invite_token = p_token
    AND deleted_at IS NULL
  FOR UPDATE;

  IF FOUND THEN
    IF v_pa.status = 'suspended' THEN
      RAISE EXCEPTION 'This Area Super Admin account has been suspended';
    END IF;

    IF LOWER(TRIM(COALESCE(v_user_email, ''))) <> LOWER(TRIM(v_pa.email)) THEN
      RAISE EXCEPTION 'This invitation was sent to %, but you are signed in as %', v_pa.email, v_user_email;
    END IF;

    UPDATE platform_admins
    SET user_id = v_user_id,
        last_login_at = NOW(),
        updated_at = NOW()
    WHERE id = v_pa.id;

    RETURN jsonb_build_object(
      'orgId', '',
      'orgName', 'RJ Tech Platform',
      'role', v_pa.platform_role,
      'alreadyAccepted', v_pa.user_id IS NOT NULL
    );
  END IF;

  -- 2. Otherwise handle Retailer `staff_invitations`
  SELECT * INTO v_inv
  FROM staff_invitations
  WHERE invite_token = p_token
    AND deleted_at IS NULL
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
      'orgId', v_inv.org_id,
      'orgName', COALESCE(v_org_name, 'Organization'),
      'role', v_inv.role,
      'alreadyAccepted', TRUE
    );
  END IF;

  IF v_inv.expires_at < NOW() THEN
    RAISE EXCEPTION 'This invitation has expired';
  END IF;

  IF LOWER(TRIM(COALESCE(v_user_email, ''))) <> LOWER(TRIM(v_inv.email)) THEN
    RAISE EXCEPTION 'This invitation was sent to %, but you are signed in as %', v_inv.email, v_user_email;
  END IF;

  INSERT INTO organization_members (
    org_id, user_id, role, is_active, full_name, email, phone,
    staff_category_id, custom_permissions, can_view_super_admin
  ) VALUES (
    v_inv.org_id, v_user_id, v_inv.role, TRUE,
    v_inv.full_name, v_inv.email, v_inv.phone,
    v_inv.staff_category_id, COALESCE(v_inv.custom_permissions, '{}'::jsonb),
    COALESCE(v_inv.can_view_super_admin, FALSE)
  )
  ON CONFLICT (org_id, user_id) DO UPDATE SET
    role = EXCLUDED.role,
    is_active = TRUE,
    full_name = COALESCE(EXCLUDED.full_name, organization_members.full_name),
    email = COALESCE(EXCLUDED.email, organization_members.email),
    phone = COALESCE(EXCLUDED.phone, organization_members.phone),
    staff_category_id = COALESCE(EXCLUDED.staff_category_id, organization_members.staff_category_id),
    custom_permissions = COALESCE(EXCLUDED.custom_permissions, organization_members.custom_permissions),
    can_view_super_admin = EXCLUDED.can_view_super_admin;

  UPDATE staff_invitations
  SET status = 'accepted',
      accepted_at = NOW(),
      accepted_by = v_user_id,
      updated_at = NOW()
  WHERE id = v_inv.id;

  SELECT name INTO v_org_name FROM organizations WHERE id = v_inv.org_id;

  RETURN jsonb_build_object(
    'orgId', v_inv.org_id,
    'orgName', COALESCE(v_org_name, 'Organization'),
    'role', v_inv.role,
    'alreadyAccepted', FALSE
  );
END;
$$;

GRANT EXECUTE ON FUNCTION accept_staff_invitation(TEXT) TO authenticated;
