-- =============================================================================
-- Migration: 002_transactions_schema.sql
-- Description: Sales Invoices, Purchase Bills, Ledger, Automated Bills, E-Invoicing
-- Idempotent: Safe to run multiple times
-- =============================================================================

-- ---------------------------------------------------------------------------
-- ENUMS
-- ---------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE invoice_type AS ENUM (
    'sales_invoice',
    'quotation',
    'delivery_challan',
    'sales_return'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE purchase_type AS ENUM (
    'purchase_order',
    'purchase_bill',
    'purchase_return'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payment_mode AS ENUM (
    'Cash',
    'UPI',
    'Bank_Transfer',
    'Card',
    'Cheque',
    'Credit'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE invoice_status AS ENUM (
    'draft',
    'sent',
    'paid',
    'partially_paid',
    'overdue',
    'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE e_invoice_status AS ENUM (
    'pending',
    'generated',
    'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE recurring_frequency AS ENUM (
    'weekly',
    'monthly',
    'yearly'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ledger_entry_type AS ENUM (
    'sales_invoice',
    'sales_return',
    'purchase_bill',
    'purchase_return',
    'payment_in',
    'payment_out',
    'credit_note',
    'debit_note',
    'opening_balance',
    'loyalty_earned',
    'loyalty_redeemed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- TABLE: invoices (Sales Invoices, Quotations, Delivery Challans, Sales Returns)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS invoices (
  id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id                  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_no              TEXT NOT NULL,
  invoice_type            invoice_type NOT NULL DEFAULT 'sales_invoice',
  party_id                UUID REFERENCES parties(id) ON DELETE SET NULL,

  -- Dates
  invoice_date            DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date                DATE,

  -- Status & payment
  status                  invoice_status NOT NULL DEFAULT 'draft',
  payment_mode            payment_mode,

  -- GST Calculations
  subtotal                NUMERIC(14, 2) NOT NULL DEFAULT 0,       -- before tax
  discount_amount         NUMERIC(14, 2) NOT NULL DEFAULT 0,       -- total header discount
  taxable_amount          NUMERIC(14, 2) NOT NULL DEFAULT 0,       -- after discount, before tax
  cgst_amount             NUMERIC(14, 2) NOT NULL DEFAULT 0,
  sgst_amount             NUMERIC(14, 2) NOT NULL DEFAULT 0,
  igst_amount             NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_tax_amount        NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount            NUMERIC(14, 2) NOT NULL DEFAULT 0,       -- final payable
  amount_paid             NUMERIC(14, 2) NOT NULL DEFAULT 0,
  balance_due             NUMERIC(14, 2) GENERATED ALWAYS AS (total_amount - amount_paid) STORED,

  -- Loyalty
  loyalty_points_redeemed NUMERIC(10, 2) NOT NULL DEFAULT 0,
  loyalty_discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,       -- value of loyalty redeemed
  loyalty_points_earned   NUMERIC(10, 2) NOT NULL DEFAULT 0,

  -- GST metadata
  is_interstate           BOOLEAN NOT NULL DEFAULT FALSE,          -- IGST if true, CGST+SGST if false
  place_of_supply         TEXT,
  reverse_charge          BOOLEAN NOT NULL DEFAULT FALSE,

  -- E-Invoicing
  e_invoice_status        e_invoice_status NOT NULL DEFAULT 'pending',
  e_invoice_irn           TEXT,
  e_invoice_qr            TEXT,
  e_invoice_ack_no        TEXT,
  e_invoice_ack_date      TIMESTAMPTZ,

  -- Misc
  notes                   TEXT,
  terms_conditions        TEXT,
  reference_no            TEXT,
  created_by              UUID REFERENCES auth.users(id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (org_id, invoice_no, invoice_type)
);

-- Trigger for updated_at
DROP TRIGGER IF EXISTS set_invoices_updated_at ON invoices;
CREATE TRIGGER set_invoices_updated_at
  BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Indexes
CREATE INDEX IF NOT EXISTS idx_invoices_org_id ON invoices(org_id);
CREATE INDEX IF NOT EXISTS idx_invoices_party_id ON invoices(party_id);
CREATE INDEX IF NOT EXISTS idx_invoices_invoice_date ON invoices(invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_type ON invoices(invoice_type);

-- ---------------------------------------------------------------------------
-- TABLE: invoice_items (Line items for Sales)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS invoice_items (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  invoice_id      UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  item_id         UUID REFERENCES items(id) ON DELETE SET NULL,

  -- Snapshot at time of invoice (denormalized for historical accuracy)
  item_name       TEXT NOT NULL,
  item_code       TEXT,
  hsn_sac         TEXT,
  unit            TEXT NOT NULL DEFAULT 'Pcs',

  -- Quantities & pricing
  quantity        NUMERIC(12, 3) NOT NULL DEFAULT 1,
  unit_price      NUMERIC(14, 2) NOT NULL,                        -- sale price at time of invoice
  discount_pct    NUMERIC(5, 2) NOT NULL DEFAULT 0,
  taxable_amount  NUMERIC(14, 2) NOT NULL,                        -- qty * unit_price * (1 - disc%)

  -- GST split
  cgst_rate       NUMERIC(5, 2) NOT NULL DEFAULT 0,
  sgst_rate       NUMERIC(5, 2) NOT NULL DEFAULT 0,
  igst_rate       NUMERIC(5, 2) NOT NULL DEFAULT 0,
  cgst_amount     NUMERIC(14, 2) NOT NULL DEFAULT 0,
  sgst_amount     NUMERIC(14, 2) NOT NULL DEFAULT 0,
  igst_amount     NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_tax_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount    NUMERIC(14, 2) NOT NULL,                        -- taxable_amount + tax

  sort_order      INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_item_id ON invoice_items(item_id);

-- ---------------------------------------------------------------------------
-- TABLE: purchase_bills (Purchase Orders, Purchase Bills, Purchase Returns)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS purchase_bills (
  id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id                  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  bill_no                 TEXT NOT NULL,
  purchase_type           purchase_type NOT NULL DEFAULT 'purchase_bill',
  party_id                UUID REFERENCES parties(id) ON DELETE SET NULL,

  -- Quick-View Purchase Notes (visible column in list)
  summary_note            TEXT,

  -- Dates
  bill_date               DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date                DATE,
  supplier_invoice_no     TEXT,

  -- Status & payment
  status                  invoice_status NOT NULL DEFAULT 'draft',
  payment_mode            payment_mode,

  -- GST Calculations
  subtotal                NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount_amount         NUMERIC(14, 2) NOT NULL DEFAULT 0,
  taxable_amount          NUMERIC(14, 2) NOT NULL DEFAULT 0,
  cgst_amount             NUMERIC(14, 2) NOT NULL DEFAULT 0,
  sgst_amount             NUMERIC(14, 2) NOT NULL DEFAULT 0,
  igst_amount             NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_tax_amount        NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount            NUMERIC(14, 2) NOT NULL DEFAULT 0,
  amount_paid             NUMERIC(14, 2) NOT NULL DEFAULT 0,
  balance_due             NUMERIC(14, 2) GENERATED ALWAYS AS (total_amount - amount_paid) STORED,

  -- GST metadata
  is_interstate           BOOLEAN NOT NULL DEFAULT FALSE,
  place_of_supply         TEXT,
  reverse_charge          BOOLEAN NOT NULL DEFAULT FALSE,

  -- Misc
  notes                   TEXT,
  reference_no            TEXT,
  created_by              UUID REFERENCES auth.users(id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (org_id, bill_no, purchase_type)
);

DROP TRIGGER IF EXISTS set_purchase_bills_updated_at ON purchase_bills;
CREATE TRIGGER set_purchase_bills_updated_at
  BEFORE UPDATE ON purchase_bills
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_purchase_bills_org_id ON purchase_bills(org_id);
CREATE INDEX IF NOT EXISTS idx_purchase_bills_party_id ON purchase_bills(party_id);
CREATE INDEX IF NOT EXISTS idx_purchase_bills_bill_date ON purchase_bills(bill_date DESC);
CREATE INDEX IF NOT EXISTS idx_purchase_bills_status ON purchase_bills(status);

-- ---------------------------------------------------------------------------
-- TABLE: purchase_bill_items
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS purchase_bill_items (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  bill_id         UUID NOT NULL REFERENCES purchase_bills(id) ON DELETE CASCADE,
  item_id         UUID REFERENCES items(id) ON DELETE SET NULL,

  item_name       TEXT NOT NULL,
  item_code       TEXT,
  hsn_sac         TEXT,
  unit            TEXT NOT NULL DEFAULT 'Pcs',

  quantity        NUMERIC(12, 3) NOT NULL DEFAULT 1,
  unit_price      NUMERIC(14, 2) NOT NULL,                        -- purchase price at time of bill
  discount_pct    NUMERIC(5, 2) NOT NULL DEFAULT 0,
  taxable_amount  NUMERIC(14, 2) NOT NULL,

  cgst_rate       NUMERIC(5, 2) NOT NULL DEFAULT 0,
  sgst_rate       NUMERIC(5, 2) NOT NULL DEFAULT 0,
  igst_rate       NUMERIC(5, 2) NOT NULL DEFAULT 0,
  cgst_amount     NUMERIC(14, 2) NOT NULL DEFAULT 0,
  sgst_amount     NUMERIC(14, 2) NOT NULL DEFAULT 0,
  igst_amount     NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_tax_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount    NUMERIC(14, 2) NOT NULL,

  sort_order      INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_purchase_bill_items_bill_id ON purchase_bill_items(bill_id);
CREATE INDEX IF NOT EXISTS idx_purchase_bill_items_item_id ON purchase_bill_items(item_id);

-- ---------------------------------------------------------------------------
-- TABLE: ledger_entries (Unified ledger for all parties)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS ledger_entries (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  party_id        UUID NOT NULL REFERENCES parties(id) ON DELETE CASCADE,

  invoice_id      UUID REFERENCES invoices(id) ON DELETE SET NULL,
  purchase_bill_id UUID REFERENCES purchase_bills(id) ON DELETE SET NULL,

  entry_type      ledger_entry_type NOT NULL,
  entry_date      DATE NOT NULL DEFAULT CURRENT_DATE,

  debit           NUMERIC(14, 2) NOT NULL DEFAULT 0,       -- party owes org (receivable)
  credit          NUMERIC(14, 2) NOT NULL DEFAULT 0,       -- org owes party (payable) or payment received
  running_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,       -- updated by RPC

  payment_mode    payment_mode,
  reference_no    TEXT,
  notes           TEXT,

  created_by      UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_entries_org_id ON ledger_entries(org_id);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_party_id ON ledger_entries(party_id, entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_invoice_id ON ledger_entries(invoice_id);

-- ---------------------------------------------------------------------------
-- TABLE: automated_bills (Recurring invoice scheduler)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS automated_bills (
  id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id                  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  party_id                UUID REFERENCES parties(id) ON DELETE SET NULL,
  name                    TEXT NOT NULL,

  frequency               recurring_frequency NOT NULL DEFAULT 'monthly',
  start_date              DATE NOT NULL,
  next_run_date           DATE,
  last_run_date           DATE,

  template_invoice_data   JSONB NOT NULL DEFAULT '{}',   -- full invoice payload to repeat
  is_active               BOOLEAN NOT NULL DEFAULT TRUE,
  total_runs              INT NOT NULL DEFAULT 0,
  max_runs                INT,                            -- NULL = unlimited

  notes                   TEXT,
  created_by              UUID REFERENCES auth.users(id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_automated_bills_updated_at ON automated_bills;
CREATE TRIGGER set_automated_bills_updated_at
  BEFORE UPDATE ON automated_bills
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_automated_bills_org_id ON automated_bills(org_id);
CREATE INDEX IF NOT EXISTS idx_automated_bills_next_run ON automated_bills(next_run_date) WHERE is_active = TRUE;

-- ---------------------------------------------------------------------------
-- RLS POLICIES
-- ---------------------------------------------------------------------------

ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE automated_bills ENABLE ROW LEVEL SECURITY;

-- Drop existing policies to remain idempotent
DROP POLICY IF EXISTS "invoices_org_isolation" ON invoices;
DROP POLICY IF EXISTS "invoice_items_via_invoice" ON invoice_items;
DROP POLICY IF EXISTS "purchase_bills_org_isolation" ON purchase_bills;
DROP POLICY IF EXISTS "purchase_bill_items_via_bill" ON purchase_bill_items;
DROP POLICY IF EXISTS "ledger_org_isolation" ON ledger_entries;
DROP POLICY IF EXISTS "automated_bills_org_isolation" ON automated_bills;

CREATE POLICY "invoices_org_isolation" ON invoices
  FOR ALL TO authenticated
  USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "invoice_items_via_invoice" ON invoice_items
  FOR ALL TO authenticated
  USING (
    invoice_id IN (
      SELECT id FROM invoices WHERE org_id IN (SELECT get_user_org_ids())
    )
  );

CREATE POLICY "purchase_bills_org_isolation" ON purchase_bills
  FOR ALL TO authenticated
  USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "purchase_bill_items_via_bill" ON purchase_bill_items
  FOR ALL TO authenticated
  USING (
    bill_id IN (
      SELECT id FROM purchase_bills WHERE org_id IN (SELECT get_user_org_ids())
    )
  );

CREATE POLICY "ledger_org_isolation" ON ledger_entries
  FOR ALL TO authenticated
  USING (org_id IN (SELECT get_user_org_ids()));

CREATE POLICY "automated_bills_org_isolation" ON automated_bills
  FOR ALL TO authenticated
  USING (org_id IN (SELECT get_user_org_ids()));

-- ---------------------------------------------------------------------------
-- HELPER: Next invoice number
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_next_invoice_no(
  p_org_id    UUID,
  p_prefix    TEXT DEFAULT 'INV',
  p_inv_type  invoice_type DEFAULT 'sales_invoice'
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_count  INT;
  v_no     TEXT;
BEGIN
  SELECT COUNT(*) + 1
  INTO v_count
  FROM invoices
  WHERE org_id = p_org_id AND invoice_type = p_inv_type;

  v_no := p_prefix || '-' || TO_CHAR(CURRENT_DATE, 'YYMM') || '-' || LPAD(v_count::TEXT, 4, '0');
  RETURN v_no;
END;
$$;

-- ---------------------------------------------------------------------------
-- ATOMIC RPC: create_sales_invoice(payload JSONB)
-- ---------------------------------------------------------------------------
-- Expected payload shape:
-- {
--   "org_id": "uuid",
--   "party_id": "uuid",           -- optional
--   "invoice_type": "sales_invoice" | "quotation" | "delivery_challan" | "sales_return",
--   "invoice_date": "2024-01-01",
--   "due_date": "2024-01-15",     -- optional
--   "payment_mode": "Cash"|"UPI"|"Bank_Transfer"|"Card"|"Cheque"|"Credit",
--   "is_interstate": false,
--   "place_of_supply": "27",      -- state code
--   "loyalty_points_redeemed": 100,
--   "notes": "",
--   "terms_conditions": "",
--   "reference_no": "",
--   "items": [
--     {
--       "item_id": "uuid",
--       "item_name": "...",
--       "item_code": "...",
--       "hsn_sac": "...",
--       "unit": "Pcs",
--       "quantity": 2,
--       "unit_price": 500,
--       "discount_pct": 5,
--       "tax_rate": 18          -- total GST % (split to CGST+SGST or IGST)
--     }
--   ]
-- }

CREATE OR REPLACE FUNCTION create_sales_invoice(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id              UUID;
  v_party_id            UUID;
  v_inv_type            invoice_type;
  v_is_interstate       BOOLEAN;
  v_payment_mode        payment_mode;
  v_loyalty_redeemed    NUMERIC(10, 2);
  v_loyalty_rate        NUMERIC(5, 4) := 0.01; -- 1 point per ₹1
  v_loyalty_points_per_rupee NUMERIC(5, 4) := 1.0; -- 1 point = ₹1

  -- Totals
  v_subtotal            NUMERIC(14, 2) := 0;
  v_discount_amount     NUMERIC(14, 2) := 0;
  v_taxable_amount      NUMERIC(14, 2) := 0;
  v_cgst_amount         NUMERIC(14, 2) := 0;
  v_sgst_amount         NUMERIC(14, 2) := 0;
  v_igst_amount         NUMERIC(14, 2) := 0;
  v_total_tax           NUMERIC(14, 2) := 0;
  v_total_amount        NUMERIC(14, 2) := 0;
  v_loyalty_discount    NUMERIC(14, 2) := 0;
  v_loyalty_earned      NUMERIC(10, 2) := 0;
  v_amount_paid         NUMERIC(14, 2) := 0;

  -- Row variables
  v_invoice_id          UUID;
  v_invoice_no          TEXT;
  v_prefix              TEXT;
  v_item                JSONB;
  v_item_taxable        NUMERIC(14, 2);
  v_item_cgst_rate      NUMERIC(5, 2);
  v_item_sgst_rate      NUMERIC(5, 2);
  v_item_igst_rate      NUMERIC(5, 2);
  v_item_cgst           NUMERIC(14, 2);
  v_item_sgst           NUMERIC(14, 2);
  v_item_igst           NUMERIC(14, 2);
  v_item_tax_total      NUMERIC(14, 2);
  v_item_total          NUMERIC(14, 2);
  v_item_line_subtotal  NUMERIC(14, 2);
  v_item_disc_amount    NUMERIC(14, 2);

  v_party_balance       NUMERIC(14, 2);
  v_running_balance     NUMERIC(14, 2);
  v_party_loyalty       NUMERIC(10, 2);
  v_sort_order          INT := 0;
BEGIN
  -- Extract header fields
  v_org_id           := (payload->>'org_id')::UUID;
  v_party_id         := NULLIF(payload->>'party_id', '')::UUID;
  v_inv_type         := COALESCE((payload->>'invoice_type')::invoice_type, 'sales_invoice');
  v_is_interstate    := COALESCE((payload->>'is_interstate')::BOOLEAN, FALSE);
  v_loyalty_redeemed := COALESCE((payload->>'loyalty_points_redeemed')::NUMERIC, 0);

  -- Determine payment mode safely
  BEGIN
    v_payment_mode := (payload->>'payment_mode')::payment_mode;
  EXCEPTION WHEN invalid_text_representation THEN
    v_payment_mode := NULL;
  END;

  -- Determine invoice number prefix
  v_prefix := CASE v_inv_type
    WHEN 'sales_invoice'    THEN 'INV'
    WHEN 'quotation'        THEN 'QUO'
    WHEN 'delivery_challan' THEN 'DC'
    WHEN 'sales_return'     THEN 'SRN'
    ELSE 'INV'
  END;
  v_invoice_no := get_next_invoice_no(v_org_id, v_prefix, v_inv_type);

  -- Process line items
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    v_sort_order := v_sort_order + 1;

    -- Calculate line taxable amount
    v_item_line_subtotal := ROUND(
      (v_item->>'quantity')::NUMERIC * (v_item->>'unit_price')::NUMERIC,
      2
    );
    v_item_disc_amount := ROUND(
      v_item_line_subtotal * COALESCE((v_item->>'discount_pct')::NUMERIC, 0) / 100,
      2
    );
    v_item_taxable := v_item_line_subtotal - v_item_disc_amount;

    -- GST split: intra-state = CGST + SGST, inter-state = IGST
    IF v_is_interstate THEN
      v_item_cgst_rate := 0;
      v_item_sgst_rate := 0;
      v_item_igst_rate := COALESCE((v_item->>'tax_rate')::NUMERIC, 0);
      v_item_cgst      := 0;
      v_item_sgst      := 0;
      v_item_igst      := ROUND(v_item_taxable * v_item_igst_rate / 100, 2);
    ELSE
      v_item_cgst_rate := ROUND(COALESCE((v_item->>'tax_rate')::NUMERIC, 0) / 2, 2);
      v_item_sgst_rate := ROUND(COALESCE((v_item->>'tax_rate')::NUMERIC, 0) / 2, 2);
      v_item_igst_rate := 0;
      v_item_cgst      := ROUND(v_item_taxable * v_item_cgst_rate / 100, 2);
      v_item_sgst      := ROUND(v_item_taxable * v_item_sgst_rate / 100, 2);
      v_item_igst      := 0;
    END IF;

    v_item_tax_total := v_item_cgst + v_item_sgst + v_item_igst;
    v_item_total     := v_item_taxable + v_item_tax_total;

    -- Accumulate totals
    v_subtotal       := v_subtotal       + v_item_line_subtotal;
    v_discount_amount := v_discount_amount + v_item_disc_amount;
    v_taxable_amount := v_taxable_amount + v_item_taxable;
    v_cgst_amount    := v_cgst_amount    + v_item_cgst;
    v_sgst_amount    := v_sgst_amount    + v_item_sgst;
    v_igst_amount    := v_igst_amount    + v_item_igst;
    v_total_tax      := v_total_tax      + v_item_tax_total;
    v_total_amount   := v_total_amount   + v_item_total;

    -- Update stock (decrement for sales, increment for sales_return)
    IF NULLIF(v_item->>'item_id', '') IS NOT NULL THEN
      IF v_inv_type = 'sales_return' THEN
        UPDATE items
          SET current_stock = current_stock + (v_item->>'quantity')::NUMERIC,
              updated_at    = NOW()
          WHERE id = (v_item->>'item_id')::UUID AND org_id = v_org_id;
      ELSE
        UPDATE items
          SET current_stock = current_stock - (v_item->>'quantity')::NUMERIC,
              updated_at    = NOW()
          WHERE id = (v_item->>'item_id')::UUID AND org_id = v_org_id;
      END IF;
    END IF;
  END LOOP;

  -- Loyalty redemption discount
  v_loyalty_discount := LEAST(v_loyalty_redeemed * v_loyalty_points_per_rupee, v_total_amount);
  v_total_amount     := v_total_amount - v_loyalty_discount;

  -- Determine amount_paid based on payment mode
  IF v_payment_mode IS NOT NULL AND v_payment_mode != 'Credit' THEN
    v_amount_paid := v_total_amount;
  ELSE
    v_amount_paid := 0;
  END IF;

  -- Loyalty earned (1% of total, only for sales_invoice)
  IF v_inv_type = 'sales_invoice' THEN
    v_loyalty_earned := FLOOR(v_total_amount * v_loyalty_rate);
  END IF;

  -- Insert invoice header
  INSERT INTO invoices (
    org_id, invoice_no, invoice_type, party_id,
    invoice_date, due_date, payment_mode,
    status,
    subtotal, discount_amount, taxable_amount,
    cgst_amount, sgst_amount, igst_amount,
    total_tax_amount, total_amount, amount_paid,
    loyalty_points_redeemed, loyalty_discount_amount, loyalty_points_earned,
    is_interstate, place_of_supply, reverse_charge,
    notes, terms_conditions, reference_no,
    created_by
  )
  VALUES (
    v_org_id,
    v_invoice_no,
    v_inv_type,
    v_party_id,
    COALESCE((payload->>'invoice_date')::DATE, CURRENT_DATE),
    NULLIF(payload->>'due_date', '')::DATE,
    v_payment_mode,
    CASE WHEN v_amount_paid >= v_total_amount THEN 'paid'::invoice_status
         WHEN v_amount_paid > 0 THEN 'partially_paid'::invoice_status
         ELSE 'draft'::invoice_status END,
    v_subtotal, v_discount_amount, v_taxable_amount,
    v_cgst_amount, v_sgst_amount, v_igst_amount,
    v_total_tax, v_total_amount, v_amount_paid,
    v_loyalty_redeemed, v_loyalty_discount, v_loyalty_earned,
    v_is_interstate,
    NULLIF(payload->>'place_of_supply', ''),
    COALESCE((payload->>'reverse_charge')::BOOLEAN, FALSE),
    NULLIF(payload->>'notes', ''),
    NULLIF(payload->>'terms_conditions', ''),
    NULLIF(payload->>'reference_no', ''),
    auth.uid()
  )
  RETURNING id INTO v_invoice_id;

  -- Insert line items
  v_sort_order := 0;
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    v_sort_order := v_sort_order + 1;

    v_item_line_subtotal := ROUND(
      (v_item->>'quantity')::NUMERIC * (v_item->>'unit_price')::NUMERIC, 2
    );
    v_item_disc_amount := ROUND(
      v_item_line_subtotal * COALESCE((v_item->>'discount_pct')::NUMERIC, 0) / 100, 2
    );
    v_item_taxable := v_item_line_subtotal - v_item_disc_amount;

    IF v_is_interstate THEN
      v_item_cgst_rate := 0; v_item_sgst_rate := 0;
      v_item_igst_rate := COALESCE((v_item->>'tax_rate')::NUMERIC, 0);
      v_item_cgst := 0; v_item_sgst := 0;
      v_item_igst := ROUND(v_item_taxable * v_item_igst_rate / 100, 2);
    ELSE
      v_item_cgst_rate := ROUND(COALESCE((v_item->>'tax_rate')::NUMERIC, 0) / 2, 2);
      v_item_sgst_rate := v_item_cgst_rate;
      v_item_igst_rate := 0;
      v_item_cgst := ROUND(v_item_taxable * v_item_cgst_rate / 100, 2);
      v_item_sgst := v_item_cgst;
      v_item_igst := 0;
    END IF;

    v_item_tax_total := v_item_cgst + v_item_sgst + v_item_igst;
    v_item_total     := v_item_taxable + v_item_tax_total;

    INSERT INTO invoice_items (
      invoice_id, item_id, item_name, item_code, hsn_sac, unit,
      quantity, unit_price, discount_pct, taxable_amount,
      cgst_rate, sgst_rate, igst_rate,
      cgst_amount, sgst_amount, igst_amount,
      total_tax_amount, total_amount, sort_order
    )
    VALUES (
      v_invoice_id,
      NULLIF(v_item->>'item_id', '')::UUID,
      v_item->>'item_name',
      NULLIF(v_item->>'item_code', ''),
      NULLIF(v_item->>'hsn_sac', ''),
      COALESCE(NULLIF(v_item->>'unit', ''), 'Pcs'),
      (v_item->>'quantity')::NUMERIC,
      (v_item->>'unit_price')::NUMERIC,
      COALESCE((v_item->>'discount_pct')::NUMERIC, 0),
      v_item_taxable,
      v_item_cgst_rate, v_item_sgst_rate, v_item_igst_rate,
      v_item_cgst, v_item_sgst, v_item_igst,
      v_item_tax_total, v_item_total,
      v_sort_order
    );
  END LOOP;

  -- Update party balance & loyalty (only if party exists)
  IF v_party_id IS NOT NULL THEN
    SELECT current_balance, loyalty_points
    INTO v_party_balance, v_party_loyalty
    FROM parties WHERE id = v_party_id AND org_id = v_org_id;

    -- Sales invoice: party owes us more (positive balance = receivable)
    -- Sales return: reverse
    IF v_inv_type IN ('sales_invoice', 'delivery_challan') THEN
      UPDATE parties
        SET current_balance = current_balance + v_total_amount,
            loyalty_points  = loyalty_points
                              - v_loyalty_redeemed
                              + v_loyalty_earned,
            updated_at      = NOW()
        WHERE id = v_party_id AND org_id = v_org_id;

      v_running_balance := v_party_balance + v_total_amount;
    ELSIF v_inv_type = 'sales_return' THEN
      UPDATE parties
        SET current_balance = current_balance - v_total_amount,
            updated_at      = NOW()
        WHERE id = v_party_id AND org_id = v_org_id;

      v_running_balance := v_party_balance - v_total_amount;
    ELSE
      -- quotation: no balance change
      v_running_balance := v_party_balance;
    END IF;

    -- Ledger entry
    INSERT INTO ledger_entries (
      org_id, party_id, invoice_id,
      entry_type, entry_date,
      debit, credit, running_balance,
      payment_mode, notes
    )
    VALUES (
      v_org_id, v_party_id, v_invoice_id,
      v_inv_type::TEXT::ledger_entry_type,
      COALESCE((payload->>'invoice_date')::DATE, CURRENT_DATE),
      CASE WHEN v_inv_type != 'sales_return' THEN v_total_amount ELSE 0 END,
      CASE WHEN v_inv_type = 'sales_return' THEN v_total_amount ELSE 0 END,
      v_running_balance,
      v_payment_mode,
      NULLIF(payload->>'notes', '')
    );
  END IF;

  RETURN jsonb_build_object(
    'success',      TRUE,
    'invoice_id',   v_invoice_id,
    'invoice_no',   v_invoice_no,
    'total_amount', v_total_amount,
    'loyalty_earned', v_loyalty_earned,
    'loyalty_discount', v_loyalty_discount
  );

EXCEPTION WHEN OTHERS THEN
  RAISE;
END;
$$;

-- ---------------------------------------------------------------------------
-- ATOMIC RPC: create_purchase_bill(payload JSONB)
-- ---------------------------------------------------------------------------
-- Expected payload shape: same structure, 'items' use purchase prices
-- "bill_no" auto-generated, "purchase_type" = "purchase_bill"|"purchase_order"|"purchase_return"

CREATE OR REPLACE FUNCTION create_purchase_bill(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id          UUID;
  v_party_id        UUID;
  v_pur_type        purchase_type;
  v_is_interstate   BOOLEAN;
  v_payment_mode    payment_mode;

  v_subtotal        NUMERIC(14, 2) := 0;
  v_discount_amount NUMERIC(14, 2) := 0;
  v_taxable_amount  NUMERIC(14, 2) := 0;
  v_cgst_amount     NUMERIC(14, 2) := 0;
  v_sgst_amount     NUMERIC(14, 2) := 0;
  v_igst_amount     NUMERIC(14, 2) := 0;
  v_total_tax       NUMERIC(14, 2) := 0;
  v_total_amount    NUMERIC(14, 2) := 0;
  v_amount_paid     NUMERIC(14, 2) := 0;

  v_bill_id         UUID;
  v_bill_no         TEXT;
  v_prefix          TEXT;
  v_item            JSONB;
  v_item_taxable    NUMERIC(14, 2);
  v_item_cgst_rate  NUMERIC(5, 2);
  v_item_sgst_rate  NUMERIC(5, 2);
  v_item_igst_rate  NUMERIC(5, 2);
  v_item_cgst       NUMERIC(14, 2);
  v_item_sgst       NUMERIC(14, 2);
  v_item_igst       NUMERIC(14, 2);
  v_item_tax_total  NUMERIC(14, 2);
  v_item_total      NUMERIC(14, 2);
  v_item_line_sub   NUMERIC(14, 2);
  v_item_disc       NUMERIC(14, 2);

  v_party_balance   NUMERIC(14, 2);
  v_running_balance NUMERIC(14, 2);
  v_sort_order      INT := 0;
  v_count           INT;
BEGIN
  v_org_id        := (payload->>'org_id')::UUID;
  v_party_id      := NULLIF(payload->>'party_id', '')::UUID;
  v_pur_type      := COALESCE((payload->>'purchase_type')::purchase_type, 'purchase_bill');
  v_is_interstate := COALESCE((payload->>'is_interstate')::BOOLEAN, FALSE);

  BEGIN
    v_payment_mode := (payload->>'payment_mode')::payment_mode;
  EXCEPTION WHEN invalid_text_representation THEN
    v_payment_mode := NULL;
  END;

  -- Auto bill number
  v_prefix := CASE v_pur_type
    WHEN 'purchase_bill'   THEN 'PB'
    WHEN 'purchase_order'  THEN 'PO'
    WHEN 'purchase_return' THEN 'PRN'
    ELSE 'PB'
  END;
  SELECT COUNT(*) + 1 INTO v_count FROM purchase_bills
    WHERE org_id = v_org_id AND purchase_type = v_pur_type;
  v_bill_no := v_prefix || '-' || TO_CHAR(CURRENT_DATE, 'YYMM') || '-' || LPAD(v_count::TEXT, 4, '0');

  -- Process items
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    v_item_line_sub := ROUND(
      (v_item->>'quantity')::NUMERIC * (v_item->>'unit_price')::NUMERIC, 2
    );
    v_item_disc := ROUND(
      v_item_line_sub * COALESCE((v_item->>'discount_pct')::NUMERIC, 0) / 100, 2
    );
    v_item_taxable := v_item_line_sub - v_item_disc;

    IF v_is_interstate THEN
      v_item_cgst_rate := 0; v_item_sgst_rate := 0;
      v_item_igst_rate := COALESCE((v_item->>'tax_rate')::NUMERIC, 0);
      v_item_cgst := 0; v_item_sgst := 0;
      v_item_igst := ROUND(v_item_taxable * v_item_igst_rate / 100, 2);
    ELSE
      v_item_cgst_rate := ROUND(COALESCE((v_item->>'tax_rate')::NUMERIC, 0) / 2, 2);
      v_item_sgst_rate := v_item_cgst_rate;
      v_item_igst_rate := 0;
      v_item_cgst := ROUND(v_item_taxable * v_item_cgst_rate / 100, 2);
      v_item_sgst := v_item_cgst;
      v_item_igst := 0;
    END IF;

    v_item_tax_total := v_item_cgst + v_item_sgst + v_item_igst;
    v_item_total     := v_item_taxable + v_item_tax_total;

    v_subtotal        := v_subtotal        + v_item_line_sub;
    v_discount_amount := v_discount_amount + v_item_disc;
    v_taxable_amount  := v_taxable_amount  + v_item_taxable;
    v_cgst_amount     := v_cgst_amount     + v_item_cgst;
    v_sgst_amount     := v_sgst_amount     + v_item_sgst;
    v_igst_amount     := v_igst_amount     + v_item_igst;
    v_total_tax       := v_total_tax       + v_item_tax_total;
    v_total_amount    := v_total_amount    + v_item_total;

    -- Update stock: purchase increases, return decreases
    IF NULLIF(v_item->>'item_id', '') IS NOT NULL THEN
      IF v_pur_type = 'purchase_return' THEN
        UPDATE items
          SET current_stock = current_stock - (v_item->>'quantity')::NUMERIC,
              updated_at    = NOW()
          WHERE id = (v_item->>'item_id')::UUID AND org_id = v_org_id;
      ELSE
        UPDATE items
          SET current_stock = current_stock + (v_item->>'quantity')::NUMERIC,
              updated_at    = NOW()
          WHERE id = (v_item->>'item_id')::UUID AND org_id = v_org_id;
      END IF;
    END IF;
  END LOOP;

  -- Amount paid
  IF v_payment_mode IS NOT NULL AND v_payment_mode != 'Credit' THEN
    v_amount_paid := v_total_amount;
  ELSE
    v_amount_paid := 0;
  END IF;

  -- Insert purchase bill header
  INSERT INTO purchase_bills (
    org_id, bill_no, purchase_type, party_id,
    summary_note, bill_date, due_date,
    supplier_invoice_no, payment_mode,
    status,
    subtotal, discount_amount, taxable_amount,
    cgst_amount, sgst_amount, igst_amount,
    total_tax_amount, total_amount, amount_paid,
    is_interstate, place_of_supply, reverse_charge,
    notes, reference_no, created_by
  )
  VALUES (
    v_org_id, v_bill_no, v_pur_type, v_party_id,
    NULLIF(payload->>'summary_note', ''),
    COALESCE((payload->>'bill_date')::DATE, CURRENT_DATE),
    NULLIF(payload->>'due_date', '')::DATE,
    NULLIF(payload->>'supplier_invoice_no', ''),
    v_payment_mode,
    CASE WHEN v_amount_paid >= v_total_amount THEN 'paid'::invoice_status
         WHEN v_amount_paid > 0 THEN 'partially_paid'::invoice_status
         ELSE 'draft'::invoice_status END,
    v_subtotal, v_discount_amount, v_taxable_amount,
    v_cgst_amount, v_sgst_amount, v_igst_amount,
    v_total_tax, v_total_amount, v_amount_paid,
    v_is_interstate,
    NULLIF(payload->>'place_of_supply', ''),
    COALESCE((payload->>'reverse_charge')::BOOLEAN, FALSE),
    NULLIF(payload->>'notes', ''),
    NULLIF(payload->>'reference_no', ''),
    auth.uid()
  )
  RETURNING id INTO v_bill_id;

  -- Insert line items
  v_sort_order := 0;
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    v_sort_order := v_sort_order + 1;

    v_item_line_sub := ROUND(
      (v_item->>'quantity')::NUMERIC * (v_item->>'unit_price')::NUMERIC, 2
    );
    v_item_disc := ROUND(
      v_item_line_sub * COALESCE((v_item->>'discount_pct')::NUMERIC, 0) / 100, 2
    );
    v_item_taxable := v_item_line_sub - v_item_disc;

    IF v_is_interstate THEN
      v_item_cgst_rate := 0; v_item_sgst_rate := 0;
      v_item_igst_rate := COALESCE((v_item->>'tax_rate')::NUMERIC, 0);
      v_item_cgst := 0; v_item_sgst := 0;
      v_item_igst := ROUND(v_item_taxable * v_item_igst_rate / 100, 2);
    ELSE
      v_item_cgst_rate := ROUND(COALESCE((v_item->>'tax_rate')::NUMERIC, 0) / 2, 2);
      v_item_sgst_rate := v_item_cgst_rate;
      v_item_igst_rate := 0;
      v_item_cgst := ROUND(v_item_taxable * v_item_cgst_rate / 100, 2);
      v_item_sgst := v_item_cgst;
      v_item_igst := 0;
    END IF;

    v_item_tax_total := v_item_cgst + v_item_sgst + v_item_igst;
    v_item_total     := v_item_taxable + v_item_tax_total;

    INSERT INTO purchase_bill_items (
      bill_id, item_id, item_name, item_code, hsn_sac, unit,
      quantity, unit_price, discount_pct, taxable_amount,
      cgst_rate, sgst_rate, igst_rate,
      cgst_amount, sgst_amount, igst_amount,
      total_tax_amount, total_amount, sort_order
    )
    VALUES (
      v_bill_id,
      NULLIF(v_item->>'item_id', '')::UUID,
      v_item->>'item_name',
      NULLIF(v_item->>'item_code', ''),
      NULLIF(v_item->>'hsn_sac', ''),
      COALESCE(NULLIF(v_item->>'unit', ''), 'Pcs'),
      (v_item->>'quantity')::NUMERIC,
      (v_item->>'unit_price')::NUMERIC,
      COALESCE((v_item->>'discount_pct')::NUMERIC, 0),
      v_item_taxable,
      v_item_cgst_rate, v_item_sgst_rate, v_item_igst_rate,
      v_item_cgst, v_item_sgst, v_item_igst,
      v_item_tax_total, v_item_total,
      v_sort_order
    );
  END LOOP;

  -- Update party (supplier) balance & ledger
  IF v_party_id IS NOT NULL THEN
    SELECT current_balance INTO v_party_balance
    FROM parties WHERE id = v_party_id AND org_id = v_org_id;

    -- Purchase: we owe supplier (negative balance = payable)
    IF v_pur_type IN ('purchase_bill', 'purchase_order') THEN
      UPDATE parties
        SET current_balance = current_balance - v_total_amount,
            updated_at      = NOW()
        WHERE id = v_party_id AND org_id = v_org_id;
      v_running_balance := v_party_balance - v_total_amount;
    ELSIF v_pur_type = 'purchase_return' THEN
      UPDATE parties
        SET current_balance = current_balance + v_total_amount,
            updated_at      = NOW()
        WHERE id = v_party_id AND org_id = v_org_id;
      v_running_balance := v_party_balance + v_total_amount;
    ELSE
      v_running_balance := v_party_balance;
    END IF;

    INSERT INTO ledger_entries (
      org_id, party_id, purchase_bill_id,
      entry_type, entry_date,
      debit, credit, running_balance,
      payment_mode, notes
    )
    VALUES (
      v_org_id, v_party_id, v_bill_id,
      CASE v_pur_type
        WHEN 'purchase_bill'   THEN 'purchase_bill'::ledger_entry_type
        WHEN 'purchase_order'  THEN 'purchase_bill'::ledger_entry_type
        WHEN 'purchase_return' THEN 'purchase_return'::ledger_entry_type
      END,
      COALESCE((payload->>'bill_date')::DATE, CURRENT_DATE),
      CASE WHEN v_pur_type = 'purchase_return' THEN v_total_amount ELSE 0 END,
      CASE WHEN v_pur_type != 'purchase_return' THEN v_total_amount ELSE 0 END,
      v_running_balance,
      v_payment_mode,
      NULLIF(payload->>'notes', '')
    );
  END IF;

  RETURN jsonb_build_object(
    'success',      TRUE,
    'bill_id',      v_bill_id,
    'bill_no',      v_bill_no,
    'total_amount', v_total_amount
  );

EXCEPTION WHEN OTHERS THEN
  RAISE;
END;
$$;

-- ---------------------------------------------------------------------------
-- GRANTS
-- ---------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE ON invoices TO authenticated;
GRANT SELECT, INSERT ON invoice_items TO authenticated;
GRANT SELECT, INSERT, UPDATE ON purchase_bills TO authenticated;
GRANT SELECT, INSERT ON purchase_bill_items TO authenticated;
GRANT SELECT, INSERT ON ledger_entries TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON automated_bills TO authenticated;

GRANT EXECUTE ON FUNCTION create_sales_invoice(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION create_purchase_bill(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION get_next_invoice_no(UUID, TEXT, invoice_type) TO authenticated;
