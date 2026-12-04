-- =============================================================================
-- Migration: 006_payroll_schema.sql
-- Description: Staff Attendance (Server-Verified Haversine Geofence Punch-In/Out)
--              and Automated Payroll Engine (Atomic Disbursement to Expenses &
--              Cash & Bank).
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- ENUMS
-- ---------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE attendance_status AS ENUM (
    'present',
    'late',
    'half_day',
    'leave',
    'unpaid_leave',
    'holiday',
    'absent'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payroll_status AS ENUM ('draft', 'paid');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- HELPER FUNCTION: Exact Haversine Distance in Meters
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION haversine_distance_meters(
  lat1 DOUBLE PRECISION,
  lng1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lng2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_earth_radius CONSTANT DOUBLE PRECISION := 6371000.0; -- meters
  v_dlat DOUBLE PRECISION;
  v_dlng DOUBLE PRECISION;
  v_a    DOUBLE PRECISION;
  v_c    DOUBLE PRECISION;
BEGIN
  v_dlat := RADIANS(lat2 - lat1);
  v_dlng := RADIANS(lng2 - lng1);

  v_a := SIN(v_dlat / 2.0) * SIN(v_dlat / 2.0)
       + COS(RADIANS(lat1)) * COS(RADIANS(lat2))
       * SIN(v_dlng / 2.0) * SIN(v_dlng / 2.0);
  v_c := 2.0 * ATAN2(SQRT(v_a), SQRT(1.0 - v_a));

  RETURN ROUND((v_earth_radius * v_c)::NUMERIC, 2)::DOUBLE PRECISION;
END;
$$;

-- ---------------------------------------------------------------------------
-- TABLE: staff_attendance
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS staff_attendance (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id               UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  member_id            UUID NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
  attendance_date      DATE NOT NULL DEFAULT CURRENT_DATE,

  check_in_at          TIMESTAMPTZ,
  check_in_lat         DOUBLE PRECISION,
  check_in_lng         DOUBLE PRECISION,
  check_in_distance_m  NUMERIC(10, 2),

  check_out_at         TIMESTAMPTZ,
  check_out_lat        DOUBLE PRECISION,
  check_out_lng        DOUBLE PRECISION,
  check_out_distance_m NUMERIC(10, 2),

  worked_hours         NUMERIC(6, 2) NOT NULL DEFAULT 0,
  is_late              BOOLEAN NOT NULL DEFAULT FALSE,
  status               attendance_status NOT NULL DEFAULT 'present',
  notes                TEXT,

  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (org_id, member_id, attendance_date)
);

DROP TRIGGER IF EXISTS set_staff_attendance_updated_at ON staff_attendance;
CREATE TRIGGER set_staff_attendance_updated_at
  BEFORE UPDATE ON staff_attendance
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_staff_attendance_org_date
  ON staff_attendance(org_id, attendance_date DESC);

-- ---------------------------------------------------------------------------
-- TABLE: payroll_runs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS payroll_runs (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  member_id           UUID NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
  payslip_no          TEXT NOT NULL,
  payroll_month       TEXT NOT NULL, -- 'YYYY-MM'
  pay_basis           TEXT NOT NULL CHECK (pay_basis IN ('hourly', 'monthly')),

  total_worked_hours  NUMERIC(8, 2) NOT NULL DEFAULT 0,
  unpaid_leave_days   NUMERIC(5, 2) NOT NULL DEFAULT 0,
  base_salary         NUMERIC(14, 2) NOT NULL DEFAULT 0,
  hourly_rate         NUMERIC(12, 2) NOT NULL DEFAULT 0,
  gross_pay           NUMERIC(14, 2) NOT NULL DEFAULT 0,
  deductions          NUMERIC(14, 2) NOT NULL DEFAULT 0,
  net_pay             NUMERIC(14, 2) NOT NULL DEFAULT 0,

  payment_mode        payment_mode,
  account_id          UUID REFERENCES bank_accounts(id) ON DELETE SET NULL,
  expense_id          UUID REFERENCES expenses(id) ON DELETE SET NULL,
  status              payroll_status NOT NULL DEFAULT 'draft',
  paid_at             TIMESTAMPTZ,

  created_by          UUID REFERENCES auth.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (org_id, member_id, payroll_month)
);

DROP TRIGGER IF EXISTS set_payroll_runs_updated_at ON payroll_runs;
CREATE TRIGGER set_payroll_runs_updated_at
  BEFORE UPDATE ON payroll_runs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_payroll_runs_org_month
  ON payroll_runs(org_id, payroll_month);

-- ---------------------------------------------------------------------------
-- RLS POLICIES
-- ---------------------------------------------------------------------------

ALTER TABLE staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_attendance_org_isolation" ON staff_attendance;
DROP POLICY IF EXISTS "payroll_runs_org_isolation" ON payroll_runs;

CREATE POLICY "staff_attendance_org_isolation" ON staff_attendance
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "payroll_runs_org_isolation" ON payroll_runs
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

-- ---------------------------------------------------------------------------
-- ATOMIC RPC: staff_geo_punch
-- Strictly enforces geofence using Haversine formula against organizations.office_lat/lng
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION staff_geo_punch(
  p_org_id    UUID,
  p_member_id UUID,
  p_action    TEXT, -- 'check_in' | 'check_out'
  p_lat       DOUBLE PRECISION,
  p_lng       DOUBLE PRECISION
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_office_lat   DOUBLE PRECISION;
  v_office_lng   DOUBLE PRECISION;
  v_radius_m     NUMERIC;
  v_distance_m   DOUBLE PRECISION;
  v_now          TIMESTAMPTZ := NOW();
  v_today        DATE := CURRENT_DATE;
  v_is_late      BOOLEAN;
  v_check_in     TIMESTAMPTZ;
  v_hours        NUMERIC(6, 2);
BEGIN
  IF get_user_role_in_org(p_org_id) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT office_lat, office_lng, COALESCE(geofence_radius_meters, 100)
  INTO v_office_lat, v_office_lng, v_radius_m
  FROM organizations
  WHERE id = p_org_id;

  IF v_office_lat IS NULL OR v_office_lng IS NULL THEN
    RAISE EXCEPTION 'Office GPS coordinates are not configured for this organization';
  END IF;

  v_distance_m := haversine_distance_meters(p_lat, p_lng, v_office_lat, v_office_lng);

  IF v_distance_m > v_radius_m THEN
    RAISE EXCEPTION 'Geo-fence violation: You are % meters away from office (max allowed: % meters)',
      ROUND(v_distance_m::NUMERIC, 1), v_radius_m;
  END IF;

  IF p_action = 'check_in' THEN
    -- Mark late if checking in after 09:45 local IST
    v_is_late := (v_now AT TIME ZONE 'Asia/Kolkata')::TIME > TIME '09:45:00';

    INSERT INTO staff_attendance (
      org_id, member_id, attendance_date,
      check_in_at, check_in_lat, check_in_lng, check_in_distance_m,
      is_late, status
    ) VALUES (
      p_org_id, p_member_id, v_today,
      v_now, p_lat, p_lng, v_distance_m,
      v_is_late, CASE WHEN v_is_late THEN 'late'::attendance_status ELSE 'present'::attendance_status END
    )
    ON CONFLICT (org_id, member_id, attendance_date)
    DO UPDATE SET
      check_in_at         = EXCLUDED.check_in_at,
      check_in_lat        = EXCLUDED.check_in_lat,
      check_in_lng        = EXCLUDED.check_in_lng,
      check_in_distance_m = EXCLUDED.check_in_distance_m,
      is_late             = EXCLUDED.is_late,
      status              = EXCLUDED.status,
      updated_at          = NOW();

    RETURN jsonb_build_object(
      'success', TRUE,
      'action', 'check_in',
      'distance_m', v_distance_m,
      'timestamp', v_now,
      'is_late', v_is_late
    );

  ELSIF p_action = 'check_out' THEN
    SELECT check_in_at INTO v_check_in
    FROM staff_attendance
    WHERE org_id = p_org_id AND member_id = p_member_id AND attendance_date = v_today;

    IF v_check_in IS NULL THEN
      RAISE EXCEPTION 'No check-in found for today';
    END IF;

    v_hours := ROUND((EXTRACT(EPOCH FROM (v_now - v_check_in)) / 3600.0)::NUMERIC, 2);

    UPDATE staff_attendance
      SET check_out_at         = v_now,
          check_out_lat        = p_lat,
          check_out_lng        = p_lng,
          check_out_distance_m = v_distance_m,
          worked_hours         = GREATEST(v_hours, 0),
          status               = CASE WHEN v_hours < 4.5 THEN 'half_day'::attendance_status ELSE status END,
          updated_at           = NOW()
      WHERE org_id = p_org_id AND member_id = p_member_id AND attendance_date = v_today;

    RETURN jsonb_build_object(
      'success', TRUE,
      'action', 'check_out',
      'distance_m', v_distance_m,
      'timestamp', v_now,
      'worked_hours', v_hours
    );
  ELSE
    RAISE EXCEPTION 'Invalid punch action: %', p_action;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- ATOMIC RPC: disburse_staff_payroll
-- Records payslip and posts Salary Expense + Cash/Bank debit in one transaction
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION disburse_staff_payroll(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id        UUID := (payload->>'org_id')::UUID;
  v_member_id     UUID := (payload->>'member_id')::UUID;
  v_month         TEXT := payload->>'payroll_month';
  v_staff_name    TEXT := COALESCE(payload->>'staff_name', 'Staff Member');
  v_net_pay       NUMERIC(14, 2) := (payload->>'net_pay')::NUMERIC;
  v_exp_result    JSONB;
  v_expense_id    UUID;
  v_payslip_no    TEXT;
  v_payroll_id    UUID;
BEGIN
  IF get_user_role_in_org(v_org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can disburse payroll';
  END IF;

  v_payslip_no := 'PAY-' || REPLACE(v_month, '-', '') || '-' || UPPER(LEFT(v_member_id::TEXT, 4));

  -- 1. Post Salary Expense & debit Cash/Bank account atomically
  v_exp_result := create_expense_entry(jsonb_build_object(
    'org_id',       v_org_id,
    'category',     'Salaries',
    'description',  'Monthly Salary (' || v_month || ') — ' || v_staff_name,
    'vendor_name',  v_staff_name,
    'base_amount',  v_net_pay,
    'has_gst_itc',  FALSE,
    'gst_rate',     0,
    'payment_mode', COALESCE(payload->>'payment_mode', 'Bank_Transfer'),
    'account_id',   payload->>'account_id',
    'expense_date', CURRENT_DATE,
    'receipt_ref',  v_payslip_no
  ));
  v_expense_id := (v_exp_result->>'expense_id')::UUID;

  -- 2. Upsert Payroll Run record
  INSERT INTO payroll_runs (
    org_id, member_id, payslip_no, payroll_month, pay_basis,
    total_worked_hours, unpaid_leave_days, base_salary, hourly_rate,
    gross_pay, deductions, net_pay, payment_mode, account_id,
    expense_id, status, paid_at, created_by
  ) VALUES (
    v_org_id, v_member_id, v_payslip_no, v_month,
    COALESCE(payload->>'pay_basis', 'monthly'),
    COALESCE((payload->>'total_worked_hours')::NUMERIC, 0),
    COALESCE((payload->>'unpaid_leave_days')::NUMERIC, 0),
    COALESCE((payload->>'base_salary')::NUMERIC, 0),
    COALESCE((payload->>'hourly_rate')::NUMERIC, 0),
    COALESCE((payload->>'gross_pay')::NUMERIC, v_net_pay),
    COALESCE((payload->>'deductions')::NUMERIC, 0),
    v_net_pay,
    COALESCE((payload->>'payment_mode')::payment_mode, 'Bank_Transfer'),
    NULLIF(payload->>'account_id', '')::UUID,
    v_expense_id,
    'paid',
    NOW(),
    auth.uid()
  )
  ON CONFLICT (org_id, member_id, payroll_month)
  DO UPDATE SET
    status       = 'paid',
    net_pay      = EXCLUDED.net_pay,
    expense_id   = EXCLUDED.expense_id,
    payment_mode = EXCLUDED.payment_mode,
    account_id   = EXCLUDED.account_id,
    paid_at      = NOW(),
    updated_at   = NOW()
  RETURNING id INTO v_payroll_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'payroll_id', v_payroll_id,
    'payslip_no', v_payslip_no,
    'expense_no', v_exp_result->>'expense_no'
  );
END;
$$;

GRANT SELECT, INSERT, UPDATE ON staff_attendance TO authenticated;
GRANT SELECT, INSERT, UPDATE ON payroll_runs TO authenticated;
GRANT EXECUTE ON FUNCTION haversine_distance_meters(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) TO authenticated;
GRANT EXECUTE ON FUNCTION staff_geo_punch(UUID, UUID, TEXT, DOUBLE PRECISION, DOUBLE PRECISION) TO authenticated;
GRANT EXECUTE ON FUNCTION disburse_staff_payroll(JSONB) TO authenticated;
