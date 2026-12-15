from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from app.customers.repository import CrmRepository, SupabaseCrmRepository
from app.customers.service import (
    LEAD_STATUSES,
    CrmNotFoundError,
    CrmService,
    CrmValidationError,
    _serialize_lead,
    _validate_choice,
    _validate_optional_date,
    _validate_uuid,
)
from app.finance.repository import FinanceRepository, SupabaseFinanceRepository
from app.finance.service import FinanceService
from app.projects.repository import ProjectsRepository, SupabaseProjectsRepository
from app.projects.service import ProjectsService
from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    SupabaseRestClient,
    is_supabase_configured,
    resolve_supabase_key,
    resolve_workspace_id,
)

ACTIVE_PIPELINE_STATUSES = ("New", "Contacted", "Interested", "Negotiation")


def _to_decimal(value: Any) -> Decimal:
    if value is None or value == "":
        return Decimal("0.00")
    try:
        return Decimal(str(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError, TypeError):
        return Decimal("0.00")


def _parse_optional_date(value: Any) -> date | None:
    if not value or not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None


class SalesPipelineService:
    """Sales Pipeline service reusing the canonical CRM leads and customers tables."""

    def __init__(
        self,
        repository: CrmRepository | None,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
        supabase_configured: bool = False,
        rest_client: SupabaseRestClient | None = None,
        projects_repository: ProjectsRepository | None = None,
        finance_repository: FinanceRepository | None = None,
    ):
        self.repository = repository
        self.workspace_id = workspace_id
        self.supabase_configured = supabase_configured
        self.rest_client = rest_client
        self.projects_repository = projects_repository
        self.finance_repository = finance_repository
        self.crm_service = CrmService(
            repository=repository,
            workspace_id=workspace_id,
            supabase_configured=supabase_configured,
        )
        self.projects_service = (
            ProjectsService(
                repository=projects_repository,
                crm_repository=repository,
                workspace_id=workspace_id,
                supabase_configured=supabase_configured,
            )
            if projects_repository is not None
            else None
        )
        self.finance_service = (
            FinanceService(
                repository=finance_repository,
                crm_repository=repository,
                projects_repository=projects_repository,
                workspace_id=workspace_id,
                supabase_configured=supabase_configured,
            )
            if finance_repository is not None
            else None
        )

    @classmethod
    def from_app_config(
        cls, config: dict[str, Any], requested_workspace_id: str | None = None
    ) -> "SalesPipelineService":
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
        projects_repository = (
            SupabaseProjectsRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        finance_repository = (
            SupabaseFinanceRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        rest_client = (
            SupabaseRestClient(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        return cls(
            repository=repository,
            workspace_id=workspace_id,
            supabase_configured=configured,
            rest_client=rest_client,
            projects_repository=projects_repository,
            finance_repository=finance_repository,
        )

    def _require_repository(self) -> CrmRepository:
        if not self.supabase_configured or self.repository is None:
            raise DatabaseUnavailableError(
                "Supabase PostgreSQL is not configured. Configure SUPABASE_URL and "
                "SUPABASE_SECRET_KEY in backend/.env."
            )
        return self.repository

    @staticmethod
    def compute_analytics(leads: list[dict[str, Any]]) -> dict[str, Any]:
        """Calculate pipeline metrics using exact Decimal arithmetic."""
        deals_by_stage: dict[str, int] = {stage: 0 for stage in LEAD_STATUSES}
        value_by_stage: dict[str, Decimal] = {
            stage: Decimal("0.00") for stage in LEAD_STATUSES
        }

        active_count = 0
        active_value = Decimal("0.00")
        won_count = 0
        lost_count = 0
        won_value = Decimal("0.00")

        for lead in leads:
            status = str(lead.get("status", "New"))
            if status not in deals_by_stage:
                continue
            val = _to_decimal(lead.get("estimated_value"))

            deals_by_stage[status] += 1
            value_by_stage[status] += val

            if status in ACTIVE_PIPELINE_STATUSES:
                active_count += 1
                active_value += val
            elif status == "Won":
                won_count += 1
                won_value += val
            elif status == "Lost":
                lost_count += 1

        closed_total = won_count + lost_count
        conversion_rate: float | None = None
        if closed_total > 0:
            rate = (Decimal(won_count) / Decimal(closed_total)) * Decimal("100")
            conversion_rate = float(round(rate, 1))

        return {
            "total_active_opportunities": active_count,
            "total_active_pipeline_value": float(active_value.quantize(Decimal("0.01"))),
            "won_deals_count": won_count,
            "lost_deals_count": lost_count,
            "won_deal_value": float(won_value.quantize(Decimal("0.01"))),
            "conversion_rate": conversion_rate,
            "deals_by_stage": deals_by_stage,
            "pipeline_value_by_stage": {
                stage: float(amount.quantize(Decimal("0.01")))
                for stage, amount in value_by_stage.items()
            },
            "currency": "USD",
        }

    def get_analytics(self) -> dict[str, Any]:
        repo = self._require_repository()
        leads = repo.list_leads(self.workspace_id)
        return self.compute_analytics(leads)

    def get_pipeline(
        self,
        search: str = "",
        status: str = "",
        close_from: str = "",
        close_to: str = "",
        closing_window: str = "",
        sort_by: str = "updated_at",
        sort_dir: str = "desc",
        today: date | None = None,
    ) -> dict[str, Any]:
        repo = self._require_repository()

        if status and status not in LEAD_STATUSES:
            raise CrmValidationError(f"Invalid status filter '{status}'.")
        if sort_by not in {"estimated_value", "expected_close_date", "created_at", "updated_at"}:
            raise CrmValidationError(f"Invalid sort_by field '{sort_by}'.")
        if sort_dir not in {"asc", "desc"}:
            raise CrmValidationError("sort_dir must be 'asc' or 'desc'.")

        parsed_from = _validate_optional_date(close_from, "close_from") if close_from else None
        parsed_to = _validate_optional_date(close_to, "close_to") if close_to else None

        all_leads = repo.list_leads(self.workspace_id)
        analytics = self.compute_analytics(all_leads)

        ref_date = today or date.today()
        filtered = self._filter_opportunities(
            all_leads,
            search=search.strip(),
            status=status.strip(),
            close_from=_parse_optional_date(parsed_from),
            close_to=_parse_optional_date(parsed_to),
            closing_window=closing_window.strip(),
            today=ref_date,
        )
        sorted_leads = self._sort_opportunities(filtered, sort_by=sort_by, sort_dir=sort_dir)

        serialized = [_serialize_lead(row) for row in sorted_leads]
        stages = []
        for stage in LEAD_STATUSES:
            stage_items = [item for item in serialized if item.get("status") == stage]
            stage_total = sum(
                (_to_decimal(item.get("estimated_value")) for item in stage_items),
                Decimal("0.00"),
            )
            stages.append(
                {
                    "status": stage,
                    "count": len(stage_items),
                    "total_value": float(stage_total.quantize(Decimal("0.01"))),
                    "items": stage_items,
                }
            )

        return {
            "analytics": analytics,
            "opportunities": serialized,
            "stages": stages,
            "meta": {"total": len(serialized), "total_all": len(all_leads)},
        }

    @staticmethod
    def _filter_opportunities(
        leads: list[dict[str, Any]],
        search: str,
        status: str,
        close_from: date | None,
        close_to: date | None,
        closing_window: str,
        today: date,
    ) -> list[dict[str, Any]]:
        needle = search.lower()
        results: list[dict[str, Any]] = []

        for lead in leads:
            if status and lead.get("status") != status:
                continue

            if needle:
                haystack = " ".join(
                    [
                        str(lead.get("title", "")),
                        str(lead.get("contact_name", "")),
                        str(lead.get("company_name", "")),
                        str(lead.get("email", "")),
                        str(lead.get("assigned_to", "")),
                    ]
                ).lower()
                if needle not in haystack:
                    continue

            close_date = _parse_optional_date(lead.get("expected_close_date"))
            if close_from is not None and (close_date is None or close_date < close_from):
                continue
            if close_to is not None and (close_date is None or close_date > close_to):
                continue

            if closing_window:
                if closing_window == "overdue":
                    if close_date is None or close_date >= today or lead.get("status") in {"Won", "Lost"}:
                        continue
                elif closing_window == "this_month":
                    if (
                        close_date is None
                        or close_date.year != today.year
                        or close_date.month != today.month
                    ):
                        continue
                elif closing_window == "next_30_days":
                    if (
                        close_date is None
                        or close_date < today
                        or close_date > today + timedelta(days=30)
                    ):
                        continue
                elif closing_window == "no_date":
                    if close_date is not None:
                        continue
                else:
                    raise CrmValidationError(
                        f"Invalid closing_window '{closing_window}'."
                    )

            results.append(lead)

        return results

    @staticmethod
    def _sort_opportunities(
        leads: list[dict[str, Any]], sort_by: str, sort_dir: str
    ) -> list[dict[str, Any]]:
        reverse = sort_dir == "desc"

        if sort_by == "estimated_value":
            return sorted(
                leads,
                key=lambda row: _to_decimal(row.get("estimated_value")),
                reverse=reverse,
            )

        if sort_by == "expected_close_date":
            # Keep items without a closing date at the end regardless of direction.
            with_date = [
                row for row in leads if _parse_optional_date(row.get("expected_close_date")) is not None
            ]
            without_date = [
                row for row in leads if _parse_optional_date(row.get("expected_close_date")) is None
            ]
            with_date.sort(
                key=lambda row: str(row.get("expected_close_date")),
                reverse=reverse,
            )
            return with_date + without_date

        return sorted(
            leads,
            key=lambda row: str(row.get(sort_by) or row.get("created_at") or ""),
            reverse=reverse,
        )

    def get_opportunity_detail(self, lead_id: str) -> dict[str, Any]:
        repo = self._require_repository()
        lid = _validate_uuid(lead_id, "lead_id")
        lead = repo.get_lead(self.workspace_id, lid)
        if not lead:
            raise CrmNotFoundError("Opportunity not found.")

        customer = None
        customer_id = lead.get("customer_id")
        if customer_id:
            customer = repo.get_customer(self.workspace_id, str(customer_id))

        interactions = repo.list_interactions(self.workspace_id, lead_id=lid)
        # If no lead-specific interactions exist yet, include customer-level interactions for full context.
        if customer_id and not interactions:
            interactions = repo.list_interactions(
                self.workspace_id, customer_id=str(customer_id)
            )

        follow_ups = repo.list_follow_ups(self.workspace_id, lead_id=lid)
        if customer_id:
            existing_ids = {str(item.get("id")) for item in follow_ups}
            for item in repo.list_follow_ups(self.workspace_id, customer_id=str(customer_id)):
                if str(item.get("id")) not in existing_ids:
                    follow_ups.append(item)

        existing_project = None
        if self.projects_repository is not None:
            existing_project = self.projects_repository.find_project_by_opportunity(
                self.workspace_id, lid
            )

        existing_invoice = None
        if self.finance_repository is not None:
            existing_invoice = self.finance_repository.find_invoice_by_opportunity(
                self.workspace_id, lid
            )

        return {
            "opportunity": _serialize_lead(lead),
            "customer": customer,
            "interactions": interactions,
            "follow_ups": follow_ups,
            "linked_project": existing_project,
            "linked_invoice": existing_invoice,
        }

    def update_stage(self, lead_id: str, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repository()
        lid = _validate_uuid(lead_id, "lead_id")
        if not isinstance(data, dict) or "status" not in data:
            raise CrmValidationError("status is required.")

        current = repo.get_lead(self.workspace_id, lid)
        if not current:
            raise CrmNotFoundError("Opportunity not found.")

        next_status = _validate_choice(
            data.get("status"), "status", LEAD_STATUSES, "New"
        )
        previous_status = str(current.get("status", "New"))

        updated = repo.update_lead(self.workspace_id, lid, {"status": next_status})
        if not updated:
            raise CrmNotFoundError("Opportunity not found.")

        existing_project_id = None
        if next_status == "Won" and self.projects_repository is not None:
            existing_proj = self.projects_repository.find_project_by_opportunity(
                self.workspace_id, lid
            )
            if existing_proj:
                existing_project_id = existing_proj.get("id")

        existing_invoice_id = None
        if next_status == "Won" and self.finance_repository is not None:
            existing_inv = self.finance_repository.find_invoice_by_opportunity(
                self.workspace_id, lid
            )
            if existing_inv:
                existing_invoice_id = existing_inv.get("id")

        serialized = _serialize_lead(updated)
        return {
            "opportunity": serialized,
            "previous_status": previous_status,
            "transitioned_to_won": next_status == "Won" and previous_status != "Won",
            "existing_project_id": existing_project_id,
            "existing_invoice_id": existing_invoice_id,
            "downstream_modules": {
                "projects_ready": self.projects_service is not None,
                "finance_ready": self.finance_service is not None,
            },
        }

    def update_opportunity(self, lead_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return self.crm_service.update_lead(lead_id, data)

    def handle_won_actions(self, lead_id: str, data: dict[str, Any]) -> dict[str, Any]:
        """Execute confirmed post-Won Project creation while keeping invoices deferred."""
        repo = self._require_repository()
        lid = _validate_uuid(lead_id, "lead_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        lead = repo.get_lead(self.workspace_id, lid)
        if not lead:
            raise CrmNotFoundError("Opportunity not found.")
        if lead.get("status") != "Won":
            raise CrmValidationError(
                "Won deal next-step actions are only available when status is 'Won'."
            )

        create_project = bool(data.get("create_project", False))
        create_invoice = bool(data.get("create_invoice", False))
        if not create_project and not create_invoice:
            raise CrmValidationError(
                "Select at least one next-step action (create_project or create_invoice)."
            )

        project_name = str(data.get("project_name") or lead.get("title") or "New Project").strip()
        invoice_amount = _to_decimal(lead.get("estimated_value"))

        resolved_customer_id = data.get("customer_id") or lead.get("customer_id")
        customer = (
            repo.get_customer(self.workspace_id, str(resolved_customer_id))
            if resolved_customer_id
            else None
        )

        created_project = None
        project_created = False
        if create_project:
            if not self.projects_service:
                raise DatabaseUnavailableError("Project Management service is unavailable.")
            if not resolved_customer_id:
                raise CrmValidationError(
                    "Please associate a customer before creating a project for this Won opportunity."
                )
            project_payload = {
                "customer_id": str(resolved_customer_id),
                "opportunity_id": lid,
                "name": project_name,
                "description": data.get("description") or lead.get("notes") or "",
                "start_date": data.get("start_date"),
                "deadline": data.get("deadline") or lead.get("expected_close_date"),
                "budget": (
                    data.get("budget")
                    if "budget" in data
                    else lead.get("estimated_value")
                ),
                "status": data.get("status") or "Planning",
                "priority": data.get("priority") or "Medium",
                "notes": data.get("notes") or "",
            }
            created_project = self.projects_service.create_project(
                project_payload,
                allow_duplicate=bool(data.get("allow_duplicate", False)),
            )
            project_created = True

        created_invoice = None
        invoice_created = False
        if create_invoice and self.finance_service is not None:
            if not resolved_customer_id:
                raise CrmValidationError(
                    "Please associate a customer before creating a draft invoice for this Won opportunity."
                )
            linked_proj_id = (
                str(created_project["id"])
                if created_project
                else (
                    str(existing_proj["id"])
                    if self.projects_repository is not None
                    and (
                        existing_proj := self.projects_repository.find_project_by_opportunity(
                            self.workspace_id, lid
                        )
                    )
                    else None
                )
            )
            inv_amount_raw = (
                data.get("invoice_amount")
                if "invoice_amount" in data
                else invoice_amount
            )
            inv_due_date = data.get("invoice_due_date") or (
                date.today() + timedelta(days=30)
            ).isoformat()
            inv_title = str(
                data.get("invoice_title") or lead.get("title") or "Won Deal Invoice"
            ).strip()
            created_invoice = self.finance_service.create_invoice(
                {
                    "customer_id": str(resolved_customer_id),
                    "project_id": linked_proj_id,
                    "opportunity_id": lid,
                    "title": inv_title,
                    "issue_date": date.today().isoformat(),
                    "due_date": inv_due_date,
                    "status": "Draft",
                    "tax_rate": data.get("tax_rate", 0),
                    "notes": f"Draft invoice generated from Won opportunity '{lead.get('title')}'.",
                    "items": [
                        {
                            "description": inv_title,
                            "quantity": 1,
                            "unit_price": str(_to_decimal(inv_amount_raw)),
                        }
                    ],
                },
                allow_duplicate_opportunity=bool(
                    data.get("allow_duplicate_invoice", data.get("allow_duplicate", False))
                ),
            )
            invoice_created = True

        # Log an explicit CRM handoff note on the linked customer if requested and not duplicated.
        interaction_logged = False
        if customer and bool(data.get("log_handoff_note", True)):
            requested_items: list[str] = []
            if project_created and created_project:
                requested_items.append(f"Project created ('{created_project.get('name')}')")
            if invoice_created and created_invoice:
                requested_items.append(
                    f"Draft invoice created ({created_invoice.get('invoice_number')} • ${created_invoice.get('total_amount', 0):,.2f})"
                )
            elif create_invoice:
                requested_items.append(f"Invoice draft pending (${invoice_amount:,.2f})")
            if requested_items:
                summary = f"Won deal workflow: {', '.join(requested_items)}"
                existing_interactions = repo.list_interactions(
                    self.workspace_id, customer_id=str(customer["id"]), lead_id=lid
                )
                already_logged = any(
                    str(item.get("summary", "")) == summary for item in existing_interactions
                )
                if not already_logged:
                    repo.create_interaction(
                        self.workspace_id,
                        {
                            "customer_id": str(customer["id"]),
                            "lead_id": lid,
                            "interaction_type": "Note",
                            "summary": summary[:300],
                            "notes": (
                                f"Opportunity '{lead.get('title')}' marked Won."
                            ),
                        },
                    )
                    interaction_logged = True

        message_parts = []
        if project_created:
            message_parts.append(
                f"Project '{created_project['name']}' was created and linked to this Won opportunity."
            )
        if invoice_created and created_invoice:
            message_parts.append(
                f"Draft invoice '{created_invoice['invoice_number']}' was created (no payment recorded)."
            )
        elif create_invoice:
            message_parts.append(
                "Financial Management is not active yet, so no draft invoice was created."
            )

        return {
            "lead_id": lid,
            "customer_id": str(resolved_customer_id) if resolved_customer_id else None,
            "won_confirmed": True,
            "project_created": project_created,
            "created_project": created_project,
            "invoice_created": invoice_created,
            "created_invoice": created_invoice,
            "interaction_logged": interaction_logged,
            "integration_status": {
                "projects_module_available": self.projects_service is not None,
                "finance_module_available": self.finance_service is not None,
                "message": " ".join(message_parts)
                or "Deal is confirmed as Won.",
            },
            "prepared_handoff": {
                "project_draft": None,
                "invoice_draft": (
                    None
                    if invoice_created
                    else (
                        {
                            "customer_id": str(resolved_customer_id) if resolved_customer_id else None,
                            "lead_id": lid,
                            "amount": float(invoice_amount),
                            "currency": "USD",
                            "status": "draft",
                        }
                        if create_invoice
                        else None
                    )
                ),
            },
        }
