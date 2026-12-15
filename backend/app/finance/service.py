from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import re
from typing import Any

from app.customers.repository import CrmRepository, SupabaseCrmRepository
from app.customers.service import (
    CrmConflictError,
    CrmNotFoundError,
    CrmValidationError,
    _clean_text,
    _validate_choice,
    _validate_optional_date,
    _validate_uuid,
)
from app.finance.repository import FinanceRepository, SupabaseFinanceRepository
from app.projects.repository import ProjectsRepository, SupabaseProjectsRepository
from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    is_supabase_configured,
    resolve_supabase_key,
    resolve_workspace_id,
)

INVOICE_STATUSES = (
    "Draft",
    "Sent",
    "Partially Paid",
    "Paid",
    "Overdue",
    "Cancelled",
)
MANUAL_INVOICE_STATUSES = ("Draft", "Sent", "Overdue", "Cancelled")
UNPAID_INVOICE_STATUSES = {"Sent", "Partially Paid", "Overdue"}

PAYMENT_METHODS = (
    "Bank Transfer",
    "Card",
    "Cash",
    "Check",
    "ACH",
    "Wire",
    "Other",
)
EXPENSE_CATEGORIES = (
    "Software & Tools",
    "Payroll & Contractors",
    "Marketing",
    "Office & Operations",
    "Travel",
    "Professional Services",
    "Taxes & Fees",
    "Operations",
    "Other",
)

INVOICE_NUMBER_PATTERN = re.compile(r"^INV-(\d+)$", re.IGNORECASE)
TWO_PLACES = Decimal("0.01")


def _to_decimal(value: Any, default: Decimal = Decimal("0.00")) -> Decimal:
    if value is None or value == "":
        return default
    try:
        dec = Decimal(str(value).strip())
        if not dec.is_finite():
            return default
        return dec.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError):
        return default


def _parse_money(
    value: Any,
    field_name: str,
    *,
    allow_zero: bool = True,
    max_value: Decimal = Decimal("9999999999.99"),
) -> Decimal:
    if isinstance(value, bool) or value is None or str(value).strip() == "":
        raise CrmValidationError(f"{field_name} is required.")
    try:
        dec = Decimal(str(value).strip())
    except (InvalidOperation, ValueError) as exc:
        raise CrmValidationError(f"{field_name} must be a valid numeric amount.") from exc
    if not dec.is_finite():
        raise CrmValidationError(f"{field_name} must be a valid numeric amount.")
    if allow_zero:
        if dec < Decimal("0"):
            raise CrmValidationError(f"{field_name} must be zero or greater.")
    else:
        if dec <= Decimal("0"):
            raise CrmValidationError(f"{field_name} must be greater than zero.")
    if dec > max_value:
        raise CrmValidationError(f"{field_name} exceeds the maximum allowed amount.")
    return dec.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def _parse_tax_rate(value: Any) -> Decimal:
    if value is None or (isinstance(value, str) and not value.strip()):
        return Decimal("0.00")
    if isinstance(value, bool):
        raise CrmValidationError("tax_rate must be a percentage between 0 and 100.")
    try:
        rate = Decimal(str(value).strip())
    except (InvalidOperation, ValueError) as exc:
        raise CrmValidationError("tax_rate must be a valid percentage.") from exc
    if not rate.is_finite() or rate < Decimal("0") or rate > Decimal("100"):
        raise CrmValidationError("tax_rate must be between 0 and 100.")
    return rate.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def _parse_optional_date(value: Any) -> date | None:
    if not value or not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None


def _shift_month(year: int, month: int, offset: int) -> tuple[int, int]:
    total = year * 12 + (month - 1) + offset
    return total // 12, (total % 12) + 1


def _validate_date_order(issue_date: str, due_date: str) -> None:
    if date.fromisoformat(due_date) < date.fromisoformat(issue_date):
        raise CrmValidationError("Due date cannot be earlier than the issue date.")


def _serialize_invoice(
    row: dict[str, Any],
    customer_map: dict[str, dict[str, Any]] | None = None,
    project_map: dict[str, dict[str, Any]] | None = None,
    today: date | None = None,
) -> dict[str, Any]:
    ref_date = today or date.today()
    normalized = dict(row)

    subtotal = _to_decimal(normalized.get("subtotal"))
    tax_rate = _to_decimal(normalized.get("tax_rate"))
    tax_amount = _to_decimal(normalized.get("tax_amount"))
    raw_total = (
        normalized.get("total_amount")
        if normalized.get("total_amount") is not None
        else normalized.get("amount")
    )
    total_amount = _to_decimal(raw_total)
    paid_amount = _to_decimal(normalized.get("paid_amount"))
    balance_due = max(Decimal("0.00"), total_amount - paid_amount)

    normalized["subtotal"] = float(subtotal)
    normalized["tax_rate"] = float(tax_rate)
    normalized["tax_amount"] = float(tax_amount)
    normalized["total_amount"] = float(total_amount)
    normalized["paid_amount"] = float(paid_amount)
    normalized["balance_due"] = float(balance_due)

    due = _parse_optional_date(normalized.get("due_date"))
    status = str(normalized.get("status", "Draft"))
    normalized["is_overdue"] = bool(
        status in UNPAID_INVOICE_STATUSES
        and balance_due > Decimal("0.00")
        and due is not None
        and due < ref_date
    )

    if customer_map is not None:
        cust = customer_map.get(str(normalized.get("customer_id") or ""))
        normalized["customer_name"] = cust.get("full_name", "") if cust else ""
        normalized["company_name"] = cust.get("company_name", "") if cust else ""
    if project_map is not None:
        proj = project_map.get(str(normalized.get("project_id") or ""))
        normalized["project_name"] = proj.get("name", "") if proj else ""

    return normalized


def _serialize_invoice_item(row: dict[str, Any]) -> dict[str, Any]:
    normalized = dict(row)
    normalized["quantity"] = float(_to_decimal(normalized.get("quantity"), Decimal("1.00")))
    normalized["unit_price"] = float(_to_decimal(normalized.get("unit_price")))
    normalized["line_total"] = float(_to_decimal(normalized.get("line_total")))
    return normalized


def _serialize_payment(
    row: dict[str, Any],
    invoice_map: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    normalized = dict(row)
    normalized["amount"] = float(_to_decimal(normalized.get("amount")))
    if invoice_map is not None:
        inv = invoice_map.get(str(normalized.get("invoice_id") or ""))
        normalized["invoice_number"] = inv.get("invoice_number", "") if inv else ""
    return normalized


def _serialize_expense(
    row: dict[str, Any],
    project_map: dict[str, dict[str, Any]] | None = None,
    customer_map: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    normalized = dict(row)
    normalized["amount"] = float(_to_decimal(normalized.get("amount")))
    if project_map is not None:
        proj = project_map.get(str(normalized.get("project_id") or ""))
        normalized["project_name"] = proj.get("name", "") if proj else ""
    if customer_map is not None:
        cust = customer_map.get(str(normalized.get("customer_id") or ""))
        normalized["customer_name"] = cust.get("full_name", "") if cust else ""
        normalized["company_name"] = cust.get("company_name", "") if cust else ""
    return normalized


class FinanceService:
    """Business logic, Decimal calculations, and validations for Module 06 (Finance)."""

    def __init__(
        self,
        repository: FinanceRepository | None,
        crm_repository: CrmRepository | None = None,
        projects_repository: ProjectsRepository | None = None,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
        supabase_configured: bool = False,
        currency: str = "USD",
    ):
        self.repository = repository
        self.crm_repository = crm_repository
        self.projects_repository = projects_repository
        self.workspace_id = workspace_id
        self.supabase_configured = supabase_configured
        self.currency = currency

    @classmethod
    def from_app_config(
        cls, config: dict[str, Any], requested_workspace_id: str | None = None
    ) -> "FinanceService":
        supabase_url = str(config.get("SUPABASE_URL", "")).strip()
        api_key = resolve_supabase_key(config)
        configured = is_supabase_configured(supabase_url, api_key)
        try:
            workspace_id = resolve_workspace_id(
                requested_workspace_id,
                str(config.get("DEFAULT_WORKSPACE_ID", DEFAULT_WORKSPACE_ID)),
            )
        except ValueError as exc:
            raise CrmValidationError(
                "Invalid X-Workspace-Id header. Expected a valid UUID."
            ) from exc

        repository = (
            SupabaseFinanceRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        crm_repository = (
            SupabaseCrmRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        projects_repository = (
            SupabaseProjectsRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        return cls(
            repository=repository,
            crm_repository=crm_repository,
            projects_repository=projects_repository,
            workspace_id=workspace_id,
            supabase_configured=configured,
        )

    def _require_repository(self) -> FinanceRepository:
        if not self.supabase_configured or self.repository is None:
            raise DatabaseUnavailableError(
                "Supabase PostgreSQL is not configured. Configure SUPABASE_URL and "
                "SUPABASE_SECRET_KEY in backend/.env."
            )
        return self.repository

    @staticmethod
    def compute_overview(
        invoices: list[dict[str, Any]],
        payments: list[dict[str, Any]],
        expenses: list[dict[str, Any]],
        today: date | None = None,
        currency: str = "USD",
    ) -> dict[str, Any]:
        """Calculate exact financial KPIs and 6-month cash trends using Decimal."""
        ref_date = today or date.today()

        total_revenue = Decimal("0.00")
        total_expenses = Decimal("0.00")
        outstanding = Decimal("0.00")
        paid_count = 0
        unpaid_count = 0
        draft_count = 0
        overdue_count = 0

        six_month_keys = [
            _shift_month(ref_date.year, ref_date.month, offset)
            for offset in range(-5, 1)
        ]
        monthly_buckets: dict[tuple[int, int], dict[str, Decimal]] = {
            ym: {"revenue": Decimal("0.00"), "expenses": Decimal("0.00")}
            for ym in six_month_keys
        }

        for payment in payments:
            amt = max(Decimal("0.00"), _to_decimal(payment.get("amount")))
            total_revenue += amt
            p_date = _parse_optional_date(
                payment.get("payment_date") or payment.get("created_at")
            )
            if p_date is not None:
                ym = (p_date.year, p_date.month)
                if ym in monthly_buckets:
                    monthly_buckets[ym]["revenue"] += amt

        for expense in expenses:
            amt = max(Decimal("0.00"), _to_decimal(expense.get("amount")))
            total_expenses += amt
            e_date = _parse_optional_date(
                expense.get("expense_date") or expense.get("created_at")
            )
            if e_date is not None:
                ym = (e_date.year, e_date.month)
                if ym in monthly_buckets:
                    monthly_buckets[ym]["expenses"] += amt

        for inv in invoices:
            status = str(inv.get("status", "Draft")).strip()
            total = _to_decimal(
                inv.get("total_amount")
                if inv.get("total_amount") is not None
                else inv.get("amount")
            )
            paid = _to_decimal(inv.get("paid_amount"))
            balance = max(Decimal("0.00"), total - paid)
            due = _parse_optional_date(inv.get("due_date"))

            if status == "Paid":
                paid_count += 1
            elif status == "Draft":
                draft_count += 1
            elif status in UNPAID_INVOICE_STATUSES and balance > Decimal("0.00"):
                unpaid_count += 1
                outstanding += balance
                if due is not None and due < ref_date:
                    overdue_count += 1

        net_profit = total_revenue - total_expenses
        monthly_trends = []
        for year, month in six_month_keys:
            rev = monthly_buckets[(year, month)]["revenue"].quantize(TWO_PLACES)
            exp = monthly_buckets[(year, month)]["expenses"].quantize(TWO_PLACES)
            monthly_trends.append(
                {
                    "month": f"{year:04d}-{month:02d}",
                    "label": date(year, month, 1).strftime("%b %Y"),
                    "revenue": float(rev),
                    "expenses": float(exp),
                    "net": float((rev - exp).quantize(TWO_PLACES)),
                }
            )

        return {
            "total_revenue": float(total_revenue.quantize(TWO_PLACES)),
            "total_expenses": float(total_expenses.quantize(TWO_PLACES)),
            "net_profit": float(net_profit.quantize(TWO_PLACES)),
            "outstanding_invoice_amount": float(outstanding.quantize(TWO_PLACES)),
            "paid_invoices_count": paid_count,
            "unpaid_invoices_count": unpaid_count,
            "draft_invoices_count": draft_count,
            "overdue_invoices_count": overdue_count,
            "monthly_trends": monthly_trends,
            "currency": currency,
        }

    def get_overview(self, today: date | None = None) -> dict[str, Any]:
        repo = self._require_repository()
        with ThreadPoolExecutor(max_workers=3) as executor:
            inv_future = executor.submit(repo.list_invoices, self.workspace_id)
            pay_future = executor.submit(repo.list_all_payments, self.workspace_id)
            exp_future = executor.submit(repo.list_expenses, self.workspace_id)
            invoices = inv_future.result()
            payments = pay_future.result()
            expenses = exp_future.result()

        return self.compute_overview(
            invoices=invoices,
            payments=payments,
            expenses=expenses,
            today=today,
            currency=self.currency,
        )

    def _load_customer_and_project_maps(
        self,
    ) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
        customer_map: dict[str, dict[str, Any]] = {}
        project_map: dict[str, dict[str, Any]] = {}
        if self.crm_repository is None and self.projects_repository is None:
            return customer_map, project_map

        with ThreadPoolExecutor(max_workers=2) as executor:
            cust_future = (
                executor.submit(self.crm_repository.list_customers, self.workspace_id)
                if self.crm_repository is not None
                else None
            )
            proj_future = (
                executor.submit(self.projects_repository.list_projects, self.workspace_id)
                if self.projects_repository is not None
                else None
            )
            if cust_future is not None:
                for c in cust_future.result():
                    customer_map[str(c.get("id"))] = c
            if proj_future is not None:
                for p in proj_future.result():
                    project_map[str(p.get("id"))] = p

        return customer_map, project_map

    def _validate_customer_and_project(
        self,
        customer_id_raw: Any,
        project_id_raw: Any,
        opportunity_id_raw: Any = None,
        *,
        require_customer: bool = False,
    ) -> tuple[
        str | None,
        str | None,
        str | None,
        dict[str, Any] | None,
        dict[str, Any] | None,
    ]:
        customer_id: str | None = None
        project_id: str | None = None
        opportunity_id: str | None = None
        customer_record: dict[str, Any] | None = None
        project_record: dict[str, Any] | None = None

        if project_id_raw is not None and str(project_id_raw).strip() != "":
            project_id = _validate_uuid(project_id_raw, "project_id")
            if self.projects_repository is not None:
                project_record = self.projects_repository.get_project(
                    self.workspace_id, project_id
                )
                if not project_record:
                    raise CrmValidationError(
                        "Associated project does not exist in this workspace."
                    )

        if customer_id_raw is not None and str(customer_id_raw).strip() != "":
            customer_id = _validate_uuid(customer_id_raw, "customer_id")
            if self.crm_repository is not None:
                customer_record = self.crm_repository.get_customer(
                    self.workspace_id, customer_id
                )
                if not customer_record:
                    raise CrmValidationError(
                        "Associated customer does not exist in this workspace."
                    )
        elif project_record and project_record.get("customer_id"):
            customer_id = str(project_record["customer_id"])
            if self.crm_repository is not None:
                customer_record = self.crm_repository.get_customer(
                    self.workspace_id, customer_id
                )
        elif require_customer:
            raise CrmValidationError("customer_id is required for invoices.")

        if opportunity_id_raw is not None and str(opportunity_id_raw).strip() != "":
            opportunity_id = _validate_uuid(opportunity_id_raw, "opportunity_id")
            if self.crm_repository is not None:
                lead = self.crm_repository.get_lead(self.workspace_id, opportunity_id)
                if not lead:
                    raise CrmValidationError(
                        "Associated sales opportunity does not exist in this workspace."
                    )

        return customer_id, project_id, opportunity_id, customer_record, project_record

    @staticmethod
    def _parse_line_items(
        items_raw: Any, tax_rate: Decimal
    ) -> tuple[list[dict[str, Any]], Decimal, Decimal, Decimal]:
        if not isinstance(items_raw, list) or len(items_raw) == 0:
            raise CrmValidationError(
                "At least one invoice line item is required."
            )

        parsed_items: list[dict[str, Any]] = []
        subtotal = Decimal("0.00")

        for idx, raw in enumerate(items_raw):
            if not isinstance(raw, dict):
                raise CrmValidationError("Each invoice line item must be an object.")
            description = _clean_text(
                raw.get("description"),
                f"items[{idx}].description",
                300,
                required=True,
            )
            quantity = _parse_money(
                raw.get("quantity", 1),
                f"items[{idx}].quantity",
                allow_zero=False,
                max_value=Decimal("999999.99"),
            )
            unit_price = _parse_money(
                raw.get("unit_price"),
                f"items[{idx}].unit_price",
                allow_zero=True,
                max_value=Decimal("99999999.99"),
            )
            line_total = (quantity * unit_price).quantize(
                TWO_PLACES, rounding=ROUND_HALF_UP
            )
            subtotal += line_total
            parsed_items.append(
                {
                    "description": description,
                    "quantity": f"{quantity:.2f}",
                    "unit_price": f"{unit_price:.2f}",
                    "line_total": f"{line_total:.2f}",
                    "sort_order": idx,
                }
            )

        subtotal = subtotal.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
        tax_amount = (subtotal * tax_rate / Decimal("100")).quantize(
            TWO_PLACES, rounding=ROUND_HALF_UP
        )
        total_amount = (subtotal + tax_amount).quantize(
            TWO_PLACES, rounding=ROUND_HALF_UP
        )
        return parsed_items, subtotal, tax_amount, total_amount

    def _generate_next_invoice_number(self, repo: FinanceRepository) -> str:
        existing = repo.list_invoices(self.workspace_id)
        max_num = 0
        for inv in existing:
            match = INVOICE_NUMBER_PATTERN.match(
                str(inv.get("invoice_number") or "").strip()
            )
            if match:
                max_num = max(max_num, int(match.group(1)))

        candidate_num = max_num + 1
        while True:
            candidate = f"INV-{candidate_num:04d}"
            if not repo.find_invoice_by_number(self.workspace_id, candidate):
                return candidate
            candidate_num += 1

    def list_invoices(
        self,
        search: str = "",
        status: str = "",
        customer_id: str = "",
        project_id: str = "",
        overdue_only: bool = False,
        sort_by: str = "created_at",
        sort_dir: str = "desc",
        page: int = 1,
        per_page: int = 50,
        today: date | None = None,
    ) -> dict[str, Any]:
        repo = self._require_repository()
        if status and status not in INVOICE_STATUSES:
            raise CrmValidationError(f"Invalid invoice status filter '{status}'.")
        cid = _validate_uuid(customer_id, "customer_id") if customer_id else ""
        pid = _validate_uuid(project_id, "project_id") if project_id else ""
        if sort_by not in {
            "created_at",
            "issue_date",
            "due_date",
            "total_amount",
            "invoice_number",
        }:
            raise CrmValidationError(f"Invalid sort_by field '{sort_by}'.")
        if sort_dir not in {"asc", "desc"}:
            raise CrmValidationError("sort_dir must be 'asc' or 'desc'.")

        page = max(1, page)
        per_page = max(1, min(100, per_page))

        with ThreadPoolExecutor(max_workers=2) as executor:
            lookups_future = executor.submit(self._load_customer_and_project_maps)
            rows_future = executor.submit(
                repo.list_invoices,
                self.workspace_id,
                status=status.strip(),
                customer_id=cid,
                project_id=pid,
            )
            customer_map, project_map = lookups_future.result()
            rows = rows_future.result()

        ref_date = today or date.today()
        needle = search.strip().lower()
        filtered: list[dict[str, Any]] = []

        for row in rows:
            serialized = _serialize_invoice(
                row, customer_map=customer_map, project_map=project_map, today=ref_date
            )
            if overdue_only and not serialized["is_overdue"]:
                continue
            if needle:
                haystack = " ".join(
                    [
                        str(serialized.get("invoice_number", "")),
                        str(serialized.get("title", "")),
                        str(serialized.get("customer_name", "")),
                        str(serialized.get("company_name", "")),
                        str(serialized.get("project_name", "")),
                    ]
                ).lower()
                if needle not in haystack:
                    continue
            filtered.append(serialized)

        reverse = sort_dir == "desc"
        if sort_by == "total_amount":
            filtered.sort(
                key=lambda r: _to_decimal(r.get("total_amount")), reverse=reverse
            )
        elif sort_by == "invoice_number":
            filtered.sort(
                key=lambda r: str(r.get("invoice_number", "")).lower(), reverse=reverse
            )
        else:
            filtered.sort(
                key=lambda r: str(r.get(sort_by) or r.get("created_at") or ""),
                reverse=reverse,
            )

        total = len(filtered)
        start_idx = (page - 1) * per_page
        paginated = filtered[start_idx : start_idx + per_page]

        return {
            "data": paginated,
            "meta": {"page": page, "per_page": per_page, "total": total},
        }

    def get_invoice_detail(
        self, invoice_id: str, today: date | None = None
    ) -> dict[str, Any]:
        repo = self._require_repository()
        iid = _validate_uuid(invoice_id, "invoice_id")
        inv = repo.get_invoice(self.workspace_id, iid)
        if not inv:
            raise CrmNotFoundError("Invoice not found.")

        with ThreadPoolExecutor(max_workers=3) as executor:
            items_future = executor.submit(repo.list_invoice_items, self.workspace_id, iid)
            pay_future = executor.submit(repo.list_invoice_payments, self.workspace_id, iid)
            lookups_future = executor.submit(self._load_customer_and_project_maps)
            items = items_future.result()
            payments = pay_future.result()
            customer_map, project_map = lookups_future.result()

        customer = (
            customer_map.get(str(inv.get("customer_id") or ""))
            if inv.get("customer_id")
            else None
        )
        project = (
            project_map.get(str(inv.get("project_id") or ""))
            if inv.get("project_id")
            else None
        )
        opportunity = None
        if inv.get("opportunity_id") and self.crm_repository is not None:
            opportunity = self.crm_repository.get_lead(
                self.workspace_id, str(inv["opportunity_id"])
            )

        serialized = _serialize_invoice(
            inv, customer_map=customer_map, project_map=project_map, today=today
        )
        return {
            "invoice": serialized,
            "items": [_serialize_invoice_item(item) for item in items],
            "payments": [_serialize_payment(p) for p in payments],
            "customer": customer,
            "project": project,
            "opportunity": opportunity,
        }

    def create_invoice(
        self,
        data: dict[str, Any],
        allow_duplicate_opportunity: bool = False,
        today: date | None = None,
    ) -> dict[str, Any]:
        repo = self._require_repository()
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        customer_id, project_id, opportunity_id, customer_rec, project_rec = (
            self._validate_customer_and_project(
                data.get("customer_id"),
                data.get("project_id"),
                data.get("opportunity_id"),
                require_customer=True,
            )
        )

        if opportunity_id and not allow_duplicate_opportunity:
            existing_opp_inv = repo.find_invoice_by_opportunity(
                self.workspace_id, opportunity_id
            )
            if existing_opp_inv:
                raise CrmConflictError(
                    f"An invoice ({existing_opp_inv.get('invoice_number')}) already exists for this Won opportunity."
                )

        raw_number = _clean_text(
            data.get("invoice_number"), "invoice_number", 40, required=False
        )
        if raw_number:
            if repo.find_invoice_by_number(self.workspace_id, raw_number):
                raise CrmConflictError(
                    f"Invoice number '{raw_number}' already exists."
                )
            invoice_number = raw_number
        else:
            invoice_number = self._generate_next_invoice_number(repo)

        ref_date = today or date.today()
        issue_date = (
            _validate_optional_date(data.get("issue_date"), "issue_date")
            or ref_date.isoformat()
        )
        due_date = (
            _validate_optional_date(data.get("due_date"), "due_date")
            or issue_date
        )
        _validate_date_order(issue_date, due_date)

        status = _validate_choice(
            data.get("status"), "status", INVOICE_STATUSES, "Draft"
        )
        if status in {"Paid", "Partially Paid"}:
            raise CrmValidationError(
                "New invoices cannot be marked Paid or Partially Paid on creation. "
                "Create as Draft or Sent and record payments afterward."
            )

        tax_rate = _parse_tax_rate(data.get("tax_rate"))
        parsed_items, subtotal, tax_amount, total_amount = self._parse_line_items(
            data.get("items"), tax_rate
        )

        invoice_payload = {
            "customer_id": customer_id,
            "project_id": project_id,
            "opportunity_id": opportunity_id,
            "invoice_number": invoice_number,
            "title": _clean_text(data.get("title"), "title", 200),
            "issue_date": issue_date,
            "due_date": due_date,
            "status": status,
            "subtotal": f"{subtotal:.2f}",
            "tax_rate": f"{tax_rate:.2f}",
            "tax_amount": f"{tax_amount:.2f}",
            "total_amount": f"{total_amount:.2f}",
            "paid_amount": "0.00",
            "notes": _clean_text(data.get("notes"), "notes", 4000),
        }

        created = repo.create_invoice(self.workspace_id, invoice_payload)
        created_id = str(created["id"])
        for item in parsed_items:
            repo.create_invoice_item(
                self.workspace_id, {**item, "invoice_id": created_id}
            )

        return _serialize_invoice(
            created,
            customer_map={str(customer_rec["id"]): customer_rec} if customer_rec else {},
            project_map={str(project_rec["id"]): project_rec} if project_rec else {},
            today=ref_date,
        )

    def update_invoice(
        self, invoice_id: str, data: dict[str, Any], today: date | None = None
    ) -> dict[str, Any]:
        repo = self._require_repository()
        iid = _validate_uuid(invoice_id, "invoice_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        current = repo.get_invoice(self.workspace_id, iid)
        if not current:
            raise CrmNotFoundError("Invoice not found.")

        payload: dict[str, Any] = {}
        current_paid = _to_decimal(current.get("paid_amount"))

        if "invoice_number" in data:
            next_num = _clean_text(
                data.get("invoice_number"), "invoice_number", 40, required=True
            )
            existing = repo.find_invoice_by_number(self.workspace_id, next_num)
            if existing and str(existing.get("id")) != iid:
                raise CrmConflictError(
                    f"Invoice number '{next_num}' is already in use."
                )
            payload["invoice_number"] = next_num

        if "title" in data:
            payload["title"] = _clean_text(data.get("title"), "title", 200)
        if "notes" in data:
            payload["notes"] = _clean_text(data.get("notes"), "notes", 4000)

        if "customer_id" in data or "project_id" in data:
            next_cid_raw = (
                data.get("customer_id")
                if "customer_id" in data
                else current.get("customer_id")
            )
            next_pid_raw = (
                data.get("project_id")
                if "project_id" in data
                else current.get("project_id")
            )
            cid, pid, _, _, _ = self._validate_customer_and_project(
                next_cid_raw, next_pid_raw, require_customer=True
            )
            if "customer_id" in data:
                payload["customer_id"] = cid
            if "project_id" in data:
                payload["project_id"] = pid

        next_issue = str(current.get("issue_date"))
        next_due = str(current.get("due_date"))
        if "issue_date" in data:
            next_issue = (
                _validate_optional_date(data.get("issue_date"), "issue_date")
                or next_issue
            )
            payload["issue_date"] = next_issue
        if "due_date" in data:
            next_due = (
                _validate_optional_date(data.get("due_date"), "due_date") or next_due
            )
            payload["due_date"] = next_due
        _validate_date_order(next_issue, next_due)

        if "status" in data:
            next_status = _validate_choice(
                data.get("status"), "status", INVOICE_STATUSES, "Draft"
            )
            if next_status in {"Paid", "Partially Paid"} and current_paid == Decimal("0.00"):
                raise CrmValidationError(
                    "Use Record Payment to transition an invoice to Partially Paid or Paid."
                )
            if next_status == "Cancelled" and current_paid > Decimal("0.00"):
                raise CrmValidationError(
                    "Cannot cancel an invoice that already has recorded payments."
                )
            payload["status"] = next_status

        next_tax_rate = (
            _parse_tax_rate(data.get("tax_rate"))
            if "tax_rate" in data
            else _to_decimal(current.get("tax_rate"))
        )

        new_items: list[dict[str, Any]] | None = None
        if "items" in data:
            new_items, subtotal, tax_amount, total_amount = self._parse_line_items(
                data.get("items"), next_tax_rate
            )
            if total_amount < current_paid:
                raise CrmValidationError(
                    f"Invoice total (${total_amount:,.2f}) cannot be less than already paid amount (${current_paid:,.2f})."
                )
            payload["subtotal"] = f"{subtotal:.2f}"
            payload["tax_rate"] = f"{next_tax_rate:.2f}"
            payload["tax_amount"] = f"{tax_amount:.2f}"
            payload["total_amount"] = f"{total_amount:.2f}"
            if current_paid > Decimal("0.00"):
                payload["status"] = (
                    "Paid" if current_paid >= total_amount else "Partially Paid"
                )
        elif "tax_rate" in data:
            subtotal = _to_decimal(current.get("subtotal"))
            tax_amount = (subtotal * next_tax_rate / Decimal("100")).quantize(
                TWO_PLACES, rounding=ROUND_HALF_UP
            )
            total_amount = (subtotal + tax_amount).quantize(
                TWO_PLACES, rounding=ROUND_HALF_UP
            )
            if total_amount < current_paid:
                raise CrmValidationError(
                    f"Invoice total (${total_amount:,.2f}) cannot be less than already paid amount (${current_paid:,.2f})."
                )
            payload["tax_rate"] = f"{next_tax_rate:.2f}"
            payload["tax_amount"] = f"{tax_amount:.2f}"
            payload["total_amount"] = f"{total_amount:.2f}"
            if current_paid > Decimal("0.00"):
                payload["status"] = (
                    "Paid" if current_paid >= total_amount else "Partially Paid"
                )

        if not payload:
            raise CrmValidationError("No valid fields provided for update.")

        updated = repo.update_invoice(self.workspace_id, iid, payload)
        if not updated:
            raise CrmNotFoundError("Invoice not found.")

        if new_items is not None:
            repo.delete_invoice_items_by_invoice(self.workspace_id, iid)
            for item in new_items:
                repo.create_invoice_item(self.workspace_id, {**item, "invoice_id": iid})

        customer_map, project_map = self._load_customer_and_project_maps()
        return _serialize_invoice(
            updated, customer_map=customer_map, project_map=project_map, today=today
        )

    def delete_invoice(self, invoice_id: str) -> None:
        repo = self._require_repository()
        iid = _validate_uuid(invoice_id, "invoice_id")
        if not repo.delete_invoice(self.workspace_id, iid):
            raise CrmNotFoundError("Invoice not found.")

    def _recalculate_invoice_payments(
        self,
        repo: FinanceRepository,
        invoice: dict[str, Any],
        today: date | None = None,
    ) -> dict[str, Any]:
        iid = str(invoice["id"])
        payments = repo.list_invoice_payments(self.workspace_id, iid)
        total_paid = sum(
            (_to_decimal(p.get("amount")) for p in payments), Decimal("0.00")
        ).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

        total_amount = _to_decimal(invoice.get("total_amount"))
        current_status = str(invoice.get("status", "Sent"))
        ref_date = today or date.today()
        due = _parse_optional_date(invoice.get("due_date"))

        if current_status == "Cancelled" and total_paid == Decimal("0.00"):
            next_status = "Cancelled"
        elif total_amount > Decimal("0.00") and total_paid >= total_amount:
            next_status = "Paid"
        elif total_paid > Decimal("0.00"):
            next_status = "Partially Paid"
        else:
            if due is not None and due < ref_date and current_status != "Draft":
                next_status = "Overdue"
            elif current_status in {"Paid", "Partially Paid"}:
                next_status = "Sent"
            else:
                next_status = current_status

        updated = repo.update_invoice(
            self.workspace_id,
            iid,
            {"paid_amount": f"{total_paid:.2f}", "status": next_status},
        )
        return updated or invoice

    def record_payment(
        self, invoice_id: str, data: dict[str, Any], today: date | None = None
    ) -> dict[str, Any]:
        repo = self._require_repository()
        iid = _validate_uuid(invoice_id, "invoice_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        invoice = repo.get_invoice(self.workspace_id, iid)
        if not invoice:
            raise CrmNotFoundError("Invoice not found.")

        status = str(invoice.get("status", "Draft"))
        if status == "Cancelled":
            raise CrmValidationError(
                "Cannot record a payment against a cancelled invoice."
            )

        total_amount = _to_decimal(invoice.get("total_amount"))
        paid_amount = _to_decimal(invoice.get("paid_amount"))
        balance_due = max(Decimal("0.00"), total_amount - paid_amount)

        if status == "Paid" or balance_due <= Decimal("0.00"):
            raise CrmValidationError("This invoice is already fully paid.")

        amount = _parse_money(data.get("amount"), "amount", allow_zero=False)
        if amount > balance_due:
            raise CrmValidationError(
                f"Payment amount (${amount:,.2f}) exceeds the remaining balance (${balance_due:,.2f})."
            )

        ref_date = today or date.today()
        payment_date = (
            _validate_optional_date(data.get("payment_date"), "payment_date")
            or ref_date.isoformat()
        )
        payment_method = _validate_choice(
            data.get("payment_method"),
            "payment_method",
            PAYMENT_METHODS,
            "Bank Transfer",
        )

        payment = repo.create_payment(
            self.workspace_id,
            {
                "invoice_id": iid,
                "payment_date": payment_date,
                "amount": f"{amount:.2f}",
                "payment_method": payment_method,
                "reference": _clean_text(data.get("reference"), "reference", 120),
                "notes": _clean_text(data.get("notes"), "notes", 1000),
            },
        )

        updated_invoice = self._recalculate_invoice_payments(repo, invoice, today=ref_date)
        customer_map, project_map = self._load_customer_and_project_maps()
        return {
            "payment": _serialize_payment(payment),
            "invoice": _serialize_invoice(
                updated_invoice,
                customer_map=customer_map,
                project_map=project_map,
                today=ref_date,
            ),
        }

    def delete_payment(self, payment_id: str, today: date | None = None) -> dict[str, Any]:
        repo = self._require_repository()
        pid = _validate_uuid(payment_id, "payment_id")
        payment = repo.get_payment(self.workspace_id, pid)
        if not payment:
            raise CrmNotFoundError("Payment record not found.")

        invoice_id = str(payment["invoice_id"])
        if not repo.delete_payment(self.workspace_id, pid):
            raise CrmNotFoundError("Payment record not found.")

        invoice = repo.get_invoice(self.workspace_id, invoice_id)
        updated_invoice = (
            self._recalculate_invoice_payments(repo, invoice, today=today)
            if invoice
            else None
        )
        return {
            "deleted": True,
            "invoice": _serialize_invoice(updated_invoice, today=today)
            if updated_invoice
            else None,
        }

    def list_expenses(
        self,
        search: str = "",
        category: str = "",
        payment_method: str = "",
        project_id: str = "",
        customer_id: str = "",
        date_from: str = "",
        date_to: str = "",
        sort_by: str = "expense_date",
        sort_dir: str = "desc",
        page: int = 1,
        per_page: int = 50,
    ) -> dict[str, Any]:
        repo = self._require_repository()
        if category and category not in EXPENSE_CATEGORIES:
            raise CrmValidationError(f"Invalid expense category filter '{category}'.")
        if payment_method and payment_method not in PAYMENT_METHODS:
            raise CrmValidationError(
                f"Invalid payment_method filter '{payment_method}'."
            )
        pid = _validate_uuid(project_id, "project_id") if project_id else ""
        cid = _validate_uuid(customer_id, "customer_id") if customer_id else ""
        if sort_by not in {"expense_date", "amount", "created_at", "category"}:
            raise CrmValidationError(f"Invalid sort_by field '{sort_by}'.")
        if sort_dir not in {"asc", "desc"}:
            raise CrmValidationError("sort_dir must be 'asc' or 'desc'.")

        parsed_from = (
            _parse_optional_date(_validate_optional_date(date_from, "date_from"))
            if date_from
            else None
        )
        parsed_to = (
            _parse_optional_date(_validate_optional_date(date_to, "date_to"))
            if date_to
            else None
        )

        page = max(1, page)
        per_page = max(1, min(100, per_page))

        with ThreadPoolExecutor(max_workers=2) as executor:
            lookups_future = executor.submit(self._load_customer_and_project_maps)
            rows_future = executor.submit(
                repo.list_expenses,
                self.workspace_id,
                category=category.strip(),
                payment_method=payment_method.strip(),
                project_id=pid,
                customer_id=cid,
            )
            customer_map, project_map = lookups_future.result()
            rows = rows_future.result()

        needle = search.strip().lower()
        filtered: list[dict[str, Any]] = []

        for row in rows:
            serialized = _serialize_expense(
                row, project_map=project_map, customer_map=customer_map
            )
            exp_date = _parse_optional_date(serialized.get("expense_date"))
            if parsed_from is not None and (exp_date is None or exp_date < parsed_from):
                continue
            if parsed_to is not None and (exp_date is None or exp_date > parsed_to):
                continue

            if needle:
                haystack = " ".join(
                    [
                        str(serialized.get("category", "")),
                        str(serialized.get("description", "")),
                        str(serialized.get("notes", "")),
                        str(serialized.get("project_name", "")),
                        str(serialized.get("customer_name", "")),
                    ]
                ).lower()
                if needle not in haystack:
                    continue

            filtered.append(serialized)

        reverse = sort_dir == "desc"
        if sort_by == "amount":
            filtered.sort(key=lambda r: _to_decimal(r.get("amount")), reverse=reverse)
        elif sort_by == "category":
            filtered.sort(
                key=lambda r: str(r.get("category", "")).lower(), reverse=reverse
            )
        else:
            filtered.sort(
                key=lambda r: str(r.get(sort_by) or r.get("created_at") or ""),
                reverse=reverse,
            )

        total = len(filtered)
        start_idx = (page - 1) * per_page
        paginated = filtered[start_idx : start_idx + per_page]

        return {
            "data": paginated,
            "meta": {"page": page, "per_page": per_page, "total": total},
        }

    def get_expense(self, expense_id: str) -> dict[str, Any]:
        repo = self._require_repository()
        eid = _validate_uuid(expense_id, "expense_id")
        expense = repo.get_expense(self.workspace_id, eid)
        if not expense:
            raise CrmNotFoundError("Expense not found.")
        customer_map, project_map = self._load_customer_and_project_maps()
        return _serialize_expense(
            expense, project_map=project_map, customer_map=customer_map
        )

    def create_expense(
        self, data: dict[str, Any], today: date | None = None
    ) -> dict[str, Any]:
        repo = self._require_repository()
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        customer_id, project_id, _, customer_rec, project_rec = (
            self._validate_customer_and_project(
                data.get("customer_id"),
                data.get("project_id"),
                require_customer=False,
            )
        )
        description = _clean_text(
            data.get("description"), "description", 300, required=True
        )
        amount = _parse_money(data.get("amount"), "amount", allow_zero=False)
        ref_date = today or date.today()
        expense_date = (
            _validate_optional_date(data.get("expense_date"), "expense_date")
            or ref_date.isoformat()
        )
        category = _validate_choice(
            data.get("category"), "category", EXPENSE_CATEGORIES, "Operations"
        )
        payment_method = _validate_choice(
            data.get("payment_method"), "payment_method", PAYMENT_METHODS, "Card"
        )

        created = repo.create_expense(
            self.workspace_id,
            {
                "project_id": project_id,
                "customer_id": customer_id,
                "category": category,
                "description": description,
                "amount": f"{amount:.2f}",
                "expense_date": expense_date,
                "payment_method": payment_method,
                "notes": _clean_text(data.get("notes"), "notes", 2000),
            },
        )
        return _serialize_expense(
            created,
            project_map={str(project_rec["id"]): project_rec} if project_rec else {},
            customer_map={str(customer_rec["id"]): customer_rec} if customer_rec else {},
        )

    def update_expense(self, expense_id: str, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repository()
        eid = _validate_uuid(expense_id, "expense_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        current = repo.get_expense(self.workspace_id, eid)
        if not current:
            raise CrmNotFoundError("Expense not found.")

        payload: dict[str, Any] = {}
        if "description" in data:
            payload["description"] = _clean_text(
                data.get("description"), "description", 300, required=True
            )
        if "amount" in data:
            amount = _parse_money(data.get("amount"), "amount", allow_zero=False)
            payload["amount"] = f"{amount:.2f}"
        if "expense_date" in data:
            parsed_date = _validate_optional_date(data.get("expense_date"), "expense_date")
            if not parsed_date:
                raise CrmValidationError("expense_date cannot be empty.")
            payload["expense_date"] = parsed_date
        if "category" in data:
            payload["category"] = _validate_choice(
                data.get("category"), "category", EXPENSE_CATEGORIES, "Operations"
            )
        if "payment_method" in data:
            payload["payment_method"] = _validate_choice(
                data.get("payment_method"), "payment_method", PAYMENT_METHODS, "Card"
            )
        if "notes" in data:
            payload["notes"] = _clean_text(data.get("notes"), "notes", 2000)

        if "project_id" in data:
            raw_pid = data.get("project_id")
            if raw_pid is None or str(raw_pid).strip() == "":
                payload["project_id"] = None
            else:
                _, pid, _, _, proj_rec = self._validate_customer_and_project(
                    None, raw_pid, require_customer=False
                )
                payload["project_id"] = pid
                if "customer_id" not in data and not current.get("customer_id") and proj_rec:
                    payload["customer_id"] = proj_rec.get("customer_id")

        if "customer_id" in data:
            raw_cid = data.get("customer_id")
            if raw_cid is None or str(raw_cid).strip() == "":
                payload["customer_id"] = None
            else:
                cid, _, _, _, _ = self._validate_customer_and_project(
                    raw_cid, None, require_customer=False
                )
                payload["customer_id"] = cid

        if not payload:
            raise CrmValidationError("No valid fields provided for update.")

        updated = repo.update_expense(self.workspace_id, eid, payload)
        if not updated:
            raise CrmNotFoundError("Expense not found.")

        customer_map, project_map = self._load_customer_and_project_maps()
        return _serialize_expense(
            updated, project_map=project_map, customer_map=customer_map
        )

    def delete_expense(self, expense_id: str) -> None:
        repo = self._require_repository()
        eid = _validate_uuid(expense_id, "expense_id")
        if not repo.delete_expense(self.workspace_id, eid):
            raise CrmNotFoundError("Expense not found.")
