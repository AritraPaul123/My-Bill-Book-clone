-- =============================================================================
-- Migration: 012_support_chat_schema.sql
-- Description: Real-Time Support Tickets, Chat Messages (with Supabase Realtime),
--              and Product Feedback Persistence.
-- Idempotent: Safe to run multiple times
-- =============================================================================

DO $$ BEGIN
  CREATE TYPE support_ticket_status AS ENUM ('open', 'in_progress', 'resolved', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE support_priority AS ENUM ('low', 'normal', 'high', 'urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- 1. TABLE: support_tickets
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS support_tickets (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id      UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  ticket_no   TEXT NOT NULL UNIQUE,
  user_id     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_name   TEXT NOT NULL DEFAULT 'Business User',
  user_role   TEXT NOT NULL DEFAULT 'admin',
  category    TEXT NOT NULL DEFAULT 'GST / E-Invoicing',
  subject     TEXT NOT NULL,
  priority    support_priority NOT NULL DEFAULT 'normal',
  status      support_ticket_status NOT NULL DEFAULT 'open',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_support_tickets_updated_at ON support_tickets;
CREATE TRIGGER set_support_tickets_updated_at
  BEFORE UPDATE ON support_tickets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_support_tickets_org ON support_tickets(org_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. TABLE: support_messages
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS support_messages (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ticket_id   UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  org_id      UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('user', 'agent', 'system')),
  sender_name TEXT NOT NULL,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON support_messages(ticket_id, created_at ASC);

-- ---------------------------------------------------------------------------
-- 3. TABLE: user_feedback (Share a Suggestion persistence)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS user_feedback (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id      UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_name   TEXT,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 4. RLS POLICIES
-- ---------------------------------------------------------------------------

ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "support_tickets_org_isolation" ON support_tickets;
DROP POLICY IF EXISTS "support_messages_org_isolation" ON support_messages;
DROP POLICY IF EXISTS "user_feedback_org_isolation" ON user_feedback;

CREATE POLICY "support_tickets_org_isolation" ON support_tickets
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "support_messages_org_isolation" ON support_messages
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "user_feedback_org_isolation" ON user_feedback
  FOR ALL TO authenticated USING (org_id IN (SELECT get_user_org_ids()));

GRANT SELECT, INSERT, UPDATE ON support_tickets TO authenticated;
GRANT SELECT, INSERT ON support_messages TO authenticated;
GRANT SELECT, INSERT ON user_feedback TO authenticated;

-- Enable Supabase Realtime for live two-way support chat
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE support_messages;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
