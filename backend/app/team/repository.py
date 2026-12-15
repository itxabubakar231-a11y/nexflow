from typing import Any, Protocol

from app.supabase_client import SchemaNotInitializedError, SupabaseRestClient

TEAM_SELECT = "id,workspace_id,name,department,description,lead_member_id,created_at,updated_at"
MEMBER_SELECT = (
    "id,workspace_id,full_name,email,job_title,phone,role,team_id,status,"
    "joined_at,last_active_at,created_at,updated_at"
)
INVITATION_SELECT = (
    "id,workspace_id,email,full_name,role,team_id,token,status,"
    "email_sent,email_delivery_status,invited_by_id,invited_by_name,"
    "expires_at,accepted_at,revoked_at,resend_count,created_at,updated_at"
)
PERMISSION_SELECT = (
    "id,workspace_id,role,module_key,can_view,can_create,can_edit,can_delete,can_manage,"
    "created_at,updated_at"
)
ACTIVITY_SELECT = (
    "id,workspace_id,actor_member_id,actor_name,actor_role,action,"
    "target_type,target_id,target_label,details,created_at"
)


class TeamRepository(Protocol):
    """Repository interface for Team Management, RBAC, and Audit Logs."""

    def list_members(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]: ...

    def get_member(self, workspace_id: str, member_id: str) -> dict[str, Any] | None: ...

    def find_member_by_email(self, workspace_id: str, email: str) -> dict[str, Any] | None: ...

    def create_member(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]: ...

    def update_member(
        self, workspace_id: str, member_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def delete_member(self, workspace_id: str, member_id: str) -> bool: ...

    def list_teams(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]: ...

    def get_team(self, workspace_id: str, team_id: str) -> dict[str, Any] | None: ...

    def find_team_by_name(self, workspace_id: str, name: str) -> dict[str, Any] | None: ...

    def create_team(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]: ...

    def update_team(
        self, workspace_id: str, team_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def delete_team(self, workspace_id: str, team_id: str) -> bool: ...

    def list_invitations(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]: ...

    def get_invitation(self, workspace_id: str, invitation_id: str) -> dict[str, Any] | None: ...

    def find_pending_invitation_by_email(
        self, workspace_id: str, email: str
    ) -> dict[str, Any] | None: ...

    def find_invitation_by_token(
        self, workspace_id: str, token: str
    ) -> dict[str, Any] | None: ...

    def create_invitation(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]: ...

    def update_invitation(
        self, workspace_id: str, invitation_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def list_permission_overrides(
        self, workspace_id: str
    ) -> tuple[list[dict[str, Any]], bool]: ...

    def save_permission_override(
        self, workspace_id: str, role: str, module_key: str, payload: dict[str, bool]
    ) -> dict[str, Any]: ...

    def list_activity_logs(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]: ...

    def create_activity_log(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...


class SupabaseTeamRepository:
    """Supabase PostgREST repository for Team Management tables."""

    def __init__(self, supabase_url: str, api_key: str, timeout: float = 10.0):
        self.client = SupabaseRestClient(
            supabase_url=supabase_url,
            api_key=api_key,
            timeout=timeout,
        )

    # Members
    def list_members(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]:
        try:
            rows = self.client.select(
                "team_members",
                params={
                    "select": MEMBER_SELECT,
                    "workspace_id": f"eq.{workspace_id}",
                    "order": "joined_at.desc,created_at.desc",
                },
                allow_missing_table=False,
            )
            return rows, True
        except SchemaNotInitializedError:
            return [], False

    def get_member(self, workspace_id: str, member_id: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "team_members",
            params={
                "select": MEMBER_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{member_id}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def find_member_by_email(self, workspace_id: str, email: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "team_members",
            params={
                "select": MEMBER_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "email": f"ilike.{email.strip()}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def create_member(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return self.client.insert(
            "team_members",
            {**payload, "workspace_id": workspace_id},
        )

    def update_member(
        self, workspace_id: str, member_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "team_members",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{member_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None

    def delete_member(self, workspace_id: str, member_id: str) -> bool:
        rows = self.client.delete(
            "team_members",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{member_id}",
            },
        )
        return len(rows) > 0

    # Teams
    def list_teams(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]:
        try:
            rows = self.client.select(
                "teams",
                params={
                    "select": TEAM_SELECT,
                    "workspace_id": f"eq.{workspace_id}",
                    "order": "name.asc",
                },
                allow_missing_table=False,
            )
            return rows, True
        except SchemaNotInitializedError:
            return [], False

    def get_team(self, workspace_id: str, team_id: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "teams",
            params={
                "select": TEAM_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{team_id}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def find_team_by_name(self, workspace_id: str, name: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "teams",
            params={
                "select": TEAM_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "name": f"ilike.{name.strip()}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def create_team(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return self.client.insert(
            "teams",
            {**payload, "workspace_id": workspace_id},
        )

    def update_team(
        self, workspace_id: str, team_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "teams",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{team_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None

    def delete_team(self, workspace_id: str, team_id: str) -> bool:
        rows = self.client.delete(
            "teams",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{team_id}",
            },
        )
        return len(rows) > 0

    # Invitations
    def list_invitations(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]:
        try:
            rows = self.client.select(
                "team_invitations",
                params={
                    "select": INVITATION_SELECT,
                    "workspace_id": f"eq.{workspace_id}",
                    "order": "created_at.desc",
                },
                allow_missing_table=False,
            )
            return rows, True
        except SchemaNotInitializedError:
            return [], False

    def get_invitation(self, workspace_id: str, invitation_id: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "team_invitations",
            params={
                "select": INVITATION_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{invitation_id}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def find_pending_invitation_by_email(
        self, workspace_id: str, email: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "team_invitations",
            params={
                "select": INVITATION_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "email": f"ilike.{email.strip()}",
                "status": "eq.Pending",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def find_invitation_by_token(
        self, workspace_id: str, token: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "team_invitations",
            params={
                "select": INVITATION_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "token": f"eq.{token.strip()}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def create_invitation(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return self.client.insert(
            "team_invitations",
            {**payload, "workspace_id": workspace_id},
        )

    def update_invitation(
        self, workspace_id: str, invitation_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "team_invitations",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{invitation_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None

    # Permissions
    def list_permission_overrides(
        self, workspace_id: str
    ) -> tuple[list[dict[str, Any]], bool]:
        try:
            rows = self.client.select(
                "team_role_permissions",
                params={
                    "select": PERMISSION_SELECT,
                    "workspace_id": f"eq.{workspace_id}",
                },
                allow_missing_table=False,
            )
            return rows, True
        except SchemaNotInitializedError:
            return [], False

    def save_permission_override(
        self, workspace_id: str, role: str, module_key: str, payload: dict[str, bool]
    ) -> dict[str, Any]:
        existing = self.client.select(
            "team_role_permissions",
            params={
                "select": PERMISSION_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "role": f"eq.{role}",
                "module_key": f"eq.{module_key}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        if existing:
            updated = self.client.update(
                "team_role_permissions",
                params={
                    "workspace_id": f"eq.{workspace_id}",
                    "id": f"eq.{existing[0]['id']}",
                },
                payload=payload,
            )
            return updated[0] if updated else existing[0]
        return self.client.insert(
            "team_role_permissions",
            {
                "workspace_id": workspace_id,
                "role": role,
                "module_key": module_key,
                **payload,
            },
        )

    # Activity logs
    def list_activity_logs(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]:
        try:
            rows = self.client.select(
                "team_activity_logs",
                params={
                    "select": ACTIVITY_SELECT,
                    "workspace_id": f"eq.{workspace_id}",
                    "order": "created_at.desc",
                    "limit": "200",
                },
                allow_missing_table=False,
            )
            return rows, True
        except SchemaNotInitializedError:
            return [], False

    def create_activity_log(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        return self.client.insert(
            "team_activity_logs",
            {**payload, "workspace_id": workspace_id},
        )
