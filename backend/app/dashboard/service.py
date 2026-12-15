from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from app.dashboard.repository import (
    DashboardDataSource,
    DashboardRawData,
    SupabaseDashboardDataSource,
    is_supabase_configured,
    resolve_supabase_key,
)
from app.finance.service import FinanceService
from app.projects.service import ProjectsService
from app.sales.service import SalesPipelineService
from app.supabase_client import DEFAULT_WORKSPACE_ID, resolve_workspace_id
from app.tasks.service import TasksService

COMPLETED_PROJECT_STATUSES = {"completed", "done", "archived", "cancelled"}
COMPLETED_TASK_STATUSES = {"done", "completed", "cancelled", "archived"}
UNPAID_INVOICE_STATUSES = {"unpaid", "pending", "sent", "overdue", "partial", "partially paid"}


def _to_decimal(value: Any) -> Decimal:
    """Safely convert numeric database values to Decimal."""
    if value is None or value == "":
        return Decimal("0")
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return Decimal("0")


def _parse_date(value: Any) -> date | None:
    """Parse ISO date or datetime strings into a calendar date."""
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    if len(text) >= 10:
        try:
            return date.fromisoformat(text[:10])
        except ValueError:
            return None
    return None


def _shift_month(year: int, month: int, offset: int) -> tuple[int, int]:
    """Shift (year, month) by an integer month offset."""
    total_months = year * 12 + (month - 1) + offset
    new_year = total_months // 12
    new_month = (total_months % 12) + 1
    return new_year, new_month


def _calculate_pct_change(current: Decimal, previous: Decimal, has_prev_data: bool) -> float | None:
    """Return percentage change only when reliable previous-month data exists."""
    if not has_prev_data or previous == Decimal("0"):
        return None
    change = ((current - previous) / previous) * Decimal("100")
    return float(round(change, 1))


class DashboardService:
    """Aggregates startup operations metrics for the Dashboard overview."""

    def __init__(
        self,
        data_source: DashboardDataSource | None = None,
        supabase_configured: bool = False,
        currency: str = "USD",
    ):
        self.data_source = data_source
        self.supabase_configured = supabase_configured
        self.currency = currency

    @classmethod
    def from_app_config(
        cls,
        config: dict[str, Any],
        workspace_id: str | None = None,
    ) -> "DashboardService":
        supabase_url = str(config.get("SUPABASE_URL", "")).strip()
        api_key = resolve_supabase_key(config)
        configured = is_supabase_configured(supabase_url, api_key)
        resolved_workspace = resolve_workspace_id(
            workspace_id,
            str(config.get("DEFAULT_WORKSPACE_ID", DEFAULT_WORKSPACE_ID)),
        )
        data_source = (
            SupabaseDashboardDataSource(
                supabase_url=supabase_url,
                api_key=api_key,
                workspace_id=resolved_workspace,
            )
            if configured
            else None
        )
        return cls(data_source=data_source, supabase_configured=configured)

    def get_overview(self, today: date | None = None) -> dict[str, Any]:
        reference_date = today or date.today()
        timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

        if not self.supabase_configured or self.data_source is None:
            return {
                "total_customers": None,
                "active_projects": None,
                "monthly_revenue": None,
                "monthly_expenses": None,
                "unpaid_invoice_amount": None,
                "pending_tasks": None,
                "monthly_financial_summary": [],
                "recent_activities": [],
                "attention_alerts": [],
                "comparisons": {
                    "monthly_revenue_change_pct": None,
                    "monthly_expenses_change_pct": None,
                },
                "sales_summary": {
                    "active_opportunities": None,
                    "active_pipeline_value": None,
                    "won_opportunities": None,
                    "won_deal_value": None,
                },
                "projects_summary": {
                    "total_projects": None,
                    "active_projects": None,
                    "planning_projects": None,
                    "on_hold_projects": None,
                    "completed_projects": None,
                    "delayed_projects": None,
                },
                "tasks_summary": {
                    "total_tasks": None,
                    "pending_tasks": None,
                    "todo_tasks": None,
                    "in_progress_tasks": None,
                    "in_review_tasks": None,
                    "completed_tasks": None,
                    "overdue_tasks": None,
                },
                "finance_summary": {
                    "total_revenue": None,
                    "total_expenses": None,
                    "net_profit": None,
                    "outstanding_invoice_amount": None,
                    "paid_invoices_count": None,
                    "unpaid_invoices_count": None,
                    "draft_invoices_count": None,
                    "overdue_invoices_count": None,
                },
                "data_status": {
                    "database_configured": False,
                    "database_connected": False,
                    "mode": "unconfigured",
                    "message": (
                        "Supabase PostgreSQL is not configured yet. Add your Supabase "
                        "credentials in backend/.env to display live workspace metrics."
                    ),
                    "currency": self.currency,
                    "last_updated": timestamp,
                },
            }

        raw = self.data_source.fetch_raw_data()
        return self._aggregate(raw=raw, today=reference_date, timestamp=timestamp)

    def _aggregate(
        self,
        raw: DashboardRawData,
        today: date,
        timestamp: str,
    ) -> dict[str, Any]:
        total_customers = len(raw.customers)

        active_projects = sum(
            1
            for project in raw.projects
            if str(project.get("status", "")).strip().lower() not in COMPLETED_PROJECT_STATUSES
        )

        unpaid_invoice_amount = self._calculate_unpaid_invoices(raw.invoices)

        current_ym = (today.year, today.month)
        prev_ym = _shift_month(today.year, today.month, -1)

        monthly_revenue = Decimal("0")
        monthly_expenses = Decimal("0")
        prev_revenue = Decimal("0")
        prev_expenses = Decimal("0")
        has_prev_revenue = False
        has_prev_expenses = False

        # Build 6-month window keys: 5 months ago through current month.
        six_month_keys = [_shift_month(today.year, today.month, offset) for offset in range(-5, 1)]
        monthly_buckets: dict[tuple[int, int], dict[str, Decimal]] = {
            ym: {"revenue": Decimal("0"), "expenses": Decimal("0")} for ym in six_month_keys
        }
        has_financial_entries = False

        all_cash_entries: list[dict[str, Any]] = list(raw.finance_entries)
        for payment in raw.invoice_payments:
            all_cash_entries.append(
                {
                    "type": "income",
                    "amount": payment.get("amount"),
                    "entry_date": payment.get("payment_date") or payment.get("created_at"),
                }
            )
        for expense in raw.expenses:
            all_cash_entries.append(
                {
                    "type": "expense",
                    "amount": expense.get("amount"),
                    "entry_date": expense.get("expense_date") or expense.get("created_at"),
                }
            )

        for entry in all_cash_entries:
            entry_date = _parse_date(entry.get("entry_date") or entry.get("created_at"))
            if entry_date is None:
                continue

            entry_type = str(entry.get("type", "")).strip().lower()
            amount = _to_decimal(entry.get("amount"))
            if amount < Decimal("0"):
                amount = Decimal("0")

            ym = (entry_date.year, entry_date.month)

            if entry_type == "income":
                has_financial_entries = True
                if ym == current_ym:
                    monthly_revenue += amount
                elif ym == prev_ym:
                    prev_revenue += amount
                    has_prev_revenue = True
                if ym in monthly_buckets:
                    monthly_buckets[ym]["revenue"] += amount

            elif entry_type == "expense":
                has_financial_entries = True
                if ym == current_ym:
                    monthly_expenses += amount
                elif ym == prev_ym:
                    prev_expenses += amount
                    has_prev_expenses = True
                if ym in monthly_buckets:
                    monthly_buckets[ym]["expenses"] += amount

        monthly_financial_summary: list[dict[str, Any]] = []
        if has_financial_entries:
            for year, month in six_month_keys:
                bucket_date = date(year, month, 1)
                monthly_financial_summary.append(
                    {
                        "month": f"{year:04d}-{month:02d}",
                        "label": bucket_date.strftime("%b %Y"),
                        "revenue": float(round(monthly_buckets[(year, month)]["revenue"], 2)),
                        "expenses": float(round(monthly_buckets[(year, month)]["expenses"], 2)),
                    }
                )

        recent_activities = self._normalize_activities(raw.activities, raw.interactions)
        attention_alerts = self._build_attention_alerts(raw=raw, today=today)
        sales_metrics = SalesPipelineService.compute_analytics(raw.leads)
        projects_metrics = ProjectsService.compute_overview(raw.projects, today=today)
        tasks_metrics = TasksService.compute_overview(raw.tasks, today=today)
        finance_metrics = FinanceService.compute_overview(
            invoices=raw.invoices,
            payments=raw.invoice_payments,
            expenses=raw.expenses,
            today=today,
            currency=self.currency,
        )

        return {
            "total_customers": total_customers,
            "active_projects": active_projects,
            "monthly_revenue": float(round(monthly_revenue, 2)),
            "monthly_expenses": float(round(monthly_expenses, 2)),
            "unpaid_invoice_amount": float(round(unpaid_invoice_amount, 2)),
            "pending_tasks": tasks_metrics["pending_tasks"],
            "monthly_financial_summary": monthly_financial_summary,
            "recent_activities": recent_activities,
            "attention_alerts": attention_alerts,
            "comparisons": {
                "monthly_revenue_change_pct": _calculate_pct_change(
                    monthly_revenue, prev_revenue, has_prev_revenue
                ),
                "monthly_expenses_change_pct": _calculate_pct_change(
                    monthly_expenses, prev_expenses, has_prev_expenses
                ),
            },
            "sales_summary": {
                "active_opportunities": sales_metrics["total_active_opportunities"],
                "active_pipeline_value": sales_metrics["total_active_pipeline_value"],
                "won_opportunities": sales_metrics["won_deals_count"],
                "won_deal_value": sales_metrics["won_deal_value"],
            },
            "projects_summary": {
                "total_projects": projects_metrics["total_projects"],
                "active_projects": projects_metrics["active_projects"],
                "planning_projects": projects_metrics["planning_projects"],
                "on_hold_projects": projects_metrics["on_hold_projects"],
                "completed_projects": projects_metrics["completed_projects"],
                "delayed_projects": projects_metrics["delayed_projects"],
            },
            "tasks_summary": {
                "total_tasks": tasks_metrics["total_tasks"],
                "pending_tasks": tasks_metrics["pending_tasks"],
                "todo_tasks": tasks_metrics["todo_tasks"],
                "in_progress_tasks": tasks_metrics["in_progress_tasks"],
                "in_review_tasks": tasks_metrics["in_review_tasks"],
                "completed_tasks": tasks_metrics["completed_tasks"],
                "overdue_tasks": tasks_metrics["overdue_tasks"],
            },
            "finance_summary": {
                "total_revenue": finance_metrics["total_revenue"],
                "total_expenses": finance_metrics["total_expenses"],
                "net_profit": finance_metrics["net_profit"],
                "outstanding_invoice_amount": finance_metrics["outstanding_invoice_amount"],
                "paid_invoices_count": finance_metrics["paid_invoices_count"],
                "unpaid_invoices_count": finance_metrics["unpaid_invoices_count"],
                "draft_invoices_count": finance_metrics["draft_invoices_count"],
                "overdue_invoices_count": finance_metrics["overdue_invoices_count"],
            },
            "data_status": {
                "database_configured": True,
                "database_connected": True,
                "mode": "live",
                "message": "Connected to Supabase PostgreSQL.",
                "currency": self.currency,
                "last_updated": timestamp,
            },
        }

    @staticmethod
    def _calculate_unpaid_invoices(invoices: list[dict[str, Any]]) -> Decimal:
        total = Decimal("0")
        for invoice in invoices:
            status = str(invoice.get("status", "")).strip().lower()
            if status not in UNPAID_INVOICE_STATUSES:
                continue
            raw_total = (
                invoice.get("total_amount")
                if invoice.get("total_amount") is not None
                else invoice.get("amount")
            )
            amount = _to_decimal(raw_total)
            paid = _to_decimal(invoice.get("paid_amount"))
            remaining = amount - paid
            if remaining > Decimal("0"):
                total += remaining
        return total

    @staticmethod
    def _normalize_activities(
        activities: list[dict[str, Any]],
        interactions: list[dict[str, Any]] | None = None,
    ) -> list[dict[str, Any]]:
        combined: list[dict[str, Any]] = list(activities)
        if not combined and interactions:
            for item in interactions:
                combined.append(
                    {
                        "id": f"crm-interaction-{item.get('id', '')}",
                        "type": f"crm_{str(item.get('interaction_type', 'note')).lower()}",
                        "title": item.get("summary") or "Customer interaction logged",
                        "description": f"{item.get('interaction_type', 'Note')} recorded in CRM",
                        "module": "Customers",
                        "created_at": item.get("occurred_at") or item.get("created_at") or "",
                    }
                )

        sorted_items = sorted(
            combined,
            key=lambda item: str(item.get("created_at") or item.get("timestamp") or ""),
            reverse=True,
        )
        normalized: list[dict[str, Any]] = []
        for idx, item in enumerate(sorted_items[:10]):
            normalized.append(
                {
                    "id": str(item.get("id") or f"activity-{idx}"),
                    "type": str(item.get("type") or "update"),
                    "title": str(item.get("title") or "Workspace update"),
                    "description": str(item.get("description") or ""),
                    "module": str(item.get("module") or "workspace"),
                    "timestamp": str(item.get("created_at") or item.get("timestamp") or ""),
                }
            )
        return normalized

    @staticmethod
    def _build_attention_alerts(raw: DashboardRawData, today: date) -> list[dict[str, Any]]:
        alerts: list[dict[str, Any]] = []
        covered_records: set[tuple[str, str]] = set()
        rule_to_derived_category = {
            "FINANCE_OVERDUE_INVOICE": "overdue_invoice",
            "PROJECT_DELAYED": "project_delayed",
            "PROJECT_DEADLINE_AT_RISK": "project_deadline",
            "TASK_OVERDUE": "overdue_task",
            "CRM_OVERDUE_FOLLOW_UP": "customer_follow_up",
        }

        # Include explicit Business Pulse alerts if present, skipping Resolved/Dismissed history rows.
        for idx, item in enumerate(raw.alerts):
            rule_code = str(item.get("rule_code") or "").strip().upper()
            record_id = str(item.get("record_id") or "").strip()
            derived_cat = rule_to_derived_category.get(rule_code)
            if derived_cat and record_id:
                covered_records.add((derived_cat, record_id))

            alert_status = str(item.get("status") or "Active").strip().lower()
            if alert_status in {"resolved", "dismissed"}:
                continue

            severity = str(item.get("severity") or "medium").lower()
            if severity not in {"critical", "high", "medium", "low"}:
                severity = "medium"
            alerts.append(
                {
                    "id": str(item.get("id") or f"pulse-{idx}"),
                    "severity": severity,
                    "category": str(item.get("category") or "pulse"),
                    "title": str(item.get("title") or "Attention needed"),
                    "description": str(item.get("description") or ""),
                    "due_date": item.get("due_date"),
                    "module": str(item.get("module") or "Business Pulse"),
                }
            )

        # Derive real alerts from overdue invoices, tasks, and approaching project deadlines.
        for invoice in raw.invoices:
            inv_id = str(invoice.get("id") or "").strip()
            if inv_id and ("overdue_invoice", inv_id) in covered_records:
                continue
            status = str(invoice.get("status", "")).strip().lower()
            due = _parse_date(invoice.get("due_date"))
            if status in UNPAID_INVOICE_STATUSES and due is not None and due < today:
                raw_total = (
                    invoice.get("total_amount")
                    if invoice.get("total_amount") is not None
                    else invoice.get("amount")
                )
                remaining = _to_decimal(raw_total) - _to_decimal(
                    invoice.get("paid_amount")
                )
                if remaining > Decimal("0"):
                    inv_label = invoice.get("invoice_number") or invoice.get("id") or "Invoice"
                    alerts.append(
                        {
                            "id": f"overdue-invoice-{invoice.get('id', inv_label)}",
                            "severity": "high",
                            "category": "overdue_invoice",
                            "title": f"Overdue invoice: {inv_label}",
                            "description": f"${remaining:,.2f} is past due since {due.isoformat()}.",
                            "due_date": due.isoformat(),
                            "module": "Financial Management",
                        }
                    )

        for project in raw.projects:
            proj_id = str(project.get("id") or "").strip()
            status = str(project.get("status", "")).strip().lower()
            due = _parse_date(project.get("deadline") or project.get("due_date"))
            if status not in COMPLETED_PROJECT_STATUSES and due is not None:
                days_left = (due - today).days
                if days_left < 0:
                    if proj_id and ("project_delayed", proj_id) in covered_records:
                        continue
                    alerts.append(
                        {
                            "id": f"project-delayed-{project.get('id', project.get('name'))}",
                            "severity": "high",
                            "category": "project_delayed",
                            "title": f"Delayed project: {project.get('name', 'Project')}",
                            "description": f"Deadline passed {abs(days_left)} day(s) ago on {due.isoformat()}.",
                            "due_date": due.isoformat(),
                            "module": "Projects",
                        }
                    )
                elif 0 <= days_left <= 7:
                    if proj_id and ("project_deadline", proj_id) in covered_records:
                        continue
                    alerts.append(
                        {
                            "id": f"project-deadline-{project.get('id', project.get('name'))}",
                            "severity": "medium",
                            "category": "project_deadline",
                            "title": f"Project deadline approaching: {project.get('name', 'Project')}",
                            "description": f"Due in {days_left} day(s) on {due.isoformat()}.",
                            "due_date": due.isoformat(),
                            "module": "Projects",
                        }
                    )

        for task in raw.tasks:
            task_id = str(task.get("id") or "").strip()
            if task_id and ("overdue_task", task_id) in covered_records:
                continue
            status = str(task.get("status", "")).strip().lower()
            due = _parse_date(task.get("due_date"))
            if status not in COMPLETED_TASK_STATUSES and due is not None and due < today:
                alerts.append(
                    {
                        "id": f"overdue-task-{task.get('id', task.get('title'))}",
                        "severity": "medium",
                        "category": "overdue_task",
                        "title": f"Overdue task: {task.get('title', 'Untitled task')}",
                        "description": f"Was due on {due.isoformat()}.",
                        "due_date": due.isoformat(),
                        "module": "Tasks",
                    }
                )

        for follow_up in raw.follow_ups:
            fu_id = str(follow_up.get("id") or "").strip()
            if fu_id and ("customer_follow_up", fu_id) in covered_records:
                continue
            status = str(follow_up.get("status", "")).strip().lower()
            due = _parse_date(follow_up.get("due_date"))
            if status == "pending" and due is not None and due <= today:
                is_overdue = due < today
                alerts.append(
                    {
                        "id": f"follow-up-{follow_up.get('id', follow_up.get('title'))}",
                        "severity": "high" if is_overdue else "medium",
                        "category": "customer_follow_up",
                        "title": f"Follow-up due: {follow_up.get('title', 'Customer follow-up')}",
                        "description": (
                            f"Overdue since {due.isoformat()}."
                            if is_overdue
                            else f"Scheduled for today ({due.isoformat()})."
                        ),
                        "due_date": due.isoformat(),
                        "module": "Customers",
                    }
                )

        severity_rank = {"critical": 0, "high": 1, "medium": 2, "low": 3}
        alerts.sort(key=lambda a: (severity_rank.get(a["severity"], 2), str(a.get("due_date") or "9999-12-31")))
        return alerts[:10]
