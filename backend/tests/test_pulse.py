from datetime import date, timedelta
import uuid

from app import create_app
from app.analytics.repository import AnalyticsRawData
from app.pulse.repository import PulseDomainData
from app.pulse.service import PulseService
from app.supabase_client import SchemaNotInitializedError
from tests.test_dashboard import InMemoryDashboardDataSource
from app.dashboard.repository import DashboardRawData
from app.dashboard.service import DashboardService


class InMemoryPulseRepository:
    def __init__(
        self,
        domain_by_ws: dict[str, PulseDomainData] | None = None,
        *,
        persistence_ready: bool = True,
    ):
        self.domain_by_ws = domain_by_ws or {}
        self.persistence_ready = persistence_ready
        self.alerts_by_ws: dict[str, dict[str, dict]] = {}

    def fetch_domain_data(self, workspace_id: str) -> PulseDomainData:
        return self.domain_by_ws.get(workspace_id, PulseDomainData())

    def list_alerts(self, workspace_id: str) -> tuple[list[dict], bool]:
        if not self.persistence_ready:
            return [], False
        rows = list(self.alerts_by_ws.get(workspace_id, {}).values())
        return [dict(r) for r in rows], True

    def get_alert(self, workspace_id: str, alert_id: str) -> dict | None:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'pulse_alerts' missing.")
        row = self.alerts_by_ws.get(workspace_id, {}).get(alert_id)
        return dict(row) if row else None

    def insert_alert(self, workspace_id: str, payload: dict) -> dict:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'pulse_alerts' missing.")
        ws_store = self.alerts_by_ws.setdefault(workspace_id, {})
        alert_id = str(uuid.uuid4())
        row = {
            **payload,
            "id": alert_id,
            "workspace_id": workspace_id,
            "created_at": payload.get("first_detected_at"),
            "updated_at": payload.get("last_detected_at"),
        }
        ws_store[alert_id] = row
        return dict(row)

    def update_alert(self, workspace_id: str, alert_id: str, payload: dict) -> dict | None:
        ws_store = self.alerts_by_ws.get(workspace_id, {})
        existing = ws_store.get(alert_id)
        if not existing:
            return None
        updated = {**existing, **payload}
        ws_store[alert_id] = updated
        return dict(updated)


def _patch_pulse_app(monkeypatch, repo: InMemoryPulseRepository):
    def fake_from_app_config(cls, config, requested_workspace_id=None):
        from app.customers.service import CrmValidationError
        from app.supabase_client import DEFAULT_WORKSPACE_ID, resolve_workspace_id

        try:
            ws = resolve_workspace_id(
                requested_workspace_id,
                str(config.get("DEFAULT_WORKSPACE_ID", DEFAULT_WORKSPACE_ID)),
            )
        except ValueError as exc:
            raise CrmValidationError("X-Workspace-Id must be a valid UUID.") from exc

        return cls(
            repository=repo,
            workspace_id=ws,
            supabase_configured=True,
        )

    monkeypatch.setattr(PulseService, "from_app_config", classmethod(fake_from_app_config))
    app = create_app()
    app.config["TESTING"] = True
    return app.test_client()


def test_pulse_empty_workspace_returns_no_data_health_score(monkeypatch):
    repo = InMemoryPulseRepository()
    client = _patch_pulse_app(monkeypatch, repo)

    resp = client.get("/api/pulse/overview")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["health"]["score"] is None
    assert body["health"]["band"] == "No Data"
    assert len(body["health"]["pillars"]) == 4
    assert body["alerts"] == []
    assert body["summary"]["total_open"] == 0
    assert body["alerts_persistence_ready"] is True


def test_pulse_detects_all_risks_deduplicates_and_auto_resolves(monkeypatch):
    ws = "00000000-0000-0000-0000-000000000001"
    today = date.today()
    cust_id = "11111111-1111-1111-1111-111111111111"
    inv_id = "22222222-2222-2222-2222-222222222222"
    proj_id = "33333333-3333-3333-3333-333333333333"
    task_id = "44444444-4444-4444-4444-444444444444"
    lead_id = "55555555-5555-5555-5555-555555555555"
    fu_id = "66666666-6666-6666-6666-666666666666"

    domain = PulseDomainData(
        analytics=AnalyticsRawData(
            customers=[{"id": cust_id, "full_name": "Ada", "company_name": "Acme Corp"}],
            leads=[
                {
                    "id": lead_id,
                    "customer_id": cust_id,
                    "title": "Annual Contract",
                    "status": "Negotiation",
                    "estimated_value": "8000.00",
                    "expected_close_date": (today - timedelta(days=5)).isoformat(),
                    "created_at": (today - timedelta(days=20)).isoformat(),
                    "updated_at": (today - timedelta(days=2)).isoformat(),
                }
            ],
            projects=[
                {
                    "id": proj_id,
                    "customer_id": cust_id,
                    "name": "Core Rollout",
                    "status": "In Progress",
                    "priority": "High",
                    "deadline": (today - timedelta(days=3)).isoformat(),
                    "progress_percentage": 40,
                }
            ],
            tasks=[
                {
                    "id": task_id,
                    "project_id": proj_id,
                    "title": "Finalize SSO",
                    "status": "In Progress",
                    "priority": "Urgent",
                    "due_date": (today - timedelta(days=4)).isoformat(),
                }
            ],
            invoices=[
                {
                    "id": inv_id,
                    "customer_id": cust_id,
                    "invoice_number": "INV-9001",
                    "status": "Overdue",
                    "due_date": (today - timedelta(days=20)).isoformat(),
                    "total_amount": "6000.00",
                    "paid_amount": "1000.00",
                }
            ],
            invoice_payments=[],
            expenses=[
                {
                    "id": "77777777-7777-7777-7777-777777777777",
                    "amount": "1200.00",
                    "expense_date": today.isoformat(),
                }
            ],
        ),
        follow_ups=[
            {
                "id": fu_id,
                "customer_id": cust_id,
                "title": "Q4 Renewal Call",
                "status": "Pending",
                "due_date": (today - timedelta(days=4)).isoformat(),
            }
        ],
    )

    repo = InMemoryPulseRepository({ws: domain})
    client = _patch_pulse_app(monkeypatch, repo)

    first = client.get("/api/pulse/overview")
    assert first.status_code == 200
    body1 = first.get_json()
    assert body1["health"]["score"] < 70
    assert body1["summary"]["by_severity"]["Critical"] >= 3  # overdue inv (>=14d), high proj late, urgent task late
    rule_codes = {a["rule_code"] for a in body1["alerts"]}
    assert {
        "FINANCE_OVERDUE_INVOICE",
        "FINANCE_MONTHLY_DEFICIT",
        "PROJECT_DELAYED",
        "TASK_OVERDUE",
        "SALES_MISSED_EXPECTED_CLOSE",
        "CRM_OVERDUE_FOLLOW_UP",
    }.issubset(rule_codes)

    for alert in body1["alerts"]:
        assert alert["why_it_matters"]
        assert alert["recommended_action"]
        assert alert["module_section"] in {"finance", "projects", "tasks", "sales", "customers"}

    initial_count = len(repo.alerts_by_ws[ws])

    # Second scan must NOT create duplicates
    second = client.post("/api/pulse/scan")
    assert second.status_code == 200
    assert len(repo.alerts_by_ws[ws]) == initial_count

    # Acknowledge task alert and verify state survives rescan
    task_alert = next(a for a in body1["alerts"] if a["rule_code"] == "TASK_OVERDUE")
    ack_resp = client.patch(
        f"/api/pulse/alerts/{task_alert['id']}/status",
        json={"status": "Acknowledged"},
    )
    assert ack_resp.status_code == 200
    assert ack_resp.get_json()["data"]["status"] == "Acknowledged"

    third = client.get("/api/pulse/alerts?include_history=true")
    assert third.status_code == 200
    refreshed_task_alert = next(
        a for a in third.get_json()["data"] if a["id"] == task_alert["id"]
    )
    assert refreshed_task_alert["status"] == "Acknowledged"

    # Resolve underlying task condition -> auto-resolves alert into history
    domain.analytics.tasks[0]["status"] = "Completed"
    fourth = client.get("/api/pulse/overview")
    assert fourth.status_code == 200
    body4 = fourth.get_json()
    assert all(a["id"] != task_alert["id"] for a in body4["alerts"])
    hist_item = next(a for a in body4["history"] if a["id"] == task_alert["id"])
    assert hist_item["status"] == "Resolved"
    assert hist_item["resolved_by"] == "auto"

    # Reopen task -> auto-resolved alert automatically reopens to Active
    domain.analytics.tasks[0]["status"] = "In Progress"
    fifth = client.get("/api/pulse/overview")
    assert fifth.status_code == 200
    reopened = next(a for a in fifth.get_json()["alerts"] if a["id"] == task_alert["id"])
    assert reopened["status"] == "Active"


def test_pulse_missing_schema_fallback_and_workspace_isolation(monkeypatch):
    ws_a = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    ws_b = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
    today = date.today()

    domain_a = PulseDomainData(
        analytics=AnalyticsRawData(
            tasks=[
                {
                    "id": "44444444-4444-4444-4444-444444444444",
                    "title": "Workspace A Overdue",
                    "status": "Todo",
                    "priority": "High",
                    "due_date": (today - timedelta(days=2)).isoformat(),
                }
            ]
        )
    )
    # 1. Missing pulse_alerts table fallback still returns live calculated health & alerts
    unmigrated_repo = InMemoryPulseRepository({ws_a: domain_a}, persistence_ready=False)
    client_unmig = _patch_pulse_app(monkeypatch, unmigrated_repo)

    res = client_unmig.get("/api/pulse/overview", headers={"X-Workspace-Id": ws_a})
    assert res.status_code == 200
    payload = res.get_json()
    assert payload["alerts_persistence_ready"] is False
    assert payload["health"]["score"] is not None
    assert len(payload["alerts"]) == 1

    patch_unmig = client_unmig.patch(
        "/api/pulse/alerts/11111111-1111-1111-1111-111111111111/status",
        headers={"X-Workspace-Id": ws_a},
        json={"status": "Dismissed"},
    )
    assert patch_unmig.status_code == 503
    assert patch_unmig.get_json()["error"]["code"] == "schema_not_initialized"

    # 2. Workspace B cannot view or modify Workspace A alerts
    migrated_repo = InMemoryPulseRepository({ws_a: domain_a}, persistence_ready=True)
    client = _patch_pulse_app(monkeypatch, migrated_repo)

    a_res = client.get("/api/pulse/overview", headers={"X-Workspace-Id": ws_a})
    alert_id = a_res.get_json()["alerts"][0]["id"]

    b_res = client.get("/api/pulse/overview", headers={"X-Workspace-Id": ws_b})
    assert b_res.status_code == 200
    assert b_res.get_json()["alerts"] == []
    assert b_res.get_json()["health"]["score"] is None

    cross_patch = client.patch(
        f"/api/pulse/alerts/{alert_id}/status",
        headers={"X-Workspace-Id": ws_b},
        json={"status": "Dismissed"},
    )
    assert cross_patch.status_code == 404


def test_dashboard_respects_dismissed_pulse_alerts_without_duplication():
    today = date(2026, 12, 14)
    task_id = "44444444-4444-4444-4444-444444444444"
    raw = DashboardRawData(
        tasks=[
            {
                "id": task_id,
                "title": "Follow up",
                "status": "Todo",
                "due_date": "2026-12-10",
            }
        ],
        alerts=[
            {
                "id": "pulse-1",
                "severity": "High",
                "status": "Dismissed",
                "category": "tasks",
                "rule_code": "TASK_OVERDUE",
                "title": "Overdue high task: Follow up",
                "description": "Dismissed",
                "due_date": "2026-12-10",
                "module": "Tasks",
                "record_id": task_id,
            }
        ],
    )
    service = DashboardService(
        data_source=InMemoryDashboardDataSource(raw),
        supabase_configured=True,
    )
    overview = service.get_overview(today=today)
    assert overview["attention_alerts"] == []
