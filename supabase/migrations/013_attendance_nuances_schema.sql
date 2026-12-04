-- =============================================================================
-- Migration: 013_attendance_nuances_schema.sql
-- Description: Real-World Attendance & Payroll Nuances — GPS Accuracy & Anti-Spoof
--              Flags, Fallback Regularization Approval Workflow, Shift Policies
--              (Grace Period, Overtime, Overnight, Weekly Offs), and Paid Holidays.
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. TABLE: shift_policies (Configurable Shifts, Grace, Overtime & GPS Limits)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS shift_policies (
  id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id                  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name                    TEXT NOT NULL,
  start_time              TIME NOT NULL DEFAULT TIME '09:30:00',
  end_time                TIME NOT NULL DEFAULT TIME '18:30:00',
  grace_minutes           INT NOT NULL DEFAULT 15 CHECK (grace_minutes BETWEEN 0 AND 120),
  half_day_hours          NUMERIC(4, 2) NOT NULL DEFAULT 4.5,
  full_day_hours          NUMERIC(4, 2) NOT NULL DEFAULT 8.0,
  overtime_multiplier     NUMERIC(4, 2) NOT NULL DEFAULT 1.5,
  weekly_off_days         INT[] NOT NULL DEFAULT ARRAY[0], -- 0 = Sunday, 6 = Saturday
  max_gps_accuracy_meters INT NOT NULL DEFAULT 150,
  is_default              BOOLEAN NOT NULL DEFAULT FALSE,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_shift_policies_updated_at ON shift_policies;
CREATE TRIGGER set_shift_policies_updated_at
  BEFORE UPDATE ON shift_policies
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. TABLE: org_holidays (Paid Public & Festival Holidays)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS org_holidays (
  id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id                  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  holiday_date            DATE NOT NULL,
  name                    TEXT NOT NULL,
  is_paid                 BOOLEAN NOT NULL DEFAULT TRUE,
  holiday_work_multiplier NUMERIC(4, 2) NOT NULL DEFAULT 2.0,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, holiday_date)
);

-- ---------------------------------------------------------------------------
-- 3. EXTEND staff_attendance WITH ACCURACY, SPOOF FLAGS & OVERTIME
-- ---------------------------------------------------------------------------

ALTER TABLE staff_attendance
  ADD COLUMN IF NOT EXISTS shift_id            UUID REFERENCES shift_policies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS check_in_accuracy_m NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS spoof_risk_score    INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS spoof_flags         JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS verification_method TEXT NOT NULL DEFAULT 'gps_verified'
    CHECK (verification_method IN ('gps_verified', 'manager_approved', 'manual_override')),
  ADD COLUMN IF NOT EXISTS overtime_hours      NUMERIC(6, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_holiday_work     BOOLEAN NOT NULL DEFAULT FALSE;

-- ---------------------------------------------------------------------------
-- 4. TABLE: attendance_regularizations (GPS Denied / Indoor Drift / Spoof Approval Flow)
-- ---------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE regularization_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS attendance_regularizations (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id           UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  member_id        UUID NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
  attendance_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  action           TEXT NOT NULL CHECK (action IN ('check_in', 'check_out', 'full_day')),
  requested_time   TIME NOT NULL,
  fallback_reason  TEXT NOT NULL
    CHECK (fallback_reason IN ('gps_denied', 'indoor_inaccuracy', 'spoof_flagged', 'field_visit', 'missed_punch')),
  explanation      TEXT NOT NULL,
  captured_lat     DOUBLE PRECISION,
  captured_lng     DOUBLE PRECISION,
  accuracy_m       NUMERIC(10, 2),
  distance_m       NUMERIC(10, 2),
  spoof_risk_score INT NOT NULL DEFAULT 0,
  spoof_flags      JSONB NOT NULL DEFAULT '[]',
  status           regularization_status NOT NULL DEFAULT 'pending',
  reviewed_by      UUID REFERENCES auth.users(id),
  reviewed_at      TIMESTAMPTZ,
  review_note      TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_attendance_regularizations_updated_at ON attendance_regularizations;
CREATE TRIGGER set_attendance_regularizations_updated_at
  BEFORE UPDATE ON attendance_regularizations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_attendance_reg_org_status
  ON attendance_regularizations(org_id, status, created_at DESC);

-- ---------------------------------------------------------------------------
-- 5. RLS POLICIES
-- ---------------------------------------------------------------------------

ALTER TABLE shift_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE org_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_regularizations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "shift_policies_org_isolation" ON shift_policies;
DROP POLICY IF EXISTS "org_holidays_org_isolation" ON org_holidays;
DROP POLICY IF EXISTS "attendance_regularizations_org_isolation" ON attendance_regularizations;

CREATE POLICY "shift_policies_org_isolation" ON shift_policies
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "org_holidays_org_isolation" ON org_holidays
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "attendance_regularizations_org_isolation" ON attendance_regularizations
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

-- ---------------------------------------------------------------------------
-- 6. ATOMIC RPC: review_attendance_regularization
--    Admin-only approval/rejection that writes verified attendance atomically.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION review_attendance_regularization(
  p_request_id  UUID,
  p_decision    TEXT, -- 'approved' | 'rejected'
  p_review_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_req      attendance_regularizations%ROWTYPE;
  v_ts       TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_req FROM attendance_regularizations WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Regularization request not found';
  END IF;

  IF get_user_role_in_org(v_req.org_id) NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Only Admins can approve or reject attendance fallback requests';
  END IF;

  IF v_req.status != 'pending' THEN
    RAISE EXCEPTION 'Request is already %', v_req.status;
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected';
  END IF;

  UPDATE attendance_regularizations
    SET status      = p_decision::regularization_status,
        reviewed_by = auth.uid(),
        reviewed_at = NOW(),
        review_note = NULLIF(p_review_note, ''),
        updated_at  = NOW()
    WHERE id = p_request_id;

  IF p_decision = 'approved' THEN
    v_ts := (v_req.attendance_date::TEXT || ' ' || v_req.requested_time::TEXT)::TIMESTAMP AT TIME ZONE 'Asia/Kolkata';

    INSERT INTO staff_attendance (
      org_id, member_id, attendance_date,
      check_in_at, check_in_lat, check_in_lng, check_in_distance_m, check_in_accuracy_m,
      worked_hours, status, verification_method, spoof_risk_score, spoof_flags, notes
    ) VALUES (
      v_req.org_id, v_req.member_id, v_req.attendance_date,
      v_ts, v_req.captured_lat, v_req.captured_lng, v_req.distance_m, v_req.accuracy_m,
      CASE WHEN v_req.action = 'full_day' THEN 8.5 ELSE 0 END,
      'present'::attendance_status,
      'manager_approved',
      v_req.spoof_risk_score,
      v_req.spoof_flags,
      'Manager Approved (' || v_req.fallback_reason || '): ' || v_req.explanation
    )
    ON CONFLICT (org_id, member_id, attendance_date)
    DO UPDATE SET
      check_out_at        = CASE WHEN v_req.action = 'check_out' THEN v_ts ELSE staff_attendance.check_out_at END,
      worked_hours        = CASE WHEN v_req.action = 'full_day' THEN 8.5
                                 WHEN v_req.action = 'check_out' AND staff_attendance.check_in_at IS NOT NULL
                                   THEN GREATEST(0, ROUND((EXTRACT(EPOCH FROM (v_ts - staff_attendance.check_in_at)) / 3600.0)::NUMERIC, 2))
                                 ELSE staff_attendance.worked_hours END,
      verification_method = 'manager_approved',
      notes               = 'Manager Approved (' || v_req.fallback_reason || ')',
      updated_at          = NOW();
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'request_id', p_request_id,
    'decision', p_decision
  );
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON shift_policies TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON org_holidays TO authenticated;
GRANT SELECT, INSERT, UPDATE ON attendance_regularizations TO authenticated;
GRANT EXECUTE ON FUNCTION review_attendance_regularization(UUID, TEXT, TEXT) TO authenticated;
