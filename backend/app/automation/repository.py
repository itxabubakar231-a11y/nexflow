from typing import Any, Protocol

from app.supabase_client import SchemaNotInitializedError, SupabaseRestClient

WORKFLOW_SELECT = (
    "id,workspace_id,name,description,status,trigger_event,trigger_config,"
    "conditions,actions,else_actions,template_key,requires_confirmation,"
    "execution_count,success_count,failure_count,last_executed_at,created_at,updated_at"
)

EXECUTION_SELECT = (
    "id,workspace_id,workflow_id,workflow_name,trigger_event,trigger_payload,"
    "event_key,status,branch_taken,condition_matched,action_results,error_message,"
    "is_manual,retry_count,parent_execution_id,started_at,completed_at,created_at,updated_at"
)


class AutomationRepository(Protocol):
    """Repository interface for workflow definitions and execution logs."""

    def list_workflows(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]: ...

    def get_workflow(self, workspace_id: str, workflow_id: str) -> dict[str, Any] | None: ...

    def create_workflow(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]: ...

    def update_workflow(
        self, workspace_id: str, workflow_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def delete_workflow(self, workspace_id: str, workflow_id: str) -> bool: ...

    def list_executions(
        self, workspace_id: str, workflow_id: str | None = None
    ) -> tuple[list[dict[str, Any]], bool]: ...

    def get_execution(self, workspace_id: str, execution_id: str) -> dict[str, Any] | None: ...

    def find_execution_by_event_key(
        self, workspace_id: str, workflow_id: str, event_key: str
    ) -> dict[str, Any] | None: ...

    def create_execution(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]: ...

    def update_execution(
        self, workspace_id: str, execution_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def list_pending_follow_ups(self, workspace_id: str) -> list[dict[str, Any]]: ...


class SupabaseAutomationRepository:
    """Supabase PostgREST implementation for Workflow Automation tables."""

    def __init__(self, supabase_url: str, api_key: str, timeout: float = 10.0):
        self.client = SupabaseRestClient(
            supabase_url=supabase_url,
            api_key=api_key,
            timeout=timeout,
        )

    def list_workflows(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]:
        try:
            rows = self.client.select(
                "automation_workflows",
                params={
                    "select": WORKFLOW_SELECT,
                    "workspace_id": f"eq.{workspace_id}",
                    "order": "updated_at.desc,created_at.desc",
                },
                allow_missing_table=False,
            )
            return rows, True
        except SchemaNotInitializedError:
            return [], False

    def get_workflow(self, workspace_id: str, workflow_id: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "automation_workflows",
            params={
                "select": WORKFLOW_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{workflow_id}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def create_workflow(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return self.client.insert(
            "automation_workflows",
            {**payload, "workspace_id": workspace_id},
        )

    def update_workflow(
        self, workspace_id: str, workflow_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "automation_workflows",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{workflow_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None

    def delete_workflow(self, workspace_id: str, workflow_id: str) -> bool:
        rows = self.client.delete(
            "automation_workflows",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{workflow_id}",
            },
        )
        return len(rows) > 0

    def list_executions(
        self, workspace_id: str, workflow_id: str | None = None
    ) -> tuple[list[dict[str, Any]], bool]:
        params: dict[str, str] = {
            "select": EXECUTION_SELECT,
            "workspace_id": f"eq.{workspace_id}",
            "order": "started_at.desc,created_at.desc",
        }
        if workflow_id:
            params["workflow_id"] = f"eq.{workflow_id}"
        try:
            rows = self.client.select(
                "automation_executions",
                params=params,
                allow_missing_table=False,
            )
            return rows, True
        except SchemaNotInitializedError:
            return [], False

    def get_execution(self, workspace_id: str, execution_id: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "automation_executions",
            params={
                "select": EXECUTION_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{execution_id}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def find_execution_by_event_key(
        self, workspace_id: str, workflow_id: str, event_key: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "automation_executions",
            params={
                "select": EXECUTION_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "workflow_id": f"eq.{workflow_id}",
                "event_key": f"eq.{event_key}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def create_execution(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return self.client.insert(
            "automation_executions",
            {**payload, "workspace_id": workspace_id},
        )

    def update_execution(
        self, workspace_id: str, execution_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "automation_executions",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{execution_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None

    def list_pending_follow_ups(self, workspace_id: str) -> list[dict[str, Any]]:
        return self.client.select(
            "follow_ups",
            params={
                "select": "id,customer_id,lead_id,title,due_date,status,notes,created_at",
                "workspace_id": f"eq.{workspace_id}",
                "status": "eq.Pending",
            },
            allow_missing_table=True,
        )
