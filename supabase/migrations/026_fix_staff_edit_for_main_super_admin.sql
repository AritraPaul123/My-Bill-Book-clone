-- =============================================================================
-- Migration: 026_fix_staff_edit_for_main_super_admin.sql
-- Description:
--   Allows `main_super_admin` (Platform Owner) and territory `super_admin`
--   (from `platform_admins`) to edit any staff/admin details via
--   `update_staff_member_details(JSONB)` without being blocked by
--   `get_user_role_in_org(p_org_id)`.
-- =============================================================================

CREATE OR REPLACE FUNCTION update_staff_member_details(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id         UUID    := (payload->>'org_id')::UUID;
  v_member_id      UUID    := (payload->>'member_id')::UUID;
  v_full_name      TEXT    := NULLIF(TRIM(COALESCE(payload->>'full_name', '')), '');
  v_email          TEXT    := NULLIF(LOWER(TRIM(COALESCE(payload->>'email', ''))), '');
  v_phone          TEXT    := NULLIF(TRIM(COALESCE(payload->>'phone', '')), '');
  v_role_txt       TEXT    := COALESCE(NULLIF(TRIM(payload->>'role'), ''), 'salesman');
  v_cat_id         UUID    := NULLIF(payload->>'staff_category_id', '')::UUID;
  v_perms          JSONB   := COALESCE(payload->'custom_permissions', '{}'::jsonb);
  v_can_see_sa     BOOLEAN := (payload->>'can_view_super_admin')::BOOLEAN;
  v_base_salary    NUMERIC := GREATEST(0, COALESCE((payload->>'base_salary')::NUMERIC, 0));
  v_hourly_rate    NUMERIC := GREATEST(0, COALESCE((payload->>'hourly_rate')::NUMERIC, 0));
  v_is_active      BOOLEAN := COALESCE((payload->>'is_active')::BOOLEAN, TRUE);
  v_caller_role    TEXT;
  v_is_platform_sa BOOLEAN := FALSE;
  v_inv_row        RECORD;
  v_om_row         RECORD;
BEGIN
  IF is_main_super_admin() THEN
    v_caller_role := 'super_admin';
    v_is_platform_sa := TRUE;
  ELSIF get_current_area_super_admin_id() IS NOT NULL AND v_org_id IN (SELECT get_user_org_ids()) THEN
    v_caller_role := 'super_admin';
    v_is_platform_sa := TRUE;
  ELSE
    v_caller_role := get_user_role_in_org(v_org_id)::TEXT;
  END IF;

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Super Admin or Admin can edit staff details.';
  END IF;

  IF v_full_name IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Staff full name is required.';
  END IF;

  IF v_role_txt IN ('super_admin', 'admin') AND v_caller_role <> 'super_admin' THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Super Admin can edit or assign Admin / Super Admin accounts.';
  END IF;

  IF v_role_txt NOT IN ('super_admin', 'admin') THEN
    v_perms := jsonb_set(v_perms, '{view_purchase_price}', 'false'::jsonb, TRUE);
  END IF;

  SELECT * INTO v_inv_row
  FROM staff_invitations
  WHERE id = v_member_id AND org_id = v_org_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_inv_row.role::TEXT IN ('super_admin', 'admin') AND v_caller_role <> 'super_admin' THEN
      RAISE EXCEPTION 'ACCESS_DENIED: Only Super Admin can edit Admin or Super Admin accounts.';
    END IF;

    UPDATE staff_invitations
    SET full_name = v_full_name,
        email = COALESCE(v_email, email),
        phone = v_phone,
        role = v_role_txt::user_role,
        staff_category_id = v_cat_id,
        custom_permissions = v_perms,
        can_view_super_admin = CASE
          WHEN v_role_txt = 'super_admin' THEN TRUE
          WHEN v_caller_role = 'super_admin' AND v_can_see_sa IS NOT NULL THEN v_can_see_sa
          ELSE can_view_super_admin
        END,
        base_salary = v_base_salary,
        hourly_rate = v_hourly_rate,
        status = CASE
          WHEN NOT v_is_active THEN 'revoked'
          WHEN status = 'revoked' AND accepted_at IS NOT NULL THEN 'accepted'
          WHEN status = 'revoked' THEN 'pending'
          ELSE status
        END,
        updated_at = NOW()
    WHERE id = v_inv_row.id;

    IF v_inv_row.accepted_by IS NOT NULL THEN
      UPDATE organization_members
      SET full_name = v_full_name,
          email = COALESCE(v_email, email),
          phone = v_phone,
          role = v_role_txt::user_role,
          staff_category_id = v_cat_id,
          custom_permissions = v_perms,
          can_view_super_admin = CASE
            WHEN v_role_txt = 'super_admin' THEN TRUE
            WHEN v_caller_role = 'super_admin' AND v_can_see_sa IS NOT NULL THEN v_can_see_sa
            ELSE can_view_super_admin
          END,
          is_active = v_is_active
      WHERE org_id = v_org_id AND user_id = v_inv_row.accepted_by;
    END IF;

    RETURN jsonb_build_object('success', TRUE, 'source', 'staff_invitations', 'id', v_inv_row.id);
  END IF;

  SELECT * INTO v_om_row
  FROM organization_members
  WHERE id = v_member_id AND org_id = v_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Staff member % not found in this organization.', v_member_id;
  END IF;

  IF v_om_row.role::TEXT IN ('super_admin', 'admin') AND v_caller_role <> 'super_admin' THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only Super Admin can edit Admin or Super Admin accounts.';
  END IF;

  UPDATE organization_members
  SET full_name = v_full_name,
      email = COALESCE(v_email, email),
      phone = v_phone,
      role = v_role_txt::user_role,
      staff_category_id = v_cat_id,
      custom_permissions = v_perms,
      can_view_super_admin = CASE
        WHEN v_role_txt = 'super_admin' THEN TRUE
        WHEN v_caller_role = 'super_admin' AND v_can_see_sa IS NOT NULL THEN v_can_see_sa
        ELSE can_view_super_admin
      END,
      is_active = v_is_active
  WHERE id = v_om_row.id;

  RETURN jsonb_build_object('success', TRUE, 'source', 'organization_members', 'id', v_om_row.id);
END;
$$;

GRANT EXECUTE ON FUNCTION update_staff_member_details(JSONB) TO authenticated;
