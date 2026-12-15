from datetime import date, datetime, timezone
import uuid

from app import create_app
from app.customers.service import CrmService
from app.dashboard.repository import DashboardRawData
from app.dashboard.service import DashboardService


class InMemoryCrmRepository:
    """In-memory workspace-scoped repository for testing CRM service and routes."""

    def __init__(self):
        self.customers = []
        self.leads = []
        self.interactions = []
        self.follow_ups = []

    def list_customers(self, workspace_id, search="", customer_type="", status=""):
        rows = [c for c in self.customers if c["workspace_id"] == workspace_id]
        if customer_type:
            rows = [c for c in rows if c["customer_type"] == customer_type]
        if status:
            rows = [c for c in rows if c["status"] == status]
        if search:
            q = search.lower()
            rows = [
                c
                for c in rows
                if q in c["full_name"].lower()
                or q in c["company_name"].lower()
                or q in c["email"].lower()
            ]
        return list(reversed(rows))

    def get_customer(self, workspace_id, customer_id):
        for c in self.customers:
            if c["workspace_id"] == workspace_id and c["id"] == customer_id:
                return c
        return None

    def find_customer_by_email(self, workspace_id, email):
        for c in self.customers:
            if c["workspace_id"] == workspace_id and c["email"].lower() == email.lower():
                return c
        return None

    def create_customer(self, workspace_id, payload):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.customers.append(row)
        return row

    def update_customer(self, workspace_id, customer_id, payload):
        row = self.get_customer(workspace_id, customer_id)
        if not row:
            return None
        row.update(payload)
        row["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        return row

    def delete_customer(self, workspace_id, customer_id):
        before = len(self.customers)
        self.customers = [
            c
            for c in self.customers
            if not (c["workspace_id"] == workspace_id and c["id"] == customer_id)
        ]
        return len(self.customers) < before

    def list_leads(self, workspace_id, search="", status="", customer_id=""):
        rows = [l for l in self.leads if l["workspace_id"] == workspace_id]
        if status:
            rows = [l for l in rows if l["status"] == status]
        if customer_id:
            rows = [l for l in rows if l.get("customer_id") == customer_id]
        if search:
            q = search.lower()
            rows = [
                l
                for l in rows
                if q in l["title"].lower()
                or q in l["contact_name"].lower()
                or q in l["company_name"].lower()
            ]
        return list(reversed(rows))

    def get_lead(self, workspace_id, lead_id):
        for lead in self.leads:
            if lead["workspace_id"] == workspace_id and lead["id"] == lead_id:
                return lead
        return None

    def create_lead(self, workspace_id, payload):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.leads.append(row)
        return row

    def update_lead(self, workspace_id, lead_id, payload):
        row = self.get_lead(workspace_id, lead_id)
        if not row:
            return None
        row.update(payload)
        row["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        return row

    def delete_lead(self, workspace_id, lead_id):
        before = len(self.leads)
        self.leads = [
            l
            for l in self.leads
            if not (l["workspace_id"] == workspace_id and l["id"] == lead_id)
        ]
        return len(self.leads) < before

    def list_interactions(self, workspace_id, customer_id="", lead_id=""):
        rows = [i for i in self.interactions if i["workspace_id"] == workspace_id]
        if customer_id:
            rows = [i for i in rows if i["customer_id"] == customer_id]
        if lead_id:
            rows = [i for i in rows if i.get("lead_id") == lead_id]
        return list(reversed(rows))

    def create_interaction(self, workspace_id, payload):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.interactions.append(row)
        return row

    def list_follow_ups(self, workspace_id, status="", customer_id="", lead_id=""):
        rows = [f for f in self.follow_ups if f["workspace_id"] == workspace_id]
        if status:
            rows = [f for f in rows if f["status"] == status]
        if customer_id:
            rows = [f for f in rows if f.get("customer_id") == customer_id]
        if lead_id:
            rows = [f for f in rows if f.get("lead_id") == lead_id]
        return rows

    def get_follow_up(self, workspace_id, follow_up_id):
        for f in self.follow_ups:
            if f["workspace_id"] == workspace_id and f["id"] == follow_up_id:
                return f
        return None

    def create_follow_up(self, workspace_id, payload):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.follow_ups.append(row)
        return row

    def update_follow_up(self, workspace_id, follow_up_id, payload):
        row = self.get_follow_up(workspace_id, follow_up_id)
        if not row:
            return None
        row.update(payload)
        row["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        return row

    def delete_follow_up(self, workspace_id, follow_up_id):
        before = len(self.follow_ups)
        self.follow_ups = [
            f
            for f in self.follow_ups
            if not (f["workspace_id"] == workspace_id and f["id"] == follow_up_id)
        ]
        return len(self.follow_ups) < before


def _make_crm_client(monkeypatch):
    repo = InMemoryCrmRepository()

    def fake_from_app_config(cls, config, requested_workspace_id=None):
        ws = requested_workspace_id or "00000000-0000-0000-0000-000000000001"
        return cls(repository=repo, workspace_id=ws, supabase_configured=True)

    monkeypatch.setattr(CrmService, "from_app_config", classmethod(fake_from_app_config))

    class TestConfig:
        FLASK_ENV = "testing"
        SECRET_KEY = "test"
        CORS_ORIGINS = "http://localhost:5173"
        DEFAULT_WORKSPACE_ID = "00000000-0000-0000-0000-000000000001"

    return create_app(TestConfig).test_client(), repo


def test_crm_customer_crud_and_duplicate_email_guard(monkeypatch):
    client, _ = _make_crm_client(monkeypatch)

    # Create customer
    create_resp = client.post(
        "/api/customers",
        json={
            "full_name": "Amina Patel",
            "company_name": "BrightScale Labs",
            "email": "amina@brightscale.io",
            "phone": "+1-555-0142",
            "website": "https://brightscale.io",
            "customer_type": "Enterprise",
            "status": "Active",
            "address": "100 Market St, San Francisco, CA",
            "notes": "Key design partner",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.get_json()["data"]
    customer_id = created["id"]
    assert created["full_name"] == "Amina Patel"
    assert created["customer_type"] == "Enterprise"

    # Duplicate email within same workspace returns 409 Conflict
    dup_resp = client.post(
        "/api/customers",
        json={"full_name": "Duplicate User", "email": "AMINA@brightscale.io"},
    )
    assert dup_resp.status_code == 409
    assert dup_resp.get_json()["error"]["code"] == "conflict"

    # List & filter customers
    list_resp = client.get("/api/customers?search=BrightScale&customer_type=Enterprise")
    assert list_resp.status_code == 200
    assert len(list_resp.get_json()["data"]) == 1

    # Update customer
    patch_resp = client.patch(
        f"/api/customers/{customer_id}",
        json={"status": "Onboarding", "notes": "Onboarding kickoff booked"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.get_json()["data"]["status"] == "Onboarding"

    # Profile endpoint
    profile_resp = client.get(f"/api/customers/{customer_id}")
    assert profile_resp.status_code == 200
    profile = profile_resp.get_json()["data"]
    assert profile["customer"]["id"] == customer_id
    assert profile["leads"] == []
    assert profile["interactions"] == []
    assert profile["follow_ups"] == []

    # Delete customer
    del_resp = client.delete(f"/api/customers/{customer_id}")
    assert del_resp.status_code == 200
    assert client.get(f"/api/customers/{customer_id}").status_code == 404


def test_crm_leads_interactions_follow_ups_and_overview(monkeypatch):
    client, _ = _make_crm_client(monkeypatch)

    cust = client.post(
        "/api/customers",
        json={
            "full_name": "Lucas Rivera",
            "company_name": "Rivera Logistics",
            "email": "lucas@riveralogistics.com",
            "customer_type": "Prospect",
        },
    ).get_json()["data"]
    cid = cust["id"]

    # Create leads across statuses using exact numeric amounts
    l1 = client.post(
        "/api/leads",
        json={
            "customer_id": cid,
            "title": "Annual Operations Suite",
            "contact_name": "Lucas Rivera",
            "company_name": "Rivera Logistics",
            "source": "Referral",
            "estimated_value": "12500.50",
            "expected_close_date": "2026-12-28",
            "assigned_to": "Founder",
            "follow_up_date": "2026-12-16",
            "status": "New",
        },
    )
    assert l1.status_code == 201
    lead_id = l1.get_json()["data"]["id"]

    l2 = client.post(
        "/api/leads",
        json={
            "title": "Pilot Workspace Expansion",
            "contact_name": "Maya Chen",
            "company_name": "Northstar AI",
            "estimated_value": "4500.00",
            "status": "Won",
        },
    )
    assert l2.status_code == 201

    # Invalid lead status rejected cleanly
    bad_lead = client.post(
        "/api/leads",
        json={"title": "Invalid", "contact_name": "Test", "status": "InvalidStage"},
    )
    assert bad_lead.status_code == 400

    # Update lead status to Negotiation
    upd_lead = client.patch(f"/api/leads/{lead_id}", json={"status": "Negotiation"})
    assert upd_lead.status_code == 200
    assert upd_lead.get_json()["data"]["status"] == "Negotiation"

    # Log customer interaction
    inter = client.post(
        f"/api/customers/{cid}/interactions",
        json={
            "lead_id": lead_id,
            "interaction_type": "Demo",
            "summary": "Completed product walkthrough",
            "notes": "Requested custom onboarding timeline",
        },
    )
    assert inter.status_code == 201

    # Schedule and complete follow-up
    fu = client.post(
        "/api/follow-ups",
        json={
            "customer_id": cid,
            "lead_id": lead_id,
            "title": "Send revised proposal",
            "due_date": "2026-12-15",
            "notes": "Include annual discount",
        },
    )
    assert fu.status_code == 201
    fu_id = fu.get_json()["data"]["id"]

    # Overview reflects real counts and pipeline total (excluding Won/Lost)
    overview = client.get("/api/crm/overview").get_json()
    assert overview["total_customers"] == 1
    assert overview["total_leads"] == 2
    assert overview["new_leads"] == 0
    assert overview["negotiation_leads"] == 1
    assert overview["won_opportunities"] == 1
    assert overview["total_pipeline_value"] == 12500.5
    assert overview["won_deal_value"] == 4500.0
    assert overview["pending_follow_ups"] == 1

    # Complete follow-up
    fu_done = client.patch(f"/api/follow-ups/{fu_id}", json={"status": "Completed"})
    assert fu_done.status_code == 200
    assert fu_done.get_json()["data"]["status"] == "Completed"
    assert fu_done.get_json()["data"]["completed_at"] is not None

    # Customer profile includes linked lead, interaction, and follow-up
    profile = client.get(f"/api/customers/{cid}").get_json()["data"]
    assert len(profile["leads"]) == 1
    assert len(profile["interactions"]) == 1
    assert len(profile["follow_ups"]) == 1


def test_crm_tenant_isolation_blocks_cross_workspace_access(monkeypatch):
    client, _ = _make_crm_client(monkeypatch)
    ws_a = "11111111-1111-1111-1111-111111111111"
    ws_b = "22222222-2222-2222-2222-222222222222"

    created = client.post(
        "/api/customers",
        headers={"X-Workspace-Id": ws_a},
        json={"full_name": "Tenant A Client", "email": "client@tenanta.com"},
    ).get_json()["data"]

    # Workspace B cannot view, update, or delete Workspace A's customer
    assert (
        client.get(
            f"/api/customers/{created['id']}", headers={"X-Workspace-Id": ws_b}
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/customers/{created['id']}",
            headers={"X-Workspace-Id": ws_b},
            json={"full_name": "Hijacked"},
        ).status_code
        == 404
    )
    assert len(client.get("/api/customers", headers={"X-Workspace-Id": ws_b}).get_json()["data"]) == 0


def test_dashboard_integrates_crm_follow_ups_and_interactions():
    class CrmLinkedDashboardDataSource:
        def fetch_raw_data(self):
            return DashboardRawData(
                customers=[{"id": "c1", "full_name": "Acme"}],
                follow_ups=[
                    {
                        "id": "fu1",
                        "title": "Call Acme founder",
                        "due_date": "2026-12-10",
                        "status": "Pending",
                    }
                ],
                interactions=[
                    {
                        "id": "int1",
                        "interaction_type": "Meeting",
                        "summary": "Discovery call with Acme",
                        "occurred_at": "2026-12-12T15:00:00Z",
                    }
                ],
            )

    service = DashboardService(
        data_source=CrmLinkedDashboardDataSource(),
        supabase_configured=True,
    )
    overview = service.get_overview(today=date(2026, 12, 13))
    assert overview["total_customers"] == 1
    assert overview["attention_alerts"][0]["category"] == "customer_follow_up"
    assert overview["attention_alerts"][0]["module"] == "Customers"
    assert overview["recent_activities"][0]["title"] == "Discovery call with Acme"
    assert overview["recent_activities"][0]["module"] == "Customers"
