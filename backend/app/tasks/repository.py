from typing import Any, Protocol

from app.supabase_client import SupabaseRestClient


class TasksRepository(Protocol):
    """Repository interface for workspace-scoped task records."""

    def list_tasks(
        self,
        workspace_id: str,
        status: str = "",
        priority: str = "",
        project_id: str = "",
        customer_id: str = "",
    ) -> list[dict[str, Any]]: ...

    def get_task(
        self, workspace_id: str, task_id: str
    ) -> dict[str, Any] | None: ...

    def create_task(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    def update_task(
        self, workspace_id: str, task_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def delete_task(self, workspace_id: str, task_id: str) -> bool: ...

    def list_tasks_by_project(
        self, workspace_id: str, project_id: str
    ) -> list[dict[str, Any]]: ...


class SupabaseTasksRepository:
    """Supabase PostgREST implementation of TasksRepository."""

    def __init__(self, supabase_url: str, api_key: str, timeout: float = 8.0):
        self.client = SupabaseRestClient(
            supabase_url=supabase_url,
            api_key=api_key,
            timeout=timeout,
        )

    def list_tasks(
        self,
        workspace_id: str,
        status: str = "",
        priority: str = "",
        project_id: str = "",
        customer_id: str = "",
    ) -> list[dict[str, Any]]:
        params: list[tuple[str, str]] = [
            ("select", "*"),
            ("workspace_id", f"eq.{workspace_id}"),
            ("order", "created_at.desc"),
        ]
        if status:
            params.append(("status", f"eq.{status}"))
        if priority:
            params.append(("priority", f"eq.{priority}"))
        if project_id:
            params.append(("project_id", f"eq.{project_id}"))
        if customer_id:
            params.append(("customer_id", f"eq.{customer_id}"))

        return self.client.select("tasks", params=params)

    def get_task(
        self, workspace_id: str, task_id: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "tasks",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{task_id}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def create_task(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        record = {**payload, "workspace_id": workspace_id}
        return self.client.insert("tasks", record)

    def update_task(
        self, workspace_id: str, task_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "tasks",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{task_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None

    def delete_task(self, workspace_id: str, task_id: str) -> bool:
        rows = self.client.delete(
            "tasks",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{task_id}",
            },
        )
        return len(rows) > 0

    def list_tasks_by_project(
        self, workspace_id: str, project_id: str
    ) -> list[dict[str, Any]]:
        return self.client.select(
            "tasks",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "project_id": f"eq.{project_id}",
                "order": "created_at.desc",
            },
        )
