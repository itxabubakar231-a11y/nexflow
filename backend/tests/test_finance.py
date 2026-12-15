from datetime import date, datetime, timezone
import uuid

from app import create_app
from app.dashboard.repository import DashboardRawData
from app.dashboard.service import DashboardService
from app.finance.service import FinanceService
from app.sales.service import SalesPipelineService
from tests.test_crm import InMemoryCrmRepository
from tests.test_projects import InMemoryProjectsRepository


class InMemoryFinanceRepository:
    """In-memory workspace-scoped repository for testing FinanceService & routes."""

    def __init__(self):
        self.invoices: list[dict] = []
        self.items: list[dict] = []
        self.payments: list[dict] = []
        self.expenses: list[dict] = []

    def list_invoices(self, workspace_id, status="", customer_id="", project_id=""):
        rows = [i for i in self.invoices if i["workspace_id"] == workspace_id]
        if status:
            rows = [i for i in rows if i["status"] == status]
        if customer_id:
            rows = [i for i in rows if i.get("customer_id") == customer_id]
        if project_id:
            rows = [i for i in rows if i.get("project_id") == project_id]
        return list(reversed(rows))

    def get_invoice(self, workspace_id, invoice_id):
        for i in self.invoices:
            if i["workspace_id"] == workspace_id and i["id"] == invoice_id:
                return i
        return None

    def find_invoice_by_number(self, workspace_id, invoice_number):
        needle = invoice_number.strip().lower()
        for i in self.invoices:
            if (
                i["workspace_id"] == workspace_id
                and str(i.get("invoice_number", "")).strip().lower() == needle
            ):
                return i
        return None

    def find_invoice_by_opportunity(self, workspace_id, opportunity_id):
        for i in self.invoices:
            if (
                i["workspace_id"] == workspace_id
                and i.get("opportunity_id") == opportunity_id
            ):
                return i
        return None

    def create_invoice(self, workspace_id, payload):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.invoices.append(row)
        return row

    def update_invoice(self, workspace_id, invoice_id, payload):
        row = self.get_invoice(workspace_id, invoice_id)
        if not row:
            return None
        row.update(payload)
        row["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        return row

    def delete_invoice(self, workspace_id, invoice_id):
        before = len(self.invoices)
        self.invoices = [
            i
            for i in self.invoices
            if not (i["workspace_id"] == workspace_id and i["id"] == invoice_id)
        ]
        self.items = [
            it
            for it in self.items
            if not (it["workspace_id"] == workspace_id and it["invoice_id"] == invoice_id)
        ]
        self.payments = [
            p
            for p in self.payments
            if not (p["workspace_id"] == workspace_id and p["invoice_id"] == invoice_id)
        ]
        return len(self.invoices) < before

    def list_invoice_items(self, workspace_id, invoice_id):
        return [
            it
            for it in self.items
            if it["workspace_id"] == workspace_id and it["invoice_id"] == invoice_id
        ]

    def create_invoice_item(self, workspace_id, payload):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.items.append(row)
        return row

    def delete_invoice_items_by_invoice(self, workspace_id, invoice_id):
        self.items = [
            it
            for it in self.items
            if not (it["workspace_id"] == workspace_id and it["invoice_id"] == invoice_id)
        ]

    def list_invoice_payments(self, workspace_id, invoice_id):
        return [
            p
            for p in reversed(self.payments)
            if p["workspace_id"] == workspace_id and p["invoice_id"] == invoice_id
        ]

    def list_all_payments(self, workspace_id):
        return [p for p in reversed(self.payments) if p["workspace_id"] == workspace_id]

    def get_payment(self, workspace_id, payment_id):
        for p in self.payments:
            if p["workspace_id"] == workspace_id and p["id"] == payment_id:
                return p
        return None

    def create_payment(self, workspace_id, payload):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.payments.append(row)
        return row

    def delete_payment(self, workspace_id, payment_id):
        before = len(self.payments)
        self.payments = [
            p
            for p in self.payments
            if not (p["workspace_id"] == workspace_id and p["id"] == payment_id)
        ]
        return len(self.payments) < before

    def list_expenses(
        self, workspace_id, category="", payment_method="", project_id="", customer_id=""
    ):
        rows = [e for e in self.expenses if e["workspace_id"] == workspace_id]
        if category:
            rows = [e for e in rows if e["category"] == category]
        if payment_method:
            rows = [e for e in rows if e["payment_method"] == payment_method]
        if project_id:
            rows = [e for e in rows if e.get("project_id") == project_id]
        if customer_id:
            rows = [e for e in rows if e.get("customer_id") == customer_id]
        return list(reversed(rows))

    def get_expense(self, workspace_id, expense_id):
        for e in self.expenses:
            if e["workspace_id"] == workspace_id and e["id"] == expense_id:
                return e
        return None

    def create_expense(self, workspace_id, payload):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.expenses.append(row)
        return row

    def update_expense(self, workspace_id, expense_id, payload):
        row = self.get_expense(workspace_id, expense_id)
        if not row:
            return None
        row.update(payload)
        row["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        return row

    def delete_expense(self, workspace_id, expense_id):
        before = len(self.expenses)
        self.expenses = [
            e
            for e in self.expenses
            if not (e["workspace_id"] == workspace_id and e["id"] == expense_id)
        ]
        return len(self.expenses) < before


def _make_finance_client(monkeypatch):
    fin_repo = InMemoryFinanceRepository()
    crm_repo = InMemoryCrmRepository()
    proj_repo = InMemoryProjectsRepository()

    def fake_finance_from_config(cls, config, requested_workspace_id=None):
        ws = requested_workspace_id or "00000000-0000-0000-0000-000000000001"
        return cls(
            repository=fin_repo,
            crm_repository=crm_repo,
            projects_repository=proj_repo,
            workspace_id=ws,
            supabase_configured=True,
        )

    def fake_sales_from_config(cls, config, requested_workspace_id=None):
        ws = requested_workspace_id or "00000000-0000-0000-0000-000000000001"
        return cls(
            repository=crm_repo,
            workspace_id=ws,
            supabase_configured=True,
            projects_repository=proj_repo,
            finance_repository=fin_repo,
        )

    monkeypatch.setattr(
        FinanceService, "from_app_config", classmethod(fake_finance_from_config)
    )
    monkeypatch.setattr(
        SalesPipelineService, "from_app_config", classmethod(fake_sales_from_config)
    )

    class TestConfig:
        FLASK_ENV = "testing"
        SECRET_KEY = "test"
        CORS_ORIGINS = "http://localhost:5173"
        DEFAULT_WORKSPACE_ID = "00000000-0000-0000-0000-000000000001"

    return create_app(TestConfig).test_client(), fin_repo, crm_repo, proj_repo


def test_invoices_decimal_totals_validations_and_payments(monkeypatch):
    client, _, crm_repo, proj_repo = _make_finance_client(monkeypatch)
    ws = "00000000-0000-0000-0000-000000000001"

    customer = crm_repo.create_customer(
        ws,
        {
            "full_name": "Maya Lin",
            "company_name": "Verve Analytics",
            "email": "maya@verve.io",
            "phone": "",
            "website": "",
            "customer_type": "Enterprise",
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
            "name": "Verve Data Platform",
            "description": "",
            "start_date": "2026-12-01",
            "deadline": "2026-12-30",
            "budget": "15000.00",
            "status": "In Progress",
            "priority": "High",
            "progress_percentage": 40,
            "notes": "",
        },
    )

    # Validation: empty items rejected
    assert (
        client.post(
            "/api/finance/invoices",
            json={
                "customer_id": customer["id"],
                "issue_date": "2026-12-05",
                "due_date": "2026-12-20",
                "items": [],
            },
        ).status_code
        == 400
    )

    # Validation: due_date before issue_date rejected
    assert (
        client.post(
            "/api/finance/invoices",
            json={
                "customer_id": customer["id"],
                "issue_date": "2026-12-20",
                "due_date": "2026-12-10",
                "items": [{"description": "Work", "quantity": 1, "unit_price": "100"}],
            },
        ).status_code
        == 400
    )

    # Validation: cannot create invoice directly as Paid without recording payments
    assert (
        client.post(
            "/api/finance/invoices",
            json={
                "customer_id": customer["id"],
                "status": "Paid",
                "items": [{"description": "Work", "quantity": 1, "unit_price": "100"}],
            },
        ).status_code
        == 400
    )

    # Create Sent invoice with Decimal precision (2 * 1250.33 + 1 * 499.34 = 3000.00; 10% tax = 3300.00)
    create_resp = client.post(
        "/api/finance/invoices",
        json={
            "customer_id": customer["id"],
            "project_id": project["id"],
            "title": "Phase 1 Implementation",
            "issue_date": "2026-12-01",
            "due_date": "2026-12-20",
            "status": "Sent",
            "tax_rate": "10",
            "items": [
                {"description": "Architecture Setup", "quantity": "2", "unit_price": "1250.33"},
                {"description": "Data Migration", "quantity": "1", "unit_price": "499.34"},
            ],
        },
    )
    assert create_resp.status_code == 201
    inv = create_resp.get_json()["data"]
    iid = inv["id"]
    assert inv["invoice_number"] == "INV-0001"
    assert inv["subtotal"] == 3000.0
    assert inv["tax_amount"] == 300.0
    assert inv["total_amount"] == 3300.0
    assert inv["paid_amount"] == 0.0
    assert inv["balance_due"] == 3300.0

    # Revenue is 0 until an actual payment is recorded
    ov_before_pay = client.get("/api/finance/overview").get_json()
    assert ov_before_pay["total_revenue"] == 0.0
    assert ov_before_pay["outstanding_invoice_amount"] == 3300.0
    assert ov_before_pay["unpaid_invoices_count"] == 1
    assert ov_before_pay["paid_invoices_count"] == 0

    # Duplicate invoice number rejected (409)
    assert (
        client.post(
            "/api/finance/invoices",
            json={
                "customer_id": customer["id"],
                "invoice_number": "inv-0001",
                "items": [{"description": "Extra", "quantity": 1, "unit_price": "50"}],
            },
        ).status_code
        == 409
    )

    # Overpayment rejected (400)
    overpay = client.post(
        f"/api/finance/invoices/{iid}/payments",
        json={"amount": "3300.01", "payment_method": "Bank Transfer"},
    )
    assert overpay.status_code == 400

    # Partial payment -> Partially Paid
    pay1 = client.post(
        f"/api/finance/invoices/{iid}/payments",
        json={
            "amount": "1500.00",
            "payment_date": "2026-12-05",
            "payment_method": "ACH",
            "reference": "ACH-771",
        },
    )
    assert pay1.status_code == 201
    pay1_data = pay1.get_json()["data"]
    assert pay1_data["invoice"]["status"] == "Partially Paid"
    assert pay1_data["invoice"]["paid_amount"] == 1500.0
    assert pay1_data["invoice"]["balance_due"] == 1800.0

    # Cannot reduce invoice total below already-paid $1500
    assert (
        client.patch(
            f"/api/finance/invoices/{iid}",
            json={
                "tax_rate": "0",
                "items": [{"description": "Reduced", "quantity": 1, "unit_price": "1000"}],
            },
        ).status_code
        == 400
    )

    # Second payment -> Paid
    pay2 = client.post(
        f"/api/finance/invoices/{iid}/payments",
        json={
            "amount": "1800.00",
            "payment_date": "2026-12-10",
            "payment_method": "Wire",
            "reference": "WIRE-992",
        },
    )
    assert pay2.status_code == 201
    pay2_data = pay2.get_json()["data"]
    assert pay2_data["invoice"]["status"] == "Paid"
    assert pay2_data["invoice"]["paid_amount"] == 3300.0
    assert pay2_data["invoice"]["balance_due"] == 0.0

    # Further payment against Paid invoice rejected
    assert (
        client.post(
            f"/api/finance/invoices/{iid}/payments",
            json={"amount": "10.00"},
        ).status_code
        == 400
    )

    # Delete second payment -> reverts cleanly to Partially Paid
    p2_id = pay2_data["payment"]["id"]
    del_p2 = client.delete(f"/api/finance/payments/{p2_id}")
    assert del_p2.status_code == 200
    assert del_p2.get_json()["invoice"]["status"] == "Partially Paid"
    assert del_p2.get_json()["invoice"]["paid_amount"] == 1500.0

    # Invoice detail returns items & payments
    detail = client.get(f"/api/finance/invoices/{iid}").get_json()["data"]
    assert len(detail["items"]) == 2
    assert len(detail["payments"]) == 1


def test_expenses_crud_filtering_and_overview_trends(monkeypatch):
    client, _, crm_repo, proj_repo = _make_finance_client(monkeypatch)
    ws = "00000000-0000-0000-0000-000000000001"

    customer = crm_repo.create_customer(
        ws,
        {
            "full_name": "Liam Shaw",
            "company_name": "Pulse Cloud",
            "email": "",
            "phone": "",
            "website": "",
            "customer_type": "Prospect",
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
            "name": "Cloud Migration",
            "description": "",
            "start_date": None,
            "deadline": None,
            "budget": None,
            "status": "In Progress",
            "priority": "Medium",
            "progress_percentage": 0,
            "notes": "",
        },
    )

    # Validation: zero or negative expense rejected
    assert (
        client.post(
            "/api/finance/expenses",
            json={"description": "Invalid", "amount": "0"},
        ).status_code
        == 400
    )

    # Create two expenses
    e1 = client.post(
        "/api/finance/expenses",
        json={
            "project_id": project["id"],
            "category": "Software & Tools",
            "description": "Cloud hosting bill",
            "amount": "450.25",
            "expense_date": "2026-12-04",
            "payment_method": "Card",
            "notes": "December usage",
        },
    )
    assert e1.status_code == 201
    e1_data = e1.get_json()["data"]
    assert e1_data["customer_id"] == customer["id"]
    assert e1_data["amount"] == 450.25

    e2 = client.post(
        "/api/finance/expenses",
        json={
            "category": "Marketing",
            "description": "Search campaign",
            "amount": "800.00",
            "expense_date": "2026-11-18",
            "payment_method": "Card",
        },
    )
    assert e2.status_code == 201

    # Filter & search
    filtered = client.get(
        "/api/finance/expenses?category=Software+%26+Tools&search=hosting"
    ).get_json()
    assert filtered["meta"]["total"] == 1
    assert filtered["data"][0]["id"] == e1_data["id"]

    # Update & delete expense
    upd = client.patch(
        f"/api/finance/expenses/{e1_data['id']}",
        json={"amount": "500.00"},
    )
    assert upd.status_code == 200 and upd.get_json()["data"]["amount"] == 500.0

    overview = client.get("/api/finance/overview").get_json()
    assert overview["total_expenses"] == 1300.0
    assert overview["net_profit"] == -1300.0
    assert len(overview["monthly_trends"]) == 6

    assert client.delete(f"/api/finance/expenses/{e1_data['id']}").status_code == 200
    assert client.get(f"/api/finance/expenses/{e1_data['id']}").status_code == 404


def test_sales_won_deal_creates_draft_invoice_without_fake_payment(monkeypatch):
    client, fin_repo, crm_repo, _ = _make_finance_client(monkeypatch)
    ws = "00000000-0000-0000-0000-000000000001"

    customer = crm_repo.create_customer(
        ws,
        {
            "full_name": "Nora Hayes",
            "company_name": "Beacon Health",
            "email": "nora@beacon.org",
            "phone": "",
            "website": "",
            "customer_type": "Enterprise",
            "status": "Active",
            "address": "",
            "notes": "",
        },
    )
    lead = crm_repo.create_lead(
        ws,
        {
            "customer_id": customer["id"],
            "title": "Beacon Analytics Retainer",
            "contact_name": "Nora Hayes",
            "company_name": "Beacon Health",
            "email": "",
            "phone": "",
            "source": "Referral",
            "estimated_value": "12500.00",
            "expected_close_date": "2026-12-28",
            "assigned_to": "",
            "follow_up_date": None,
            "status": "Won",
            "notes": "",
        },
    )

    won_resp = client.post(
        f"/api/sales/opportunities/{lead['id']}/won-actions",
        json={"create_project": True, "create_invoice": True},
    )
    assert won_resp.status_code == 200
    won_data = won_resp.get_json()["data"]
    assert won_data["project_created"] is True
    assert won_data["invoice_created"] is True
    assert won_data["integration_status"]["finance_module_available"] is True

    inv = won_data["created_invoice"]
    assert inv["status"] == "Draft"
    assert inv["total_amount"] == 12500.0
    assert inv["paid_amount"] == 0.0
    assert inv["project_id"] == won_data["created_project"]["id"]
    assert inv["opportunity_id"] == lead["id"]
    # No payment recorded automatically
    assert len(fin_repo.payments) == 0

    # Duplicate draft invoice prevented by default
    dup = client.post(
        f"/api/sales/opportunities/{lead['id']}/won-actions",
        json={"create_project": False, "create_invoice": True},
    )
    assert dup.status_code == 409


def test_finance_workspace_isolation_and_dashboard_integration(monkeypatch):
    client, _, crm_repo, _ = _make_finance_client(monkeypatch)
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
    inv_a = client.post(
        "/api/finance/invoices",
        headers={"X-Workspace-Id": ws_a},
        json={
            "customer_id": cust_a["id"],
            "items": [{"description": "Setup", "quantity": 1, "unit_price": "900.00"}],
        },
    ).get_json()["data"]

    assert (
        client.get(
            f"/api/finance/invoices/{inv_a['id']}", headers={"X-Workspace-Id": ws_b}
        ).status_code
        == 404
    )
    assert (
        client.get("/api/finance/overview", headers={"X-Workspace-Id": ws_b})
        .get_json()["draft_invoices_count"]
        == 0
    )

    # Dashboard aggregates real invoice_payments, expenses, and invoices
    class FinanceDashboardDataSource:
        def fetch_raw_data(self):
            return DashboardRawData(
                invoices=[
                    {
                        "id": "i1",
                        "invoice_number": "INV-0001",
                        "status": "Partially Paid",
                        "total_amount": "2000.00",
                        "paid_amount": "750.00",
                        "due_date": "2026-12-05",
                    },
                    {
                        "id": "i2",
                        "invoice_number": "INV-0002",
                        "status": "Draft",
                        "total_amount": "5000.00",
                        "paid_amount": "0.00",
                        "due_date": "2026-12-20",
                    },
                ],
                invoice_payments=[
                    {"id": "p1", "invoice_id": "i1", "amount": "750.00", "payment_date": "2026-12-06"},
                ],
                expenses=[
                    {"id": "e1", "category": "Operations", "amount": "300.00", "expense_date": "2026-12-07"},
                ],
            )

    dash = DashboardService(
        data_source=FinanceDashboardDataSource(),
        supabase_configured=True,
    ).get_overview(today=date(2026, 12, 13))

    assert dash["monthly_revenue"] == 750.0
    assert dash["monthly_expenses"] == 300.0
    assert dash["unpaid_invoice_amount"] == 1250.0
    assert dash["finance_summary"] == {
        "total_revenue": 750.0,
        "total_expenses": 300.0,
        "net_profit": 450.0,
        "outstanding_invoice_amount": 1250.0,
        "paid_invoices_count": 0,
        "unpaid_invoices_count": 1,
        "draft_invoices_count": 1,
        "overdue_invoices_count": 1,
    }
    assert any(a["category"] == "overdue_invoice" for a in dash["attention_alerts"])
