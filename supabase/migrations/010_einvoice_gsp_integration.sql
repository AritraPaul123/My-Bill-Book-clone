-- =============================================================================
-- Migration: 010_einvoice_gsp_integration.sql
-- Description: Real GSP / NIC IRP E-Invoicing Credentials Config, Signed QR
--              Storage, Webhook Support, and Immutable API Retry Audit Logs.
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. EXTEND invoices WITH SIGNED QR / CANCEL METADATA
-- ---------------------------------------------------------------------------

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS e_invoice_signed_qr     TEXT,
  ADD COLUMN IF NOT EXISTS e_invoice_signed_inv    TEXT,
  ADD COLUMN IF NOT EXISTS e_invoice_cancel_code   TEXT,
  ADD COLUMN IF NOT EXISTS e_invoice_cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS e_invoice_cancelled_at  TIMESTAMPTZ;

-- ---------------------------------------------------------------------------
-- 2. TABLE: einvoice_gsp_configs (Admin-Only GSP / NIC IRP Configuration)
--    Note: Raw API secrets & private keys should live in server env vars
--    (GSP_CLIENT_SECRET, GSP_PASSWORD, GSP_WEBHOOK_SECRET) or Supabase Vault.
-- ---------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE gsp_provider AS ENUM (
    'nic_irp',
    'cleartax',
    'mastergst',
    'iris_gsp',
    'sandbox_simulator'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE gsp_environment AS ENUM ('sandbox', 'production');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS einvoice_gsp_configs (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id            UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  provider          gsp_provider NOT NULL DEFAULT 'sandbox_simulator',
  environment       gsp_environment NOT NULL DEFAULT 'sandbox',
  base_url          TEXT NOT NULL DEFAULT 'https://einv-apisandbox.nic.in',
  gstin             TEXT NOT NULL,
  api_username      TEXT,
  client_id         TEXT,
  public_key_pem    TEXT,
  auth_token        TEXT,
  sek_encrypted     TEXT,
  token_expires_at  TIMESTAMPTZ,
  max_retries       INT NOT NULL DEFAULT 3 CHECK (max_retries BETWEEN 0 AND 5),
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by        UUID REFERENCES auth.users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_einvoice_gsp_configs_updated_at ON einvoice_gsp_configs;
CREATE TRIGGER set_einvoice_gsp_configs_updated_at
  BEFORE UPDATE ON einvoice_gsp_configs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. TABLE: einvoice_api_logs (Request / Retry / Webhook Audit Trail)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS einvoice_api_logs (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id            UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id        UUID REFERENCES invoices(id) ON DELETE SET NULL,
  invoice_no        TEXT,
  action            TEXT NOT NULL CHECK (action IN ('auth', 'generate_irn', 'cancel_irn', 'get_irn', 'webhook')),
  provider          gsp_provider NOT NULL DEFAULT 'sandbox_simulator',
  environment       gsp_environment NOT NULL DEFAULT 'sandbox',
  attempt_no        INT NOT NULL DEFAULT 1,
  http_status       INT,
  nic_error_code    TEXT,
  nic_error_message TEXT,
  request_hash      TEXT,
  request_payload   JSONB,
  response_payload  JSONB,
  status            TEXT NOT NULL CHECK (status IN ('success', 'retryable_error', 'fatal_error')),
  duration_ms       INT NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_einvoice_api_logs_org_id
  ON einvoice_api_logs(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_einvoice_api_logs_invoice_id
  ON einvoice_api_logs(invoice_id);

-- ---------------------------------------------------------------------------
-- 4. RLS POLICIES (Admin-only for GSP config credentials!)
-- ---------------------------------------------------------------------------

ALTER TABLE einvoice_gsp_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE einvoice_api_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "einvoice_gsp_configs_admin_only" ON einvoice_gsp_configs;
DROP POLICY IF EXISTS "einvoice_api_logs_org_isolation" ON einvoice_api_logs;

CREATE POLICY "einvoice_gsp_configs_admin_only" ON einvoice_gsp_configs
  FOR ALL TO authenticated
  USING (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  );

CREATE POLICY "einvoice_api_logs_org_isolation" ON einvoice_api_logs
  FOR ALL TO authenticated
  USING (org_id IN (SELECT get_user_org_ids()));

GRANT SELECT, INSERT, UPDATE ON einvoice_gsp_configs TO authenticated;
GRANT SELECT, INSERT ON einvoice_api_logs TO authenticated;
