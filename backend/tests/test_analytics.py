from datetime import date

from app import create_app
from app.analytics.repository import AnalyticsRawData
from app.analytics.service import AnalyticsService


class InMemoryAnalyticsRepository:
    """Workspace-scoped in-memory data source for analytics tests."""

    def __init__(self, data_by_workspace: dict[str, AnalyticsRawData] | None = None):
        self.data_by_workspace = data_by_workspace or {}

    def fetch_raw_data(self, workspace_id: str) -> AnalyticsRawData:
        return self.data_by_workspace.get(workspace_id, AnalyticsRawData())


def _make_analytics_client(monkeypatch, data_by_workspace: dict[str, AnalyticsRawData]):
    repo = InMemoryAnalyticsRepository(data_by_workspace)

    def fake_from_app_config(cls, config, requested_workspace_id=None):
        ws = requested_workspace_id or "00000000-0000-0000-0000-000000000001"
        return cls(repository=repo, workspace_id=ws, supabase_configured=True)

    monkeypatch.setattr(
        AnalyticsService, "from_app_config", classmethod(fake_from_app_config)
    )

    class TestConfig:
        FLASK_ENV = "testing"
        SECRET_KEY = "test"
        CORS_ORIGINS = "http://localhost:5173"
        DEFAULT_WORKSPACE_ID = "00000000-0000-0000-0000-000000000001"

    return create_app(TestConfig).test_client()


def test_analytics_empty_dataset_handles_missing_history(monkeypatch):
    ws = "00000000-0000-0000-0000-000000000001"
    client = _make_analytics_client(monkeypatch, {ws: AnalyticsRawData()})

    for endpoint in [
        "/api/analytics/overview",
        "/api/analytics/financial",
        "/api/analytics/sales",
        "/api/analytics/customers",
        "/api/analytics/projects",
        "/api/analytics/tasks",
        "/api/analytics/insights",
    ]:
        resp = client.get(f"{endpoint}?range=30d")
        assert resp.status_code == 200, endpoint

    overview = client.get("/api/analytics/overview?range=30d").get_json()
    assert overview["kpis"]["total_revenue"] == 0.0
    assert overview["kpis"]["revenue_growth_pct"] is None
    assert overview["kpis"]["profit_margin_pct"] is None
    assert overview["kpis"]["total_customers"] == 0
    assert overview["insights"] == []


def test_analytics_date_range_validation(monkeypatch):
    ws = "00000000-0000-0000-0000-000000000001"
    client = _make_analytics_client(monkeypatch, {ws: AnalyticsRawData()})

    assert client.get("/api/analytics/overview?range=bogus").status_code == 400
    assert client.get("/api/analytics/overview?range=custom").status_code == 400
    assert (
        client.get(
            "/api/analytics/overview?range=custom&start_date=2026-12-20&end_date=2026-12-10"
        ).status_code
        == 400
    )
    assert (
        client.get(
            "/api/analytics/overview?range=custom&start_date=2026-11-01&end_date=2026-12-13"
        ).status_code
        == 200
    )


def test_analytics_financial_customer_sales_project_task_calculations():
    ws = "00000000-0000-0000-0000-000000000001"
    today = date(2026, 12, 13)
    raw = AnalyticsRawData(
        customers=[
            {
                "id": "c1",
                "full_name": "Alice Mercer",
                "company_name": "Acme Logistics",
                "customer_type": "Enterprise",
                "status": "Active",
                "created_at": "2026-12-02T10:00:00Z",
            },
            {
                "id": "c2",
                "full_name": "Ben Carter",
                "company_name": "Beta Retail",
                "customer_type": "Active Client",
                "status": "Onboarding",
                "created_at": "2026-11-20T10:00:00Z",
            },
            {
                "id": "c3",
                "full_name": "Chloe Diaz",
                "company_name": "Crest Bio",
                "customer_type": "Prospect",
                "status": "Active",
                "created_at": "2026-12-08T10:00:00Z",
            },
        ],
        leads=[
            # Current 30d window (2026-11-14 .. 2026-12-13)
            {
                "id": "l1",
                "customer_id": "c1",
                "title": "Acme Rollout",
                "status": "Won",
                "estimated_value": "10000.00",
                "created_at": "2026-12-01T00:00:00Z",
            },
            {
                "id": "l2",
                "customer_id": None,
                "title": "Lost Deal",
                "status": "Lost",
                "estimated_value": "5000.00",
                "created_at": "2026-12-03T00:00:00Z",
            },
            {
                "id": "l3",
                "customer_id": "c3",
                "title": "Crest Expansion",
                "status": "Negotiation",
                "estimated_value": "7500.50",
                "created_at": "2026-12-09T00:00:00Z",
            },
            # Previous 30d window (2026-10-15 .. 2026-11-13)
            {
                "id": "l4",
                "customer_id": "c2",
                "title": "Old Won",
                "status": "Won",
                "estimated_value": "4000.00",
                "created_at": "2026-11-05T00:00:00Z",
            },
            {
                "id": "l5",
                "customer_id": None,
                "title": "Old Lost 1",
                "status": "Lost",
                "estimated_value": "2000.00",
                "created_at": "2026-11-06T00:00:00Z",
            },
            {
                "id": "l6",
                "customer_id": None,
                "title": "Old Lost 2",
                "status": "Lost",
                "estimated_value": "2000.00",
                "created_at": "2026-11-07T00:00:00Z",
            },
        ],
        invoices=[
            {
                "id": "i1",
                "customer_id": "c1",
                "invoice_number": "INV-0001",
                "status": "Partially Paid",
                "issue_date": "2026-12-01",
                "due_date": "2026-12-05",  # Overdue
                "total_amount": "10000.00",
                "paid_amount": "3000.00",
            },
            {
                "id": "i2",
                "customer_id": "c2",
                "invoice_number": "INV-0002",
                "status": "Sent",
                "issue_date": "2026-12-08",
                "due_date": "2026-12-25",
                "total_amount": "4000.00",
                "paid_amount": "0.00",  # Unpaid! Must NOT count as customer revenue!
            },
        ],
        invoice_payments=[
            # Current 30d: 3000.00 for c1
            {
                "id": "pay1",
                "invoice_id": "i1",
                "amount": "3000.00",
                "payment_date": "2026-12-04",
            },
            # Previous 30d: 2000.00 for c2
            {
                "id": "pay0",
                "invoice_id": "i2",
                "amount": "2000.00",
                "payment_date": "2026-11-01",
            },
        ],
        expenses=[
            {
                "id": "exp1",
                "category": "Software & Tools",
                "amount": "1200.00",
                "expense_date": "2026-12-05",
            },
            {
                "id": "exp0",
                "category": "Marketing",
                "amount": "800.00",
                "expense_date": "2026-11-02",
            },
        ],
        projects=[
            {
                "id": "p1",
                "customer_id": "c1",
                "name": "Acme Launch",
                "status": "In Progress",
                "deadline": "2026-12-10",  # Delayed
                "progress_percentage": 0,
                "created_at": "2026-12-01T00:00:00Z",
                "updated_at": "2026-12-10T00:00:00Z",
            },
            {
                "id": "p2",
                "customer_id": "c2",
                "name": "Beta Setup",
                "status": "Completed",
                "deadline": "2026-11-30",
                "progress_percentage": 100,
                "created_at": "2026-11-18T00:00:00Z",
                "updated_at": "2026-11-28T00:00:00Z",
            },
        ],
        tasks=[
            {
                "id": "t1",
                "project_id": "p1",
                "title": "Task A",
                "status": "Completed",
                "priority": "High",
                "due_date": "2026-12-05",
                "completed_at": "2026-12-04T00:00:00Z",
                "created_at": "2026-12-01T00:00:00Z",
            },
            {
                "id": "t2",
                "project_id": "p1",
                "title": "Task B",
                "status": "Todo",
                "priority": "Urgent",
                "due_date": "2026-12-06",  # Overdue
                "completed_at": None,
                "created_at": "2026-12-02T00:00:00Z",
            },
            {
                "id": "t3",
                "project_id": "p1",
                "title": "Task C",
                "status": "In Progress",
                "priority": "Medium",
                "due_date": "2026-12-20",
                "completed_at": None,
                "created_at": "2026-12-03T00:00:00Z",
            },
        ],
    )

    service = AnalyticsService(
        repository=InMemoryAnalyticsRepository({ws: raw}),
        workspace_id=ws,
        supabase_configured=True,
    )
    payload = service.get_overview(range_preset="30d", today=today)

    # Financial: revenue = 3000 (from payment), NOT 14000 (invoice totals)!
    kpis = payload["kpis"]
    assert kpis["total_revenue"] == 3000.0
    assert kpis["previous_revenue"] == 2000.0
    assert kpis["revenue_growth_pct"] == 50.0
    assert kpis["total_expenses"] == 1200.0
    assert kpis["expenses_growth_pct"] == 50.0
    assert kpis["net_profit"] == 1800.0
    assert kpis["profit_margin_pct"] == 60.0
    # Outstanding: (10000 - 3000) + (4000 - 0) = 11000
    assert kpis["outstanding_invoices"] == 11000.0

    # Sales: 3 leads in period (Won=1, Lost=1 -> 50.0%; prev Won=1, Lost=2 -> 33.3%)
    sales = payload["sales"]
    assert sales["total_opportunities"] == 3
    assert sales["active_opportunities"] == 1
    assert sales["active_pipeline_value"] == 7500.5
    assert sales["won_opportunities"] == 1
    assert sales["lost_opportunities"] == 1
    assert sales["conversion_rate"] == 50.0
    assert sales["previous_conversion_rate"] == 33.3
    assert sales["lead_to_customer_rate"] == 66.7

    # Customers: 3 new in 30d window; top customer revenue strictly from payments in period (only c1=$3000, NOT unpaid i2)
    cust = payload["customers"]
    assert cust["total_customers"] == 3
    assert cust["new_customers"] == 3
    assert len(cust["top_customers_by_revenue"]) == 1
    assert cust["top_customers_by_revenue"][0]["customer_id"] == "c1"
    assert cust["top_customers_by_revenue"][0]["collected_revenue"] == 3000.0

    # Projects & Tasks: p1 has 1/3 completed -> 33%, delayed=1; tasks 1/3 -> 33.3%, overdue=1
    proj = payload["projects"]
    assert proj["total_projects"] == 2
    assert proj["delayed_projects"] == 1
    p1_comp = next(p for p in proj["progress_comparisons"] if p["id"] == "p1")
    assert p1_comp["progress_percentage"] == 33
    assert p1_comp["progress_source"] == "tasks"

    tasks = payload["tasks"]
    assert tasks["total_tasks"] == 3
    assert tasks["completed_tasks"] == 1
    assert tasks["overdue_tasks"] == 1
    assert tasks["completion_rate"] == 33.3

    # Grounded rule-based insights generated with real IDs
    insight_ids = {ins["id"] for ins in payload["insights"]}
    assert "revenue-growth-up" in insight_ids
    assert "expenses-increased" in insight_ids
    assert "overdue-invoices-attention" in insight_ids
    assert "sales-conversion-shift" in insight_ids
    assert "delayed-projects-alert" in insight_ids
    assert "overdue-tasks-alert" in insight_ids


def test_analytics_workspace_isolation(monkeypatch):
    ws_a = "11111111-1111-1111-1111-111111111111"
    ws_b = "22222222-2222-2222-2222-222222222222"
    today_iso = date.today().isoformat()
    raw_a = AnalyticsRawData(
        customers=[{"id": "c1", "full_name": "Tenant A", "created_at": f"{today_iso}T00:00:00Z"}],
        invoice_payments=[{"id": "p1", "invoice_id": "i1", "amount": "900.00", "payment_date": today_iso}],
    )
    client = _make_analytics_client(monkeypatch, {ws_a: raw_a})

    ov_a = client.get("/api/analytics/overview", headers={"X-Workspace-Id": ws_a}).get_json()
    ov_b = client.get("/api/analytics/overview", headers={"X-Workspace-Id": ws_b}).get_json()

    assert ov_a["kpis"]["total_customers"] == 1
    assert ov_a["kpis"]["total_revenue"] == 900.0
    assert ov_b["kpis"]["total_customers"] == 0
    assert ov_b["kpis"]["total_revenue"] == 0.0
