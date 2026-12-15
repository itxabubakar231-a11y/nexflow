-- NexFlow Module 05: Task Management Schema
-- Target: Supabase PostgreSQL

CREATE TABLE IF NOT EXISTS tasks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
    customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
    title text NOT NULL CHECK (char_length(trim(title)) > 0),
    description text NOT NULL DEFAULT '',
    assigned_to uuid,
    status text NOT NULL DEFAULT 'Todo'
        CHECK (status IN ('Todo', 'In Progress', 'In Review', 'Completed')),
    priority text NOT NULL DEFAULT 'Medium'
        CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
    start_date date,
    due_date date,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_tasks_dates CHECK (
        due_date IS NULL OR start_date IS NULL OR due_date >= start_date
    )
);

CREATE INDEX IF NOT EXISTS idx_tasks_workspace_status
    ON tasks (workspace_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tasks_workspace_priority_due
    ON tasks (workspace_id, priority, due_date);

CREATE INDEX IF NOT EXISTS idx_tasks_project_id
    ON tasks (workspace_id, project_id)
    WHERE project_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_customer_id
    ON tasks (workspace_id, customer_id)
    WHERE customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_due_date
    ON tasks (workspace_id, due_date)
    WHERE due_date IS NOT NULL;

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON tasks;
CREATE TRIGGER trg_tasks_updated_at
    BEFORE UPDATE ON tasks
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) & Privileges
-- Backend service_role / secret key bypasses RLS and enforces workspace_id scoping.
-- ============================================================================
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE tasks
    TO service_role;
