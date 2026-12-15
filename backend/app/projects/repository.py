from typing import Any, Protocol

from app.supabase_client import SupabaseRestClient


class ProjectsRepository(Protocol):
    """Repository interface for workspace-scoped project records."""

    def list_projects(
        self,
        workspace_id: str,
        search: str = "",
        status: str = "",
        customer_id: str = "",
    ) -> list[dict[str, Any]]: ...

    def get_project(
        self, workspace_id: str, project_id: str
    ) -> dict[str, Any] | None: ...

    def find_project_by_opportunity(
        self, workspace_id: str, opportunity_id: str
    ) -> dict[str, Any] | None: ...

    def create_project(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    def update_project(
        self, workspace_id: str, project_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def delete_project(self, workspace_id: str, project_id: str) -> bool: ...

    def list_tasks_for_project(
        self, workspace_id: str, project_id: str
    ) -> list[dict[str, Any]]: ...

    def list_all_tasks(self, workspace_id: str) -> list[dict[str, Any]]: ...


class SupabaseProjectsRepository:
    """Supabase PostgREST implementation of ProjectsRepository."""

    def __init__(self, supabase_url: str, api_key: str, timeout: float = 8.0):
        self.client = SupabaseRestClient(
            supabase_url=supabase_url,
            api_key=api_key,
            timeout=timeout,
        )

    def list_projects(
        self,
        workspace_id: str,
        search: str = "",
        status: str = "",
        customer_id: str = "",
    ) -> list[dict[str, Any]]:
        params: list[tuple[str, str]] = [
            ("select", "*"),
            ("workspace_id", f"eq.{workspace_id}"),
            ("order", "created_at.desc"),
        ]
        if status:
            params.append(("status", f"eq.{status}"))
        if customer_id:
            params.append(("customer_id", f"eq.{customer_id}"))

        rows = self.client.select("projects", params=params)
        if not search:
            return rows

        needle = search.lower()
        return [
            row
            for row in rows
            if needle in str(row.get("name", "")).lower()
            or needle in str(row.get("description", "")).lower()
            or needle in str(row.get("notes", "")).lower()
        ]

    def get_project(
        self, workspace_id: str, project_id: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "projects",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{project_id}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def find_project_by_opportunity(
        self, workspace_id: str, opportunity_id: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "projects",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "opportunity_id": f"eq.{opportunity_id}",
                "limit": "1",
            },
            allow_missing_table=True,
        )
        return rows[0] if rows else None

    def create_project(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        record = {**payload, "workspace_id": workspace_id}
        return self.client.insert("projects", record)

    def update_project(
        self, workspace_id: str, project_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "projects",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{project_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None

    def delete_project(self, workspace_id: str, project_id: str) -> bool:
        rows = self.client.delete(
            "projects",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{project_id}",
            },
        )
        return len(rows) > 0

    def list_tasks_for_project(
        self, workspace_id: str, project_id: str
    ) -> list[dict[str, Any]]:
        """Read tasks linked to this project when Module 05 (Tasks) is available."""
        return self.client.select(
            "tasks",
            params={
                "select": "id,project_id,customer_id,title,description,status,priority,start_date,due_date,completed_at,created_at,updated_at",
                "workspace_id": f"eq.{workspace_id}",
                "project_id": f"eq.{project_id}",
                "order": "created_at.desc",
            },
            allow_missing_table=True,
        )

    def list_all_tasks(self, workspace_id: str) -> list[dict[str, Any]]:
        """Read workspace tasks for project progress aggregation."""
        return self.client.select(
            "tasks",
            params={
                "select": "id,project_id,status,due_date,created_at",
                "workspace_id": f"eq.{workspace_id}",
            },
            allow_missing_table=True,
        )
