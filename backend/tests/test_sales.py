from datetime import date

from app import create_app
from app.dashboard.repository import DashboardRawData
from app.dashboard.service import DashboardService
from app.sales.service import SalesPipelineService
from tests.test_crm import InMemoryCrmRepository
from tests.test_projects import InMemoryProjectsRepository


def _make_sales_client(monkeypatch):
    repo = InMemoryCrmRepository()
    projects_repo = InMemoryProjectsRepository()

    def fake_from_app_config(cls, config, requested_workspace_id=None):
        ws = requested_workspace_id or "00000000-0000-0000-0000-000000000001"
        return cls(
            repository=repo,
            workspace_id=ws,
            supabase_configured=True,
            projects_repository=projects_repo,
        )

    monkeypatch.setattr(
        SalesPipelineService, "from_app_config", classmethod(fake_from_app_config)
    )

    class TestConfig:
        FLASK_ENV = "testing"
        SECRET_KEY = "test"
        CORS_ORIGINS = "http://localhost:5173"
        DEFAULT_WORKSPACE_ID = "00000000-0000-0000-0000-000000000001"

    return create_app(TestConfig).test_client(), repo


def test_sales_analytics_calculations_and_conversion_rate():
    leads = [
        {"status": "New", "estimated_value": "1000.50"},
        {"status": "Contacted", "estimated_value": "2500.00"},
        {"status": "Interested", "estimated_value": "4000.25"},
        {"status": "Negotiation", "estimated_value": "6500.00"},
        {"status": "Won", "estimated_value": "10000.00"},
        {"status": "Won", "estimated_value": "5000.00"},
        {"status": "Lost", "estimated_value": "99999.00"},
    ]
    analytics = SalesPipelineService.compute_analytics(leads)

    # Active pipeline excludes Won and Lost
    assert analytics["total_active_opportunities"] == 4
    assert analytics["total_active_pipeline_value"] == 14000.75
    assert analytics["won_deals_count"] == 2
    assert analytics["lost_deals_count"] == 1
    assert analytics["won_deal_value"] == 15000.0
    # 2 / (2 + 1) * 100 = 66.7
    assert analytics["conversion_rate"] == 66.7
    assert analytics["deals_by_stage"] == {
        "New": 1,
        "Contacted": 1,
        "Interested": 1,
        "Negotiation": 1,
        "Won": 2,
        "Lost": 1,
    }
    assert analytics["pipeline_value_by_stage"]["Lost"] == 99999.0


def test_sales_conversion_rate_none_when_no_closed_deals():
    analytics = SalesPipelineService.compute_analytics(
        [{"status": "New", "estimated_value": "500.00"}]
    )
    assert analytics["conversion_rate"] is None
    assert analytics["total_active_opportunities"] == 1
    assert analytics["total_active_pipeline_value"] == 500.0


def test_sales_pipeline_endpoints_filtering_sorting_and_stage_persistence(monkeypatch):
    client, repo = _make_sales_client(monkeypatch)
    ws = "00000000-0000-0000-0000-000000000001"

    customer = repo.create_customer(
        ws,
        {
            "full_name": "Elena Gomez",
            "company_name": "SunPeak Energy",
            "email": "elena@sunpeak.io",
            "phone": "+1-555-0101",
            "website": "https://sunpeak.io",
            "customer_type": "Enterprise",
            "status": "Active",
            "address": "",
            "notes": "",
        },
    )
    l1 = repo.create_lead(
        ws,
        {
            "customer_id": customer["id"],
            "title": "Enterprise Rollout",
            "contact_name": "Elena Gomez",
            "company_name": "SunPeak Energy",
            "email": "elena@sunpeak.io",
            "phone": "",
            "source": "Referral",
            "estimated_value": "25000.00",
            "expected_close_date": "2026-12-20",
            "assigned_to": "Founder",
            "follow_up_date": "2026-12-15",
            "status": "Negotiation",
            "notes": "Final legal review",
        },
    )
    l2 = repo.create_lead(
        ws,
        {
            "customer_id": None,
            "title": "Starter Pilot",
            "contact_name": "Sam Lee",
            "company_name": "Lee Studio",
            "email": "",
            "phone": "",
            "source": "Inbound",
            "estimated_value": "3500.00",
            "expected_close_date": "2027-01-15",
            "assigned_to": "",
            "follow_up_date": None,
            "status": "New",
            "notes": "",
        },
    )

    # Pipeline sorted by estimated_value desc
    resp = client.get("/api/sales/pipeline?sort_by=estimated_value&sort_dir=desc")
    assert resp.status_code == 200
    body = resp.get_json()
    assert len(body["opportunities"]) == 2
    assert body["opportunities"][0]["id"] == l1["id"]
    assert body["analytics"]["total_active_pipeline_value"] == 28500.0

    # Search and status filtering
    search_resp = client.get("/api/sales/pipeline?search=SunPeak&status=Negotiation")
    assert search_resp.status_code == 200
    assert len(search_resp.get_json()["opportunities"]) == 1

    # Stage update via drag-and-drop endpoint to Won
    stage_resp = client.patch(
        f"/api/sales/opportunities/{l1['id']}/stage",
        json={"status": "Won"},
    )
    assert stage_resp.status_code == 200
    stage_data = stage_resp.get_json()["data"]
    assert stage_data["opportunity"]["status"] == "Won"
    assert stage_data["transitioned_to_won"] is True

    # Invalid stage rejected
    bad_stage = client.patch(
        f"/api/sales/opportunities/{l2['id']}/stage",
        json={"status": "BogusStage"},
    )
    assert bad_stage.status_code == 400

    # Opportunity detail returns linked customer profile
    detail_resp = client.get(f"/api/sales/opportunities/{l1['id']}")
    assert detail_resp.status_code == 200
    detail = detail_resp.get_json()["data"]
    assert detail["opportunity"]["id"] == l1["id"]
    assert detail["customer"]["company_name"] == "SunPeak Energy"

    # Won deal workflow creates the linked project and keeps invoice deferred
    won_resp = client.post(
        f"/api/sales/opportunities/{l1['id']}/won-actions",
        json={"create_project": True, "create_invoice": True},
    )
    assert won_resp.status_code == 200
    won_data = won_resp.get_json()["data"]
    assert won_data["won_confirmed"] is True
    assert won_data["project_created"] is True
    assert won_data["created_project"]["name"] == "Enterprise Rollout"
    assert won_data["created_project"]["customer_id"] == customer["id"]
    assert won_data["created_project"]["opportunity_id"] == l1["id"]
    assert won_data["invoice_created"] is False
    assert won_data["interaction_logged"] is True
    assert won_data["prepared_handoff"]["invoice_draft"]["amount"] == 25000.0

    # Calling won-actions again for the same opportunity prevents duplicate project (409)
    won_resp_2 = client.post(
        f"/api/sales/opportunities/{l1['id']}/won-actions",
        json={"create_project": True, "create_invoice": False},
    )
    assert won_resp_2.status_code == 409

    # Won actions rejected if lead is not Won
    non_won = client.post(
        f"/api/sales/opportunities/{l2['id']}/won-actions",
        json={"create_project": True},
    )
    assert non_won.status_code == 400


def test_sales_workspace_isolation(monkeypatch):
    client, repo = _make_sales_client(monkeypatch)
    ws_a = "11111111-1111-1111-1111-111111111111"
    ws_b = "22222222-2222-2222-2222-222222222222"

    lead_a = repo.create_lead(
        ws_a,
        {
            "customer_id": None,
            "title": "Tenant A Deal",
            "contact_name": "Alice",
            "company_name": "Alpha",
            "email": "",
            "phone": "",
            "source": "Inbound",
            "estimated_value": "9000.00",
            "expected_close_date": None,
            "assigned_to": "",
            "follow_up_date": None,
            "status": "New",
            "notes": "",
        },
    )

    assert (
        client.get(
            f"/api/sales/opportunities/{lead_a['id']}",
            headers={"X-Workspace-Id": ws_b},
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/sales/opportunities/{lead_a['id']}/stage",
            headers={"X-Workspace-Id": ws_b},
            json={"status": "Won"},
        ).status_code
        == 404
    )
    ws_b_pipeline = client.get(
        "/api/sales/pipeline", headers={"X-Workspace-Id": ws_b}
    ).get_json()
    assert ws_b_pipeline["analytics"]["total_active_opportunities"] == 0


def test_dashboard_overview_includes_accurate_sales_summary():
    class SalesLinkedDashboardDataSource:
        def fetch_raw_data(self):
            return DashboardRawData(
                customers=[{"id": "c1"}, {"id": "c2"}],
                leads=[
                    {"id": "l1", "status": "Interested", "estimated_value": "4000.00"},
                    {"id": "l2", "status": "Negotiation", "estimated_value": "6000.50"},
                    {"id": "l3", "status": "Won", "estimated_value": "12000.00"},
                    {"id": "l4", "status": "Lost", "estimated_value": "50000.00"},
                ],
            )

    service = DashboardService(
        data_source=SalesLinkedDashboardDataSource(),
        supabase_configured=True,
    )
    overview = service.get_overview(today=date(2026, 12, 13))
    assert overview["total_customers"] == 2
    assert overview["sales_summary"] == {
        "active_opportunities": 2,
        "active_pipeline_value": 10000.5,
        "won_opportunities": 1,
        "won_deal_value": 12000.0,
    }
