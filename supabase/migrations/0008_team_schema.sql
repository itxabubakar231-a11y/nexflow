-- NexFlow Module 11: Team Management & RBAC Schema
-- Target: Supabase PostgreSQL

CREATE TABLE IF NOT EXISTS teams (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    name text NOT NULL CHECK (char_length(trim(name)) > 0),
    department text NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    lead_member_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_teams_workspace_name
    ON teams (workspace_id, lower(name));

CREATE INDEX IF NOT EXISTS idx_teams_workspace
    ON teams (workspace_id, name);

DROP TRIGGER IF EXISTS trg_teams_updated_at ON teams;
CREATE TRIGGER trg_teams_updated_at
    BEFORE UPDATE ON teams
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS team_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    full_name text NOT NULL CHECK (char_length(trim(full_name)) > 0),
    email text NOT NULL CHECK (char_length(trim(email)) > 0),
    job_title text NOT NULL DEFAULT '',
    phone text NOT NULL DEFAULT '',
    role text NOT NULL DEFAULT 'Member'
        CHECK (role IN ('Owner', 'Admin', 'Manager', 'Member', 'Viewer')),
    team_id uuid REFERENCES teams(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'Active'
        CHECK (status IN ('Active', 'Inactive')),
    joined_at timestamptz NOT NULL DEFAULT now(),
    last_active_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_team_members_workspace_email
    ON team_members (workspace_id, lower(email));

CREATE INDEX IF NOT EXISTS idx_team_members_workspace_role_status
    ON team_members (workspace_id, role, status);

CREATE INDEX IF NOT EXISTS idx_team_members_team
    ON team_members (workspace_id, team_id)
    WHERE team_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_team_members_updated_at ON team_members;
CREATE TRIGGER trg_team_members_updated_at
    BEFORE UPDATE ON team_members
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_teams_lead_member'
    ) THEN
        ALTER TABLE teams
            ADD CONSTRAINT fk_teams_lead_member
            FOREIGN KEY (lead_member_id) REFERENCES team_members(id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS team_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    email text NOT NULL CHECK (char_length(trim(email)) > 0),
    full_name text NOT NULL DEFAULT '',
    role text NOT NULL DEFAULT 'Member'
        CHECK (role IN ('Owner', 'Admin', 'Manager', 'Member', 'Viewer')),
    team_id uuid REFERENCES teams(id) ON DELETE SET NULL,
    token text NOT NULL UNIQUE CHECK (char_length(trim(token)) >= 16),
    status text NOT NULL DEFAULT 'Pending'
        CHECK (status IN ('Pending', 'Accepted', 'Expired', 'Revoked')),
    email_sent boolean NOT NULL DEFAULT false,
    email_delivery_status text NOT NULL DEFAULT 'not_configured'
        CHECK (email_delivery_status IN ('sent', 'not_configured', 'failed')),
    invited_by_id uuid REFERENCES team_members(id) ON DELETE SET NULL,
    invited_by_name text NOT NULL DEFAULT 'Workspace Admin',
    expires_at timestamptz NOT NULL,
    accepted_at timestamptz,
    revoked_at timestamptz,
    resend_count integer NOT NULL DEFAULT 0 CHECK (resend_count >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_team_invitations_pending_email
    ON team_invitations (workspace_id, lower(email))
    WHERE status = 'Pending';

CREATE INDEX IF NOT EXISTS idx_team_invitations_workspace_status
    ON team_invitations (workspace_id, status, created_at DESC);

DROP TRIGGER IF EXISTS trg_team_invitations_updated_at ON team_invitations;
CREATE TRIGGER trg_team_invitations_updated_at
    BEFORE UPDATE ON team_invitations
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS team_role_permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    role text NOT NULL
        CHECK (role IN ('Owner', 'Admin', 'Manager', 'Member', 'Viewer')),
    module_key text NOT NULL
        CHECK (module_key IN (
            'dashboard',
            'crm',
            'sales',
            'projects',
            'tasks',
            'finance',
            'analytics',
            'copilot',
            'pulse',
            'automation',
            'team'
        )),
    can_view boolean NOT NULL DEFAULT false,
    can_create boolean NOT NULL DEFAULT false,
    can_edit boolean NOT NULL DEFAULT false,
    can_delete boolean NOT NULL DEFAULT false,
    can_manage boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_team_role_permissions UNIQUE (workspace_id, role, module_key)
);

DROP TRIGGER IF EXISTS trg_team_role_permissions_updated_at ON team_role_permissions;
CREATE TRIGGER trg_team_role_permissions_updated_at
    BEFORE UPDATE ON team_role_permissions
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS team_activity_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    actor_member_id uuid,
    actor_name text NOT NULL DEFAULT 'Workspace Admin',
    actor_role text NOT NULL DEFAULT 'Owner',
    action text NOT NULL CHECK (char_length(trim(action)) > 0),
    target_type text NOT NULL
        CHECK (target_type IN ('member', 'invitation', 'team', 'permission')),
    target_id uuid,
    target_label text NOT NULL DEFAULT '',
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_team_activity_logs_workspace_created
    ON team_activity_logs (workspace_id, created_at DESC);

-- ============================================================================
-- Row Level Security (RLS) & Privileges
-- Backend service_role / secret key bypasses RLS and enforces workspace_id scoping.
-- ============================================================================
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_activity_logs ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE teams, team_members, team_invitations, team_role_permissions, team_activity_logs
    TO service_role;
