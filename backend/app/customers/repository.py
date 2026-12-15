from typing import Any, Protocol

from app.supabase_client import SupabaseRestClient


class CrmRepository(Protocol):
    """Repository interface for CRM entities scoped by workspace_id."""

    def list_customers(
        self,
        workspace_id: str,
        search: str = "",
        customer_type: str = "",
        status: str = "",
    ) -> list[dict[str, Any]]: ...

    def get_customer(self, workspace_id: str, customer_id: str) -> dict[str, Any] | None: ...

    def find_customer_by_email(
        self, workspace_id: str, email: str
    ) -> dict[str, Any] | None: ...

    def create_customer(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    def update_customer(
        self, workspace_id: str, customer_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def delete_customer(self, workspace_id: str, customer_id: str) -> bool: ...

    def list_leads(
        self,
        workspace_id: str,
        search: str = "",
        status: str = "",
        customer_id: str = "",
    ) -> list[dict[str, Any]]: ...

    def get_lead(self, workspace_id: str, lead_id: str) -> dict[str, Any] | None: ...

    def create_lead(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]: ...

    def update_lead(
        self, workspace_id: str, lead_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def delete_lead(self, workspace_id: str, lead_id: str) -> bool: ...

    def list_interactions(
        self, workspace_id: str, customer_id: str = "", lead_id: str = ""
    ) -> list[dict[str, Any]]: ...

    def create_interaction(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    def list_follow_ups(
        self,
        workspace_id: str,
        status: str = "",
        customer_id: str = "",
        lead_id: str = "",
    ) -> list[dict[str, Any]]: ...

    def get_follow_up(
        self, workspace_id: str, follow_up_id: str
    ) -> dict[str, Any] | None: ...

    def create_follow_up(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    def update_follow_up(
        self, workspace_id: str, follow_up_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def delete_follow_up(self, workspace_id: str, follow_up_id: str) -> bool: ...


class SupabaseCrmRepository:
    """Supabase PostgREST implementation of CrmRepository with tenant isolation."""

    def __init__(self, supabase_url: str, api_key: str, timeout: float = 8.0):
        self.client = SupabaseRestClient(
            supabase_url=supabase_url,
            api_key=api_key,
            timeout=timeout,
        )

    def list_customers(
        self,
        workspace_id: str,
        search: str = "",
        customer_type: str = "",
        status: str = "",
    ) -> list[dict[str, Any]]:
        params: list[tuple[str, str]] = [
            ("select", "*"),
            ("workspace_id", f"eq.{workspace_id}"),
            ("order", "created_at.desc"),
        ]
        if customer_type:
            params.append(("customer_type", f"eq.{customer_type}"))
        if status:
            params.append(("status", f"eq.{status}"))

        rows = self.client.select("customers", params=params)
        if not search:
            return rows

        needle = search.lower()
        return [
            row
            for row in rows
            if needle in str(row.get("full_name", "")).lower()
            or needle in str(row.get("company_name", "")).lower()
            or needle in str(row.get("email", "")).lower()
            or needle in str(row.get("phone", "")).lower()
        ]

    def get_customer(self, workspace_id: str, customer_id: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "customers",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{customer_id}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def find_customer_by_email(
        self, workspace_id: str, email: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "customers",
            params={
                "select": "id,email,full_name",
                "workspace_id": f"eq.{workspace_id}",
                "email": f"ilike.{email}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def create_customer(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        record = {**payload, "workspace_id": workspace_id}
        return self.client.insert("customers", record)

    def update_customer(
        self, workspace_id: str, customer_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "customers",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{customer_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None

    def delete_customer(self, workspace_id: str, customer_id: str) -> bool:
        rows = self.client.delete(
            "customers",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{customer_id}",
            },
        )
        return len(rows) > 0

    def list_leads(
        self,
        workspace_id: str,
        search: str = "",
        status: str = "",
        customer_id: str = "",
    ) -> list[dict[str, Any]]:
        params: list[tuple[str, str]] = [
            ("select", "*"),
            ("workspace_id", f"eq.{workspace_id}"),
            ("order", "created_at.desc"),
        ]
        if status:
            params.append(("status", f"eq.{status}"))
        if customer_id:
            params.append(("customer_id", f"eq.{customer_id}"))

        rows = self.client.select("leads", params=params)
        if not search:
            return rows

        needle = search.lower()
        return [
            row
            for row in rows
            if needle in str(row.get("title", "")).lower()
            or needle in str(row.get("contact_name", "")).lower()
            or needle in str(row.get("company_name", "")).lower()
            or needle in str(row.get("email", "")).lower()
            or needle in str(row.get("source", "")).lower()
        ]

    def get_lead(self, workspace_id: str, lead_id: str) -> dict[str, Any] | None:
        rows = self.client.select(
            "leads",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{lead_id}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def create_lead(self, workspace_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        record = {**payload, "workspace_id": workspace_id}
        return self.client.insert("leads", record)

    def update_lead(
        self, workspace_id: str, lead_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "leads",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{lead_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None

    def delete_lead(self, workspace_id: str, lead_id: str) -> bool:
        rows = self.client.delete(
            "leads",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{lead_id}",
            },
        )
        return len(rows) > 0

    def list_interactions(
        self, workspace_id: str, customer_id: str = "", lead_id: str = ""
    ) -> list[dict[str, Any]]:
        params: list[tuple[str, str]] = [
            ("select", "*"),
            ("workspace_id", f"eq.{workspace_id}"),
            ("order", "occurred_at.desc"),
        ]
        if customer_id:
            params.append(("customer_id", f"eq.{customer_id}"))
        if lead_id:
            params.append(("lead_id", f"eq.{lead_id}"))

        return self.client.select("customer_interactions", params=params)

    def create_interaction(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        record = {**payload, "workspace_id": workspace_id}
        return self.client.insert("customer_interactions", record)

    def list_follow_ups(
        self,
        workspace_id: str,
        status: str = "",
        customer_id: str = "",
        lead_id: str = "",
    ) -> list[dict[str, Any]]:
        params: list[tuple[str, str]] = [
            ("select", "*"),
            ("workspace_id", f"eq.{workspace_id}"),
            ("order", "due_date.asc,created_at.desc"),
        ]
        if status:
            params.append(("status", f"eq.{status}"))
        if customer_id:
            params.append(("customer_id", f"eq.{customer_id}"))
        if lead_id:
            params.append(("lead_id", f"eq.{lead_id}"))

        return self.client.select("follow_ups", params=params)

    def get_follow_up(
        self, workspace_id: str, follow_up_id: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "follow_ups",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{follow_up_id}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def create_follow_up(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        record = {**payload, "workspace_id": workspace_id}
        return self.client.insert("follow_ups", record)

    def update_follow_up(
        self, workspace_id: str, follow_up_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "follow_ups",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{follow_up_id}",
            },
            payload=payload,
        )
        return rows[0] if rows else None

    def delete_follow_up(self, workspace_id: str, follow_up_id: str) -> bool:
        rows = self.client.delete(
            "follow_ups",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{follow_up_id}",
            },
        )
        return len(rows) > 0
