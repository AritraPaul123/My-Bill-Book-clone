-- =============================================================================
-- Migration: 019_observability_logs_schema.sql
-- Description: Persistent Server & Client Error Tracking table (`system_error_logs`)
--              with strict Admin-only read RLS and 30-day retention index.
-- Idempotent: Safe to run multiple times
-- =============================================================================

CREATE TABLE IF NOT EXISTS system_error_logs (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id        UUID REFERENCES organizations(id) ON DELETE CASCADE,
  level         TEXT NOT NULL DEFAULT 'error'
                CHECK (level IN ('info', 'warn', 'error', 'security')),
  source        TEXT NOT NULL DEFAULT 'server'
                CHECK (source IN ('server', 'client', 'api', 'rpc')),
  route         TEXT NOT NULL,
  message       TEXT NOT NULL,
  stack_preview TEXT,
  digest        TEXT,
  fingerprint   TEXT NOT NULL,
  resolved      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_system_error_logs_created
  ON system_error_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_system_error_logs_fingerprint
  ON system_error_logs(fingerprint, created_at DESC);

ALTER TABLE system_error_logs ENABLE ROW LEVEL SECURITY;

-- Anyone can report client crashes via authenticated/anon intake; ONLY Admins can read/resolve logs
DROP POLICY IF EXISTS "system_error_logs_insert_any" ON system_error_logs;
CREATE POLICY "system_error_logs_insert_any" ON system_error_logs
  FOR INSERT TO anon, authenticated
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "system_error_logs_admin_select" ON system_error_logs;
CREATE POLICY "system_error_logs_admin_select" ON system_error_logs
  FOR SELECT TO authenticated
  USING (
    (org_id IS NULL AND EXISTS (
      SELECT 1 FROM organization_members m
      WHERE m.user_id = auth.uid()
        AND m.is_active = TRUE
        AND m.role IN ('super_admin', 'admin')
    ))
    OR (
      org_id IN (SELECT get_user_org_ids())
      AND get_user_role_in_org(org_id) IN ('super_admin', 'admin')
    )
  );

DROP POLICY IF EXISTS "system_error_logs_admin_update" ON system_error_logs;
CREATE POLICY "system_error_logs_admin_update" ON system_error_logs
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM organization_members m
      WHERE m.user_id = auth.uid()
        AND m.is_active = TRUE
        AND m.role IN ('super_admin', 'admin')
    )
  );

GRANT INSERT ON system_error_logs TO anon, authenticated;
GRANT SELECT, UPDATE ON system_error_logs TO authenticated;
