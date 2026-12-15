from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any

from app.analytics.repository import (
    AnalyticsRawData,
    AnalyticsRepository,
    SupabaseAnalyticsRepository,
)
from app.customers.service import CUSTOMER_STATUSES, LEAD_STATUSES, CrmValidationError
from app.finance.service import EXPENSE_CATEGORIES, UNPAID_INVOICE_STATUSES
from app.projects.service import PROJECT_STATUSES, ProjectsService
from app.sales.service import SalesPipelineService
from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    is_supabase_configured,
    resolve_supabase_key,
    resolve_workspace_id,
)
from app.tasks.service import (
    TASK_PRIORITIES,
    TASK_STATUSES,
    TasksService,
    compute_project_task_progress,
)

DATE_RANGE_PRESETS = ("7d", "30d", "90d", "6m", "12m", "custom")
TWO_PLACES = Decimal("0.01")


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


def _shift_month(year: int, month: int, offset: int) -> tuple[int, int]:
    total = year * 12 + (month - 1) + offset
    return total // 12, (total % 12) + 1


def _pct_change(current: Decimal, previous: Decimal) -> float | None:
    if previous == Decimal("0.00"):
        return None
    pct = ((current - previous) / previous) * Decimal("100")
    return float(round(pct, 1))


def _pct_change_float(current: float | None, previous: float | None) -> float | None:
    if current is None or previous is None or previous == 0:
        return None
    return round(((current - previous) / previous) * 100.0, 1)


@dataclass(frozen=True)
class DateWindow:
    preset: str
    start_date: date
    end_date: date
    prev_start_date: date
    prev_end_date: date
    days: int
    granularity: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "preset": self.preset,
            "start_date": self.start_date.isoformat(),
            "end_date": self.end_date.isoformat(),
            "previous_start_date": self.prev_start_date.isoformat(),
            "previous_end_date": self.prev_end_date.isoformat(),
            "days": self.days,
            "granularity": self.granularity,
        }


class AnalyticsService:
    """Cross-module analytics and rule-based insights engine (Module 07)."""

    def __init__(
        self,
        repository: AnalyticsRepository | None,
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
        cls, config: dict[str, Any], requested_workspace_id: str | None = None
    ) -> "AnalyticsService":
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
            SupabaseAnalyticsRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        return cls(
            repository=repository,
            workspace_id=workspace_id,
            supabase_configured=configured,
        )

    def _fetch_raw(self) -> AnalyticsRawData:
        if not self.supabase_configured or self.repository is None:
            raise DatabaseUnavailableError(
                "Supabase PostgreSQL is not configured. Configure SUPABASE_URL and "
                "SUPABASE_SECRET_KEY in backend/.env."
            )
        return self.repository.fetch_raw_data(self.workspace_id)

    @staticmethod
    def resolve_date_range(
        range_preset: str = "30d",
        start_date_str: str = "",
        end_date_str: str = "",
        today: date | None = None,
    ) -> DateWindow:
        ref_date = today or date.today()
        preset = (range_preset or "30d").strip().lower()
        if preset not in DATE_RANGE_PRESETS:
            raise CrmValidationError(
                f"Invalid range '{range_preset}'. Allowed values: {', '.join(DATE_RANGE_PRESETS)}."
            )

        if preset == "custom":
            if not start_date_str or not end_date_str:
                raise CrmValidationError(
                    "start_date and end_date are required when range is 'custom'."
                )
            start = _parse_date(start_date_str)
            end = _parse_date(end_date_str)
            if start is None or end is None:
                raise CrmValidationError(
                    "start_date and end_date must be valid YYYY-MM-DD dates."
                )
            if end < start:
                raise CrmValidationError(
                    "end_date cannot be earlier than start_date."
                )
            if (end - start).days > 1825:
                raise CrmValidationError(
                    "Custom date range cannot exceed 5 years."
                )
        elif preset == "7d":
            end = ref_date
            start = ref_date - timedelta(days=6)
        elif preset == "30d":
            end = ref_date
            start = ref_date - timedelta(days=29)
        elif preset == "90d":
            end = ref_date
            start = ref_date - timedelta(days=89)
        elif preset == "6m":
            end = ref_date
            y, m = _shift_month(ref_date.year, ref_date.month, -5)
            start = date(y, m, 1)
        else:  # 12m
            end = ref_date
            y, m = _shift_month(ref_date.year, ref_date.month, -11)
            start = date(y, m, 1)

        days = (end - start).days + 1
        prev_end = start - timedelta(days=1)
        prev_start = prev_end - timedelta(days=days - 1)

        if days <= 45:
            granularity = "day"
        elif days <= 120:
            granularity = "week"
        else:
            granularity = "month"

        return DateWindow(
            preset=preset,
            start_date=start,
            end_date=end,
            prev_start_date=prev_start,
            prev_end_date=prev_end,
            days=days,
            granularity=granularity,
        )

    @staticmethod
    def _build_buckets(window: DateWindow) -> list[tuple[str, str, date, date]]:
        """Generate ordered (key, label, bucket_start, bucket_end) intervals."""
        buckets: list[tuple[str, str, date, date]] = []
        if window.granularity == "day":
            cursor = window.start_date
            while cursor <= window.end_date:
                buckets.append(
                    (
                        cursor.isoformat(),
                        cursor.strftime("%b %d"),
                        cursor,
                        cursor,
                    )
                )
                cursor += timedelta(days=1)
            return buckets

        if window.granularity == "week":
            cursor = window.start_date
            while cursor <= window.end_date:
                b_end = min(window.end_date, cursor + timedelta(days=6))
                buckets.append(
                    (
                        cursor.isoformat(),
                        cursor.strftime("%b %d"),
                        cursor,
                        b_end,
                    )
                )
                cursor = b_end + timedelta(days=1)
            return buckets

        # Month buckets covering start_date .. end_date
        cur_y, cur_m = window.start_date.year, window.start_date.month
        end_ym = (window.end_date.year, window.end_date.month)
        while (cur_y, cur_m) <= end_ym:
            b_start = date(cur_y, cur_m, 1)
            next_y, next_m = _shift_month(cur_y, cur_m, 1)
            b_end = date(next_y, next_m, 1) - timedelta(days=1)
            buckets.append(
                (
                    f"{cur_y:04d}-{cur_m:02d}",
                    b_start.strftime("%b %Y"),
                    max(b_start, window.start_date),
                    min(b_end, window.end_date),
                )
            )
            cur_y, cur_m = next_y, next_m
        return buckets

    @staticmethod
    def _in_window(d: date | None, start: date, end: date) -> bool:
        return d is not None and start <= d <= end

    def compute_financial_analytics(
        self,
        raw: AnalyticsRawData,
        window: DateWindow,
        today: date | None = None,
    ) -> dict[str, Any]:
        ref_date = today or date.today()
        buckets = self._build_buckets(window)
        trend_map: dict[str, dict[str, Any]] = {
            key: {
                "key": key,
                "label": label,
                "revenue": Decimal("0.00"),
                "expenses": Decimal("0.00"),
                "payment_count": 0,
            }
            for key, label, _, _ in buckets
        }

        cur_rev = Decimal("0.00")
        prev_rev = Decimal("0.00")
        cur_pay_count = 0

        for pay in raw.invoice_payments:
            amt = max(Decimal("0.00"), _to_decimal(pay.get("amount")))
            p_date = _parse_date(pay.get("payment_date") or pay.get("created_at"))
            if self._in_window(p_date, window.start_date, window.end_date):
                cur_rev += amt
                cur_pay_count += 1
                for key, _, b_start, b_end in buckets:
                    if b_start <= p_date <= b_end:  # type: ignore[operator]
                        trend_map[key]["revenue"] += amt
                        trend_map[key]["payment_count"] += 1
                        break
            elif self._in_window(p_date, window.prev_start_date, window.prev_end_date):
                prev_rev += amt

        cur_exp = Decimal("0.00")
        prev_exp = Decimal("0.00")
        category_totals: dict[str, dict[str, Any]] = {
            cat: {"amount": Decimal("0.00"), "count": 0}
            for cat in EXPENSE_CATEGORIES
        }

        for exp in raw.expenses:
            amt = max(Decimal("0.00"), _to_decimal(exp.get("amount")))
            e_date = _parse_date(exp.get("expense_date") or exp.get("created_at"))
            if self._in_window(e_date, window.start_date, window.end_date):
                cur_exp += amt
                cat = str(exp.get("category") or "Other")
                if cat not in category_totals:
                    category_totals[cat] = {"amount": Decimal("0.00"), "count": 0}
                category_totals[cat]["amount"] += amt
                category_totals[cat]["count"] += 1
                for key, _, b_start, b_end in buckets:
                    if b_start <= e_date <= b_end:  # type: ignore[operator]
                        trend_map[key]["expenses"] += amt
                        break
            elif self._in_window(e_date, window.prev_start_date, window.prev_end_date):
                prev_exp += amt

        net_profit = (cur_rev - cur_exp).quantize(TWO_PLACES)
        prev_net_profit = (prev_rev - prev_exp).quantize(TWO_PLACES)
        profit_margin_pct: float | None = None
        if cur_rev > Decimal("0.00"):
            profit_margin_pct = float(
                round((net_profit / cur_rev) * Decimal("100"), 1)
            )

        # Monthly & quarterly comparisons anchored to ref_date
        cur_m_start = date(ref_date.year, ref_date.month, 1)
        pm_y, pm_m = _shift_month(ref_date.year, ref_date.month, -1)
        prev_m_start = date(pm_y, pm_m, 1)
        prev_m_end = cur_m_start - timedelta(days=1)

        q_start_month = ((ref_date.month - 1) // 3) * 3 + 1
        cur_q_start = date(ref_date.year, q_start_month, 1)
        pq_y, pq_m = _shift_month(ref_date.year, q_start_month, -3)
        prev_q_start = date(pq_y, pq_m, 1)
        prev_q_end = cur_q_start - timedelta(days=1)

        def _sum_range(records: list[dict[str, Any]], date_key: str, s: date, e: date) -> Decimal:
            total = Decimal("0.00")
            for r in records:
                d = _parse_date(r.get(date_key) or r.get("created_at"))
                if self._in_window(d, s, e):
                    total += max(Decimal("0.00"), _to_decimal(r.get("amount")))
            return total.quantize(TWO_PLACES)

        cm_rev = _sum_range(raw.invoice_payments, "payment_date", cur_m_start, ref_date)
        pm_rev = _sum_range(raw.invoice_payments, "payment_date", prev_m_start, prev_m_end)
        cm_exp = _sum_range(raw.expenses, "expense_date", cur_m_start, ref_date)
        pm_exp = _sum_range(raw.expenses, "expense_date", prev_m_start, prev_m_end)

        cq_rev = _sum_range(raw.invoice_payments, "payment_date", cur_q_start, ref_date)
        pq_rev = _sum_range(raw.invoice_payments, "payment_date", prev_q_start, prev_q_end)
        cq_exp = _sum_range(raw.expenses, "expense_date", cur_q_start, ref_date)
        pq_exp = _sum_range(raw.expenses, "expense_date", prev_q_start, prev_q_end)

        # Monthly revenue/expenses series across trailing 6 calendar months
        revenue_by_month = []
        for offset in range(-5, 1):
            my, mm = _shift_month(ref_date.year, ref_date.month, offset)
            m_start = date(my, mm, 1)
            ny, nm = _shift_month(my, mm, 1)
            m_end = date(ny, nm, 1) - timedelta(days=1)
            m_rev = _sum_range(raw.invoice_payments, "payment_date", m_start, m_end)
            m_exp = _sum_range(raw.expenses, "expense_date", m_start, m_end)
            revenue_by_month.append(
                {
                    "month": f"{my:04d}-{mm:02d}",
                    "label": m_start.strftime("%b %Y"),
                    "revenue": float(m_rev),
                    "expenses": float(m_exp),
                    "net_profit": float((m_rev - m_exp).quantize(TWO_PLACES)),
                }
            )

        # Outstanding invoice analysis (point-in-time across open invoices)
        outstanding_total = Decimal("0.00")
        overdue_amount = Decimal("0.00")
        current_amount = Decimal("0.00")
        paid_count = 0
        unpaid_count = 0
        overdue_count = 0
        draft_count = 0

        for inv in raw.invoices:
            status = str(inv.get("status", "Draft")).strip()
            total = _to_decimal(inv.get("total_amount"))
            paid = _to_decimal(inv.get("paid_amount"))
            bal = max(Decimal("0.00"), total - paid)
            due = _parse_date(inv.get("due_date"))

            if status == "Paid":
                paid_count += 1
            elif status == "Draft":
                draft_count += 1
            elif status in UNPAID_INVOICE_STATUSES and bal > Decimal("0.00"):
                unpaid_count += 1
                outstanding_total += bal
                if due is not None and due < ref_date:
                    overdue_count += 1
                    overdue_amount += bal
                else:
                    current_amount += bal

        expenses_by_category = []
        for cat, info in category_totals.items():
            if info["count"] == 0:
                continue
            share = (
                float(round((info["amount"] / cur_exp) * Decimal("100"), 1))
                if cur_exp > Decimal("0.00")
                else 0.0
            )
            expenses_by_category.append(
                {
                    "category": cat,
                    "amount": float(info["amount"].quantize(TWO_PLACES)),
                    "count": info["count"],
                    "share_pct": share,
                }
            )
        expenses_by_category.sort(key=lambda item: item["amount"], reverse=True)

        trends = []
        for key, _, _, _ in buckets:
            bucket = trend_map[key]
            rev_val = bucket["revenue"].quantize(TWO_PLACES)
            exp_val = bucket["expenses"].quantize(TWO_PLACES)
            trends.append(
                {
                    "key": bucket["key"],
                    "label": bucket["label"],
                    "revenue": float(rev_val),
                    "expenses": float(exp_val),
                    "net_profit": float((rev_val - exp_val).quantize(TWO_PLACES)),
                    "payment_count": bucket["payment_count"],
                }
            )

        avg_payment = (
            float((cur_rev / Decimal(cur_pay_count)).quantize(TWO_PLACES))
            if cur_pay_count > 0
            else None
        )

        return {
            "range": window.to_dict(),
            "currency": self.currency,
            "summary": {
                "total_revenue": float(cur_rev.quantize(TWO_PLACES)),
                "previous_revenue": float(prev_rev.quantize(TWO_PLACES)),
                "revenue_growth_pct": _pct_change(cur_rev, prev_rev),
                "total_expenses": float(cur_exp.quantize(TWO_PLACES)),
                "previous_expenses": float(prev_exp.quantize(TWO_PLACES)),
                "expenses_growth_pct": _pct_change(cur_exp, prev_exp),
                "net_profit": float(net_profit),
                "previous_net_profit": float(prev_net_profit),
                "net_profit_change_pct": _pct_change(net_profit, prev_net_profit),
                "profit_margin_pct": profit_margin_pct,
                "collected_payments_count": cur_pay_count,
                "average_payment_value": avg_payment,
            },
            "trends": trends,
            "revenue_by_month": revenue_by_month,
            "expenses_by_category": expenses_by_category,
            "monthly_comparison": {
                "current_label": cur_m_start.strftime("%b %Y"),
                "previous_label": prev_m_start.strftime("%b %Y"),
                "current_revenue": float(cm_rev),
                "previous_revenue": float(pm_rev),
                "revenue_change_pct": _pct_change(cm_rev, pm_rev),
                "current_expenses": float(cm_exp),
                "previous_expenses": float(pm_exp),
                "expenses_change_pct": _pct_change(cm_exp, pm_exp),
                "current_net_profit": float((cm_rev - cm_exp).quantize(TWO_PLACES)),
                "previous_net_profit": float((pm_rev - pm_exp).quantize(TWO_PLACES)),
            },
            "quarterly_comparison": {
                "current_label": f"Q{((cur_q_start.month - 1) // 3) + 1} {cur_q_start.year}",
                "previous_label": f"Q{((prev_q_start.month - 1) // 3) + 1} {prev_q_start.year}",
                "current_revenue": float(cq_rev),
                "previous_revenue": float(pq_rev),
                "revenue_change_pct": _pct_change(cq_rev, pq_rev),
                "current_expenses": float(cq_exp),
                "previous_expenses": float(pq_exp),
                "expenses_change_pct": _pct_change(cq_exp, pq_exp),
                "current_net_profit": float((cq_rev - cq_exp).quantize(TWO_PLACES)),
                "previous_net_profit": float((pq_rev - pq_exp).quantize(TWO_PLACES)),
            },
            "outstanding_invoice_analysis": {
                "total_outstanding": float(outstanding_total.quantize(TWO_PLACES)),
                "current_amount": float(current_amount.quantize(TWO_PLACES)),
                "overdue_amount": float(overdue_amount.quantize(TWO_PLACES)),
                "paid_invoices_count": paid_count,
                "unpaid_invoices_count": unpaid_count,
                "overdue_invoices_count": overdue_count,
                "draft_invoices_count": draft_count,
            },
        }

    def compute_sales_analytics(
        self, raw: AnalyticsRawData, window: DateWindow
    ) -> dict[str, Any]:
        period_leads = []
        prev_leads = []
        for lead in raw.leads:
            created = _parse_date(lead.get("created_at"))
            if self._in_window(created, window.start_date, window.end_date):
                period_leads.append(lead)
            elif self._in_window(created, window.prev_start_date, window.prev_end_date):
                prev_leads.append(lead)

        cur_metrics = SalesPipelineService.compute_analytics(period_leads)
        prev_metrics = SalesPipelineService.compute_analytics(prev_leads)

        total_opps = len(period_leads)
        total_val = sum(
            (_to_decimal(l.get("estimated_value")) for l in period_leads),
            Decimal("0.00"),
        )
        avg_deal_value = (
            float((total_val / Decimal(total_opps)).quantize(TWO_PLACES))
            if total_opps > 0
            else None
        )
        won_count = cur_metrics["won_deals_count"]
        avg_won_value = (
            float(
                (
                    _to_decimal(cur_metrics["won_deal_value"]) / Decimal(won_count)
                ).quantize(TWO_PLACES)
            )
            if won_count > 0
            else None
        )

        linked_customer_count = sum(
            1 for lead in period_leads if lead.get("customer_id")
        )
        lead_to_customer_rate = (
            round((linked_customer_count / total_opps) * 100.0, 1)
            if total_opps > 0
            else None
        )

        stages = [
            {
                "status": stage,
                "count": cur_metrics["deals_by_stage"][stage],
                "total_value": cur_metrics["pipeline_value_by_stage"][stage],
            }
            for stage in LEAD_STATUSES
        ]

        buckets = self._build_buckets(window)
        perf_map = {
            key: {
                "key": key,
                "label": label,
                "created_count": 0,
                "won_count": 0,
                "won_value": Decimal("0.00"),
                "pipeline_value": Decimal("0.00"),
            }
            for key, label, _, _ in buckets
        }
        for lead in period_leads:
            created = _parse_date(lead.get("created_at"))
            val = _to_decimal(lead.get("estimated_value"))
            for key, _, b_start, b_end in buckets:
                if created is not None and b_start <= created <= b_end:
                    perf_map[key]["created_count"] += 1
                    perf_map[key]["pipeline_value"] += val
                    if lead.get("status") == "Won":
                        perf_map[key]["won_count"] += 1
                        perf_map[key]["won_value"] += val
                    break

        performance_over_time = [
            {
                "key": perf_map[key]["key"],
                "label": perf_map[key]["label"],
                "created_count": perf_map[key]["created_count"],
                "won_count": perf_map[key]["won_count"],
                "won_value": float(perf_map[key]["won_value"].quantize(TWO_PLACES)),
                "pipeline_value": float(
                    perf_map[key]["pipeline_value"].quantize(TWO_PLACES)
                ),
            }
            for key, _, _, _ in buckets
        ]

        return {
            "range": window.to_dict(),
            "currency": self.currency,
            "total_opportunities": total_opps,
            "previous_opportunities": len(prev_leads),
            "active_opportunities": cur_metrics["total_active_opportunities"],
            "active_pipeline_value": cur_metrics["total_active_pipeline_value"],
            "won_opportunities": won_count,
            "lost_opportunities": cur_metrics["lost_deals_count"],
            "won_deal_value": cur_metrics["won_deal_value"],
            "conversion_rate": cur_metrics["conversion_rate"],
            "previous_conversion_rate": prev_metrics["conversion_rate"],
            "conversion_rate_change_pct": _pct_change_float(
                cur_metrics["conversion_rate"], prev_metrics["conversion_rate"]
            ),
            "average_deal_value": avg_deal_value,
            "average_won_deal_value": avg_won_value,
            "lead_to_customer_rate": lead_to_customer_rate,
            "linked_customers_count": linked_customer_count,
            "stages": stages,
            "performance_over_time": performance_over_time,
        }

    def compute_customer_analytics(
        self, raw: AnalyticsRawData, window: DateWindow
    ) -> dict[str, Any]:
        total_customers = len(raw.customers)
        new_in_period = 0
        prev_new = 0
        before_period_count = 0

        status_counts: dict[str, int] = {s: 0 for s in CUSTOMER_STATUSES}
        type_counts: dict[str, int] = {}
        customer_map = {str(c.get("id")): c for c in raw.customers}

        buckets = self._build_buckets(window)
        growth_map = {
            key: {"key": key, "label": label, "new_customers": 0}
            for key, label, _, _ in buckets
        }

        for cust in raw.customers:
            st = str(cust.get("status") or "Active")
            status_counts[st] = status_counts.get(st, 0) + 1
            ctype = str(cust.get("customer_type") or "Other")
            type_counts[ctype] = type_counts.get(ctype, 0) + 1

            created = _parse_date(cust.get("created_at"))
            if created is not None and created < window.start_date:
                before_period_count += 1
            if self._in_window(created, window.start_date, window.end_date):
                new_in_period += 1
                for key, _, b_start, b_end in buckets:
                    if b_start <= created <= b_end:  # type: ignore[operator]
                        growth_map[key]["new_customers"] += 1
                        break
            elif self._in_window(created, window.prev_start_date, window.prev_end_date):
                prev_new += 1

        growth_trends = []
        running_total = before_period_count
        for key, _, _, _ in buckets:
            added = growth_map[key]["new_customers"]
            running_total += added
            growth_trends.append(
                {
                    "key": growth_map[key]["key"],
                    "label": growth_map[key]["label"],
                    "new_customers": added,
                    "cumulative_customers": running_total,
                }
            )

        distribution_by_status = [
            {
                "status": st,
                "count": cnt,
                "share_pct": (
                    round((cnt / total_customers) * 100.0, 1)
                    if total_customers > 0
                    else 0.0
                ),
            }
            for st, cnt in status_counts.items()
            if cnt > 0
        ]
        distribution_by_type = [
            {
                "customer_type": ct,
                "count": cnt,
                "share_pct": (
                    round((cnt / total_customers) * 100.0, 1)
                    if total_customers > 0
                    else 0.0
                ),
            }
            for ct, cnt in sorted(
                type_counts.items(), key=lambda kv: kv[1], reverse=True
            )
        ]

        # Strictly calculate customer revenue contribution from recorded invoice_payments
        invoice_to_customer = {
            str(inv.get("id")): str(inv.get("customer_id") or "")
            for inv in raw.invoices
        }
        collected_by_customer: dict[str, dict[str, Any]] = {}
        total_collected_with_customer = Decimal("0.00")

        for pay in raw.invoice_payments:
            p_date = _parse_date(pay.get("payment_date") or pay.get("created_at"))
            if not self._in_window(p_date, window.start_date, window.end_date):
                continue
            cust_id = invoice_to_customer.get(str(pay.get("invoice_id") or ""), "")
            if not cust_id:
                continue
            amt = max(Decimal("0.00"), _to_decimal(pay.get("amount")))
            if amt == Decimal("0.00"):
                continue
            total_collected_with_customer += amt
            entry = collected_by_customer.setdefault(
                cust_id, {"amount": Decimal("0.00"), "payments_count": 0}
            )
            entry["amount"] += amt
            entry["payments_count"] += 1

        top_customers = []
        for cust_id, info in collected_by_customer.items():
            cust = customer_map.get(cust_id)
            collected_amt = info["amount"].quantize(TWO_PLACES)
            share = (
                float(
                    round(
                        (collected_amt / total_collected_with_customer)
                        * Decimal("100"),
                        1,
                    )
                )
                if total_collected_with_customer > Decimal("0.00")
                else 0.0
            )
            top_customers.append(
                {
                    "customer_id": cust_id,
                    "customer_name": cust.get("full_name", "Customer") if cust else "Customer",
                    "company_name": cust.get("company_name", "") if cust else "",
                    "collected_revenue": float(collected_amt),
                    "payments_count": info["payments_count"],
                    "share_pct": share,
                }
            )
        top_customers.sort(key=lambda item: item["collected_revenue"], reverse=True)

        return {
            "range": window.to_dict(),
            "currency": self.currency,
            "total_customers": total_customers,
            "new_customers": new_in_period,
            "previous_new_customers": prev_new,
            "growth_rate_pct": _pct_change_float(
                float(new_in_period), float(prev_new)
            ),
            "growth_trends": growth_trends,
            "distribution_by_status": distribution_by_status,
            "distribution_by_type": distribution_by_type,
            "top_customers_by_revenue": top_customers[:10],
        }

    def compute_project_analytics(
        self,
        raw: AnalyticsRawData,
        window: DateWindow,
        today: date | None = None,
    ) -> dict[str, Any]:
        ref_date = today or date.today()
        tasks_by_project: dict[str, list[dict[str, Any]]] = {}
        for task in raw.tasks:
            pid = str(task.get("project_id") or "")
            if pid:
                tasks_by_project.setdefault(pid, []).append(task)

        adjusted_projects = []
        progress_comparisons = []
        status_counts: dict[str, int] = {s: 0 for s in PROJECT_STATUSES}

        for proj in raw.projects:
            pid = str(proj.get("id") or "")
            proj_tasks = tasks_by_project.get(pid, [])
            summary = compute_project_task_progress(proj_tasks)
            effective_progress = (
                summary["progress_percentage"]
                if summary["progress_percentage"] is not None
                else int(proj.get("progress_percentage") or 0)
            )
            proj_copy = {**proj, "progress_percentage": effective_progress}
            adjusted_projects.append(proj_copy)

            st = str(proj.get("status") or "Planning")
            status_counts[st] = status_counts.get(st, 0) + 1
            due = _parse_date(proj.get("deadline"))
            is_delayed = bool(
                st != "Completed" and due is not None and due < ref_date
            )
            progress_comparisons.append(
                {
                    "id": pid,
                    "name": str(proj.get("name") or "Project"),
                    "status": st,
                    "progress_percentage": effective_progress,
                    "progress_source": summary["progress_source"],
                    "total_tasks": summary["total_tasks"],
                    "completed_tasks": summary["completed_tasks"],
                    "is_delayed": is_delayed,
                }
            )

        overview = ProjectsService.compute_overview(adjusted_projects, today=ref_date)

        buckets = self._build_buckets(window)
        trend_map = {
            key: {
                "key": key,
                "label": label,
                "created_count": 0,
                "completed_count": 0,
            }
            for key, label, _, _ in buckets
        }
        for proj in adjusted_projects:
            created = _parse_date(proj.get("created_at"))
            completed_ref = (
                _parse_date(proj.get("updated_at") or proj.get("created_at"))
                if proj.get("status") == "Completed"
                else None
            )
            for key, _, b_start, b_end in buckets:
                if created is not None and b_start <= created <= b_end:
                    trend_map[key]["created_count"] += 1
                if completed_ref is not None and b_start <= completed_ref <= b_end:
                    trend_map[key]["completed_count"] += 1

        return {
            "range": window.to_dict(),
            **overview,
            "projects_by_status": [
                {"status": st, "count": status_counts.get(st, 0)}
                for st in PROJECT_STATUSES
            ],
            "completion_trends": [trend_map[key] for key, _, _, _ in buckets],
            "progress_comparisons": progress_comparisons[:12],
        }

    def compute_task_analytics(
        self,
        raw: AnalyticsRawData,
        window: DateWindow,
        today: date | None = None,
    ) -> dict[str, Any]:
        ref_date = today or date.today()
        overview = TasksService.compute_overview(raw.tasks, today=ref_date)

        period_tasks = []
        prev_tasks = []
        for task in raw.tasks:
            created = _parse_date(task.get("created_at"))
            if self._in_window(created, window.start_date, window.end_date):
                period_tasks.append(task)
            elif self._in_window(created, window.prev_start_date, window.prev_end_date):
                prev_tasks.append(task)

        period_ov = TasksService.compute_overview(period_tasks, today=ref_date)
        prev_ov = TasksService.compute_overview(prev_tasks, today=ref_date)

        priority_counts = {p: 0 for p in TASK_PRIORITIES}
        for task in raw.tasks:
            pri = str(task.get("priority") or "Medium")
            priority_counts[pri] = priority_counts.get(pri, 0) + 1

        buckets = self._build_buckets(window)
        trend_map = {
            key: {
                "key": key,
                "label": label,
                "created_count": 0,
                "completed_count": 0,
            }
            for key, label, _, _ in buckets
        }
        for task in raw.tasks:
            created = _parse_date(task.get("created_at"))
            completed_at = _parse_date(task.get("completed_at"))
            for key, _, b_start, b_end in buckets:
                if created is not None and b_start <= created <= b_end:
                    trend_map[key]["created_count"] += 1
                if completed_at is not None and b_start <= completed_at <= b_end:
                    trend_map[key]["completed_count"] += 1

        return {
            "range": window.to_dict(),
            **overview,
            "period_created_tasks": period_ov["total_tasks"],
            "period_completed_tasks": period_ov["completed_tasks"],
            "period_completion_rate": period_ov["completion_rate"],
            "previous_completion_rate": prev_ov["completion_rate"],
            "tasks_by_status": [
                {"status": "Todo", "count": overview["todo_tasks"]},
                {"status": "In Progress", "count": overview["in_progress_tasks"]},
                {"status": "In Review", "count": overview["in_review_tasks"]},
                {"status": "Completed", "count": overview["completed_tasks"]},
            ],
            "tasks_by_priority": [
                {"priority": p, "count": priority_counts.get(p, 0)}
                for p in TASK_PRIORITIES
            ],
            "completion_trends": [trend_map[key] for key, _, _, _ in buckets],
        }

    @staticmethod
    def compute_insights(
        financial: dict[str, Any],
        sales: dict[str, Any],
        customers: dict[str, Any],
        projects: dict[str, Any],
        tasks: dict[str, Any],
    ) -> list[dict[str, Any]]:
        """Generate grounded, rule-based insights strictly from calculated data."""
        insights: list[dict[str, Any]] = []
        currency = financial.get("currency", "USD")
        fin_sum = financial["summary"]
        outstanding = financial["outstanding_invoice_analysis"]

        # 1. Revenue growth / decline vs previous period
        rev_growth = fin_sum["revenue_growth_pct"]
        if rev_growth is not None:
            if rev_growth >= 10.0:
                insights.append(
                    {
                        "id": "revenue-growth-up",
                        "title": "Collected revenue increased vs. previous period",
                        "explanation": (
                            f"Recorded payments reached ${fin_sum['total_revenue']:,.2f}, "
                            f"up {rev_growth:.1f}% from ${fin_sum['previous_revenue']:,.2f} in the prior period."
                        ),
                        "supporting_metric": f"+{rev_growth:.1f}%",
                        "severity": "positive",
                        "module": "Financial Management",
                        "module_section": "finance",
                    }
                )
            elif rev_growth <= -10.0:
                insights.append(
                    {
                        "id": "revenue-growth-down",
                        "title": "Collected revenue decreased vs. previous period",
                        "explanation": (
                            f"Recorded payments totaled ${fin_sum['total_revenue']:,.2f}, "
                            f"down {abs(rev_growth):.1f}% from ${fin_sum['previous_revenue']:,.2f} in the prior period."
                        ),
                        "supporting_metric": f"{rev_growth:.1f}%",
                        "severity": "high",
                        "module": "Financial Management",
                        "module_section": "finance",
                    }
                )

        # 2. Significant expense increase
        exp_growth = fin_sum["expenses_growth_pct"]
        if exp_growth is not None and exp_growth >= 15.0:
            insights.append(
                {
                    "id": "expenses-increased",
                    "title": "Operating expenses rose significantly",
                    "explanation": (
                        f"Expenses increased by {exp_growth:.1f}% to ${fin_sum['total_expenses']:,.2f} "
                        f"compared with ${fin_sum['previous_expenses']:,.2f} in the prior period."
                    ),
                    "supporting_metric": f"+{exp_growth:.1f}%",
                    "severity": "medium",
                    "module": "Financial Management",
                    "module_section": "finance",
                }
            )

        # 3. Net profit negative warning
        if (fin_sum["total_revenue"] > 0 or fin_sum["total_expenses"] > 0) and fin_sum[
            "net_profit"
        ] < 0:
            insights.append(
                {
                    "id": "negative-net-profit",
                    "title": "Expenses exceed collected revenue in selected period",
                    "explanation": (
                        f"Net profit is -${abs(fin_sum['net_profit']):,.2f} ({currency}) "
                        f"with ${fin_sum['total_expenses']:,.2f} spent vs. ${fin_sum['total_revenue']:,.2f} collected."
                    ),
                    "supporting_metric": f"-${abs(fin_sum['net_profit']):,.2f}",
                    "severity": "high",
                    "module": "Financial Management",
                    "module_section": "finance",
                }
            )

        # 4. Outstanding or overdue invoices
        if outstanding["overdue_invoices_count"] > 0:
            insights.append(
                {
                    "id": "overdue-invoices-attention",
                    "title": "Overdue invoices require follow-up",
                    "explanation": (
                        f"{outstanding['overdue_invoices_count']} invoice(s) totaling "
                        f"${outstanding['overdue_amount']:,.2f} are past their due date."
                    ),
                    "supporting_metric": f"${outstanding['overdue_amount']:,.2f} overdue",
                    "severity": "high",
                    "module": "Financial Management",
                    "module_section": "finance",
                }
            )
        elif outstanding["total_outstanding"] > 0:
            insights.append(
                {
                    "id": "outstanding-invoices-open",
                    "title": "Open invoice balances awaiting payment",
                    "explanation": (
                        f"{outstanding['unpaid_invoices_count']} sent or partially paid invoice(s) "
                        f"have ${outstanding['total_outstanding']:,.2f} remaining to be collected."
                    ),
                    "supporting_metric": f"${outstanding['total_outstanding']:,.2f} open",
                    "severity": "medium",
                    "module": "Financial Management",
                    "module_section": "finance",
                }
            )

        # 5. Sales conversion change or active pipeline value
        conv = sales["conversion_rate"]
        prev_conv = sales["previous_conversion_rate"]
        if conv is not None and prev_conv is not None:
            diff = round(conv - prev_conv, 1)
            if abs(diff) >= 5.0:
                insights.append(
                    {
                        "id": "sales-conversion-shift",
                        "title": (
                            "Sales win rate improved"
                            if diff > 0
                            else "Sales win rate declined"
                        ),
                        "explanation": (
                            f"Closed-deal conversion rate moved to {conv:.1f}% vs. {prev_conv:.1f}% "
                            "in the prior period."
                        ),
                        "supporting_metric": f"{conv:.1f}%",
                        "severity": "positive" if diff > 0 else "medium",
                        "module": "Sales Pipeline",
                        "module_section": "sales",
                    }
                )
        elif sales["active_opportunities"] > 0 and sales["active_pipeline_value"] > 0:
            insights.append(
                {
                    "id": "active-sales-pipeline",
                    "title": "Active pipeline opportunities in progress",
                    "explanation": (
                        f"{sales['active_opportunities']} open opportunity(ies) in the selected period "
                        f"represent ${sales['active_pipeline_value']:,.2f} in active pipeline value."
                    ),
                    "supporting_metric": f"${sales['active_pipeline_value']:,.2f}",
                    "severity": "low",
                    "module": "Sales Pipeline",
                    "module_section": "sales",
                }
            )

        # 6. Delayed projects
        if projects["delayed_projects"] > 0:
            insights.append(
                {
                    "id": "delayed-projects-alert",
                    "title": "Projects past deadline require review",
                    "explanation": (
                        f"{projects['delayed_projects']} active project(s) have passed their target deadline "
                        "and are not yet marked Completed."
                    ),
                    "supporting_metric": f"{projects['delayed_projects']} delayed",
                    "severity": "high",
                    "module": "Projects",
                    "module_section": "projects",
                }
            )

        # 7. Overdue tasks or low completion rate
        if tasks["overdue_tasks"] > 0:
            insights.append(
                {
                    "id": "overdue-tasks-alert",
                    "title": "Overdue tasks are slowing execution",
                    "explanation": (
                        f"{tasks['overdue_tasks']} open task(s) are past their due date across your workspace."
                    ),
                    "supporting_metric": f"{tasks['overdue_tasks']} overdue",
                    "severity": "medium",
                    "module": "Tasks",
                    "module_section": "tasks",
                }
            )
        elif (
            tasks["total_tasks"] >= 3
            and tasks["completion_rate"] is not None
            and tasks["completion_rate"] < 50.0
        ):
            insights.append(
                {
                    "id": "low-task-completion",
                    "title": "Task completion rate is below 50%",
                    "explanation": (
                        f"Only {tasks['completed_tasks']} of {tasks['total_tasks']} workspace tasks "
                        f"({tasks['completion_rate']:.1f}%) are completed."
                    ),
                    "supporting_metric": f"{tasks['completion_rate']:.1f}%",
                    "severity": "medium",
                    "module": "Tasks",
                    "module_section": "tasks",
                }
            )

        # 8. Positive customer growth
        if (
            customers["new_customers"] > 0
            and customers["previous_new_customers"] > 0
            and (customers["growth_rate_pct"] or 0) >= 15.0
        ):
            insights.append(
                {
                    "id": "customer-growth-up",
                    "title": "Customer acquisition accelerated",
                    "explanation": (
                        f"{customers['new_customers']} new customer(s) joined in this period vs. "
                        f"{customers['previous_new_customers']} in the prior period."
                    ),
                    "supporting_metric": f"+{customers['growth_rate_pct']:.1f}%",
                    "severity": "positive",
                    "module": "Customers",
                    "module_section": "customers",
                }
            )

        severity_order = {"high": 0, "medium": 1, "positive": 2, "low": 3}
        insights.sort(key=lambda item: severity_order.get(item["severity"], 2))
        return insights

    def compute_overview_payload(
        self,
        raw: AnalyticsRawData,
        window: DateWindow,
        today: date | None = None,
    ) -> dict[str, Any]:
        ref_date = today or date.today()
        financial = self.compute_financial_analytics(raw, window, today=ref_date)
        sales = self.compute_sales_analytics(raw, window)
        customers = self.compute_customer_analytics(raw, window)
        projects = self.compute_project_analytics(raw, window, today=ref_date)
        tasks = self.compute_task_analytics(raw, window, today=ref_date)
        insights = self.compute_insights(
            financial=financial,
            sales=sales,
            customers=customers,
            projects=projects,
            tasks=tasks,
        )

        fin_sum = financial["summary"]
        return {
            "range": window.to_dict(),
            "currency": self.currency,
            "kpis": {
                "total_revenue": fin_sum["total_revenue"],
                "previous_revenue": fin_sum["previous_revenue"],
                "revenue_growth_pct": fin_sum["revenue_growth_pct"],
                "total_expenses": fin_sum["total_expenses"],
                "previous_expenses": fin_sum["previous_expenses"],
                "expenses_growth_pct": fin_sum["expenses_growth_pct"],
                "net_profit": fin_sum["net_profit"],
                "previous_net_profit": fin_sum["previous_net_profit"],
                "net_profit_change_pct": fin_sum["net_profit_change_pct"],
                "profit_margin_pct": fin_sum["profit_margin_pct"],
                "outstanding_invoices": financial["outstanding_invoice_analysis"][
                    "total_outstanding"
                ],
                "total_customers": customers["total_customers"],
                "new_customers": customers["new_customers"],
                "customer_growth_pct": customers["growth_rate_pct"],
                "active_projects": projects["active_projects"],
                "total_projects": projects["total_projects"],
                "delayed_projects": projects["delayed_projects"],
                "task_completion_rate": tasks["completion_rate"],
            },
            "financial": financial,
            "sales": sales,
            "customers": customers,
            "projects": projects,
            "tasks": tasks,
            "insights": insights,
        }

    def get_overview(
        self,
        range_preset: str = "30d",
        start_date: str = "",
        end_date: str = "",
        today: date | None = None,
    ) -> dict[str, Any]:
        window = self.resolve_date_range(range_preset, start_date, end_date, today=today)
        raw = self._fetch_raw()
        return self.compute_overview_payload(raw, window, today=today)

    def get_financial(
        self,
        range_preset: str = "30d",
        start_date: str = "",
        end_date: str = "",
        today: date | None = None,
    ) -> dict[str, Any]:
        window = self.resolve_date_range(range_preset, start_date, end_date, today=today)
        raw = self._fetch_raw()
        return self.compute_financial_analytics(raw, window, today=today)

    def get_sales(
        self,
        range_preset: str = "30d",
        start_date: str = "",
        end_date: str = "",
        today: date | None = None,
    ) -> dict[str, Any]:
        window = self.resolve_date_range(range_preset, start_date, end_date, today=today)
        raw = self._fetch_raw()
        return self.compute_sales_analytics(raw, window)

    def get_customers(
        self,
        range_preset: str = "30d",
        start_date: str = "",
        end_date: str = "",
        today: date | None = None,
    ) -> dict[str, Any]:
        window = self.resolve_date_range(range_preset, start_date, end_date, today=today)
        raw = self._fetch_raw()
        return self.compute_customer_analytics(raw, window)

    def get_projects(
        self,
        range_preset: str = "30d",
        start_date: str = "",
        end_date: str = "",
        today: date | None = None,
    ) -> dict[str, Any]:
        window = self.resolve_date_range(range_preset, start_date, end_date, today=today)
        raw = self._fetch_raw()
        return self.compute_project_analytics(raw, window, today=today)

    def get_tasks(
        self,
        range_preset: str = "30d",
        start_date: str = "",
        end_date: str = "",
        today: date | None = None,
    ) -> dict[str, Any]:
        window = self.resolve_date_range(range_preset, start_date, end_date, today=today)
        raw = self._fetch_raw()
        return self.compute_task_analytics(raw, window, today=today)

    def get_insights(
        self,
        range_preset: str = "30d",
        start_date: str = "",
        end_date: str = "",
        today: date | None = None,
    ) -> dict[str, Any]:
        overview = self.get_overview(
            range_preset=range_preset,
            start_date=start_date,
            end_date=end_date,
            today=today,
        )
        return {
            "range": overview["range"],
            "insights": overview["insights"],
        }
