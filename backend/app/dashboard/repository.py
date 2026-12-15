from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any, Protocol

from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    SupabaseRestClient,
    build_supabase_headers,
    is_jwt_key,
    is_placeholder,
    is_supabase_configured,
    resolve_supabase_key,
)

__all__ = [
    "DashboardDataSource",
    "DashboardRawData",
    "DatabaseUnavailableError",
    "SupabaseDashboardDataSource",
    "build_supabase_headers",
    "is_jwt_key",
    "is_placeholder",
    "is_supabase_configured",
    "resolve_supabase_key",
]


@dataclass
class DashboardRawData:
    """Raw domain records retrieved from the canonical database."""

    customers: list[dict[str, Any]] = field(default_factory=list)
    projects: list[dict[str, Any]] = field(default_factory=list)
    finance_entries: list[dict[str, Any]] = field(default_factory=list)
    invoices: list[dict[str, Any]] = field(default_factory=list)
    invoice_payments: list[dict[str, Any]] = field(default_factory=list)
    expenses: list[dict[str, Any]] = field(default_factory=list)
    tasks: list[dict[str, Any]] = field(default_factory=list)
    activities: list[dict[str, Any]] = field(default_factory=list)
    alerts: list[dict[str, Any]] = field(default_factory=list)
    follow_ups: list[dict[str, Any]] = field(default_factory=list)
    interactions: list[dict[str, Any]] = field(default_factory=list)
    leads: list[dict[str, Any]] = field(default_factory=list)


class DashboardDataSource(Protocol):
    """Interface for retrieving raw records needed by the dashboard."""

    def fetch_raw_data(self) -> DashboardRawData:
        """Fetch raw records from the underlying data store."""


class SupabaseDashboardDataSource:
    """Reads planned NexFlow domain tables via Supabase PostgREST."""

    def __init__(
        self,
        supabase_url: str,
        api_key: str = "",
        timeout: float = 12.0,
        service_role_key: str | None = None,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
    ):
        self.base_url = supabase_url.rstrip("/")
        self.api_key = (api_key or service_role_key or "").strip()
        self.timeout = timeout
        self.workspace_id = workspace_id
        self.client = SupabaseRestClient(
            supabase_url=self.base_url,
            api_key=self.api_key,
            timeout=self.timeout,
        )

    def _fetch_table(
        self,
        table: str,
        select: str = "*",
        order: str | None = None,
        limit: int | None = None,
        extra_filters: dict[str, str] | None = None,
    ) -> list[dict[str, Any]]:
        params: dict[str, str] = {
            "select": select,
            "workspace_id": f"eq.{self.workspace_id}",
        }
        if extra_filters:
            params.update(extra_filters)
        if order:
            params["order"] = order
        if limit is not None:
            params["limit"] = str(limit)

        return self.client.select(table, params=params, allow_missing_table=True)

    def fetch_raw_data(self) -> DashboardRawData:
        queries: dict[str, tuple[str, str, str | None, int | None, dict[str, str] | None]] = {
            "customers": ("customers", "id,full_name,status,created_at", None, None, None),
            "projects": ("projects", "id,name,status,deadline,progress_percentage,created_at", None, None, None),
            "finance_entries": ("finance_entries", "id,type,amount,entry_date,created_at", None, None, None),
            "invoices": ("invoices", "id,invoice_number,status,total_amount,paid_amount,due_date,created_at", None, None, None),
            "invoice_payments": ("invoice_payments", "id,invoice_id,amount,payment_date,created_at", None, None, None),
            "expenses": ("expenses", "id,category,amount,expense_date,created_at", None, None, None),
            "tasks": ("tasks", "id,title,status,priority,due_date,created_at", None, None, None),
            "activities": ("activity_logs", "id,type,title,description,module,created_at", "created_at.desc", 10, None),
            "alerts": (
                "pulse_alerts",
                "id,severity,status,category,rule_code,title,description,due_date,module,record_type,record_id,created_at",
                "last_detected_at.desc,created_at.desc",
                50,
                None,
            ),
            "follow_ups": ("follow_ups", "id,title,due_date,status,customer_id,lead_id,created_at", "due_date.asc", 10, {"status": "eq.Pending"}),
            "interactions": ("customer_interactions", "id,interaction_type,summary,occurred_at,created_at", "occurred_at.desc", 10, None),
            "leads": ("leads", "id,title,status,estimated_value,expected_close_date,created_at", None, None, None),
        }
        results: dict[str, list[dict[str, Any]]] = {}
        with ThreadPoolExecutor(max_workers=5) as executor:
            futures = {
                key: executor.submit(
                    self._fetch_table,
                    table,
                    select=select,
                    order=order,
                    limit=limit,
                    extra_filters=extra,
                )
                for key, (table, select, order, limit, extra) in queries.items()
            }
            for key, future in futures.items():
                try:
                    results[key] = future.result()
                except DatabaseUnavailableError:
                    raise
                except Exception as exc:
                    raise DatabaseUnavailableError(
                        f"Unexpected database error while fetching '{key}'."
                    ) from exc

        return DashboardRawData(**results)
