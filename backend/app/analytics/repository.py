from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any, Protocol

from app.supabase_client import SupabaseRestClient


@dataclass
class AnalyticsRawData:
    """Consolidated workspace records for Business Analytics calculations."""

    customers: list[dict[str, Any]] = field(default_factory=list)
    leads: list[dict[str, Any]] = field(default_factory=list)
    projects: list[dict[str, Any]] = field(default_factory=list)
    tasks: list[dict[str, Any]] = field(default_factory=list)
    invoices: list[dict[str, Any]] = field(default_factory=list)
    invoice_payments: list[dict[str, Any]] = field(default_factory=list)
    expenses: list[dict[str, Any]] = field(default_factory=list)


class AnalyticsRepository(Protocol):
    """Repository interface for fetching workspace records needed by analytics."""

    def fetch_raw_data(self, workspace_id: str) -> AnalyticsRawData: ...


class SupabaseAnalyticsRepository:
    """Fetches canonical NexFlow domain tables concurrently via PostgREST."""

    def __init__(self, supabase_url: str, api_key: str, timeout: float = 12.0):
        self.client = SupabaseRestClient(
            supabase_url=supabase_url,
            api_key=api_key,
            timeout=timeout,
        )

    def _select_workspace_table(
        self, table: str, workspace_id: str, select: str
    ) -> list[dict[str, Any]]:
        return self.client.select(
            table,
            params={
                "select": select,
                "workspace_id": f"eq.{workspace_id}",
            },
            allow_missing_table=True,
        )

    def fetch_raw_data(self, workspace_id: str) -> AnalyticsRawData:
        queries = {
            "customers": (
                "customers",
                "id,full_name,company_name,customer_type,status,created_at",
            ),
            "leads": (
                "leads",
                "id,customer_id,title,status,estimated_value,expected_close_date,created_at,updated_at",
            ),
            "projects": (
                "projects",
                "id,customer_id,name,status,priority,start_date,deadline,progress_percentage,created_at,updated_at",
            ),
            "tasks": (
                "tasks",
                "id,project_id,title,status,priority,due_date,completed_at,created_at",
            ),
            "invoices": (
                "invoices",
                "id,customer_id,project_id,invoice_number,status,issue_date,due_date,total_amount,paid_amount,created_at",
            ),
            "invoice_payments": (
                "invoice_payments",
                "id,invoice_id,amount,payment_date,payment_method,created_at",
            ),
            "expenses": (
                "expenses",
                "id,project_id,customer_id,category,amount,expense_date,payment_method,created_at",
            ),
        }

        results: dict[str, list[dict[str, Any]]] = {}
        with ThreadPoolExecutor(max_workers=7) as executor:
            futures = {
                key: executor.submit(
                    self._select_workspace_table, table, workspace_id, select
                )
                for key, (table, select) in queries.items()
            }
            for key, future in futures.items():
                results[key] = future.result()

        return AnalyticsRawData(**results)
