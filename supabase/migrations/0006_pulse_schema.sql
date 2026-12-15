-- NexFlow Module 09: Business Pulse Schema
-- Target: Supabase PostgreSQL

CREATE TABLE IF NOT EXISTS pulse_alerts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    fingerprint text NOT NULL CHECK (char_length(trim(fingerprint)) > 0),
    severity text NOT NULL
        CHECK (severity IN ('Critical', 'High', 'Medium', 'Low')),
    status text NOT NULL DEFAULT 'Active'
        CHECK (status IN ('Active', 'Acknowledged', 'Resolved', 'Dismissed')),
    category text NOT NULL
        CHECK (category IN ('financial', 'projects', 'tasks', 'sales', 'crm')),
    rule_code text NOT NULL CHECK (char_length(trim(rule_code)) > 0),
    title text NOT NULL CHECK (char_length(trim(title)) > 0),
    description text NOT NULL DEFAULT '',
    why_it_matters text NOT NULL DEFAULT '',
    recommended_action text NOT NULL DEFAULT '',
    module text NOT NULL DEFAULT 'Business Pulse',
    module_section text NOT NULL DEFAULT 'pulse'
        CHECK (module_section IN ('dashboard', 'customers', 'sales', 'projects', 'tasks', 'finance', 'analytics', 'pulse', 'copilot')),
    record_type text,
    record_id uuid,
    record_label text NOT NULL DEFAULT '',
    metric_value text NOT NULL DEFAULT '',
    due_date date,
    first_detected_at timestamptz NOT NULL DEFAULT now(),
    last_detected_at timestamptz NOT NULL DEFAULT now(),
    acknowledged_at timestamptz,
    resolved_at timestamptz,
    resolved_by text CHECK (resolved_by IS NULL OR resolved_by IN ('auto', 'user')),
    last_condition_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_pulse_alerts_workspace_fingerprint UNIQUE (workspace_id, fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_pulse_alerts_workspace_status_severity
    ON pulse_alerts (workspace_id, status, severity, last_detected_at DESC);

CREATE INDEX IF NOT EXISTS idx_pulse_alerts_workspace_category
    ON pulse_alerts (workspace_id, category, last_detected_at DESC);

CREATE INDEX IF NOT EXISTS idx_pulse_alerts_record
    ON pulse_alerts (workspace_id, record_type, record_id)
    WHERE record_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_pulse_alerts_updated_at ON pulse_alerts;
CREATE TRIGGER trg_pulse_alerts_updated_at
    BEFORE UPDATE ON pulse_alerts
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) & Privileges
-- Backend service_role / secret key bypasses RLS and enforces workspace_id scoping.
-- ============================================================================
ALTER TABLE pulse_alerts ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE pulse_alerts
    TO service_role;
