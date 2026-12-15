-- NexFlow Module 04: Project Management Schema
-- Target: Supabase PostgreSQL

CREATE TABLE IF NOT EXISTS projects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    opportunity_id uuid REFERENCES leads(id) ON DELETE SET NULL,
    name text NOT NULL CHECK (char_length(trim(name)) > 0),
    description text NOT NULL DEFAULT '',
    start_date date,
    deadline date,
    budget numeric(12, 2) CHECK (budget IS NULL OR budget >= 0),
    status text NOT NULL DEFAULT 'Planning'
        CHECK (status IN ('Planning', 'In Progress', 'On Hold', 'Completed')),
    priority text NOT NULL DEFAULT 'Medium'
        CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
    progress_percentage integer NOT NULL DEFAULT 0
        CHECK (progress_percentage >= 0 AND progress_percentage <= 100),
    notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_projects_dates CHECK (
        deadline IS NULL OR start_date IS NULL OR deadline >= start_date
    )
);

CREATE INDEX IF NOT EXISTS idx_projects_workspace_status
    ON projects (workspace_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_customer_id
    ON projects (customer_id);

CREATE INDEX IF NOT EXISTS idx_projects_opportunity_id
    ON projects (workspace_id, opportunity_id)
    WHERE opportunity_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_projects_deadline
    ON projects (workspace_id, deadline)
    WHERE deadline IS NOT NULL;

DROP TRIGGER IF EXISTS trg_projects_updated_at ON projects;
CREATE TRIGGER trg_projects_updated_at
    BEFORE UPDATE ON projects
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) & Privileges
-- Backend service_role / secret key bypasses RLS and enforces workspace_id scoping.
-- ============================================================================
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE projects
    TO service_role;
