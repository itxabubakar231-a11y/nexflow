from typing import Any, Protocol

from app.supabase_client import SupabaseRestClient


class FinanceRepository(Protocol):
    """Repository interface for workspace-scoped invoices, payments, and expenses."""

    def list_invoices(
        self,
        workspace_id: str,
        status: str = "",
        customer_id: str = "",
        project_id: str = "",
    ) -> list[dict[str, Any]]: ...

    def get_invoice(
        self, workspace_id: str, invoice_id: str
    ) -> dict[str, Any] | None: ...

    def find_invoice_by_number(
        self, workspace_id: str, invoice_number: str
    ) -> dict[str, Any] | None: ...

    def find_invoice_by_opportunity(
        self, workspace_id: str, opportunity_id: str
    ) -> dict[str, Any] | None: ...

    def create_invoice(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    def update_invoice(
        self, workspace_id: str, invoice_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def delete_invoice(self, workspace_id: str, invoice_id: str) -> bool: ...

    def list_invoice_items(
        self, workspace_id: str, invoice_id: str
    ) -> list[dict[str, Any]]: ...

    def create_invoice_item(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    def delete_invoice_items_by_invoice(
        self, workspace_id: str, invoice_id: str
    ) -> None: ...

    def list_invoice_payments(
        self, workspace_id: str, invoice_id: str
    ) -> list[dict[str, Any]]: ...

    def list_all_payments(self, workspace_id: str) -> list[dict[str, Any]]: ...

    def get_payment(
        self, workspace_id: str, payment_id: str
    ) -> dict[str, Any] | None: ...

    def create_payment(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    def delete_payment(self, workspace_id: str, payment_id: str) -> bool: ...

    def list_expenses(
        self,
        workspace_id: str,
        category: str = "",
        payment_method: str = "",
        project_id: str = "",
        customer_id: str = "",
    ) -> list[dict[str, Any]]: ...

    def get_expense(
        self, workspace_id: str, expense_id: str
    ) -> dict[str, Any] | None: ...

    def create_expense(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    def update_expense(
        self, workspace_id: str, expense_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None: ...

    def delete_expense(self, workspace_id: str, expense_id: str) -> bool: ...


class SupabaseFinanceRepository:
    """Supabase PostgREST implementation of FinanceRepository."""

    def __init__(self, supabase_url: str, api_key: str, timeout: float = 12.0):
        self.client = SupabaseRestClient(
            supabase_url=supabase_url,
            api_key=api_key,
            timeout=timeout,
        )

    def list_invoices(
        self,
        workspace_id: str,
        status: str = "",
        customer_id: str = "",
        project_id: str = "",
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
        if project_id:
            params.append(("project_id", f"eq.{project_id}"))
        return self.client.select("invoices", params=params)

    def get_invoice(
        self, workspace_id: str, invoice_id: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "invoices",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{invoice_id}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def find_invoice_by_number(
        self, workspace_id: str, invoice_number: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "invoices",
            params={
                "select": "id,invoice_number",
                "workspace_id": f"eq.{workspace_id}",
                "invoice_number": f"ilike.{invoice_number.strip()}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def find_invoice_by_opportunity(
        self, workspace_id: str, opportunity_id: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "invoices",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "opportunity_id": f"eq.{opportunity_id}",
                "limit": "1",
            },
            allow_missing_table=True,
        )
        return rows[0] if rows else None

    def create_invoice(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        return self.client.insert("invoices", {**payload, "workspace_id": workspace_id})

    def update_invoice(
        self, workspace_id: str, invoice_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "invoices",
            params={"workspace_id": f"eq.{workspace_id}", "id": f"eq.{invoice_id}"},
            payload=payload,
        )
        return rows[0] if rows else None

    def delete_invoice(self, workspace_id: str, invoice_id: str) -> bool:
        rows = self.client.delete(
            "invoices",
            params={"workspace_id": f"eq.{workspace_id}", "id": f"eq.{invoice_id}"},
        )
        return len(rows) > 0

    def list_invoice_items(
        self, workspace_id: str, invoice_id: str
    ) -> list[dict[str, Any]]:
        return self.client.select(
            "invoice_items",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "invoice_id": f"eq.{invoice_id}",
                "order": "sort_order.asc,created_at.asc",
            },
        )

    def create_invoice_item(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        return self.client.insert(
            "invoice_items", {**payload, "workspace_id": workspace_id}
        )

    def delete_invoice_items_by_invoice(
        self, workspace_id: str, invoice_id: str
    ) -> None:
        self.client.delete(
            "invoice_items",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "invoice_id": f"eq.{invoice_id}",
            },
        )

    def list_invoice_payments(
        self, workspace_id: str, invoice_id: str
    ) -> list[dict[str, Any]]:
        return self.client.select(
            "invoice_payments",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "invoice_id": f"eq.{invoice_id}",
                "order": "payment_date.desc,created_at.desc",
            },
        )

    def list_all_payments(self, workspace_id: str) -> list[dict[str, Any]]:
        return self.client.select(
            "invoice_payments",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "order": "payment_date.desc,created_at.desc",
            },
        )

    def get_payment(
        self, workspace_id: str, payment_id: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "invoice_payments",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{payment_id}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def create_payment(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        return self.client.insert(
            "invoice_payments", {**payload, "workspace_id": workspace_id}
        )

    def delete_payment(self, workspace_id: str, payment_id: str) -> bool:
        rows = self.client.delete(
            "invoice_payments",
            params={"workspace_id": f"eq.{workspace_id}", "id": f"eq.{payment_id}"},
        )
        return len(rows) > 0

    def list_expenses(
        self,
        workspace_id: str,
        category: str = "",
        payment_method: str = "",
        project_id: str = "",
        customer_id: str = "",
    ) -> list[dict[str, Any]]:
        params: list[tuple[str, str]] = [
            ("select", "*"),
            ("workspace_id", f"eq.{workspace_id}"),
            ("order", "expense_date.desc,created_at.desc"),
        ]
        if category:
            params.append(("category", f"eq.{category}"))
        if payment_method:
            params.append(("payment_method", f"eq.{payment_method}"))
        if project_id:
            params.append(("project_id", f"eq.{project_id}"))
        if customer_id:
            params.append(("customer_id", f"eq.{customer_id}"))
        return self.client.select("expenses", params=params)

    def get_expense(
        self, workspace_id: str, expense_id: str
    ) -> dict[str, Any] | None:
        rows = self.client.select(
            "expenses",
            params={
                "select": "*",
                "workspace_id": f"eq.{workspace_id}",
                "id": f"eq.{expense_id}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def create_expense(
        self, workspace_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        return self.client.insert("expenses", {**payload, "workspace_id": workspace_id})

    def update_expense(
        self, workspace_id: str, expense_id: str, payload: dict[str, Any]
    ) -> dict[str, Any] | None:
        rows = self.client.update(
            "expenses",
            params={"workspace_id": f"eq.{workspace_id}", "id": f"eq.{expense_id}"},
            payload=payload,
        )
        return rows[0] if rows else None

    def delete_expense(self, workspace_id: str, expense_id: str) -> bool:
        rows = self.client.delete(
            "expenses",
            params={"workspace_id": f"eq.{workspace_id}", "id": f"eq.{expense_id}"},
        )
        return len(rows) > 0
