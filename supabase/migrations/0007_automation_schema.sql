-- NexFlow Module 10: Workflow Automation Schema
-- Target: Supabase PostgreSQL

CREATE TABLE IF NOT EXISTS automation_workflows (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    name text NOT NULL CHECK (char_length(trim(name)) > 0),
    description text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Active', 'Inactive')),
    trigger_event text NOT NULL
        CHECK (trigger_event IN (
            'customer.created',
            'lead.created',
            'lead.status_changed',
            'project.created',
            'project.status_changed',
            'task.created',
            'task.completed',
            'invoice.created',
            'invoice.payment_status_changed',
            'follow_up.due',
            'manual.triggered'
        )),
    trigger_config jsonb NOT NULL DEFAULT '{}'::jsonb,
    conditions jsonb NOT NULL DEFAULT '{"logic": "AND", "rules": []}'::jsonb,
    actions jsonb NOT NULL DEFAULT '[]'::jsonb,
    else_actions jsonb NOT NULL DEFAULT '[]'::jsonb,
    template_key text,
    requires_confirmation boolean NOT NULL DEFAULT false,
    execution_count integer NOT NULL DEFAULT 0 CHECK (execution_count >= 0),
    success_count integer NOT NULL DEFAULT 0 CHECK (success_count >= 0),
    failure_count integer NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
    last_executed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_workflows_workspace_status
    ON automation_workflows (workspace_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_workflows_workspace_trigger
    ON automation_workflows (workspace_id, trigger_event, status);

DROP TRIGGER IF EXISTS trg_automation_workflows_updated_at ON automation_workflows;
CREATE TRIGGER trg_automation_workflows_updated_at
    BEFORE UPDATE ON automation_workflows
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS automation_executions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    workflow_id uuid NOT NULL REFERENCES automation_workflows(id) ON DELETE CASCADE,
    workflow_name text NOT NULL CHECK (char_length(trim(workflow_name)) > 0),
    trigger_event text NOT NULL,
    trigger_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    event_key text NOT NULL CHECK (char_length(trim(event_key)) > 0),
    status text NOT NULL
        CHECK (status IN ('Success', 'Failed', 'Skipped', 'Pending Confirmation')),
    branch_taken text NOT NULL DEFAULT 'THEN'
        CHECK (branch_taken IN ('THEN', 'ELSE', 'NONE')),
    condition_matched boolean NOT NULL DEFAULT true,
    action_results jsonb NOT NULL DEFAULT '[]'::jsonb,
    error_message text,
    is_manual boolean NOT NULL DEFAULT false,
    retry_count integer NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
    parent_execution_id uuid REFERENCES automation_executions(id) ON DELETE SET NULL,
    started_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_automation_executions_dedup UNIQUE (workspace_id, workflow_id, event_key)
);

CREATE INDEX IF NOT EXISTS idx_automation_executions_workspace_started
    ON automation_executions (workspace_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_executions_workflow_status
    ON automation_executions (workspace_id, workflow_id, status, started_at DESC);

DROP TRIGGER IF EXISTS trg_automation_executions_updated_at ON automation_executions;
CREATE TRIGGER trg_automation_executions_updated_at
    BEFORE UPDATE ON automation_executions
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) & Privileges
-- Backend service_role / secret key bypasses RLS and enforces workspace_id scoping.
-- ============================================================================
ALTER TABLE automation_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE automation_executions ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE automation_workflows, automation_executions
    TO service_role;
