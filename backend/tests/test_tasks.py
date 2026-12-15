from datetime import date, datetime, timezone
import uuid

from app import create_app
from app.dashboard.repository import DashboardRawData
from app.dashboard.service import DashboardService
from app.projects.service import ProjectsService
from app.tasks.service import TasksService
from tests.test_crm import InMemoryCrmRepository
from tests.test_projects import InMemoryProjectsRepository


class InMemoryTasksRepository:
    """In-memory workspace-scoped repository for testing TasksService & routes."""

    def __init__(self, shared_projects_repo: InMemoryProjectsRepository | None = None):
        self.tasks: list[dict] = (
            shared_projects_repo.tasks if shared_projects_repo is not None else []
        )

    def list_tasks(
        self,
        workspace_id,
        status="",
        priority="",
        project_id="",
        customer_id="",
    ):
        rows = [t for t in self.tasks if t["workspace_id"] == workspace_id]
        if status:
            rows = [t for t in rows if t["status"] == status]
        if priority:
            rows = [t for t in rows if t["priority"] == priority]
        if project_id:
            rows = [t for t in rows if t.get("project_id") == project_id]
        if customer_id:
            rows = [t for t in rows if t.get("customer_id") == customer_id]
        return list(reversed(rows))

    def get_task(self, workspace_id, task_id):
        for t in self.tasks:
            if t["workspace_id"] == workspace_id and t["id"] == task_id:
                return t
        return None

    def create_task(self, workspace_id, payload):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.tasks.append(row)
        return row

    def update_task(self, workspace_id, task_id, payload):
        row = self.get_task(workspace_id, task_id)
        if not row:
            return None
        row.update(payload)
        row["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        return row

    def delete_task(self, workspace_id, task_id):
        before = len(self.tasks)
        self.tasks[:] = [
            t
            for t in self.tasks
            if not (t["workspace_id"] == workspace_id and t["id"] == task_id)
        ]
        return len(self.tasks) < before

    def list_tasks_by_project(self, workspace_id, project_id):
        return [
            t
            for t in self.tasks
            if t["workspace_id"] == workspace_id and t.get("project_id") == project_id
        ]


def _make_tasks_client(monkeypatch):
    proj_repo = InMemoryProjectsRepository()
    crm_repo = InMemoryCrmRepository()
    tasks_repo = InMemoryTasksRepository(shared_projects_repo=proj_repo)

    def fake_tasks_from_app_config(cls, config, requested_workspace_id=None):
        ws = requested_workspace_id or "00000000-0000-0000-0000-000000000001"
        return cls(
            repository=tasks_repo,
            projects_repository=proj_repo,
            crm_repository=crm_repo,
            workspace_id=ws,
            supabase_configured=True,
        )

    def fake_projects_from_app_config(cls, config, requested_workspace_id=None):
        ws = requested_workspace_id or "00000000-0000-0000-0000-000000000001"
        return cls(
            repository=proj_repo,
            crm_repository=crm_repo,
            workspace_id=ws,
            supabase_configured=True,
        )

    monkeypatch.setattr(
        TasksService, "from_app_config", classmethod(fake_tasks_from_app_config)
    )
    monkeypatch.setattr(
        ProjectsService, "from_app_config", classmethod(fake_projects_from_app_config)
    )

    class TestConfig:
        FLASK_ENV = "testing"
        SECRET_KEY = "test"
        CORS_ORIGINS = "http://localhost:5173"
        DEFAULT_WORKSPACE_ID = "00000000-0000-0000-0000-000000000001"

    return create_app(TestConfig).test_client(), tasks_repo, proj_repo, crm_repo


def test_tasks_crud_validation_filtering_and_status_transitions(monkeypatch):
    client, _, proj_repo, crm_repo = _make_tasks_client(monkeypatch)
    ws = "00000000-0000-0000-0000-000000000001"

    customer = crm_repo.create_customer(
        ws,
        {
            "full_name": "Clara Vance",
            "company_name": "Northwind Labs",
            "email": "clara@northwind.test",
            "phone": "",
            "website": "",
            "customer_type": "Active Client",
            "status": "Active",
            "address": "",
            "notes": "",
        },
    )
    project = proj_repo.create_project(
        ws,
        {
            "customer_id": customer["id"],
            "opportunity_id": None,
            "name": "Northwind Portal",
            "description": "Client onboarding portal",
            "start_date": "2026-12-01",
            "deadline": "2026-12-30",
            "budget": "10000.00",
            "status": "In Progress",
            "priority": "High",
            "progress_percentage": 20,
            "notes": "",
        },
    )

    # Validation: empty title rejected
    assert client.post("/api/tasks", json={"title": "   "}).status_code == 400

    # Validation: due_date earlier than start_date rejected
    bad_dates = client.post(
        "/api/tasks",
        json={
            "title": "Invalid schedule",
            "start_date": "2026-12-20",
            "due_date": "2026-12-10",
        },
    )
    assert bad_dates.status_code == 400

    # Validation: invalid status / priority rejected
    assert (
        client.post(
            "/api/tasks",
            json={"title": "Bad status", "status": "Blocked"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/tasks",
            json={"title": "Bad priority", "priority": "Critical"},
        ).status_code
        == 400
    )

    # Create task linked to project (auto-inherits customer_id)
    create_resp = client.post(
        "/api/tasks",
        json={
            "title": "Configure SSO login",
            "description": "Set up workspace SAML configuration",
            "project_id": project["id"],
            "status": "Todo",
            "priority": "Urgent",
            "start_date": "2026-12-02",
            "due_date": "2026-12-10",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.get_json()["data"]
    tid = created["id"]
    assert created["project_id"] == project["id"]
    assert created["customer_id"] == customer["id"]
    assert created["project_name"] == "Northwind Portal"
    assert created["customer_name"] == "Clara Vance"
    assert created["completed_at"] is None

    # Detail endpoint includes linked project and customer
    detail_resp = client.get(f"/api/tasks/{tid}")
    assert detail_resp.status_code == 200
    detail = detail_resp.get_json()["data"]
    assert detail["task"]["id"] == tid
    assert detail["project"]["name"] == "Northwind Portal"
    assert detail["customer"]["full_name"] == "Clara Vance"

    # Dedicated status transition sets completed_at and syncs progress
    status_resp = client.patch(
        f"/api/tasks/{tid}/status",
        json={"status": "Completed"},
    )
    assert status_resp.status_code == 200
    status_payload = status_resp.get_json()
    assert status_payload["previous_status"] == "Todo"
    assert status_payload["data"]["status"] == "Completed"
    assert status_payload["data"]["completed_at"] is not None
    assert status_payload["project_progress_synced"] is True

    # Moving back out of Completed clears completed_at
    reopen_resp = client.patch(
        f"/api/tasks/{tid}/status",
        json={"status": "In Review"},
    )
    assert reopen_resp.status_code == 200
    assert reopen_resp.get_json()["data"]["completed_at"] is None

    # Search, priority, project, and sorting filters
    client.post(
        "/api/tasks",
        json={"title": "Draft user guide", "priority": "Low", "status": "Todo"},
    )
    filtered = client.get(
        f"/api/tasks?search=SSO&priority=Urgent&project_id={project['id']}&sort_by=priority&sort_dir=desc"
    ).get_json()
    assert filtered["meta"]["total"] == 1
    assert filtered["data"][0]["id"] == tid

    # Delete task removes only task, never project/customer
    assert client.delete(f"/api/tasks/{tid}").status_code == 200
    assert client.get(f"/api/tasks/{tid}").status_code == 404
    assert client.get(f"/api/projects/{project['id']}").status_code == 200


def test_task_progress_integration_and_deleted_task_exclusion(monkeypatch):
    client, _, proj_repo, crm_repo = _make_tasks_client(monkeypatch)
    ws = "00000000-0000-0000-0000-000000000001"

    customer = crm_repo.create_customer(
        ws,
        {
            "full_name": "Evan Brooks",
            "company_name": "Helios Corp",
            "email": "",
            "phone": "",
            "website": "",
            "customer_type": "Prospect",
            "status": "Active",
            "address": "",
            "notes": "",
        },
    )
    # Project created with manual progress 30% and zero tasks initially
    proj_resp = client.post(
        "/api/projects",
        json={
            "name": "Helios Launch",
            "customer_id": customer["id"],
            "progress_percentage": 30,
        },
    )
    pid = proj_resp.get_json()["data"]["id"]

    # Zero tasks -> manual progress preserved
    detail_empty = client.get(f"/api/projects/{pid}").get_json()["data"]
    assert detail_empty["project"]["progress_percentage"] == 30
    assert detail_empty["task_summary"]["progress_source"] == "manual"
    assert detail_empty["task_summary"]["total_tasks"] == 0

    # Add two tasks: 1 Completed, 1 Todo -> 50%
    t1 = client.post(
        "/api/tasks",
        json={"title": "Task 1", "project_id": pid, "status": "Completed"},
    ).get_json()["data"]
    t2 = client.post(
        "/api/tasks",
        json={"title": "Task 2", "project_id": pid, "status": "Todo"},
    ).get_json()["data"]

    detail_two = client.get(f"/api/projects/{pid}").get_json()["data"]
    assert detail_two["task_summary"]["total_tasks"] == 2
    assert detail_two["task_summary"]["completed_tasks"] == 1
    assert detail_two["task_summary"]["progress_source"] == "tasks"
    assert detail_two["project"]["progress_percentage"] == 50

    # Projects list and overview also use task-based progress
    proj_list = client.get("/api/projects").get_json()["data"]
    assert proj_list[0]["progress_percentage"] == 50
    assert proj_list[0]["task_summary"]["total_tasks"] == 2
    assert client.get("/api/projects/overview").get_json()["overall_completion_percentage"] == 50.0

    # Delete the Completed task -> remaining 1 Todo -> 0% (deleted task not counted!)
    assert client.delete(f"/api/tasks/{t1['id']}").status_code == 200
    detail_after_del_done = client.get(f"/api/projects/{pid}").get_json()["data"]
    assert detail_after_del_done["task_summary"]["total_tasks"] == 1
    assert detail_after_del_done["task_summary"]["completed_tasks"] == 0
    assert detail_after_del_done["project"]["progress_percentage"] == 0

    # Complete remaining task -> 100%, then delete it -> 0 tasks and 0% progress
    assert (
        client.patch(
            f"/api/tasks/{t2['id']}/status", json={"status": "Completed"}
        ).status_code
        == 200
    )
    assert client.get(f"/api/projects/{pid}").get_json()["data"]["project"]["progress_percentage"] == 100

    assert client.delete(f"/api/tasks/{t2['id']}").status_code == 200
    detail_after_all_deleted = client.get(f"/api/projects/{pid}").get_json()["data"]
    assert detail_after_all_deleted["task_summary"]["total_tasks"] == 0
    assert detail_after_all_deleted["project"]["progress_percentage"] == 0


def test_tasks_overview_and_overdue_calculations():
    overview = TasksService.compute_overview(
        [
            {"id": "t1", "status": "Todo", "due_date": "2026-12-10"},
            {"id": "t2", "status": "In Progress", "due_date": "2026-12-12"},
            {"id": "t3", "status": "In Review", "due_date": "2026-12-15"},
            {"id": "t4", "status": "Completed", "due_date": "2026-12-01"},
            {"id": "t5", "status": "Todo", "due_date": None},
        ],
        today=date(2026, 12, 13),
    )
    assert overview == {
        "total_tasks": 5,
        "todo_tasks": 2,
        "in_progress_tasks": 1,
        "in_review_tasks": 1,
        "completed_tasks": 1,
        "pending_tasks": 4,
        "overdue_tasks": 2,
        "completion_rate": 20.0,
    }


def test_tasks_workspace_isolation(monkeypatch):
    client, _, _, _ = _make_tasks_client(monkeypatch)
    ws_a = "11111111-1111-1111-1111-111111111111"
    ws_b = "22222222-2222-2222-2222-222222222222"

    task_a = client.post(
        "/api/tasks",
        headers={"X-Workspace-Id": ws_a},
        json={"title": "Workspace A Task"},
    ).get_json()["data"]

    assert (
        client.get(
            f"/api/tasks/{task_a['id']}", headers={"X-Workspace-Id": ws_b}
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/tasks/{task_a['id']}/status",
            headers={"X-Workspace-Id": ws_b},
            json={"status": "Completed"},
        ).status_code
        == 404
    )
    assert (
        client.get("/api/tasks/overview", headers={"X-Workspace-Id": ws_b})
        .get_json()["total_tasks"]
        == 0
    )


def test_dashboard_overview_includes_real_tasks_summary():
    class TaskDashboardDataSource:
        def fetch_raw_data(self):
            return DashboardRawData(
                tasks=[
                    {"id": "t1", "title": "Overdue todo", "status": "Todo", "due_date": "2026-12-10"},
                    {"id": "t2", "title": "Active build", "status": "In Progress", "due_date": "2026-12-20"},
                    {"id": "t3", "title": "QA check", "status": "In Review", "due_date": "2026-12-12"},
                    {"id": "t4", "title": "Done item", "status": "Completed", "due_date": "2026-12-05"},
                ]
            )

    service = DashboardService(
        data_source=TaskDashboardDataSource(),
        supabase_configured=True,
    )
    overview = service.get_overview(today=date(2026, 12, 13))
    assert overview["pending_tasks"] == 3
    assert overview["tasks_summary"] == {
        "total_tasks": 4,
        "pending_tasks": 3,
        "todo_tasks": 1,
        "in_progress_tasks": 1,
        "in_review_tasks": 1,
        "completed_tasks": 1,
        "overdue_tasks": 2,
    }
    alert_categories = [a["category"] for a in overview["attention_alerts"]]
    assert "overdue_task" in alert_categories


def test_supabase_client_distinguishes_schema_cache_missing_table_and_404(monkeypatch):
    import io
    from urllib import error as urllib_error
    import pytest
    from app.supabase_client import (
        DatabaseUnavailableError,
        SchemaNotInitializedError,
        SupabaseRestClient,
    )

    def make_http_error(code: int, body: str):
        return urllib_error.HTTPError(
            url="https://example.supabase.co/rest/v1/tasks",
            code=code,
            msg="Error",
            hdrs={},
            fp=io.BytesIO(body.encode("utf-8")),
        )

    client = SupabaseRestClient("https://example.supabase.co", "sb_secret_test")

    # 1. PGRST205 schema cache miss raises SchemaNotInitializedError with cache guidance
    def raise_pgrst205(req, timeout=12.0):
        raise make_http_error(
            404,
            '{"code":"PGRST205","message":"Could not find the table \'public.tasks\' in the schema cache"}',
        )

    monkeypatch.setattr("app.supabase_client.urllib_request.urlopen", raise_pgrst205)
    with pytest.raises(SchemaNotInitializedError) as exc_info:
        client.select("tasks", {"select": "*"})
    assert "schema cache" in str(exc_info.value)
    assert client.select("tasks", {"select": "*"}, allow_missing_table=True) == []

    # 2. PostgreSQL 42P01 missing relation raises SchemaNotInitializedError
    def raise_42p01(req, timeout=12.0):
        raise make_http_error(
            404,
            '{"code":"42P01","message":"relation \\"public.tasks\\" does not exist"}',
        )

    monkeypatch.setattr("app.supabase_client.urllib_request.urlopen", raise_42p01)
    with pytest.raises(SchemaNotInitializedError) as exc_info:
        client.select("tasks", {"select": "*"})
    assert "has not been created yet" in str(exc_info.value)

    # 3. Generic 404 without PGRST205 or 42P01 is NOT misinterpreted as missing table
    def raise_generic_404(req, timeout=12.0):
        raise make_http_error(404, '{"message":"Not found"}')

    monkeypatch.setattr("app.supabase_client.urllib_request.urlopen", raise_generic_404)
    with pytest.raises(DatabaseUnavailableError) as exc_info:
        client.select("tasks", {"select": "*"})
    assert not isinstance(exc_info.value, SchemaNotInitializedError)
    assert "HTTP 404" in str(exc_info.value)
