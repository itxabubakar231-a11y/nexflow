-- NexFlow Auth Integration: Workspace & Auth User Links
-- Target: Supabase PostgreSQL
-- NOTE: Do NOT apply without explicit approval; preserves all 0001-0008 tables and data.

CREATE TABLE IF NOT EXISTS workspaces (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (char_length(trim(name)) > 0),
    slug text NOT NULL DEFAULT '',
    owner_auth_user_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspaces_owner_auth_user
    ON workspaces (owner_auth_user_id)
    WHERE owner_auth_user_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_workspaces_updated_at ON workspaces;
CREATE TRIGGER trg_workspaces_updated_at
    BEFORE UPDATE ON workspaces
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

INSERT INTO workspaces (id, name, slug)
VALUES (
    '00000000-0000-0000-0000-000000000001',
    'NexFlow Workspace',
    'nexflow-workspace'
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE IF EXISTS team_members
    ADD COLUMN IF NOT EXISTS auth_user_id uuid;

CREATE INDEX IF NOT EXISTS idx_team_members_auth_user
    ON team_members (auth_user_id)
    WHERE auth_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_team_members_workspace_auth_user
    ON team_members (workspace_id, auth_user_id)
    WHERE auth_user_id IS NOT NULL;

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.workspaces TO service_role;
