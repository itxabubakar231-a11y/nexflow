from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any
import uuid

from app.customers.service import CrmNotFoundError, CrmValidationError
from app.finance.service import UNPAID_INVOICE_STATUSES
from app.pulse.repository import (
    PulseDomainData,
    PulseRepository,
    SupabasePulseRepository,
)
from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    SchemaNotInitializedError,
    is_supabase_configured,
    resolve_supabase_key,
    resolve_workspace_id,
)
from app.tasks.service import compute_project_task_progress

PULSE_SEVERITIES = ("Critical", "High", "Medium", "Low")
PULSE_STATUSES = ("Active", "Acknowledged", "Resolved", "Dismissed")
PULSE_CATEGORIES = ("financial", "projects", "tasks", "sales", "crm")
UNPAID_INVOICE_STATUSES_LOWER = {s.lower() for s in UNPAID_INVOICE_STATUSES}
OPEN_LEAD_STATUSES = {"New", "Contacted", "Interested", "Negotiation"}
SEVERITY_RANK = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}
STATUS_RANK = {"Active": 0, "Acknowledged": 1, "Resolved": 2, "Dismissed": 3}
TWO_PLACES = Decimal("0.01")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _to_decimal(value: Any) -> Decimal:
    if value is None or value == "":
        return Decimal("0.00")
    try:
        dec = Decimal(str(value).strip())
        if not dec.is_finite():
            return Decimal("0.00")
        return dec.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError):
        return Decimal("0.00")


def _parse_date(value: Any) -> date | None:
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    if len(text) >= 10:
        try:
            return date.fromisoformat(text[:10])
        except ValueError:
            return None
    return None


def _valid_uuid_or_none(value: Any) -> str | None:
    if not value:
        return None
    try:
        return str(uuid.UUID(str(value).strip()))
    except (ValueError, TypeError):
        return None


def _normalize_enum(value: str, allowed: tuple[str, ...], field_name: str) -> str:
    cleaned = str(value or "").strip()
    for option in allowed:
        if option.lower() == cleaned.lower():
            return option
    raise CrmValidationError(f"{field_name} must be one of: {', '.join(allowed)}.")


def _health_band(score: int | None) -> str:
    if score is None:
        return "No Data"
    if score >= 80:
        return "Healthy"
    if score >= 60:
        return "Attention Needed"
    if score >= 40:
        return "At Risk"
    return "Critical"


class PulseService:
    """Rule-based Business Pulse risk detection, health scoring, and alert lifecycle."""

    def __init__(
        self,
        repository: PulseRepository | None = None,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
        supabase_configured: bool = False,
        currency: str = "USD",
    ):
        self.repository = repository
        self.workspace_id = workspace_id
        self.supabase_configured = supabase_configured
        self.currency = currency

    @classmethod
    def from_app_config(
        cls,
        config: dict[str, Any],
        requested_workspace_id: str | None = None,
    ) -> "PulseService":
        supabase_url = str(config.get("SUPABASE_URL", "")).strip()
        api_key = resolve_supabase_key(config)
        configured = is_supabase_configured(supabase_url, api_key)

        try:
            workspace_id = resolve_workspace_id(
                requested_workspace_id,
                str(config.get("DEFAULT_WORKSPACE_ID", DEFAULT_WORKSPACE_ID)),
            )
        except ValueError as exc:
            raise CrmValidationError("X-Workspace-Id must be a valid UUID.") from exc

        repository = (
            SupabasePulseRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        return cls(
            repository=repository,
            workspace_id=workspace_id,
            supabase_configured=configured,
        )

    def _require_configured(self) -> PulseRepository:
        if not self.supabase_configured or self.repository is None:
            raise DatabaseUnavailableError(
                "Supabase PostgreSQL is not configured. Configure SUPABASE_URL and "
                "SUPABASE_SECRET_KEY in backend/.env."
            )
        return self.repository

    # ------------------------------------------------------------------
    # Rule-based risk detection across existing domain tables
    # ------------------------------------------------------------------
    def _detect_signals(
        self, domain: PulseDomainData, today: date
    ) -> tuple[list[dict[str, Any]], dict[str, Any]]:
        analytics = domain.analytics
        customers_by_id = {
            str(row.get("id")): row for row in analytics.customers if row.get("id")
        }
        projects_by_id = {
            str(row.get("id")): row for row in analytics.projects if row.get("id")
        }

        signals: list[dict[str, Any]] = []
        signals.extend(
            self._detect_financial_signals(
                analytics.invoices,
                analytics.invoice_payments,
                analytics.expenses,
                customers_by_id,
                today,
            )
        )
        signals.extend(
            self._detect_project_signals(
                analytics.projects,
                analytics.tasks,
                customers_by_id,
                today,
            )
        )
        signals.extend(
            self._detect_task_signals(analytics.tasks, projects_by_id, today)
        )
        signals.extend(
            self._detect_sales_and_crm_signals(
                analytics.leads,
                domain.follow_ups,
                customers_by_id,
                today,
            )
        )

        health = self._compute_health_score(domain, signals, today)
        return signals, health

    @staticmethod
    def _detect_financial_signals(
        invoices: list[dict[str, Any]],
        payments: list[dict[str, Any]],
        expenses: list[dict[str, Any]],
        customers_by_id: dict[str, dict[str, Any]],
        today: date,
    ) -> list[dict[str, Any]]:
        detected: list[dict[str, Any]] = []
        month_prefix = f"{today.year:04d}-{today.month:02d}"

        for inv in invoices:
            inv_id = str(inv.get("id") or "").strip()
            if not inv_id:
                continue
            status = str(inv.get("status") or "").strip()
            if status.lower() not in UNPAID_INVOICE_STATUSES_LOWER:
                continue
            due = _parse_date(inv.get("due_date"))
            total_amt = _to_decimal(inv.get("total_amount"))
            paid_amt = _to_decimal(inv.get("paid_amount"))
            remaining = total_amt - paid_amt
            if remaining <= Decimal("0.00") or due is None:
                continue

            customer = customers_by_id.get(str(inv.get("customer_id") or ""))
            customer_label = (
                customer.get("company_name") or customer.get("full_name") or "customer"
                if customer
                else "customer"
            )
            inv_number = str(inv.get("invoice_number") or inv_id[:8])
            days_delta = (today - due).days

            if days_delta > 0:
                severity = (
                    "Critical"
                    if days_delta >= 14 or remaining >= Decimal("5000.00")
                    else "High"
                )
                detected.append(
                    {
                        "fingerprint": f"overdue_invoice:{inv_id}",
                        "severity": severity,
                        "category": "financial",
                        "rule_code": "FINANCE_OVERDUE_INVOICE",
                        "title": f"Overdue invoice {inv_number} (${remaining:,.2f})",
                        "description": (
                            f"Invoice {inv_number} for {customer_label} is {days_delta} day(s) "
                            f"past due (due {due.isoformat()}) with ${remaining:,.2f} unpaid."
                        ),
                        "why_it_matters": (
                            f"${remaining:,.2f} in expected cash inflow is delayed by {days_delta} day(s), "
                            "tightening short-term liquidity and increasing collection risk."
                        ),
                        "recommended_action": (
                            f"Follow up with {customer_label} on {inv_number} and record any partial "
                            "or full payment in Financial Management."
                        ),
                        "module": "Financial Management",
                        "module_section": "finance",
                        "record_type": "invoice",
                        "record_id": _valid_uuid_or_none(inv_id),
                        "record_label": inv_number,
                        "metric_value": f"${remaining:,.2f}",
                        "due_date": due.isoformat(),
                    }
                )
            elif -7 <= days_delta <= 0:
                days_until = abs(days_delta)
                detected.append(
                    {
                        "fingerprint": f"invoice_due_soon:{inv_id}",
                        "severity": "Medium",
                        "category": "financial",
                        "rule_code": "FINANCE_INVOICE_DUE_SOON",
                        "title": f"Invoice {inv_number} due soon (${remaining:,.2f})",
                        "description": (
                            f"Invoice {inv_number} for {customer_label} is due "
                            f"{'today' if days_until == 0 else f'in {days_until} day(s)'} "
                            f"({due.isoformat()})."
                        ),
                        "why_it_matters": (
                            "Proactive payment reminders before the due date prevent invoices "
                            "from slipping into overdue status."
                        ),
                        "recommended_action": (
                            f"Send a courtesy payment reminder for {inv_number} to {customer_label}."
                        ),
                        "module": "Financial Management",
                        "module_section": "finance",
                        "record_type": "invoice",
                        "record_id": _valid_uuid_or_none(inv_id),
                        "record_label": inv_number,
                        "metric_value": f"${remaining:,.2f}",
                        "due_date": due.isoformat(),
                    }
                )

        monthly_collected = Decimal("0.00")
        for pmt in payments:
            pdate = _parse_date(pmt.get("payment_date"))
            if pdate and pdate.isoformat().startswith(month_prefix):
                monthly_collected += _to_decimal(pmt.get("amount"))

        monthly_expenses = Decimal("0.00")
        for exp in expenses:
            edate = _parse_date(exp.get("expense_date"))
            if edate and edate.isoformat().startswith(month_prefix):
                monthly_expenses += _to_decimal(exp.get("amount"))

        if monthly_expenses > Decimal("0.00") and monthly_expenses > monthly_collected:
            deficit = monthly_expenses - monthly_collected
            severity = (
                "High"
                if deficit >= Decimal("2000.00")
                or (monthly_collected == Decimal("0.00") and monthly_expenses >= Decimal("500.00"))
                else "Medium"
            )
            detected.append(
                {
                    "fingerprint": f"finance_monthly_deficit:{month_prefix}",
                    "severity": severity,
                    "category": "financial",
                    "rule_code": "FINANCE_MONTHLY_DEFICIT",
                    "title": f"Monthly spending exceeds collected revenue (${deficit:,.2f} gap)",
                    "description": (
                        f"In {today.strftime('%B %Y')}, expenses (${monthly_expenses:,.2f}) exceed "
                        f"recorded invoice payments (${monthly_collected:,.2f})."
                    ),
                    "why_it_matters": (
                        f"Operating with a ${deficit:,.2f} cashflow deficit this month reduces runway "
                        "unless pending invoices are collected or discretionary costs are adjusted."
                    ),
                    "recommended_action": (
                        "Review top expense categories in Financial Management and prioritize collecting "
                        "open invoices."
                    ),
                    "module": "Financial Management",
                    "module_section": "finance",
                    "record_type": "workspace",
                    "record_id": None,
                    "record_label": today.strftime("%b %Y"),
                    "metric_value": f"-${deficit:,.2f}",
                    "due_date": None,
                }
            )

        return detected

    @staticmethod
    def _detect_project_signals(
        projects: list[dict[str, Any]],
        tasks: list[dict[str, Any]],
        customers_by_id: dict[str, dict[str, Any]],
        today: date,
    ) -> list[dict[str, Any]]:
        detected: list[dict[str, Any]] = []
        for project in projects:
            proj_id = str(project.get("id") or "").strip()
            if not proj_id:
                continue
            status = str(project.get("status") or "").strip()
            if status == "Completed":
                continue

            name = str(project.get("name") or "Untitled Project")
            priority = str(project.get("priority") or "Medium").strip()
            deadline = _parse_date(project.get("deadline"))
            project_tasks = [
                t for t in tasks if str(t.get("project_id") or "") == proj_id
            ]
            task_summary = compute_project_task_progress(project_tasks)
            progress = (
                int(task_summary["progress_percentage"])
                if task_summary["progress_percentage"] is not None
                else int(project.get("progress_percentage") or 0)
            )
            total_tasks = int(task_summary["total_tasks"])

            customer = customers_by_id.get(str(project.get("customer_id") or ""))
            customer_label = (
                customer.get("company_name") or customer.get("full_name") or ""
                if customer
                else ""
            )
            context_suffix = f" for {customer_label}" if customer_label else ""

            if deadline is not None and deadline < today:
                days_late = (today - deadline).days
                severity = (
                    "Critical"
                    if priority in {"Urgent", "High"} or days_late >= 14
                    else "High"
                )
                detected.append(
                    {
                        "fingerprint": f"project_delayed:{proj_id}",
                        "severity": severity,
                        "category": "projects",
                        "rule_code": "PROJECT_DELAYED",
                        "title": f"Delayed project: {name}",
                        "description": (
                            f"Project '{name}'{context_suffix} missed its {deadline.isoformat()} deadline "
                            f"by {days_late} day(s) ({progress}% complete)."
                        ),
                        "why_it_matters": (
                            "Missed client delivery deadlines increase churn risk, stall final invoice "
                            "milestones, and tie up team bandwidth."
                        ),
                        "recommended_action": (
                            f"Review blockers on '{name}', reassign overdue tasks, or align a revised "
                            "delivery deadline with the customer."
                        ),
                        "module": "Projects",
                        "module_section": "projects",
                        "record_type": "project",
                        "record_id": _valid_uuid_or_none(proj_id),
                        "record_label": name,
                        "metric_value": f"{progress}% complete",
                        "due_date": deadline.isoformat(),
                    }
                )
            elif deadline is not None and 0 <= (deadline - today).days <= 7:
                days_left = (deadline - today).days
                if progress < 75 or status in {"Planning", "On Hold"}:
                    severity = "High" if progress < 50 or status == "On Hold" else "Medium"
                    detected.append(
                        {
                            "fingerprint": f"project_deadline_risk:{proj_id}",
                            "severity": severity,
                            "category": "projects",
                            "rule_code": "PROJECT_DEADLINE_AT_RISK",
                            "title": f"Delivery risk on '{name}' ({progress}% complete)",
                            "description": (
                                f"Project '{name}'{context_suffix} is due "
                                f"{'today' if days_left == 0 else f'in {days_left} day(s)'} "
                                f"({deadline.isoformat()}) while in '{status}' status at {progress}%."
                            ),
                            "why_it_matters": (
                                f"With {days_left} day(s) left and only {progress}% completion"
                                + (
                                    f" ({total_tasks} linked task(s))"
                                    if total_tasks > 0
                                    else ""
                                )
                                + ", delivery is likely to slip without immediate intervention."
                            ),
                            "recommended_action": (
                                f"Prioritize remaining deliverables for '{name}' or update its scope and timeline."
                            ),
                            "module": "Projects",
                            "module_section": "projects",
                            "record_type": "project",
                            "record_id": _valid_uuid_or_none(proj_id),
                            "record_label": name,
                            "metric_value": f"{progress}% · {days_left}d left",
                            "due_date": deadline.isoformat(),
                        }
                    )
            elif status == "On Hold" and priority in {"Urgent", "High"}:
                detected.append(
                    {
                        "fingerprint": f"project_on_hold:{proj_id}",
                        "severity": "Medium",
                        "category": "projects",
                        "rule_code": "PROJECT_HIGH_PRIORITY_ON_HOLD",
                        "title": f"{priority}-priority project paused: {name}",
                        "description": (
                            f"Project '{name}'{context_suffix} is marked {priority} priority but remains On Hold."
                        ),
                        "why_it_matters": (
                            "Stalled high-priority projects delay value realization and revenue collection."
                        ),
                        "recommended_action": (
                            f"Confirm next steps to resume '{name}' or lower its priority if intentionally paused."
                        ),
                        "module": "Projects",
                        "module_section": "projects",
                        "record_type": "project",
                        "record_id": _valid_uuid_or_none(proj_id),
                        "record_label": name,
                        "metric_value": f"{priority} · On Hold",
                        "due_date": deadline.isoformat() if deadline else None,
                    }
                )

        return detected

    @staticmethod
    def _detect_task_signals(
        tasks: list[dict[str, Any]],
        projects_by_id: dict[str, dict[str, Any]],
        today: date,
    ) -> list[dict[str, Any]]:
        detected: list[dict[str, Any]] = []
        for task in tasks:
            task_id = str(task.get("id") or "").strip()
            if not task_id:
                continue
            status = str(task.get("status") or "").strip()
            if status == "Completed":
                continue

            title = str(task.get("title") or "Untitled task")
            priority = str(task.get("priority") or "Medium").strip()
            due = _parse_date(task.get("due_date"))
            project = projects_by_id.get(str(task.get("project_id") or ""))
            project_name = str(project.get("name") or "") if project else ""

            if due is not None and due < today:
                days_overdue = (today - due).days
                if priority == "Urgent" or (priority == "High" and days_overdue >= 7):
                    severity = "Critical"
                elif priority == "High" or days_overdue >= 5:
                    severity = "High"
                elif priority == "Medium" or days_overdue >= 2:
                    severity = "Medium"
                else:
                    severity = "Low"

                proj_note = f" (Project: {project_name})" if project_name else ""
                detected.append(
                    {
                        "fingerprint": f"task_overdue:{task_id}",
                        "severity": severity,
                        "category": "tasks",
                        "rule_code": "TASK_OVERDUE",
                        "title": f"Overdue {priority.lower()} task: {title}",
                        "description": (
                            f"Task '{title}'{proj_note} is {days_overdue} day(s) overdue "
                            f"(due {due.isoformat()}, currently {status})."
                        ),
                        "why_it_matters": (
                            f"Overdue {priority.lower()}-priority tasks bottleneck execution"
                            + (f" and reduce completion progress on '{project_name}'." if project_name else ".")
                        ),
                        "recommended_action": (
                            f"Complete '{title}', update its status in Tasks, or reschedule a realistic due date."
                        ),
                        "module": "Tasks",
                        "module_section": "tasks",
                        "record_type": "task",
                        "record_id": _valid_uuid_or_none(task_id),
                        "record_label": title,
                        "metric_value": f"{days_overdue}d overdue",
                        "due_date": due.isoformat(),
                    }
                )
            elif priority == "Urgent" and due is None:
                detected.append(
                    {
                        "fingerprint": f"task_urgent_no_due:{task_id}",
                        "severity": "Low",
                        "category": "tasks",
                        "rule_code": "TASK_URGENT_UNSCHEDULED",
                        "title": f"Urgent task missing due date: {title}",
                        "description": (
                            f"Task '{title}' is marked Urgent in '{status}' status without a target due date."
                        ),
                        "why_it_matters": (
                            "Urgent tasks without deadlines are easy to overlook in daily execution planning."
                        ),
                        "recommended_action": (
                            f"Set a target due date on '{title}' in Task Management."
                        ),
                        "module": "Tasks",
                        "module_section": "tasks",
                        "record_type": "task",
                        "record_id": _valid_uuid_or_none(task_id),
                        "record_label": title,
                        "metric_value": "Urgent · No date",
                        "due_date": None,
                    }
                )

        return detected

    @staticmethod
    def _detect_sales_and_crm_signals(
        leads: list[dict[str, Any]],
        follow_ups: list[dict[str, Any]],
        customers_by_id: dict[str, dict[str, Any]],
        today: date,
    ) -> list[dict[str, Any]]:
        detected: list[dict[str, Any]] = []

        for lead in leads:
            lead_id = str(lead.get("id") or "").strip()
            if not lead_id:
                continue
            status = str(lead.get("status") or "").strip()
            if status not in OPEN_LEAD_STATUSES:
                continue

            title = str(lead.get("title") or "Opportunity")
            value = _to_decimal(lead.get("estimated_value"))
            close_date = _parse_date(lead.get("expected_close_date"))
            last_touch = _parse_date(lead.get("updated_at") or lead.get("created_at"))

            if close_date is not None and close_date < today:
                days_past = (today - close_date).days
                severity = (
                    "High"
                    if value >= Decimal("5000.00") or days_past >= 14
                    else "Medium"
                )
                detected.append(
                    {
                        "fingerprint": f"sales_missed_close:{lead_id}",
                        "severity": severity,
                        "category": "sales",
                        "rule_code": "SALES_MISSED_EXPECTED_CLOSE",
                        "title": f"Overdue deal close date: {title} (${value:,.2f})",
                        "description": (
                            f"Opportunity '{title}' in '{status}' stage passed its expected close date "
                            f"({close_date.isoformat()}) {days_past} day(s) ago."
                        ),
                        "why_it_matters": (
                            f"${value:,.2f} of expected pipeline revenue has stalled past target close, "
                            "making revenue forecasts unreliable."
                        ),
                        "recommended_action": (
                            f"Contact the prospect on '{title}' and update the stage (Won/Lost) or "
                            "expected closing date in Sales Pipeline."
                        ),
                        "module": "Sales Pipeline",
                        "module_section": "sales",
                        "record_type": "lead",
                        "record_id": _valid_uuid_or_none(lead_id),
                        "record_label": title,
                        "metric_value": f"${value:,.2f}",
                        "due_date": close_date.isoformat(),
                    }
                )
            elif last_touch is not None and (today - last_touch).days >= 14:
                stale_days = (today - last_touch).days
                severity = (
                    "Medium"
                    if value >= Decimal("3000.00") or status == "Negotiation"
                    else "Low"
                )
                detected.append(
                    {
                        "fingerprint": f"sales_stale_deal:{lead_id}",
                        "severity": severity,
                        "category": "sales",
                        "rule_code": "SALES_STALE_OPPORTUNITY",
                        "title": f"Stale pipeline deal ({stale_days}d idle): {title}",
                        "description": (
                            f"Opportunity '{title}' (${value:,.2f}, stage '{status}') has not been updated "
                            f"in {stale_days} days."
                        ),
                        "why_it_matters": (
                            "Opportunities sitting idle for over two weeks lose buyer momentum and "
                            "drop significantly in conversion likelihood."
                        ),
                        "recommended_action": (
                            f"Log a customer interaction or schedule a follow-up for '{title}'."
                        ),
                        "module": "Sales Pipeline",
                        "module_section": "sales",
                        "record_type": "lead",
                        "record_id": _valid_uuid_or_none(lead_id),
                        "record_label": title,
                        "metric_value": f"${value:,.2f} · {stale_days}d",
                        "due_date": close_date.isoformat() if close_date else None,
                    }
                )

        for follow_up in follow_ups:
            fu_id = str(follow_up.get("id") or "").strip()
            if not fu_id:
                continue
            status = str(follow_up.get("status") or "").strip()
            if status.lower() != "pending":
                continue
            due = _parse_date(follow_up.get("due_date"))
            if due is None or due > today:
                continue

            days_delta = (today - due).days
            severity = "High" if days_delta >= 3 else ("Medium" if days_delta > 0 else "Low")
            customer = customers_by_id.get(str(follow_up.get("customer_id") or ""))
            customer_label = (
                customer.get("company_name") or customer.get("full_name") or "customer"
                if customer
                else "customer"
            )
            title = str(follow_up.get("title") or "Customer follow-up")
            detected.append(
                {
                    "fingerprint": f"crm_follow_up:{fu_id}",
                    "severity": severity,
                    "category": "crm",
                    "rule_code": "CRM_OVERDUE_FOLLOW_UP",
                    "title": f"Follow-up {'overdue' if days_delta > 0 else 'due today'}: {title}",
                    "description": (
                        f"Follow-up '{title}' for {customer_label} was scheduled for {due.isoformat()}."
                    ),
                    "why_it_matters": (
                        "Missed customer follow-ups slow relationship trust and reduce deal conversion and retention."
                    ),
                    "recommended_action": (
                        f"Reach out to {customer_label} and mark '{title}' complete in Customers."
                    ),
                    "module": "Customers",
                    "module_section": "customers",
                    "record_type": "follow_up",
                    "record_id": _valid_uuid_or_none(fu_id),
                    "record_label": title,
                    "metric_value": "Due today" if days_delta == 0 else f"{days_delta}d overdue",
                    "due_date": due.isoformat(),
                }
            )

        return detected

    # ------------------------------------------------------------------
    # Business Health Score (0-100 across 4 transparent pillars)
    # ------------------------------------------------------------------
    @staticmethod
    def _compute_health_score(
        domain: PulseDomainData,
        signals: list[dict[str, Any]],
        today: date,
    ) -> dict[str, Any]:
        analytics = domain.analytics
        total_records = (
            len(analytics.customers)
            + len(analytics.leads)
            + len(domain.follow_ups)
            + len(analytics.projects)
            + len(analytics.tasks)
            + len(analytics.invoices)
            + len(analytics.expenses)
        )

        if total_records == 0:
            return {
                "score": None,
                "max_score": 100,
                "band": "No Data",
                "summary": (
                    "Add records in CRM, Sales Pipeline, Projects, Tasks, or Finance "
                    "to calculate a live Business Health Score."
                ),
                "pillars": [
                    {
                        "key": "financial",
                        "label": "Financial Health",
                        "score": None,
                        "max_score": 25,
                        "status": "No Data",
                        "factors": ["No invoices, payments, or expenses recorded yet."],
                    },
                    {
                        "key": "projects",
                        "label": "Project Delivery",
                        "score": None,
                        "max_score": 25,
                        "status": "No Data",
                        "factors": ["No projects recorded yet."],
                    },
                    {
                        "key": "tasks",
                        "label": "Task Execution",
                        "score": None,
                        "max_score": 25,
                        "status": "No Data",
                        "factors": ["No tasks recorded yet."],
                    },
                    {
                        "key": "sales_crm",
                        "label": "Pipeline & CRM",
                        "score": None,
                        "max_score": 25,
                        "status": "No Data",
                        "factors": ["No customers, deals, or follow-ups recorded yet."],
                    },
                ],
            }

        # 1. Financial Health (25 pts)
        fin_score = 25
        fin_factors: list[str] = []
        overdue_invs = [s for s in signals if s["rule_code"] == "FINANCE_OVERDUE_INVOICE"]
        due_soon_invs = [s for s in signals if s["rule_code"] == "FINANCE_INVOICE_DUE_SOON"]
        deficit_sigs = [s for s in signals if s["rule_code"] == "FINANCE_MONTHLY_DEFICIT"]
        if overdue_invs:
            ded = min(15, 6 * len(overdue_invs))
            fin_score -= ded
            fin_factors.append(f"{len(overdue_invs)} overdue unpaid invoice(s) (-{ded} pts)")
        if deficit_sigs:
            fin_score -= 6
            fin_factors.append("Monthly expenses exceed collected payments (-6 pts)")
        if len(due_soon_invs) >= 2:
            fin_score -= 2
            fin_factors.append(f"{len(due_soon_invs)} invoices due within 7 days (-2 pts)")
        fin_score = max(0, fin_score)
        if not fin_factors:
            fin_factors.append("No overdue invoices or cashflow deficit detected.")

        # 2. Project Delivery (25 pts)
        proj_score = 25
        proj_factors: list[str] = []
        delayed_projs = [s for s in signals if s["rule_code"] == "PROJECT_DELAYED"]
        at_risk_projs = [s for s in signals if s["rule_code"] == "PROJECT_DEADLINE_AT_RISK"]
        on_hold_projs = [s for s in signals if s["rule_code"] == "PROJECT_HIGH_PRIORITY_ON_HOLD"]
        if delayed_projs:
            ded = min(16, 7 * len(delayed_projs))
            proj_score -= ded
            proj_factors.append(f"{len(delayed_projs)} delayed project(s) past deadline (-{ded} pts)")
        if at_risk_projs:
            ded = min(6, 4 * len(at_risk_projs))
            proj_score -= ded
            proj_factors.append(f"{len(at_risk_projs)} upcoming deadline(s) at delivery risk (-{ded} pts)")
        if on_hold_projs:
            proj_score -= 3
            proj_factors.append(f"{len(on_hold_projs)} high-priority project(s) On Hold (-3 pts)")
        proj_score = max(0, proj_score)
        if not proj_factors:
            proj_factors.append("All active project timelines are on track.")

        # 3. Task Execution (25 pts)
        task_score = 25
        task_factors: list[str] = []
        overdue_tasks = [s for s in signals if s["rule_code"] == "TASK_OVERDUE"]
        urgent_unsched = [s for s in signals if s["rule_code"] == "TASK_URGENT_UNSCHEDULED"]
        open_tasks_count = sum(
            1 for t in analytics.tasks if str(t.get("status") or "").strip() != "Completed"
        )
        if overdue_tasks:
            high_or_crit = sum(1 for t in overdue_tasks if t["severity"] in {"Critical", "High"})
            other_od = len(overdue_tasks) - high_or_crit
            ded = min(18, high_or_crit * 5 + other_od * 3)
            task_score -= ded
            task_factors.append(f"{len(overdue_tasks)} overdue task(s) (-{ded} pts)")
        if open_tasks_count > 0 and overdue_tasks:
            overdue_ratio = len(overdue_tasks) / open_tasks_count
            if overdue_ratio > 0.30:
                task_score -= 4
                task_factors.append(f"{round(overdue_ratio * 100)}% of open tasks are overdue (-4 pts)")
        if urgent_unsched:
            task_score -= 1
            task_factors.append(f"{len(urgent_unsched)} urgent task(s) missing due date (-1 pt)")
        task_score = max(0, task_score)
        if not task_factors:
            task_factors.append("Zero overdue tasks across active work.")

        # 4. Pipeline & CRM (25 pts)
        sales_score = 25
        sales_factors: list[str] = []
        missed_deals = [s for s in signals if s["rule_code"] == "SALES_MISSED_EXPECTED_CLOSE"]
        stale_deals = [s for s in signals if s["rule_code"] == "SALES_STALE_OPPORTUNITY"]
        overdue_fus = [s for s in signals if s["rule_code"] == "CRM_OVERDUE_FOLLOW_UP"]
        if missed_deals:
            ded = min(12, 4 * len(missed_deals))
            sales_score -= ded
            sales_factors.append(f"{len(missed_deals)} deal(s) past expected close (-{ded} pts)")
        if overdue_fus:
            ded = min(8, 4 * len(overdue_fus))
            sales_score -= ded
            sales_factors.append(f"{len(overdue_fus)} customer follow-up(s) due or overdue (-{ded} pts)")
        if stale_deals:
            ded = min(5, 2 * len(stale_deals))
            sales_score -= ded
            sales_factors.append(f"{len(stale_deals)} stale pipeline deal(s) >= 14d idle (-{ded} pts)")
        sales_score = max(0, sales_score)
        if not sales_factors:
            sales_factors.append("Sales pipeline and customer follow-ups are up to date.")

        total_score = fin_score + proj_score + task_score + sales_score
        band = _health_band(total_score)
        pillar_status = lambda val: (
            "Healthy" if val >= 20 else ("Attention Needed" if val >= 15 else ("At Risk" if val >= 10 else "Critical"))
        )
        summary = (
            f"Overall health is {band} ({total_score}/100) as of {today.isoformat()} "
            f"based on {len(signals)} detected operational check(s)."
        )

        return {
            "score": total_score,
            "max_score": 100,
            "band": band,
            "summary": summary,
            "pillars": [
                {
                    "key": "financial",
                    "label": "Financial Health",
                    "score": fin_score,
                    "max_score": 25,
                    "status": pillar_status(fin_score),
                    "factors": fin_factors,
                },
                {
                    "key": "projects",
                    "label": "Project Delivery",
                    "score": proj_score,
                    "max_score": 25,
                    "status": pillar_status(proj_score),
                    "factors": proj_factors,
                },
                {
                    "key": "tasks",
                    "label": "Task Execution",
                    "score": task_score,
                    "max_score": 25,
                    "status": pillar_status(task_score),
                    "factors": task_factors,
                },
                {
                    "key": "sales_crm",
                    "label": "Pipeline & CRM",
                    "score": sales_score,
                    "max_score": 25,
                    "status": pillar_status(sales_score),
                    "factors": sales_factors,
                },
            ],
        }

    # ------------------------------------------------------------------
    # Deduplicated persistence & status synchronization
    # ------------------------------------------------------------------
    def _sync_signals_with_store(
        self,
        repo: PulseRepository,
        signals: list[dict[str, Any]],
    ) -> tuple[list[dict[str, Any]], bool]:
        existing_rows, persistence_ready = repo.list_alerts(self.workspace_id)
        now_iso = _utc_now_iso()

        if not persistence_ready:
            # Fallback read-only presentation when 0006_pulse_schema.sql has not been applied yet.
            transient: list[dict[str, Any]] = []
            for sig in signals:
                transient.append(
                    {
                        "id": sig["fingerprint"],
                        "workspace_id": self.workspace_id,
                        "fingerprint": sig["fingerprint"],
                        "severity": sig["severity"],
                        "status": "Active",
                        "category": sig["category"],
                        "rule_code": sig["rule_code"],
                        "title": sig["title"],
                        "description": sig["description"],
                        "why_it_matters": sig["why_it_matters"],
                        "recommended_action": sig["recommended_action"],
                        "module": sig["module"],
                        "module_section": sig["module_section"],
                        "record_type": sig.get("record_type"),
                        "record_id": sig.get("record_id"),
                        "record_label": sig.get("record_label", ""),
                        "metric_value": sig.get("metric_value", ""),
                        "due_date": sig.get("due_date"),
                        "first_detected_at": now_iso,
                        "last_detected_at": now_iso,
                        "acknowledged_at": None,
                        "resolved_at": None,
                        "resolved_by": None,
                        "last_condition_active": True,
                        "created_at": now_iso,
                        "updated_at": now_iso,
                    }
                )
            return self._sort_alerts(transient), False

        existing_by_fp = {
            str(row.get("fingerprint") or ""): row
            for row in existing_rows
            if row.get("fingerprint")
        }
        detected_by_fp = {sig["fingerprint"]: sig for sig in signals}
        result_rows: dict[str, dict[str, Any]] = {}

        # 1. Upsert or refresh all currently active signals
        for fp, sig in detected_by_fp.items():
            existing = existing_by_fp.get(fp)
            if existing is None:
                insert_payload = {
                    **sig,
                    "status": "Active",
                    "first_detected_at": now_iso,
                    "last_detected_at": now_iso,
                    "acknowledged_at": None,
                    "resolved_at": None,
                    "resolved_by": None,
                    "last_condition_active": True,
                }
                try:
                    created = repo.insert_alert(self.workspace_id, insert_payload)
                    result_rows[fp] = created
                    continue
                except DatabaseUnavailableError:
                    # Handle race condition if another concurrent request inserted the same fingerprint
                    refreshed, _ = repo.list_alerts(self.workspace_id)
                    existing = next(
                        (r for r in refreshed if r.get("fingerprint") == fp),
                        None,
                    )
                    if existing is None:
                        raise

            cur_status = str(existing.get("status") or "Active")
            resolved_by = existing.get("resolved_by")
            next_status = cur_status
            ack_at = existing.get("acknowledged_at")
            res_at = existing.get("resolved_at")
            next_resolved_by = resolved_by

            if cur_status == "Resolved":
                # Auto-reopen if previously auto-resolved or if condition cleared and recurred
                if resolved_by == "auto" or not bool(existing.get("last_condition_active")):
                    next_status = "Active"
                    ack_at = None
                    res_at = None
                    next_resolved_by = None

            update_payload = {
                "severity": sig["severity"],
                "status": next_status,
                "title": sig["title"],
                "description": sig["description"],
                "why_it_matters": sig["why_it_matters"],
                "recommended_action": sig["recommended_action"],
                "module": sig["module"],
                "module_section": sig["module_section"],
                "record_type": sig.get("record_type"),
                "record_id": sig.get("record_id"),
                "record_label": sig.get("record_label", ""),
                "metric_value": sig.get("metric_value", ""),
                "due_date": sig.get("due_date"),
                "last_detected_at": now_iso,
                "acknowledged_at": ack_at,
                "resolved_at": res_at,
                "resolved_by": next_resolved_by,
                "last_condition_active": True,
            }
            updated = repo.update_alert(self.workspace_id, str(existing["id"]), update_payload)
            result_rows[fp] = updated or {**existing, **update_payload}

        # 2. Auto-resolve or record cleared conditions for alerts no longer triggered
        for fp, existing in existing_by_fp.items():
            if fp in detected_by_fp:
                continue
            cur_status = str(existing.get("status") or "Active")
            if cur_status in {"Active", "Acknowledged"}:
                update_payload = {
                    "status": "Resolved",
                    "resolved_at": now_iso,
                    "resolved_by": "auto",
                    "last_condition_active": False,
                }
                updated = repo.update_alert(
                    self.workspace_id, str(existing["id"]), update_payload
                )
                result_rows[fp] = updated or {**existing, **update_payload}
            elif bool(existing.get("last_condition_active")):
                updated = repo.update_alert(
                    self.workspace_id,
                    str(existing["id"]),
                    {"last_condition_active": False},
                )
                result_rows[fp] = updated or {**existing, "last_condition_active": False}
            else:
                result_rows[fp] = existing

        return self._sort_alerts(list(result_rows.values())), True

    @staticmethod
    def _sort_alerts(alerts: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return sorted(
            alerts,
            key=lambda a: (
                STATUS_RANK.get(str(a.get("status") or "Active"), 9),
                SEVERITY_RANK.get(str(a.get("severity") or "Medium"), 9),
                str(a.get("due_date") or "9999-12-31"),
                str(a.get("last_detected_at") or ""),
            ),
        )

    @staticmethod
    def _summarize_alerts(alerts: list[dict[str, Any]]) -> dict[str, Any]:
        active_or_ack = [
            a for a in alerts if a.get("status") in {"Active", "Acknowledged"}
        ]
        by_severity = {sev: 0 for sev in PULSE_SEVERITIES}
        by_category = {cat: 0 for cat in PULSE_CATEGORIES}
        for alert in active_or_ack:
            sev = str(alert.get("severity") or "")
            cat = str(alert.get("category") or "")
            if sev in by_severity:
                by_severity[sev] += 1
            if cat in by_category:
                by_category[cat] += 1

        by_status = {st: 0 for st in PULSE_STATUSES}
        for alert in alerts:
            st = str(alert.get("status") or "")
            if st in by_status:
                by_status[st] += 1

        return {
            "total_open": len(active_or_ack),
            "active_count": by_status["Active"],
            "acknowledged_count": by_status["Acknowledged"],
            "resolved_count": by_status["Resolved"],
            "dismissed_count": by_status["Dismissed"],
            "total_history": len(alerts),
            "by_severity": by_severity,
            "by_category": by_category,
        }

    # ------------------------------------------------------------------
    # Public API operations
    # ------------------------------------------------------------------
    def get_overview(
        self,
        *,
        today: date | None = None,
        sync: bool = True,
    ) -> dict[str, Any]:
        repo = self._require_configured()
        ref_date = today or date.today()
        domain = repo.fetch_domain_data(self.workspace_id)
        signals, health = self._detect_signals(domain, ref_date)

        if sync:
            alerts, persistence_ready = self._sync_signals_with_store(repo, signals)
        else:
            existing_rows, persistence_ready = repo.list_alerts(self.workspace_id)
            alerts = self._sort_alerts(existing_rows) if persistence_ready else []

        summary = self._summarize_alerts(alerts)
        active_alerts = [
            a for a in alerts if a.get("status") in {"Active", "Acknowledged"}
        ]
        history_alerts = [
            a for a in alerts if a.get("status") in {"Resolved", "Dismissed"}
        ]

        return {
            "health": health,
            "summary": summary,
            "alerts": active_alerts,
            "history": history_alerts,
            "alerts_persistence_ready": persistence_ready,
            "last_scanned_at": _utc_now_iso(),
            "currency": self.currency,
        }

    def run_scan(self, today: date | None = None) -> dict[str, Any]:
        return self.get_overview(today=today, sync=True)

    def list_alerts(
        self,
        *,
        status: str = "",
        severity: str = "",
        category: str = "",
        search: str = "",
        include_history: bool = True,
        page: int = 1,
        per_page: int = 50,
        today: date | None = None,
    ) -> dict[str, Any]:
        if page < 1:
            raise CrmValidationError("page must be at least 1.")
        if per_page < 1 or per_page > 100:
            raise CrmValidationError("per_page must be between 1 and 100.")

        normalized_status = (
            _normalize_enum(status, PULSE_STATUSES, "status") if status.strip() else ""
        )
        normalized_severity = (
            _normalize_enum(severity, PULSE_SEVERITIES, "severity")
            if severity.strip()
            else ""
        )
        normalized_category = (
            _normalize_enum(category, PULSE_CATEGORIES, "category")
            if category.strip()
            else ""
        )
        cleaned_search = search.strip().lower()

        repo = self._require_configured()
        ref_date = today or date.today()
        domain = repo.fetch_domain_data(self.workspace_id)
        signals, _ = self._detect_signals(domain, ref_date)
        alerts, persistence_ready = self._sync_signals_with_store(repo, signals)

        filtered: list[dict[str, Any]] = []
        for alert in alerts:
            st = str(alert.get("status") or "")
            if not include_history and st in {"Resolved", "Dismissed"}:
                continue
            if normalized_status and st != normalized_status:
                continue
            if normalized_severity and str(alert.get("severity") or "") != normalized_severity:
                continue
            if normalized_category and str(alert.get("category") or "") != normalized_category:
                continue
            if cleaned_search:
                haystack = " ".join(
                    [
                        str(alert.get("title") or ""),
                        str(alert.get("description") or ""),
                        str(alert.get("why_it_matters") or ""),
                        str(alert.get("recommended_action") or ""),
                        str(alert.get("record_label") or ""),
                        str(alert.get("module") or ""),
                    ]
                ).lower()
                if cleaned_search not in haystack:
                    continue
            filtered.append(alert)

        total = len(filtered)
        start = (page - 1) * per_page
        end = start + per_page
        return {
            "data": filtered[start:end],
            "meta": {
                "page": page,
                "per_page": per_page,
                "total": total,
                "alerts_persistence_ready": persistence_ready,
            },
            "summary": self._summarize_alerts(alerts),
        }

    def update_alert_status(self, alert_id: str, new_status: str) -> dict[str, Any]:
        try:
            validated_id = str(uuid.UUID(str(alert_id).strip()))
        except (ValueError, TypeError) as exc:
            raise CrmValidationError("alert_id must be a valid UUID.") from exc

        normalized_status = _normalize_enum(new_status, PULSE_STATUSES, "status")
        repo = self._require_configured()

        try:
            existing = repo.get_alert(self.workspace_id, validated_id)
        except SchemaNotInitializedError as exc:
            raise SchemaNotInitializedError(
                "Database table 'pulse_alerts' has not been created yet. "
                "Apply supabase/migrations/0006_pulse_schema.sql in Supabase SQL Editor "
                "to manage alert status and history."
            ) from exc

        if existing is None:
            raise CrmNotFoundError("Business Pulse alert not found.")

        now_iso = _utc_now_iso()
        update_payload: dict[str, Any] = {"status": normalized_status}
        if normalized_status == "Active":
            update_payload["acknowledged_at"] = None
            update_payload["resolved_at"] = None
            update_payload["resolved_by"] = None
        elif normalized_status == "Acknowledged":
            update_payload["acknowledged_at"] = existing.get("acknowledged_at") or now_iso
            update_payload["resolved_at"] = None
            update_payload["resolved_by"] = None
        elif normalized_status == "Resolved":
            update_payload["resolved_at"] = now_iso
            update_payload["resolved_by"] = "user"
        elif normalized_status == "Dismissed":
            update_payload["resolved_at"] = existing.get("resolved_at")
            update_payload["resolved_by"] = "user"

        updated = repo.update_alert(self.workspace_id, validated_id, update_payload)
        if updated is None:
            raise CrmNotFoundError("Business Pulse alert not found.")

        return {
            "data": updated,
            "previous_status": str(existing.get("status") or ""),
        }
