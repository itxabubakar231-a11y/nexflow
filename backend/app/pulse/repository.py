from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any, Protocol

from app.analytics.repository import AnalyticsRawData, SupabaseAnalyticsRepository
from app.supabase_client import SchemaNotInitializedError, SupabaseRestClient

PULSE_ALERT_SELECT = (
    "id,workspace_id,fingerprint,severity,status,category,rule_code,"
    "title,description,why_it_matters,recommended_action,module,module_section,"
    "record_type,record_id,record_label,metric_value,due_date,"
    "first_detected_at,last_detected_at,acknowledged_at,resolved_at,resolved_by,"
    "last_condition_active,created_at,updated_at"
)


@dataclass
class PulseDomainData:
    """Canonical workspace records inspected by Business Pulse."""

    analytics: AnalyticsRawData = field(default_factory=AnalyticsRawData)
    follow_ups: list[dict[str, Any]] = field(default_factory=list)


class PulseRepository(Protocol):
    """Repository interface for Business Pulse domain reads and alert persistence."""

    def fetch_domain_data(self, workspace_id: str) -> PulseDomainData: ...

    def list_alerts(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]: ...

    def get_alert(self, workspace_id: str, alert_id: str) -> dict[str, Any] | None: ...

    def insert_alert(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]: ...

    def update_alert(
        self, workspace_id: str, alert_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...


class SupabasePulseRepository:
    """Supabase PostgREST repository for Business Pulse detection & alert lifecycle."""

    def __init__(self, supabase_url: str, api_key: str, timeout: float = 12.0):
        self.client = SupabaseRestClient(
            supabase_url=supabase_url,
            api_key=api_key,
            timeout=timeout,
        )
        self.analytics_repo = SupabaseAnalyticsRepository(
            supabase_url=supabase_url,
            api_key=api_key,
            timeout=timeout,
        )

    def _fetch_follow_ups(self, workspace_id: str) -> list[dict[str, Any]]:
        return self.client.select(
            "follow_ups",
            params={
                "select": "id,customer_id,lead_id,title,due_date,status,notes,created_at",
                "workspace_id": f"eq.{workspace_id}",
            },
            allow_missing_table=True,
        )

    def fetch_domain_data(self, workspace_id: str) -> PulseDomainData:
        with ThreadPoolExecutor(max_workers=2) as executor:
            analytics_future = executor.submit(
                self.analytics_repo.fetch_raw_data, workspace_id
            )
            follow_ups_future = executor.submit(self._fetch_follow_ups, workspace_id)
            return PulseDomainData(
                analytics=analytics_future.result(),
                follow_ups=follow_ups_future.result(),
            )

    def list_alerts(self, workspace_id: str) -> tuple[list[dict[str, Any]], bool]:
        try:
            rows = self.client.select(
                "pulse_alerts",
                params={
                    "select": PULSE_ALERT_SELECT,
                    "workspace_id": f"eq.{workspace_id}",
                    "order": "last_detected_at.desc,created_at.desc",
                },
                allow_missing_table=False,
            )
            return rows, True
        except SchemaNotInitializedError:
            return [], False

    def get_alert(self, workspace_id: str, alert_id: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "pulse_alerts",
            params={
                "select": PULSE_ALERT_SELECT,
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{alert_id}",
                "limit": "1",
            },
            allow_missing_table=False,
        )
        return rows[0] if rows else None

    def insert_alert(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        body = {**payload, "workspace_id": workspace_id}
        return self.client.insert("pulse_alerts", body)

    def update_alert(
        self, workspace_id: str, alert_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "pulse_alerts",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{alert_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None
