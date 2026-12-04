-- =============================================================================
-- Migration: 011_marketing_providers_schema.sql
-- Description: Real SMS & WhatsApp Provider Configs (MSG91 DLT, Meta WhatsApp
--              Cloud API, Twilio), Template Approval Registry, and Per-Recipient
--              Delivery Receipt Audit Logs.
-- Idempotent: Safe to run multiple times
-- =============================================================================

DO $$ BEGIN
  CREATE TYPE messaging_provider AS ENUM (
    'sandbox_simulator',
    'msg91',
    'meta_whatsapp',
    'twilio',
    'custom_webhook'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE template_approval_status AS ENUM (
    'draft',
    'pending_approval',
    'approved',
    'rejected'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- 1. TABLE: marketing_provider_configs (Admin-Only RLS)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS marketing_provider_configs (
  id                       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id                   UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  provider                 messaging_provider NOT NULL DEFAULT 'sandbox_simulator',
  sms_sender_id            TEXT, -- 6-char Indian DLT Header e.g. MYBILL
  dlt_entity_id            TEXT, -- 19-digit Indian DLT Principal Entity ID
  whatsapp_phone_number_id TEXT, -- Meta Cloud API Phone Number ID
  webhook_url              TEXT,
  is_active                BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by               UUID REFERENCES auth.users(id),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_marketing_provider_configs_updated_at ON marketing_provider_configs;
CREATE TRIGGER set_marketing_provider_configs_updated_at
  BEFORE UPDATE ON marketing_provider_configs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. TABLE: marketing_templates (DLT & Meta Approved Templates)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS marketing_templates (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  channel             TEXT NOT NULL CHECK (channel IN ('sms', 'whatsapp')),
  category            TEXT NOT NULL DEFAULT 'MARKETING' CHECK (category IN ('MARKETING', 'UTILITY')),
  language_code       TEXT NOT NULL DEFAULT 'en',
  dlt_template_id     TEXT, -- Required for Indian SMS (MSG91 / DLT)
  meta_template_name  TEXT, -- Required for Meta WhatsApp Cloud API
  body                TEXT NOT NULL,
  approval_status     template_approval_status NOT NULL DEFAULT 'draft',
  approved_at         TIMESTAMPTZ,
  created_by          UUID REFERENCES auth.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_marketing_templates_updated_at ON marketing_templates;
CREATE TRIGGER set_marketing_templates_updated_at
  BEFORE UPDATE ON marketing_templates
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. TABLE: marketing_delivery_logs (Per-Recipient Delivery Receipts)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS marketing_delivery_logs (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id           UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  campaign_id      UUID REFERENCES marketing_campaigns(id) ON DELETE SET NULL,
  provider         messaging_provider NOT NULL,
  channel          TEXT NOT NULL CHECK (channel IN ('sms', 'whatsapp')),
  recipient_name   TEXT,
  recipient_phone  TEXT NOT NULL,
  provider_msg_id  TEXT,
  delivery_status  TEXT NOT NULL DEFAULT 'queued'
    CHECK (delivery_status IN ('queued', 'sent', 'delivered', 'read', 'failed')),
  error_message    TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marketing_delivery_logs_org
  ON marketing_delivery_logs(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketing_delivery_logs_msg_id
  ON marketing_delivery_logs(provider_msg_id);

-- ---------------------------------------------------------------------------
-- 4. RLS POLICIES
-- ---------------------------------------------------------------------------

ALTER TABLE marketing_provider_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_delivery_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "marketing_provider_configs_admin_only" ON marketing_provider_configs;
DROP POLICY IF EXISTS "marketing_templates_org_isolation" ON marketing_templates;
DROP POLICY IF EXISTS "marketing_delivery_logs_org_isolation" ON marketing_delivery_logs;

CREATE POLICY "marketing_provider_configs_admin_only" ON marketing_provider_configs
  FOR ALL TO authenticated
  USING (
    org_id IN (SELECT get_user_org_ids())
    AND get_user_role_in_org(org_id) IN ('super_admin', 'admin')
  );

CREATE POLICY "marketing_templates_org_isolation" ON marketing_templates
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "marketing_delivery_logs_org_isolation" ON marketing_delivery_logs
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

GRANT SELECT, INSERT, UPDATE ON marketing_provider_configs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON marketing_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE ON marketing_delivery_logs TO authenticated;
