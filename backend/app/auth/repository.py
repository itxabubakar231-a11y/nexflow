from typing import Any, Protocol

from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    SchemaNotInitializedError,
    SupabaseRestClient,
)


class AuthRepository(Protocol):
    """Data access contract linking Supabase Auth users to NexFlow workspaces & RBAC."""

    def list_members_by_auth_user(self, auth_user_id: str) -> list[dict[str, Any]]: ...

    def find_members_by_email(self, email: str) -> list[dict[str, Any]]: ...

    def link_member_auth_user(
        self, member_id: str, workspace_id: str, auth_user_id: str
    ) -> dict[str, Any]: ...

    def get_workspace(self, workspace_id: str) -> dict[str, Any] | None: ...

    def list_workspaces_by_ids(self, workspace_ids: list[str]) -> list[dict[str, Any]]: ...

    def create_workspace(
        self, name: str, owner_auth_user_id: str
    ) -> dict[str, Any]: ...

    def list_workspace_members(self, workspace_id: str) -> list[dict[str, Any]]: ...

    def create_member(self, payload: dict[str, Any]) -> dict[str, Any]: ...

    def find_pending_invitation_by_token(self, token: str) -> dict[str, Any] | None: ...

    def find_pending_invitations_by_email(self, email: str) -> list[dict[str, Any]]: ...

    def mark_invitation_accepted(
        self, invitation_id: str, workspace_id: str, accepted_at: str
    ) -> None: ...

    def list_permission_overrides(self, workspace_id: str) -> list[dict[str, Any]]: ...

    def append_activity(self, payload: dict[str, Any]) -> None: ...


class SupabaseAuthRepository:
    """Supabase PostgREST repository for Auth <-> Workspace RBAC resolution."""

    def __init__(self, supabase_url: str, api_key: str, timeout: float = 12.0):
        self.client = SupabaseRestClient(
            supabase_url=supabase_url,
            api_key=api_key,
            timeout=timeout,
        )

    @staticmethod
    def _is_missing_auth_column(exc: Exception) -> bool:
        msg = str(exc).lower()
        return "auth_user_id" in msg and ("42703" in msg or "pgrst204" in msg or "column" in msg)

    def list_members_by_auth_user(self, auth_user_id: str) -> list[dict[str, Any]]:
        try:
            return self.client.select(
                "team_members",
                params={
                    "select": "*",
                    "auth_user_id": f"eq.{auth_user_id}",
                    "order": "created_at.asc",
                },
            )
        except Exception as exc:
            if self._is_missing_auth_column(exc):
                raise SchemaNotInitializedError(
                    "Database migration '0009_auth_workspace_links.sql' has not been applied yet "
                    "(column 'team_members.auth_user_id' missing). Apply it in Supabase SQL Editor first."
                ) from exc
            raise

    def find_members_by_email(self, email: str) -> list[dict[str, Any]]:
        return self.client.select(
            "team_members",
            params={
                "select": "*",
                "email": f"ilike.{email}",
                "order": "created_at.asc",
            },
        )

    def link_member_auth_user(
        self, member_id: str, workspace_id: str, auth_user_id: str
    ) -> dict[str, Any]:
        try:
            rows = self.client.update(
                "team_members",
                params={
                    "id": f"eq.{member_id}",
                    "workspace_id": f"eq.{workspace_id}",
                },
                payload={"auth_user_id": auth_user_id},
            )
            return rows[0] if rows else {}
        except Exception as exc:
            if self._is_missing_auth_column(exc):
                raise SchemaNotInitializedError(
                    "Database migration '0009_auth_workspace_links.sql' has not been applied yet."
                ) from exc
            raise

    def get_workspace(self, workspace_id: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "workspaces",
            params={"select": "*", "id": f"eq.{workspace_id}", "limit": "1"},
            allow_missing_table=True,
        )
        if rows:
            return rows[0]
        if workspace_id == DEFAULT_WORKSPACE_ID:
            return {"id": DEFAULT_WORKSPACE_ID, "name": "NexFlow Workspace"}
        return None

    def list_workspaces_by_ids(self, workspace_ids: list[str]) -> list[dict[str, Any]]:
        if not workspace_ids:
            return []
        joined = ",".join(workspace_ids)
        rows = self.client.select(
            "workspaces",
            params={"select": "*", "id": f"in.({joined})"},
            allow_missing_table=True,
        )
        if not rows and DEFAULT_WORKSPACE_ID in workspace_ids:
            return [{"id": DEFAULT_WORKSPACE_ID, "name": "NexFlow Workspace"}]
        return rows

    def create_workspace(self, name: str, owner_auth_user_id: str) -> dict[str, Any]:
        slug = "-".join(name.lower().split())[:48]
        return self.client.insert(
            "workspaces",
            {
                "name": name,
                "slug": slug,
                "owner_auth_user_id": owner_auth_user_id,
            },
        )

    def list_workspace_members(self, workspace_id: str) -> list[dict[str, Any]]:
        return self.client.select(
            "team_members",
            params={"select": "*", "workspace_id": f"eq.{workspace_id}"},
        )

    def create_member(self, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            return self.client.insert("team_members", payload)
        except Exception as exc:
            if self._is_missing_auth_column(exc):
                raise SchemaNotInitializedError(
                    "Database migration '0009_auth_workspace_links.sql' has not been applied yet."
                ) from exc
            raise

    def find_pending_invitation_by_token(self, token: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "team_invitations",
            params={"select": "*", "token": f"eq.{token}", "limit": "1"},
            allow_missing_table=True,
        )
        return rows[0] if rows else None

    def find_pending_invitations_by_email(self, email: str) -> list[dict[str, Any]]:
        return self.client.select(
            "team_invitations",
            params={
                "select": "*",
                "email": f"ilike.{email}",
                "status": "eq.Pending",
                "order": "created_at.desc",
            },
            allow_missing_table=True,
        )

    def mark_invitation_accepted(
        self, invitation_id: str, workspace_id: str, accepted_at: str
    ) -> None:
        self.client.update(
            "team_invitations",
            params={"id": f"eq.{invitation_id}", "workspace_id": f"eq.{workspace_id}"},
            payload={"status": "Accepted", "accepted_at": accepted_at},
        )

    def list_permission_overrides(self, workspace_id: str) -> list[dict[str, Any]]:
        return self.client.select(
            "team_role_permissions",
            params={"select": "*", "workspace_id": f"eq.{workspace_id}"},
            allow_missing_table=True,
        )

    def append_activity(self, payload: dict[str, Any]) -> None:
        try:
            self.client.insert("team_activity_logs", payload)
        except SchemaNotInitializedError:
            return
