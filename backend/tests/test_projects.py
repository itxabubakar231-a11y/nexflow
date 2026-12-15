from datetime import date, datetime, timezone
import uuid

from app import create_app
from app.dashboard.repository import DashboardRawData
from app.dashboard.service import DashboardService
from app.projects.service import ProjectsService
from tests.test_crm import InMemoryCrmRepository


class InMemoryProjectsRepository:
    """In-memory workspace-scoped repository for testing ProjectsService & routes."""

    def __init__(self):
        self.projects = []
        self.tasks = []

    def list_projects(self, workspace_id, search="", status="", customer_id=""):
        rows = [p for p in self.projects if p["workspace_id"] == workspace_id]
        if status:
            rows = [p for p in rows if p["status"] == status]
        if customer_id:
            rows = [p for p in rows if p["customer_id"] == customer_id]
        if search:
            q = search.lower()
            rows = [
                p
                for p in rows
                if q in p["name"].lower()
                or q in p.get("description", "").lower()
                or q in p.get("notes", "").lower()
            ]
        return list(reversed(rows))

    def get_project(self, workspace_id, project_id):
        for p in self.projects:
            if p["workspace_id"] == workspace_id and p["id"] == project_id:
                return p
        return None

    def find_project_by_opportunity(self, workspace_id, opportunity_id):
        for p in self.projects:
            if (
                p["workspace_id"] == workspace_id
                and p.get("opportunity_id") == opportunity_id
            ):
                return p
        return None

    def create_project(self, workspace_id, payload):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.projects.append(row)
        return row

    def update_project(self, workspace_id, project_id, payload):
        row = self.get_project(workspace_id, project_id)
        if not row:
            return None
        row.update(payload)
        row["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        return row

    def delete_project(self, workspace_id, project_id):
        before = len(self.projects)
        self.projects = [
            p
            for p in self.projects
            if not (p["workspace_id"] == workspace_id and p["id"] == project_id)
        ]
        return len(self.projects) < before

    def list_tasks_for_project(self, workspace_id, project_id):
        return [
            t
            for t in self.tasks
            if t["workspace_id"] == workspace_id and t["project_id"] == project_id
        ]

    def list_all_tasks(self, workspace_id):
        return [t for t in self.tasks if t["workspace_id"] == workspace_id]


def _make_projects_client(monkeypatch):
    proj_repo = InMemoryProjectsRepository()
    crm_repo = InMemoryCrmRepository()

    def fake_from_app_config(cls, config, requested_workspace_id=None):
        ws = requested_workspace_id or "00000000-0000-0000-0000-000000000001"
        return cls(
            repository=proj_repo,
            crm_repository=crm_repo,
            workspace_id=ws,
            supabase_configured=True,
        )

    monkeypatch.setattr(
        ProjectsService, "from_app_config", classmethod(fake_from_app_config)
    )

    class TestConfig:
        FLASK_ENV = "testing"
        SECRET_KEY = "test"
        CORS_ORIGINS = "http://localhost:5173"
        DEFAULT_WORKSPACE_ID = "00000000-0000-0000-0000-000000000001"

    return create_app(TestConfig).test_client(), proj_repo, crm_repo


def test_projects_crud_validations_and_overview(monkeypatch):
    client, _, crm_repo = _make_projects_client(monkeypatch)
    ws = "00000000-0000-0000-0000-000000000001"

    customer = crm_repo.create_customer(
        ws,
        {
            "full_name": "Nadia Kim",
            "company_name": "Orbit Freight",
            "email": "nadia@orbitfreight.io",
            "phone": "",
            "website": "",
            "customer_type": "Enterprise",
            "status": "Active",
            "address": "",
            "notes": "",
        },
    )
    won_lead = crm_repo.create_lead(
        ws,
        {
            "customer_id": customer["id"],
            "title": "Orbit Implementation",
            "contact_name": "Nadia Kim",
            "company_name": "Orbit Freight",
            "email": "",
            "phone": "",
            "source": "Referral",
            "estimated_value": "18000.00",
            "expected_close_date": "2026-12-20",
            "assigned_to": "",
            "follow_up_date": None,
            "status": "Won",
            "notes": "",
        },
    )
    open_lead = crm_repo.create_lead(
        ws,
        {
            "customer_id": customer["id"],
            "title": "Unwon Lead",
            "contact_name": "Nadia Kim",
            "company_name": "Orbit Freight",
            "email": "",
            "phone": "",
            "source": "Inbound",
            "estimated_value": "5000.00",
            "expected_close_date": None,
            "assigned_to": "",
            "follow_up_date": None,
            "status": "Negotiation",
            "notes": "",
        },
    )

    # Validation: deadline before start_date rejected
    bad_dates = client.post(
        "/api/projects",
        json={
            "name": "Invalid Dates",
            "customer_id": customer["id"],
            "start_date": "2026-12-20",
            "deadline": "2026-12-10",
        },
    )
    assert bad_dates.status_code == 400

    # Validation: negative budget rejected
    bad_budget = client.post(
        "/api/projects",
        json={"name": "Negative Budget", "customer_id": customer["id"], "budget": "-50"},
    )
    assert bad_budget.status_code == 400

    # Validation: non-Won lead cannot be linked
    bad_opp = client.post(
        "/api/projects",
        json={
            "name": "Bad Opp Link",
            "customer_id": customer["id"],
            "opportunity_id": open_lead["id"],
        },
    )
    assert bad_opp.status_code == 400

    # Create valid project linked to Won lead
    created_resp = client.post(
        "/api/projects",
        json={
            "name": "Orbit Onboarding Rollout",
            "description": "Full deployment for Orbit Freight",
            "customer_id": customer["id"],
            "opportunity_id": won_lead["id"],
            "start_date": "2026-12-01",
            "deadline": "2026-12-30",
            "budget": "18000.00",
            "status": "In Progress",
            "priority": "High",
            "progress_percentage": 35,
            "notes": "Kickoff complete",
        },
    )
    assert created_resp.status_code == 201
    created = created_resp.get_json()["data"]
    pid = created["id"]
    assert created["budget"] == 18000.0
    assert created["customer_name"] == "Nadia Kim"
    assert created["company_name"] == "Orbit Freight"

    # Duplicate project for same Won opportunity blocked by default (409)
    dup_resp = client.post(
        "/api/projects",
        json={
            "name": "Duplicate Orbit Rollout",
            "customer_id": customer["id"],
            "opportunity_id": won_lead["id"],
        },
    )
    assert dup_resp.status_code == 409

    # Overview reflects real metrics
    ov = client.get("/api/projects/overview").get_json()
    assert ov["total_projects"] == 1
    assert ov["active_projects"] == 1
    assert ov["planning_projects"] == 0
    assert ov["on_hold_projects"] == 0
    assert ov["completed_projects"] == 0
    assert ov["overall_completion_percentage"] == 35.0

    # Detail view includes task_summary ready for Module 05
    detail = client.get(f"/api/projects/{pid}").get_json()["data"]
    assert detail["project"]["id"] == pid
    assert detail["customer"]["id"] == customer["id"]
    assert detail["opportunity"]["id"] == won_lead["id"]
    assert detail["tasks"] == []
    assert detail["task_summary"]["tasks_module_ready"] is False
    assert detail["task_summary"]["progress_source"] == "manual"

    # Edit project
    upd = client.patch(
        f"/api/projects/{pid}",
        json={"status": "Completed", "progress_percentage": 100},
    )
    assert upd.status_code == 200
    assert upd.get_json()["data"]["status"] == "Completed"

    # Delete project
    del_resp = client.delete(f"/api/projects/{pid}")
    assert del_resp.status_code == 200
    assert client.get(f"/api/projects/{pid}").status_code == 404


def test_project_delayed_calculation_does_not_mark_completed():
    overview = ProjectsService.compute_overview(
        [
            {
                "id": "p1",
                "status": "In Progress",
                "deadline": "2026-12-01",
                "progress_percentage": 60,
            },
            {
                "id": "p2",
                "status": "Completed",
                "deadline": "2026-12-01",
                "progress_percentage": 100,
            },
        ],
        today=date(2026, 12, 13),
    )
    assert overview["total_projects"] == 2
    assert overview["active_projects"] == 1
    assert overview["completed_projects"] == 1
    assert overview["delayed_projects"] == 1
    assert overview["overall_completion_percentage"] == 80.0


def test_projects_workspace_isolation(monkeypatch):
    client, _, crm_repo = _make_projects_client(monkeypatch)
    ws_a = "11111111-1111-1111-1111-111111111111"
    ws_b = "22222222-2222-2222-2222-222222222222"

    cust_a = crm_repo.create_customer(
        ws_a,
        {
            "full_name": "Tenant A",
            "company_name": "Alpha",
            "email": "",
            "phone": "",
            "website": "",
            "customer_type": "Prospect",
            "status": "Active",
            "address": "",
            "notes": "",
        },
    )
    proj_a = client.post(
        "/api/projects",
        headers={"X-Workspace-Id": ws_a},
        json={"name": "Alpha Project", "customer_id": cust_a["id"]},
    ).get_json()["data"]

    assert (
        client.get(
            f"/api/projects/{proj_a['id']}", headers={"X-Workspace-Id": ws_b}
        ).status_code
        == 404
    )
    assert (
        client.get("/api/projects/overview", headers={"X-Workspace-Id": ws_b})
        .get_json()["total_projects"]
        == 0
    )


def test_dashboard_overview_includes_real_projects_summary():
    class ProjectDashboardDataSource:
        def fetch_raw_data(self):
            return DashboardRawData(
                projects=[
                    {"id": "p1", "name": "A", "status": "In Progress", "deadline": "2026-12-05"},
                    {"id": "p2", "name": "B", "status": "Planning", "deadline": "2026-12-20"},
                    {"id": "p3", "name": "C", "status": "On Hold", "deadline": None},
                    {"id": "p4", "name": "D", "status": "Completed", "deadline": "2026-12-01"},
                ]
            )

    service = DashboardService(
        data_source=ProjectDashboardDataSource(),
        supabase_configured=True,
    )
    overview = service.get_overview(today=date(2026, 12, 13))
    assert overview["projects_summary"] == {
        "total_projects": 4,
        "active_projects": 1,
        "planning_projects": 1,
        "on_hold_projects": 1,
        "completed_projects": 1,
        "delayed_projects": 1,
    }
    alert_categories = [a["category"] for a in overview["attention_alerts"]]
    assert "project_delayed" in alert_categories
