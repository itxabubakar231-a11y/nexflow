from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
import re
from typing import Any
import uuid

from app.customers.repository import CrmRepository, SupabaseCrmRepository
from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    is_supabase_configured,
    resolve_supabase_key,
    resolve_workspace_id,
)

CUSTOMER_TYPES = ("Prospect", "Active Client", "Enterprise", "Partner", "Other")
CUSTOMER_STATUSES = ("Active", "Onboarding", "Inactive", "Churned")
LEAD_STATUSES = ("New", "Contacted", "Interested", "Negotiation", "Won", "Lost")
LEAD_SOURCES = (
    "Inbound",
    "Referral",
    "Outbound",
    "Website",
    "Social",
    "Event",
    "Partner",
    "Other",
)
INTERACTION_TYPES = ("Call", "Email", "Meeting", "Demo", "Note", "Other")
FOLLOW_UP_STATUSES = ("Pending", "Completed", "Cancelled")

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class CrmValidationError(Exception):
    """Raised when incoming CRM data fails validation."""


class CrmNotFoundError(Exception):
    """Raised when a requested CRM record does not exist in the workspace."""


class CrmConflictError(Exception):
    """Raised when creating/updating a record would duplicate a unique entity."""


def _validate_uuid(value: Any, field_name: str) -> str:
    try:
        return str(uuid.UUID(str(value).strip()))
    except (ValueError, TypeError, AttributeError) as exc:
        raise CrmValidationError(f"Invalid {field_name} format. Expected a UUID.") from exc


def _clean_text(value: Any, field_name: str, max_length: int, required: bool = False) -> str:
    if value is None:
        text = ""
    elif isinstance(value, str):
        text = value.strip()
    else:
        raise CrmValidationError(f"{field_name} must be a text value.")

    if required and not text:
        raise CrmValidationError(f"{field_name} is required.")
    if len(text) > max_length:
        raise CrmValidationError(
            f"{field_name} must be {max_length} characters or fewer."
        )
    return text


def _validate_email(value: Any, field_name: str = "email") -> str:
    email = _clean_text(value, field_name, max_length=254, required=False).lower()
    if email and not EMAIL_PATTERN.match(email):
        raise CrmValidationError("Please enter a valid email address.")
    return email


def _validate_website(value: Any) -> str:
    website = _clean_text(value, "website", max_length=300, required=False)
    if website and not (website.startswith("http://") or website.startswith("https://")):
        raise CrmValidationError("Website must start with http:// or https://.")
    return website


def _validate_choice(value: Any, field_name: str, allowed: tuple[str, ...], default: str) -> str:
    if value is None or (isinstance(value, str) and not value.strip()):
        return default
    if not isinstance(value, str):
        raise CrmValidationError(f"{field_name} must be a string.")
    cleaned = value.strip()
    if cleaned not in allowed:
        raise CrmValidationError(
            f"Invalid {field_name} '{cleaned}'. Allowed values: {', '.join(allowed)}."
        )
    return cleaned


def _validate_optional_date(value: Any, field_name: str) -> str | None:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if not isinstance(value, str):
        raise CrmValidationError(f"{field_name} must be an ISO date string (YYYY-MM-DD).")
    text = value.strip()
    try:
        return date.fromisoformat(text[:10]).isoformat()
    except ValueError as exc:
        raise CrmValidationError(
            f"{field_name} must be a valid date in YYYY-MM-DD format."
        ) from exc


def _validate_optional_timestamp(value: Any, field_name: str) -> str:
    if value is None or (isinstance(value, str) and not value.strip()):
        return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if not isinstance(value, str):
        raise CrmValidationError(f"{field_name} must be an ISO-8601 timestamp string.")
    text = value.strip()
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except ValueError as exc:
        raise CrmValidationError(f"{field_name} must be a valid ISO-8601 timestamp.") from exc


def _validate_monetary(value: Any, field_name: str = "estimated_value") -> str:
    if value is None or value == "":
        return "0.00"
    if isinstance(value, bool):
        raise CrmValidationError(f"{field_name} must be a non-negative number.")
    try:
        amount = Decimal(str(value).strip())
    except (InvalidOperation, ValueError) as exc:
        raise CrmValidationError(f"{field_name} must be a valid numeric amount.") from exc
    if not amount.is_finite() or amount < Decimal("0"):
        raise CrmValidationError(f"{field_name} must be zero or greater.")
    if amount > Decimal("9999999999.99"):
        raise CrmValidationError(f"{field_name} exceeds maximum allowed amount.")
    return f"{amount.quantize(Decimal('0.01')):.2f}"


def _serialize_lead(row: dict[str, Any]) -> dict[str, Any]:
    """Normalize lead numeric values for consistent JSON API responses."""
    normalized = dict(row)
    raw_val = normalized.get("estimated_value", "0.00")
    try:
        normalized["estimated_value"] = float(Decimal(str(raw_val)).quantize(Decimal("0.01")))
    except (InvalidOperation, ValueError, TypeError):
        normalized["estimated_value"] = 0.0
    return normalized


class CrmService:
    """Business logic and validation layer for NexFlow Module 02 (CRM)."""

    def __init__(
        self,
        repository: CrmRepository | None,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
        supabase_configured: bool = False,
    ):
        self.repository = repository
        self.workspace_id = workspace_id
        self.supabase_configured = supabase_configured

    @classmethod
    def from_app_config(
        cls, config: dict[str, Any], requested_workspace_id: str | None = None
    ) -> "CrmService":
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
            SupabaseCrmRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        return cls(
            repository=repository,
            workspace_id=workspace_id,
            supabase_configured=configured,
        )

    def _require_repository(self) -> CrmRepository:
        if not self.supabase_configured or self.repository is None:
            raise DatabaseUnavailableError(
                "Supabase PostgreSQL is not configured. Configure SUPABASE_URL and "
                "SUPABASE_SECRET_KEY in backend/.env."
            )
        return self.repository

    # ------------------------------------------------------------------
    # Overview
    # ------------------------------------------------------------------
    def get_overview(self) -> dict[str, Any]:
        repo = self._require_repository()
        customers = repo.list_customers(self.workspace_id)
        leads = repo.list_leads(self.workspace_id)
        follow_ups = repo.list_follow_ups(self.workspace_id, status="Pending")

        new_leads = 0
        negotiation_leads = 0
        won_opportunities = 0
        pipeline_total = Decimal("0.00")
        won_total = Decimal("0.00")

        for lead in leads:
            status = str(lead.get("status", ""))
            try:
                val = Decimal(str(lead.get("estimated_value") or "0.00"))
            except (InvalidOperation, ValueError):
                val = Decimal("0.00")

            if status == "New":
                new_leads += 1
            elif status == "Negotiation":
                negotiation_leads += 1
            elif status == "Won":
                won_opportunities += 1
                won_total += val

            if status not in {"Won", "Lost"}:
                pipeline_total += val

        return {
            "total_customers": len(customers),
            "total_leads": len(leads),
            "new_leads": new_leads,
            "negotiation_leads": negotiation_leads,
            "won_opportunities": won_opportunities,
            "total_pipeline_value": float(pipeline_total.quantize(Decimal("0.01"))),
            "won_deal_value": float(won_total.quantize(Decimal("0.01"))),
            "pending_follow_ups": len(follow_ups),
            "currency": "USD",
        }

    # ------------------------------------------------------------------
    # Customers CRUD + Profile
    # ------------------------------------------------------------------
    def list_customers(
        self, search: str = "", customer_type: str = "", status: str = ""
    ) -> list[dict[str, Any]]:
        repo = self._require_repository()
        if customer_type and customer_type not in CUSTOMER_TYPES:
            raise CrmValidationError(f"Invalid customer_type filter '{customer_type}'.")
        if status and status not in CUSTOMER_STATUSES:
            raise CrmValidationError(f"Invalid status filter '{status}'.")
        return repo.list_customers(
            self.workspace_id,
            search=search.strip(),
            customer_type=customer_type.strip(),
            status=status.strip(),
        )

    def get_customer_profile(self, customer_id: str) -> dict[str, Any]:
        repo = self._require_repository()
        cid = _validate_uuid(customer_id, "customer_id")
        customer = repo.get_customer(self.workspace_id, cid)
        if not customer:
            raise CrmNotFoundError("Customer not found.")

        leads = [
            _serialize_lead(row)
            for row in repo.list_leads(self.workspace_id, customer_id=cid)
        ]
        interactions = repo.list_interactions(self.workspace_id, customer_id=cid)
        follow_ups = repo.list_follow_ups(self.workspace_id, customer_id=cid)

        return {
            "customer": customer,
            "leads": leads,
            "interactions": interactions,
            "follow_ups": follow_ups,
        }

    def create_customer(self, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repository()
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        email = _validate_email(data.get("email"))
        if email:
            existing = repo.find_customer_by_email(self.workspace_id, email)
            if existing:
                raise CrmConflictError(
                    "A customer with this email address already exists in your workspace."
                )

        payload = {
            "full_name": _clean_text(data.get("full_name"), "full_name", 200, required=True),
            "company_name": _clean_text(data.get("company_name"), "company_name", 200),
            "email": email,
            "phone": _clean_text(data.get("phone"), "phone", 50),
            "website": _validate_website(data.get("website")),
            "customer_type": _validate_choice(
                data.get("customer_type"), "customer_type", CUSTOMER_TYPES, "Prospect"
            ),
            "status": _validate_choice(
                data.get("status"), "status", CUSTOMER_STATUSES, "Active"
            ),
            "address": _clean_text(data.get("address"), "address", 500),
            "notes": _clean_text(data.get("notes"), "notes", 4000),
        }
        return repo.create_customer(self.workspace_id, payload)

    def update_customer(self, customer_id: str, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repository()
        cid = _validate_uuid(customer_id, "customer_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        current = repo.get_customer(self.workspace_id, cid)
        if not current:
            raise CrmNotFoundError("Customer not found.")

        payload: dict[str, Any] = {}
        if "full_name" in data:
            payload["full_name"] = _clean_text(
                data.get("full_name"), "full_name", 200, required=True
            )
        if "company_name" in data:
            payload["company_name"] = _clean_text(
                data.get("company_name"), "company_name", 200
            )
        if "email" in data:
            email = _validate_email(data.get("email"))
            if email:
                existing = repo.find_customer_by_email(self.workspace_id, email)
                if existing and str(existing.get("id")) != cid:
                    raise CrmConflictError(
                        "Another customer with this email address already exists."
                    )
            payload["email"] = email
        if "phone" in data:
            payload["phone"] = _clean_text(data.get("phone"), "phone", 50)
        if "website" in data:
            payload["website"] = _validate_website(data.get("website"))
        if "customer_type" in data:
            payload["customer_type"] = _validate_choice(
                data.get("customer_type"), "customer_type", CUSTOMER_TYPES, "Prospect"
            )
        if "status" in data:
            payload["status"] = _validate_choice(
                data.get("status"), "status", CUSTOMER_STATUSES, "Active"
            )
        if "address" in data:
            payload["address"] = _clean_text(data.get("address"), "address", 500)
        if "notes" in data:
            payload["notes"] = _clean_text(data.get("notes"), "notes", 4000)

        if not payload:
            raise CrmValidationError("No valid fields provided for update.")

        updated = repo.update_customer(self.workspace_id, cid, payload)
        if not updated:
            raise CrmNotFoundError("Customer not found.")
        return updated

    def delete_customer(self, customer_id: str) -> None:
        repo = self._require_repository()
        cid = _validate_uuid(customer_id, "customer_id")
        deleted = repo.delete_customer(self.workspace_id, cid)
        if not deleted:
            raise CrmNotFoundError("Customer not found.")

    # ------------------------------------------------------------------
    # Leads CRUD
    # ------------------------------------------------------------------
    def list_leads(
        self, search: str = "", status: str = "", customer_id: str = ""
    ) -> list[dict[str, Any]]:
        repo = self._require_repository()
        if status and status not in LEAD_STATUSES:
            raise CrmValidationError(f"Invalid lead status filter '{status}'.")
        cid = _validate_uuid(customer_id, "customer_id") if customer_id else ""
        rows = repo.list_leads(
            self.workspace_id,
            search=search.strip(),
            status=status.strip(),
            customer_id=cid,
        )
        return [_serialize_lead(row) for row in rows]

    def get_lead_detail(self, lead_id: str) -> dict[str, Any]:
        repo = self._require_repository()
        lid = _validate_uuid(lead_id, "lead_id")
        lead = repo.get_lead(self.workspace_id, lid)
        if not lead:
            raise CrmNotFoundError("Lead not found.")

        interactions = repo.list_interactions(self.workspace_id, lead_id=lid)
        follow_ups = repo.list_follow_ups(self.workspace_id, lead_id=lid)
        return {
            "lead": _serialize_lead(lead),
            "interactions": interactions,
            "follow_ups": follow_ups,
        }

    def create_lead(self, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repository()
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        raw_cid = data.get("customer_id")
        customer_id: str | None = None
        if raw_cid is not None and str(raw_cid).strip() != "":
            customer_id = _validate_uuid(raw_cid, "customer_id")
            if not repo.get_customer(self.workspace_id, customer_id):
                raise CrmValidationError("Referenced customer does not exist in this workspace.")

        payload = {
            "customer_id": customer_id,
            "title": _clean_text(data.get("title"), "title", 200, required=True),
            "contact_name": _clean_text(
                data.get("contact_name"), "contact_name", 200, required=True
            ),
            "company_name": _clean_text(data.get("company_name"), "company_name", 200),
            "email": _validate_email(data.get("email")),
            "phone": _clean_text(data.get("phone"), "phone", 50),
            "source": _validate_choice(
                data.get("source"), "source", LEAD_SOURCES, "Inbound"
            ),
            "estimated_value": _validate_monetary(data.get("estimated_value")),
            "expected_close_date": _validate_optional_date(
                data.get("expected_close_date"), "expected_close_date"
            ),
            "assigned_to": _clean_text(data.get("assigned_to"), "assigned_to", 120),
            "follow_up_date": _validate_optional_date(
                data.get("follow_up_date"), "follow_up_date"
            ),
            "status": _validate_choice(
                data.get("status"), "status", LEAD_STATUSES, "New"
            ),
            "notes": _clean_text(data.get("notes"), "notes", 4000),
        }
        created = repo.create_lead(self.workspace_id, payload)
        return _serialize_lead(created)

    def update_lead(self, lead_id: str, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repository()
        lid = _validate_uuid(lead_id, "lead_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        current = repo.get_lead(self.workspace_id, lid)
        if not current:
            raise CrmNotFoundError("Lead not found.")

        payload: dict[str, Any] = {}
        if "customer_id" in data:
            raw_cid = data.get("customer_id")
            if raw_cid is None or str(raw_cid).strip() == "":
                payload["customer_id"] = None
            else:
                cid = _validate_uuid(raw_cid, "customer_id")
                if not repo.get_customer(self.workspace_id, cid):
                    raise CrmValidationError(
                        "Referenced customer does not exist in this workspace."
                    )
                payload["customer_id"] = cid
        if "title" in data:
            payload["title"] = _clean_text(data.get("title"), "title", 200, required=True)
        if "contact_name" in data:
            payload["contact_name"] = _clean_text(
                data.get("contact_name"), "contact_name", 200, required=True
            )
        if "company_name" in data:
            payload["company_name"] = _clean_text(
                data.get("company_name"), "company_name", 200
            )
        if "email" in data:
            payload["email"] = _validate_email(data.get("email"))
        if "phone" in data:
            payload["phone"] = _clean_text(data.get("phone"), "phone", 50)
        if "source" in data:
            payload["source"] = _validate_choice(
                data.get("source"), "source", LEAD_SOURCES, "Inbound"
            )
        if "estimated_value" in data:
            payload["estimated_value"] = _validate_monetary(data.get("estimated_value"))
        if "expected_close_date" in data:
            payload["expected_close_date"] = _validate_optional_date(
                data.get("expected_close_date"), "expected_close_date"
            )
        if "assigned_to" in data:
            payload["assigned_to"] = _clean_text(
                data.get("assigned_to"), "assigned_to", 120
            )
        if "follow_up_date" in data:
            payload["follow_up_date"] = _validate_optional_date(
                data.get("follow_up_date"), "follow_up_date"
            )
        if "status" in data:
            payload["status"] = _validate_choice(
                data.get("status"), "status", LEAD_STATUSES, "New"
            )
        if "notes" in data:
            payload["notes"] = _clean_text(data.get("notes"), "notes", 4000)

        if not payload:
            raise CrmValidationError("No valid fields provided for update.")

        updated = repo.update_lead(self.workspace_id, lid, payload)
        if not updated:
            raise CrmNotFoundError("Lead not found.")
        return _serialize_lead(updated)

    def delete_lead(self, lead_id: str) -> None:
        repo = self._require_repository()
        lid = _validate_uuid(lead_id, "lead_id")
        deleted = repo.delete_lead(self.workspace_id, lid)
        if not deleted:
            raise CrmNotFoundError("Lead not found.")

    # ------------------------------------------------------------------
    # Customer Interactions & Notes
    # ------------------------------------------------------------------
    def list_interactions(
        self, customer_id: str = "", lead_id: str = ""
    ) -> list[dict[str, Any]]:
        repo = self._require_repository()
        cid = _validate_uuid(customer_id, "customer_id") if customer_id else ""
        lid = _validate_uuid(lead_id, "lead_id") if lead_id else ""
        return repo.list_interactions(self.workspace_id, customer_id=cid, lead_id=lid)

    def create_interaction(
        self, customer_id: str, data: dict[str, Any]
    ) -> dict[str, Any]:
        repo = self._require_repository()
        cid = _validate_uuid(customer_id, "customer_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        if not repo.get_customer(self.workspace_id, cid):
            raise CrmNotFoundError("Customer not found.")

        lead_id: str | None = None
        raw_lid = data.get("lead_id")
        if raw_lid is not None and str(raw_lid).strip() != "":
            lead_id = _validate_uuid(raw_lid, "lead_id")
            if not repo.get_lead(self.workspace_id, lead_id):
                raise CrmValidationError("Referenced lead does not exist in this workspace.")

        payload = {
            "customer_id": cid,
            "lead_id": lead_id,
            "interaction_type": _validate_choice(
                data.get("interaction_type"), "interaction_type", INTERACTION_TYPES, "Note"
            ),
            "summary": _clean_text(data.get("summary"), "summary", 300, required=True),
            "notes": _clean_text(data.get("notes"), "notes", 4000),
            "occurred_at": _validate_optional_timestamp(
                data.get("occurred_at"), "occurred_at"
            ),
        }
        return repo.create_interaction(self.workspace_id, payload)

    # ------------------------------------------------------------------
    # Follow-ups
    # ------------------------------------------------------------------
    def list_follow_ups(
        self, status: str = "", customer_id: str = "", lead_id: str = ""
    ) -> list[dict[str, Any]]:
        repo = self._require_repository()
        if status and status not in FOLLOW_UP_STATUSES:
            raise CrmValidationError(f"Invalid follow-up status filter '{status}'.")
        cid = _validate_uuid(customer_id, "customer_id") if customer_id else ""
        lid = _validate_uuid(lead_id, "lead_id") if lead_id else ""
        return repo.list_follow_ups(
            self.workspace_id,
            status=status.strip(),
            customer_id=cid,
            lead_id=lid,
        )

    def create_follow_up(self, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repository()
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        raw_cid = data.get("customer_id")
        raw_lid = data.get("lead_id")
        customer_id: str | None = None
        lead_id: str | None = None

        if raw_cid is not None and str(raw_cid).strip() != "":
            customer_id = _validate_uuid(raw_cid, "customer_id")
            if not repo.get_customer(self.workspace_id, customer_id):
                raise CrmValidationError("Referenced customer does not exist in this workspace.")

        if raw_lid is not None and str(raw_lid).strip() != "":
            lead_id = _validate_uuid(raw_lid, "lead_id")
            if not repo.get_lead(self.workspace_id, lead_id):
                raise CrmValidationError("Referenced lead does not exist in this workspace.")

        if customer_id is None and lead_id is None:
            raise CrmValidationError(
                "A follow-up must be linked to a customer or a lead."
            )

        due_date = _validate_optional_date(data.get("due_date"), "due_date")
        if not due_date:
            raise CrmValidationError("due_date is required.")

        status = _validate_choice(
            data.get("status"), "status", FOLLOW_UP_STATUSES, "Pending"
        )
        completed_at = (
            datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            if status == "Completed"
            else None
        )

        payload = {
            "customer_id": customer_id,
            "lead_id": lead_id,
            "title": _clean_text(data.get("title"), "title", 250, required=True),
            "due_date": due_date,
            "status": status,
            "notes": _clean_text(data.get("notes"), "notes", 4000),
            "completed_at": completed_at,
        }
        return repo.create_follow_up(self.workspace_id, payload)

    def update_follow_up(
        self, follow_up_id: str, data: dict[str, Any]
    ) -> dict[str, Any]:
        repo = self._require_repository()
        fid = _validate_uuid(follow_up_id, "follow_up_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        current = repo.get_follow_up(self.workspace_id, fid)
        if not current:
            raise CrmNotFoundError("Follow-up not found.")

        payload: dict[str, Any] = {}
        if "title" in data:
            payload["title"] = _clean_text(data.get("title"), "title", 250, required=True)
        if "due_date" in data:
            due_date = _validate_optional_date(data.get("due_date"), "due_date")
            if not due_date:
                raise CrmValidationError("due_date cannot be empty.")
            payload["due_date"] = due_date
        if "notes" in data:
            payload["notes"] = _clean_text(data.get("notes"), "notes", 4000)
        if "status" in data:
            status = _validate_choice(
                data.get("status"), "status", FOLLOW_UP_STATUSES, "Pending"
            )
            payload["status"] = status
            payload["completed_at"] = (
                datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                if status == "Completed"
                else None
            )

        if not payload:
            raise CrmValidationError("No valid fields provided for update.")

        updated = repo.update_follow_up(self.workspace_id, fid, payload)
        if not updated:
            raise CrmNotFoundError("Follow-up not found.")
        return updated

    def delete_follow_up(self, follow_up_id: str) -> None:
        repo = self._require_repository()
        fid = _validate_uuid(follow_up_id, "follow_up_id")
        deleted = repo.delete_follow_up(self.workspace_id, fid)
        if not deleted:
            raise CrmNotFoundError("Follow-up not found.")
