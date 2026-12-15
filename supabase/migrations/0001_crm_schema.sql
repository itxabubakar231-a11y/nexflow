-- NexFlow Module 02: Customer Relationship Management (CRM) Schema
-- Target: Supabase PostgreSQL

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared trigger function to maintain updated_at timestamps
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 1. Customers
-- ============================================================================
CREATE TABLE IF NOT EXISTS customers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    full_name text NOT NULL CHECK (char_length(trim(full_name)) > 0),
    company_name text NOT NULL DEFAULT '',
    email text NOT NULL DEFAULT '',
    phone text NOT NULL DEFAULT '',
    website text NOT NULL DEFAULT '',
    customer_type text NOT NULL DEFAULT 'Prospect'
        CHECK (customer_type IN ('Prospect', 'Active Client', 'Enterprise', 'Partner', 'Other')),
    status text NOT NULL DEFAULT 'Active'
        CHECK (status IN ('Active', 'Onboarding', 'Inactive', 'Churned')),
    address text NOT NULL DEFAULT '',
    notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customers_workspace_created
    ON customers (workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_customers_workspace_status_type
    ON customers (workspace_id, status, customer_type);

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_workspace_email_unique
    ON customers (workspace_id, lower(email))
    WHERE email <> '';

DROP TRIGGER IF EXISTS trg_customers_updated_at ON customers;
CREATE TRIGGER trg_customers_updated_at
    BEFORE UPDATE ON customers
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 2. Leads (shared with Sales Pipeline)
-- ============================================================================
CREATE TABLE IF NOT EXISTS leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
    title text NOT NULL CHECK (char_length(trim(title)) > 0),
    contact_name text NOT NULL CHECK (char_length(trim(contact_name)) > 0),
    company_name text NOT NULL DEFAULT '',
    email text NOT NULL DEFAULT '',
    phone text NOT NULL DEFAULT '',
    source text NOT NULL DEFAULT 'Inbound'
        CHECK (source IN ('Inbound', 'Referral', 'Outbound', 'Website', 'Social', 'Event', 'Partner', 'Other')),
    estimated_value numeric(12, 2) NOT NULL DEFAULT 0.00
        CHECK (estimated_value >= 0),
    expected_close_date date,
    assigned_to text NOT NULL DEFAULT '',
    follow_up_date date,
    status text NOT NULL DEFAULT 'New'
        CHECK (status IN ('New', 'Contacted', 'Interested', 'Negotiation', 'Won', 'Lost')),
    notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_leads_workspace_status
    ON leads (workspace_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_leads_customer_id
    ON leads (customer_id);

CREATE INDEX IF NOT EXISTS idx_leads_follow_up_date
    ON leads (workspace_id, follow_up_date)
    WHERE follow_up_date IS NOT NULL;

DROP TRIGGER IF EXISTS trg_leads_updated_at ON leads;
CREATE TRIGGER trg_leads_updated_at
    BEFORE UPDATE ON leads
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 3. Customer Interactions
-- ============================================================================
CREATE TABLE IF NOT EXISTS customer_interactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    lead_id uuid REFERENCES leads(id) ON DELETE SET NULL,
    interaction_type text NOT NULL DEFAULT 'Note'
        CHECK (interaction_type IN ('Call', 'Email', 'Meeting', 'Demo', 'Note', 'Other')),
    summary text NOT NULL CHECK (char_length(trim(summary)) > 0),
    notes text NOT NULL DEFAULT '',
    occurred_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_interactions_customer_occurred
    ON customer_interactions (workspace_id, customer_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_customer_interactions_lead_id
    ON customer_interactions (lead_id);

DROP TRIGGER IF EXISTS trg_customer_interactions_updated_at ON customer_interactions;
CREATE TRIGGER trg_customer_interactions_updated_at
    BEFORE UPDATE ON customer_interactions
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 4. Follow-ups
-- ============================================================================
CREATE TABLE IF NOT EXISTS follow_ups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    customer_id uuid REFERENCES customers(id) ON DELETE CASCADE,
    lead_id uuid REFERENCES leads(id) ON DELETE CASCADE,
    title text NOT NULL CHECK (char_length(trim(title)) > 0),
    due_date date NOT NULL,
    status text NOT NULL DEFAULT 'Pending'
        CHECK (status IN ('Pending', 'Completed', 'Cancelled')),
    notes text NOT NULL DEFAULT '',
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_follow_up_target CHECK (customer_id IS NOT NULL OR lead_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_follow_ups_workspace_status_due
    ON follow_ups (workspace_id, status, due_date ASC);

CREATE INDEX IF NOT EXISTS idx_follow_ups_customer_id
    ON follow_ups (customer_id);

CREATE INDEX IF NOT EXISTS idx_follow_ups_lead_id
    ON follow_ups (lead_id);

DROP TRIGGER IF EXISTS trg_follow_ups_updated_at ON follow_ups;
CREATE TRIGGER trg_follow_ups_updated_at
    BEFORE UPDATE ON follow_ups
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) & Privileges
-- Backend service_role / secret key bypasses RLS and enforces workspace_id scoping.
-- ============================================================================
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE follow_ups ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE customers, leads, customer_interactions, follow_ups
    TO service_role;
