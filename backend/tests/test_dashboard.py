from datetime import date
import io
import json

from app import create_app
from app.dashboard.repository import (
    DashboardRawData,
    DatabaseUnavailableError,
    SupabaseDashboardDataSource,
    build_supabase_headers,
    is_jwt_key,
    is_supabase_configured,
    resolve_supabase_key,
)
from app.dashboard.service import DashboardService


class InMemoryDashboardDataSource:
    """Test helper data source providing controlled raw records."""

    def __init__(self, raw_data: DashboardRawData):
        self.raw_data = raw_data

    def fetch_raw_data(self) -> DashboardRawData:
        return self.raw_data


class FailingDashboardDataSource:
    """Test helper simulating a Supabase connection failure."""

    def fetch_raw_data(self) -> DashboardRawData:
        raise DatabaseUnavailableError("Simulated connection failure")


def test_dashboard_endpoint_unconfigured_supabase():
    class UnconfiguredConfig:
        FLASK_ENV = "testing"
        SECRET_KEY = "test"
        CORS_ORIGINS = "http://localhost:5173"
        SUPABASE_URL = "your_supabase_project_url"
        SUPABASE_ANON_KEY = "your_supabase_anon_key"
        SUPABASE_SERVICE_ROLE_KEY = "your_supabase_service_role_key"

    app = create_app(UnconfiguredConfig)
    client = app.test_client()

    response = client.get("/api/dashboard/overview")
    assert response.status_code == 200
    payload = response.get_json()

    assert payload["total_customers"] is None
    assert payload["active_projects"] is None
    assert payload["monthly_revenue"] is None
    assert payload["monthly_expenses"] is None
    assert payload["unpaid_invoice_amount"] is None
    assert payload["pending_tasks"] is None
    assert payload["monthly_financial_summary"] == []
    assert payload["recent_activities"] == []
    assert payload["attention_alerts"] == []
    assert payload["data_status"]["database_configured"] is False
    assert payload["data_status"]["database_connected"] is False
    assert payload["data_status"]["mode"] == "unconfigured"


def test_dashboard_endpoint_database_error(monkeypatch):
    class ConfiguredConfig:
        FLASK_ENV = "testing"
        SECRET_KEY = "test"
        CORS_ORIGINS = "http://localhost:5173"
        SUPABASE_URL = "https://example.supabase.co"
        SUPABASE_ANON_KEY = "anon"
        SUPABASE_SERVICE_ROLE_KEY = "service-role"

    def fake_from_app_config(cls, config):
        return cls(data_source=FailingDashboardDataSource(), supabase_configured=True)

    monkeypatch.setattr(DashboardService, "from_app_config", classmethod(fake_from_app_config))

    app = create_app(ConfiguredConfig)
    client = app.test_client()

    response = client.get("/api/dashboard/overview")
    assert response.status_code == 503
    payload = response.get_json()
    assert payload["error"]["code"] == "database_unavailable"
    assert "Simulated connection failure" in payload["error"]["message"]


def test_dashboard_service_empty_database():
    service = DashboardService(
        data_source=InMemoryDashboardDataSource(DashboardRawData()),
        supabase_configured=True,
    )
    overview = service.get_overview(today=date(2026, 12, 13))

    assert overview["total_customers"] == 0
    assert overview["active_projects"] == 0
    assert overview["monthly_revenue"] == 0.0
    assert overview["monthly_expenses"] == 0.0
    assert overview["unpaid_invoice_amount"] == 0.0
    assert overview["pending_tasks"] == 0
    assert overview["monthly_financial_summary"] == []
    assert overview["recent_activities"] == []
    assert overview["attention_alerts"] == []
    assert overview["comparisons"]["monthly_revenue_change_pct"] is None
    assert overview["comparisons"]["monthly_expenses_change_pct"] is None
    assert overview["data_status"]["database_connected"] is True


def test_dashboard_service_calculations_and_six_month_summary():
    raw = DashboardRawData(
        customers=[{"id": "c1"}, {"id": "c2"}, {"id": "c3"}],
        projects=[
            {"id": "p1", "name": "Beta Launch", "status": "in_progress", "due_date": "2026-12-18"},
            {"id": "p2", "name": "Website Refresh", "status": "completed", "due_date": "2026-11-01"},
            {"id": "p3", "name": "Q1 Expansion", "status": "planning", "due_date": "2027-01-20"},
        ],
        finance_entries=[
            {"id": "f1", "type": "income", "amount": "12000.50", "entry_date": "2026-12-03"},
            {"id": "f2", "type": "income", "amount": "3000.00", "entry_date": "2026-12-10"},
            {"id": "f3", "type": "expense", "amount": "5000.00", "entry_date": "2026-12-05"},
            {"id": "f4", "type": "income", "amount": "10000.00", "entry_date": "2026-11-15"},
            {"id": "f5", "type": "expense", "amount": "4000.00", "entry_date": "2026-11-20"},
            {"id": "f6", "type": "income", "amount": "8000.00", "entry_date": "2026-07-08"},
        ],
        invoices=[
            {"id": "i1", "invoice_number": "INV-101", "status": "overdue", "amount": "2500.00", "paid_amount": "500.00", "due_date": "2026-12-01"},
            {"id": "i2", "invoice_number": "INV-102", "status": "sent", "amount": "1250.75", "paid_amount": "0", "due_date": "2026-12-25"},
            {"id": "i3", "invoice_number": "INV-103", "status": "paid", "amount": "4000.00", "paid_amount": "4000.00", "due_date": "2026-11-10"},
        ],
        tasks=[
            {"id": "t1", "title": "Follow up with Acme", "status": "todo", "due_date": "2026-12-10"},
            {"id": "t2", "title": "Prepare pitch deck", "status": "in_progress", "due_date": "2026-12-20"},
            {"id": "t3", "title": "Send contract", "status": "done", "due_date": "2026-12-02"},
        ],
        activities=[
            {
                "id": "a1",
                "type": "customer_added",
                "title": "New customer added",
                "description": "Acme Corp joined NexFlow",
                "module": "Customers",
                "created_at": "2026-12-12T10:00:00Z",
            }
        ],
    )

    service = DashboardService(
        data_source=InMemoryDashboardDataSource(raw),
        supabase_configured=True,
    )
    overview = service.get_overview(today=date(2026, 12, 13))

    assert overview["total_customers"] == 3
    assert overview["active_projects"] == 2
    assert overview["monthly_revenue"] == 15000.5
    assert overview["monthly_expenses"] == 5000.0
    assert overview["unpaid_invoice_amount"] == 3250.75
    assert overview["pending_tasks"] == 2

    assert overview["comparisons"]["monthly_revenue_change_pct"] == 50.0
    assert overview["comparisons"]["monthly_expenses_change_pct"] == 25.0

    summary = overview["monthly_financial_summary"]
    assert len(summary) == 6
    assert [m["month"] for m in summary] == [
        "2026-07",
        "2026-08",
        "2026-09",
        "2026-10",
        "2026-11",
        "2026-12",
    ]
    assert summary[0]["revenue"] == 8000.0
    assert summary[4]["revenue"] == 10000.0
    assert summary[4]["expenses"] == 4000.0
    assert summary[5]["revenue"] == 15000.5
    assert summary[5]["expenses"] == 5000.0

    assert len(overview["recent_activities"]) == 1
    assert overview["recent_activities"][0]["title"] == "New customer added"

    alert_categories = [a["category"] for a in overview["attention_alerts"]]
    assert "overdue_invoice" in alert_categories
    assert "project_deadline" in alert_categories
    assert "overdue_task" in alert_categories


def test_resolve_supabase_key_supports_new_and_legacy_names():
    assert (
        resolve_supabase_key(
            {
                "SUPABASE_SECRET_KEY": "sb_secret_new_key",
                "SUPABASE_SERVICE_ROLE_KEY": "legacy_service_key",
            }
        )
        == "sb_secret_new_key"
    )
    assert (
        resolve_supabase_key(
            {
                "SUPABASE_SECRET_KEY": "your_supabase_secret_key",
                "SUPABASE_SERVICE_ROLE_KEY": "eyJ.legacy.jwt",
            }
        )
        == "eyJ.legacy.jwt"
    )
    assert (
        resolve_supabase_key(
            {
                "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_public_key",
                "SUPABASE_ANON_KEY": "legacy_anon_key",
            }
        )
        == "sb_publishable_public_key"
    )
    assert (
        resolve_supabase_key(
            {
                "SUPABASE_PUBLISHABLE_KEY": "your_supabase_publishable_key",
                "SUPABASE_ANON_KEY": "eyJ.legacy.anon",
            }
        )
        == "eyJ.legacy.anon"
    )
    assert (
        resolve_supabase_key(
            {
                "SUPABASE_SECRET_KEY": "your_supabase_secret_key",
                "SUPABASE_SERVICE_ROLE_KEY": "your_supabase_service_role_key",
            }
        )
        == ""
    )


def test_build_supabase_headers_for_opaque_and_jwt_keys():
    opaque_secret = "sb_secret_example_opaque_key"
    opaque_pub = "sb_publishable_example_opaque_key"
    legacy_jwt = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signature"

    assert is_jwt_key(opaque_secret) is False
    assert is_jwt_key(opaque_pub) is False
    assert is_jwt_key(legacy_jwt) is True

    opaque_headers = build_supabase_headers(opaque_secret)
    assert opaque_headers["apikey"] == opaque_secret
    assert opaque_headers["Accept"] == "application/json"
    assert "Authorization" not in opaque_headers

    pub_headers = build_supabase_headers(opaque_pub)
    assert pub_headers["apikey"] == opaque_pub
    assert "Authorization" not in pub_headers

    jwt_headers = build_supabase_headers(legacy_jwt)
    assert jwt_headers["apikey"] == legacy_jwt
    assert jwt_headers["Authorization"] == f"Bearer {legacy_jwt}"


def test_supabase_data_source_sends_correct_headers(monkeypatch):
    captured_headers = []

    class DummyResponse(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

    def fake_urlopen(req, timeout=5.0):
        captured_headers.append(dict(req.header_items()))
        return DummyResponse(json.dumps([]).encode("utf-8"))

    monkeypatch.setattr("app.supabase_client.urllib_request.urlopen", fake_urlopen)

    opaque_source = SupabaseDashboardDataSource(
        supabase_url="https://example.supabase.co",
        api_key="sb_secret_test_key",
    )
    opaque_source._fetch_table("customers")
    assert captured_headers[-1]["Apikey"] == "sb_secret_test_key"
    assert "Authorization" not in captured_headers[-1]

    legacy_jwt = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig"
    jwt_source = SupabaseDashboardDataSource(
        supabase_url="https://example.supabase.co",
        api_key=legacy_jwt,
    )
    jwt_source._fetch_table("customers")
    assert captured_headers[-1]["Apikey"] == legacy_jwt
    assert captured_headers[-1]["Authorization"] == f"Bearer {legacy_jwt}"


def test_dashboard_service_from_app_config_with_new_secret_key():
    service = DashboardService.from_app_config(
        {
            "SUPABASE_URL": "https://example.supabase.co",
            "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_123",
            "SUPABASE_SECRET_KEY": "sb_secret_456",
        }
    )
    assert service.supabase_configured is True
    assert service.data_source is not None
    assert service.data_source.api_key == "sb_secret_456"
    assert is_supabase_configured("https://example.supabase.co", "your_supabase_secret_key") is False

