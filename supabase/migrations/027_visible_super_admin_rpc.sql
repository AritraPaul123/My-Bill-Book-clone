-- =============================================================================
-- Migration: 027_visible_super_admin_rpc.sql
-- Description:
--   1. Fixes `guard_super_admin_visibility_flag()` so Main Super Admin and
--      Area Super Admin (in `platform_admins`) can toggle `can_view_super_admin`
--   2. Adds `set_member_super_admin_visibility(UUID, UUID[], BOOLEAN)` atomic RPC
--      that updates both `staff_invitations` AND `organization_members` (including
--      matching by email) so visibility changes persist cleanly.
--   3. Adds `get_org_super_admin_if_visible(UUID)` RPC so Retailer Admin/Staff
--      with `can_view_super_admin = TRUE` see their Super Admin on `/` and `/settings`.
-- =============================================================================

-- 1. Fix trigger to recognize Main Super Admin & Area Super Admin
CREATE OR REPLACE FUNCTION guard_super_admin_visibility_flag()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role user_role;
  v_is_sa       BOOLEAN := FALSE;
BEGIN
  IF NEW.role::TEXT IN ('super_admin', 'main_super_admin') THEN
    NEW.can_view_super_admin := TRUE;
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    IF is_main_super_admin() THEN
      v_is_sa := TRUE;
    ELSIF get_current_area_super_admin_id() IS NOT NULL AND NEW.org_id IN (SELECT get_user_org_ids()) THEN
      v_is_sa := TRUE;
    ELSE
      v_caller_role := get_user_role_in_org(NEW.org_id);
      v_is_sa := (COALESCE(v_caller_role::TEXT, '') = 'super_admin');
    END IF;

    IF TG_OP = 'INSERT' THEN
      IF NEW.can_view_super_admin = TRUE AND NOT v_is_sa THEN
        NEW.can_view_super_admin := FALSE;
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF OLD.can_view_super_admin IS DISTINCT FROM NEW.can_view_super_admin AND NOT v_is_sa THEN
        RAISE EXCEPTION 'ACCESS_DENIED: Only Super Admin can control whether members can see Super Admin.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Atomic RPC for Super Admin to set visibility across both tables
CREATE OR REPLACE FUNCTION set_member_super_admin_visibility(
  p_org_id     UUID,
  p_member_ids UUID[],
  p_can_view   BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_sa BOOLEAN := FALSE;
BEGIN
  IF is_main_super_admin() THEN
    v_is_sa := TRUE;
  ELSIF get_current_area_super_admin_id() IS NOT NULL AND p_org_id IN (SELECT get_user_org_ids()) THEN
    v_is_sa := TRUE;
  ELSIF COALESCE(get_user_role_in_org(p_org_id)::TEXT, '') = 'super_admin' THEN
    v_is_sa := TRUE;
  END IF;

  IF NOT v_is_sa THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Super Admin can control whether subordinate members can see Super Admin.';
  END IF;

  UPDATE staff_invitations
  SET can_view_super_admin = p_can_view,
      updated_at = NOW()
  WHERE org_id = p_org_id
    AND id = ANY(p_member_ids)
    AND role::TEXT NOT IN ('super_admin', 'main_super_admin');

  UPDATE organization_members om
  SET can_view_super_admin = p_can_view
  WHERE om.org_id = p_org_id
    AND om.role::TEXT NOT IN ('super_admin', 'main_super_admin')
    AND (
      om.id = ANY(p_member_ids)
      OR om.user_id IN (
        SELECT si.accepted_by FROM staff_invitations si
        WHERE si.org_id = p_org_id AND si.id = ANY(p_member_ids) AND si.accepted_by IS NOT NULL
      )
      OR (
        om.email IS NOT NULL AND LOWER(TRIM(om.email)) IN (
          SELECT LOWER(TRIM(si.email)) FROM staff_invitations si
          WHERE si.org_id = p_org_id AND si.id = ANY(p_member_ids)
        )
      )
    );

  RETURN jsonb_build_object('success', TRUE, 'can_view_super_admin', p_can_view);
END;
$$;

GRANT EXECUTE ON FUNCTION set_member_super_admin_visibility(UUID, UUID[], BOOLEAN) TO authenticated;

-- 3. RPC to safely fetch visible Super Admin for Dashboard (`/`) and Settings (`/settings`)
CREATE OR REPLACE FUNCTION get_org_super_admin_if_visible(p_org_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id  UUID := auth.uid();
  v_can_see  BOOLEAN := FALSE;
  v_sa_id    UUID;
  v_sa       platform_admins%ROWTYPE;
  v_sa_found BOOLEAN := FALSE;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF is_main_super_admin() OR get_current_area_super_admin_id() IS NOT NULL THEN
    v_can_see := TRUE;
  ELSE
    v_can_see := EXISTS (
      SELECT 1
      FROM organization_members om
      WHERE om.org_id = p_org_id
        AND om.user_id = v_user_id
        AND om.is_active = TRUE
        AND (om.can_view_super_admin = TRUE OR om.role = 'super_admin')
    ) OR EXISTS (
      SELECT 1
      FROM staff_invitations si
      JOIN auth.users u ON u.id = v_user_id
      WHERE si.org_id = p_org_id
        AND LOWER(TRIM(si.email)) = LOWER(TRIM(u.email))
        AND si.can_view_super_admin = TRUE
        AND si.deleted_at IS NULL
    );
  END IF;

  IF NOT COALESCE(v_can_see, FALSE) THEN
    RETURN NULL;
  END IF;

  SELECT o.onboarded_by_super_admin_id INTO v_sa_id
  FROM organizations o
  WHERE o.id = p_org_id;

  IF v_sa_id IS NOT NULL THEN
    SELECT *
    INTO v_sa
    FROM platform_admins
    WHERE id = v_sa_id AND deleted_at IS NULL
    LIMIT 1;
    v_sa_found := FOUND;
  END IF;

  IF NOT v_sa_found THEN
    SELECT *
    INTO v_sa
    FROM platform_admins
    WHERE platform_role = 'main_super_admin' AND deleted_at IS NULL
    ORDER BY created_at ASC
    LIMIT 1;
    v_sa_found := FOUND;
  END IF;

  IF NOT v_sa_found THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_sa.id,
    'fullName', v_sa.full_name,
    'email', v_sa.email,
    'phone', COALESCE(v_sa.phone, ''),
    'status', v_sa.status,
    'createdAt', v_sa.created_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION get_org_super_admin_if_visible(UUID) TO authenticated;
