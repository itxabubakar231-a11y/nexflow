from contextlib import contextmanager
from contextvars import ContextVar
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
import re
from typing import Any
import uuid

from flask import g, has_request_context

from app.automation.repository import (
    AutomationRepository,
    SupabaseAutomationRepository,
)
from app.automation.templates import (
    ACTION_TYPES,
    CONDITION_OPERATORS,
    TRIGGER_EVENTS,
    WORKFLOW_TEMPLATES,
)
from app.customers.repository import SupabaseCrmRepository
from app.customers.service import (
    CrmConflictError,
    CrmNotFoundError,
    CrmService,
    CrmValidationError,
    _clean_text,
    _validate_choice,
    _validate_uuid,
)
from app.finance.repository import SupabaseFinanceRepository
from app.finance.service import FinanceService
from app.projects.repository import SupabaseProjectsRepository
from app.projects.service import ProjectsService
from app.pulse.repository import PulseRepository, SupabasePulseRepository
from app.rbac import WORKSPACE_ROLES, resolve_role as resolve_rbac_role
from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    SchemaNotInitializedError,
    is_supabase_configured,
    resolve_supabase_key,
    resolve_workspace_id,
)
from app.tasks.repository import SupabaseTasksRepository
from app.tasks.service import TasksService

WORKFLOW_STATUSES = ("Draft", "Active", "Inactive")
VALID_TRIGGER_IDS = tuple(item["id"] for item in TRIGGER_EVENTS)
VALID_OPERATOR_IDS = tuple(item["id"] for item in CONDITION_OPERATORS)
VALID_ACTION_IDS = tuple(item["id"] for item in ACTION_TYPES)
WRITE_ALLOWED_ROLES = {"Owner", "Admin", "Manager", "Member"}
MAX_DISPATCH_DEPTH = 2
TEMPLATE_VAR_PATTERN = re.compile(r"\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}")

# Infinite-loop prevention context shared safely across synchronous request threads.
_automation_guard: ContextVar[tuple[int, frozenset[str]]] = ContextVar(
    "nexflow_automation_guard",
    default=(0, frozenset()),
)


class AutomationAuthError(Exception):
    """Raised when automation bearer token authentication fails (401)."""


class AutomationPermissionError(Exception):
    """Raised when workspace role lacks permission for automation writes (403)."""


def is_in_automation_context() -> bool:
    depth, _ = _automation_guard.get()
    return depth > 0


@contextmanager
def enter_automation_context(visit_key: str):
    depth, visited = _automation_guard.get()
    if depth >= MAX_DISPATCH_DEPTH or visit_key in visited:
        raise RuntimeError(
            "Automation loop protection halted recursive workflow execution."
        )
    token = _automation_guard.set((depth + 1, visited | {visit_key}))
    try:
        yield
    finally:
        _automation_guard.reset(token)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _require_choice(value: Any, field_name: str, allowed: tuple[str, ...]) -> str:
    if value is None or (isinstance(value, str) and not value.strip()):
        raise CrmValidationError(f"{field_name} is required.")
    return _validate_choice(value, field_name, allowed, allowed[0])


def _extract_path_value(payload: dict[str, Any], path: str) -> Any:
    current: Any = payload
    for part in path.split("."):
        if isinstance(current, dict):
            current = current.get(part)
        else:
            return None
    return current


def _render_template_text(raw: Any, payload: dict[str, Any], max_len: int = 1000) -> str:
    text = str(raw or "").strip()
    if not text:
        return ""

    def _replace(match: re.Match[str]) -> str:
        val = _extract_path_value(payload, match.group(1))
        if val is None:
            return ""
        return str(val).strip()

    rendered = TEMPLATE_VAR_PATTERN.sub(_replace, text).strip()
    return rendered[:max_len]


def _to_decimal_or_none(value: Any) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    text = str(value).strip()
    if not text:
        return None
    try:
        dec = Decimal(text)
        return dec if dec.is_finite() else None
    except (InvalidOperation, ValueError):
        return None


def evaluate_rule(rule: dict[str, Any], payload: dict[str, Any]) -> bool:
    """Evaluate a single field comparison rule against trigger payload."""
    field = str(rule.get("field") or "").strip()
    operator = str(rule.get("operator") or "equals").strip()
    expected = rule.get("value")
    actual = _extract_path_value(payload, field) if field else None

    if operator == "is_empty":
        return actual is None or str(actual).strip() == ""
    if operator == "is_not_empty":
        return actual is not None and str(actual).strip() != ""

    actual_str = "" if actual is None else str(actual).strip()
    expected_str = "" if expected is None else str(expected).strip()

    if operator == "equals":
        num_a = _to_decimal_or_none(actual)
        num_e = _to_decimal_or_none(expected)
        if num_a is not None and num_e is not None:
            return num_a == num_e
        return actual_str.lower() == expected_str.lower()
    if operator == "not_equals":
        return not evaluate_rule(
            {"field": field, "operator": "equals", "value": expected},
            payload,
        )
    if operator == "contains":
        return expected_str.lower() in actual_str.lower()
    if operator == "not_contains":
        return expected_str.lower() not in actual_str.lower()
    if operator == "in":
        options = [item.strip().lower() for item in expected_str.split(",") if item.strip()]
        return actual_str.lower() in options

    num_a = _to_decimal_or_none(actual)
    num_e = _to_decimal_or_none(expected)
    if num_a is None or num_e is None:
        return False
    if operator == "greater_than":
        return num_a > num_e
    if operator == "greater_or_equal":
        return num_a >= num_e
    if operator == "less_than":
        return num_a < num_e
    if operator == "less_or_equal":
        return num_a <= num_e
    return False


def evaluate_conditions(
    conditions: dict[str, Any] | None, payload: dict[str, Any]
) -> bool:
    """Evaluate AND/OR condition group against event payload."""
    if not isinstance(conditions, dict):
        return True
    rules = conditions.get("rules")
    if not isinstance(rules, list) or len(rules) == 0:
        return True
    logic = str(conditions.get("logic") or "AND").strip().upper()
    results = [evaluate_rule(rule, payload) for rule in rules if isinstance(rule, dict)]
    if not results:
        return True
    if logic == "OR":
        return any(results)
    return all(results)


class AutomationService:
    """Service layer managing workflows, templates, conditions, actions, and logs."""

    def __init__(
        self,
        repository: AutomationRepository | None = None,
        *,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
        supabase_configured: bool = False,
        role: str = "Owner",
        tasks_service: TasksService | None = None,
        crm_service: CrmService | None = None,
        projects_service: ProjectsService | None = None,
        finance_service: FinanceService | None = None,
        pulse_repository: PulseRepository | None = None,
    ):
        self.repository = repository
        self.workspace_id = workspace_id
        self.supabase_configured = supabase_configured
        self.role = role
        self.tasks_service = tasks_service
        self.crm_service = crm_service
        self.projects_service = projects_service
        self.finance_service = finance_service
        self.pulse_repository = pulse_repository

    @staticmethod
    def verify_request_auth(
        config: dict[str, Any], auth_header: str | None = None
    ) -> None:
        configured_token = str(config.get("AUTOMATION_AUTH_TOKEN") or "").strip()
        if not configured_token:
            return
        header = (auth_header or "").strip()
        if not header.startswith("Bearer "):
            raise AutomationAuthError(
                "Authentication token required for Workflow Automation."
            )
        provided = header[7:].strip()
        if provided != configured_token:
            raise AutomationAuthError("Invalid authentication token.")

    @staticmethod
    def resolve_role(requested_role: str | None) -> str:
        return resolve_rbac_role(requested_role, default="Owner")

    @classmethod
    def from_app_config(
        cls,
        config: dict[str, Any],
        requested_workspace_id: str | None = None,
        requested_role: str | None = None,
        auth_header: str | None = None,
    ) -> "AutomationService":
        auth_ctx = getattr(g, "auth_context", None) if has_request_context() else None
        if isinstance(auth_ctx, dict) and auth_ctx.get("authenticated"):
            role = cls.resolve_role(str(auth_ctx.get("role") or "Viewer"))
            requested_workspace_id = str(auth_ctx.get("workspace_id") or requested_workspace_id or "")
        else:
            cls.verify_request_auth(config, auth_header)
            role = cls.resolve_role(requested_role)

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

        if not configured:
            return cls(
                repository=None,
                workspace_id=workspace_id,
                supabase_configured=False,
                role=role,
            )

        crm_repo = SupabaseCrmRepository(supabase_url=supabase_url, api_key=api_key)
        proj_repo = SupabaseProjectsRepository(supabase_url=supabase_url, api_key=api_key)
        tasks_repo = SupabaseTasksRepository(supabase_url=supabase_url, api_key=api_key)
        fin_repo = SupabaseFinanceRepository(supabase_url=supabase_url, api_key=api_key)
        pulse_repo = SupabasePulseRepository(supabase_url=supabase_url, api_key=api_key)

        return cls(
            repository=SupabaseAutomationRepository(
                supabase_url=supabase_url,
                api_key=api_key,
            ),
            workspace_id=workspace_id,
            supabase_configured=True,
            role=role,
            tasks_service=TasksService(
                repository=tasks_repo,
                projects_repository=proj_repo,
                crm_repository=crm_repo,
                workspace_id=workspace_id,
                supabase_configured=True,
            ),
            crm_service=CrmService(
                repository=crm_repo,
                workspace_id=workspace_id,
                supabase_configured=True,
            ),
            projects_service=ProjectsService(
                repository=proj_repo,
                crm_repository=crm_repo,
                workspace_id=workspace_id,
                supabase_configured=True,
            ),
            finance_service=FinanceService(
                repository=fin_repo,
                crm_repository=crm_repo,
                projects_repository=proj_repo,
                workspace_id=workspace_id,
                supabase_configured=True,
            ),
            pulse_repository=pulse_repo,
        )

    def _require_configured(self) -> AutomationRepository:
        if not self.supabase_configured or self.repository is None:
            raise DatabaseUnavailableError(
                "Supabase PostgreSQL is not configured. Configure SUPABASE_URL and "
                "SUPABASE_SECRET_KEY in backend/.env."
            )
        return self.repository

    def _require_write_permission(self) -> None:
        if self.role not in WRITE_ALLOWED_ROLES:
            raise AutomationPermissionError(
                f"Role '{self.role}' has read-only access and cannot modify or trigger workflows."
            )

    # ------------------------------------------------------------------
    # Validation helpers
    # ------------------------------------------------------------------
    @staticmethod
    def _validate_conditions(raw: Any) -> dict[str, Any]:
        if raw is None:
            return {"logic": "AND", "rules": []}
        if not isinstance(raw, dict):
            raise CrmValidationError("conditions must be a JSON object.")

        logic = str(raw.get("logic") or "AND").strip().upper()
        if logic not in {"AND", "OR"}:
            raise CrmValidationError("conditions.logic must be 'AND' or 'OR'.")

        rules = raw.get("rules", [])
        if not isinstance(rules, list):
            raise CrmValidationError("conditions.rules must be a list.")

        cleaned_rules: list[dict[str, str]] = []
        for idx, rule in enumerate(rules, start=1):
            if not isinstance(rule, dict):
                raise CrmValidationError(f"Condition #{idx} must be an object.")
            field = _clean_text(rule.get("field"), f"conditions.rules[{idx}].field", 120, required=True)
            operator = _validate_choice(
                rule.get("operator"),
                f"conditions.rules[{idx}].operator",
                VALID_OPERATOR_IDS,
                "equals",
            )
            value = _clean_text(rule.get("value"), f"conditions.rules[{idx}].value", 500)
            if operator not in {"is_empty", "is_not_empty"} and value == "":
                raise CrmValidationError(
                    f"Condition #{idx} requires a comparison value for operator '{operator}'."
                )
            cleaned_rules.append(
                {"field": field, "operator": operator, "value": value}
            )

        return {"logic": logic, "rules": cleaned_rules}

    @staticmethod
    def _validate_actions(
        raw: Any, *, field_name: str = "actions", require_non_empty: bool = False
    ) -> list[dict[str, Any]]:
        if raw is None:
            raw = []
        if not isinstance(raw, list):
            raise CrmValidationError(f"{field_name} must be a list.")
        if require_non_empty and len(raw) == 0:
            raise CrmValidationError(
                "An active workflow must include at least one automation action."
            )

        cleaned: list[dict[str, Any]] = []
        for idx, action in enumerate(raw, start=1):
            if not isinstance(action, dict):
                raise CrmValidationError(f"{field_name}[{idx}] must be an object.")
            action_type = _require_choice(
                action.get("type"),
                f"{field_name}[{idx}].type",
                VALID_ACTION_IDS,
            )
            item: dict[str, Any] = {"type": action_type}

            if action_type == "create_task":
                item["title"] = _clean_text(
                    action.get("title"), f"{field_name}[{idx}].title", 200, required=True
                )
                item["description"] = _clean_text(
                    action.get("description"), f"{field_name}[{idx}].description", 2000
                )
                item["priority"] = _validate_choice(
                    action.get("priority"),
                    f"{field_name}[{idx}].priority",
                    ("Low", "Medium", "High", "Urgent"),
                    "Medium",
                )
                due_days = action.get("due_in_days", 2)
                try:
                    due_int = int(due_days)
                except (TypeError, ValueError) as exc:
                    raise CrmValidationError(
                        f"{field_name}[{idx}].due_in_days must be an integer."
                    ) from exc
                if due_int < 0 or due_int > 365:
                    raise CrmValidationError(
                        f"{field_name}[{idx}].due_in_days must be between 0 and 365."
                    )
                item["due_in_days"] = due_int
                if action.get("assigned_to"):
                    item["assigned_to"] = _validate_uuid(
                        action.get("assigned_to"), f"{field_name}[{idx}].assigned_to"
                    )
            elif action_type == "assign_task":
                item["assigned_to"] = _validate_uuid(
                    action.get("assigned_to"), f"{field_name}[{idx}].assigned_to"
                )
                if action.get("task_id"):
                    item["task_id"] = _validate_uuid(
                        action.get("task_id"), f"{field_name}[{idx}].task_id"
                    )
            elif action_type == "create_follow_up":
                item["title"] = _clean_text(
                    action.get("title"), f"{field_name}[{idx}].title", 250, required=True
                )
                item["notes"] = _clean_text(
                    action.get("notes"), f"{field_name}[{idx}].notes", 2000
                )
                due_days = action.get("due_in_days", 2)
                try:
                    due_int = int(due_days)
                except (TypeError, ValueError) as exc:
                    raise CrmValidationError(
                        f"{field_name}[{idx}].due_in_days must be an integer."
                    ) from exc
                if due_int < 0 or due_int > 365:
                    raise CrmValidationError(
                        f"{field_name}[{idx}].due_in_days must be between 0 and 365."
                    )
                item["due_in_days"] = due_int
            elif action_type == "update_record":
                record_type = _require_choice(
                    action.get("record_type"),
                    f"{field_name}[{idx}].record_type",
                    ("customer", "lead", "project", "task"),
                )
                fields = action.get("fields")
                if not isinstance(fields, dict) or not fields:
                    raise CrmValidationError(
                        f"{field_name}[{idx}].fields must be a non-empty object."
                    )
                item["record_type"] = record_type
                item["fields"] = fields
                if action.get("record_id"):
                    item["record_id"] = _validate_uuid(
                        action.get("record_id"), f"{field_name}[{idx}].record_id"
                    )
            elif action_type == "send_notification":
                item["title"] = _clean_text(
                    action.get("title"), f"{field_name}[{idx}].title", 200, required=True
                )
                item["description"] = _clean_text(
                    action.get("description"), f"{field_name}[{idx}].description", 1000
                )
                item["severity"] = _validate_choice(
                    action.get("severity"),
                    f"{field_name}[{idx}].severity",
                    ("Critical", "High", "Medium", "Low"),
                    "Medium",
                )

            cleaned.append(item)
        return cleaned

    # ------------------------------------------------------------------
    # Read & Dashboard endpoints
    # ------------------------------------------------------------------
    def get_templates(self) -> dict[str, Any]:
        return {
            "templates": list(WORKFLOW_TEMPLATES),
            "triggers": list(TRIGGER_EVENTS),
            "operators": list(CONDITION_OPERATORS),
            "actions": list(ACTION_TYPES),
        }

    def get_overview(self) -> dict[str, Any]:
        repo = self._require_configured()
        workflows, wf_ready = repo.list_workflows(self.workspace_id)
        executions, exec_ready = repo.list_executions(self.workspace_id)
        persistence_ready = wf_ready and exec_ready

        active_count = sum(1 for w in workflows if w.get("status") == "Active")
        inactive_count = sum(1 for w in workflows if w.get("status") == "Inactive")
        draft_count = sum(1 for w in workflows if w.get("status") == "Draft")

        success_count = sum(1 for e in executions if e.get("status") == "Success")
        failed_count = sum(1 for e in executions if e.get("status") == "Failed")
        pending_confirmation = sum(
            1 for e in executions if e.get("status") == "Pending Confirmation"
        )

        return {
            "summary": {
                "total_workflows": len(workflows),
                "active_workflows": active_count,
                "inactive_workflows": inactive_count,
                "draft_workflows": draft_count,
                "total_executions": len(executions),
                "successful_executions": success_count,
                "failed_executions": failed_count,
                "pending_confirmations": pending_confirmation,
            },
            "recent_executions": executions[:10],
            "persistence_ready": persistence_ready,
            "role": self.role,
            "can_edit": self.role in WRITE_ALLOWED_ROLES,
        }

    def list_workflows(
        self, *, status: str = "", trigger_event: str = "", search: str = ""
    ) -> dict[str, Any]:
        repo = self._require_configured()
        norm_status = (
            _require_choice(status, "status", WORKFLOW_STATUSES)
            if status.strip()
            else ""
        )
        norm_trigger = (
            _require_choice(trigger_event, "trigger_event", VALID_TRIGGER_IDS)
            if trigger_event.strip()
            else ""
        )
        term = search.strip().lower()

        workflows, ready = repo.list_workflows(self.workspace_id)
        filtered = []
        for wf in workflows:
            if norm_status and wf.get("status") != norm_status:
                continue
            if norm_trigger and wf.get("trigger_event") != norm_trigger:
                continue
            if term:
                haystack = f"{wf.get('name', '')} {wf.get('description', '')}".lower()
                if term not in haystack:
                    continue
            filtered.append(wf)

        return {
            "data": filtered,
            "meta": {"total": len(filtered), "persistence_ready": ready},
        }

    def get_workflow(self, workflow_id: str) -> dict[str, Any]:
        repo = self._require_configured()
        wid = _validate_uuid(workflow_id, "workflow_id")
        wf = repo.get_workflow(self.workspace_id, wid)
        if not wf:
            raise CrmNotFoundError("Workflow not found.")
        executions, _ = repo.list_executions(self.workspace_id, workflow_id=wid)
        return {"data": {"workflow": wf, "executions": executions[:25]}}

    # ------------------------------------------------------------------
    # Workflow CRUD & Lifecycle Controls
    # ------------------------------------------------------------------
    def create_workflow(self, data: dict[str, Any]) -> dict[str, Any]:
        self._require_write_permission()
        repo = self._require_configured()
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        name = _clean_text(data.get("name"), "name", 200, required=True)
        description = _clean_text(data.get("description"), "description", 2000)
        status = _validate_choice(
            data.get("status"), "status", WORKFLOW_STATUSES, "Draft"
        )
        trigger_event = _require_choice(
            data.get("trigger_event"), "trigger_event", VALID_TRIGGER_IDS
        )
        trigger_config = (
            data.get("trigger_config")
            if isinstance(data.get("trigger_config"), dict)
            else {}
        )
        conditions = self._validate_conditions(data.get("conditions"))
        actions = self._validate_actions(
            data.get("actions"),
            field_name="actions",
            require_non_empty=(status == "Active"),
        )
        else_actions = self._validate_actions(
            data.get("else_actions"),
            field_name="else_actions",
            require_non_empty=False,
        )
        has_consequential = any(
            a.get("type") == "update_record" for a in (actions + else_actions)
        )
        requires_confirmation = bool(
            data.get("requires_confirmation", has_consequential)
        )
        template_key = (
            _clean_text(data.get("template_key"), "template_key", 100) or None
        )

        created = repo.create_workflow(
            self.workspace_id,
            {
                "name": name,
                "description": description,
                "status": status,
                "trigger_event": trigger_event,
                "trigger_config": trigger_config,
                "conditions": conditions,
                "actions": actions,
                "else_actions": else_actions,
                "template_key": template_key,
                "requires_confirmation": requires_confirmation,
            },
        )
        return {"data": created}

    def update_workflow(self, workflow_id: str, data: dict[str, Any]) -> dict[str, Any]:
        self._require_write_permission()
        repo = self._require_configured()
        wid = _validate_uuid(workflow_id, "workflow_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        current = repo.get_workflow(self.workspace_id, wid)
        if not current:
            raise CrmNotFoundError("Workflow not found.")

        payload: dict[str, Any] = {}
        next_status = str(current.get("status") or "Draft")
        if "status" in data:
            next_status = _validate_choice(
                data.get("status"), "status", WORKFLOW_STATUSES, "Draft"
            )
            payload["status"] = next_status
        if "name" in data:
            payload["name"] = _clean_text(data.get("name"), "name", 200, required=True)
        if "description" in data:
            payload["description"] = _clean_text(
                data.get("description"), "description", 2000
            )
        if "trigger_event" in data:
            payload["trigger_event"] = _require_choice(
                data.get("trigger_event"),
                "trigger_event",
                VALID_TRIGGER_IDS,
            )
        if "trigger_config" in data:
            if not isinstance(data.get("trigger_config"), dict):
                raise CrmValidationError("trigger_config must be a JSON object.")
            payload["trigger_config"] = data.get("trigger_config")
        if "conditions" in data:
            payload["conditions"] = self._validate_conditions(data.get("conditions"))

        next_actions = current.get("actions") or []
        if "actions" in data:
            next_actions = self._validate_actions(
                data.get("actions"),
                field_name="actions",
                require_non_empty=(next_status == "Active"),
            )
            payload["actions"] = next_actions
        elif next_status == "Active" and len(next_actions) == 0:
            raise CrmValidationError(
                "Add at least one action before activating this workflow."
            )

        if "else_actions" in data:
            payload["else_actions"] = self._validate_actions(
                data.get("else_actions"),
                field_name="else_actions",
                require_non_empty=False,
            )
        if "requires_confirmation" in data:
            payload["requires_confirmation"] = bool(data.get("requires_confirmation"))

        updated = repo.update_workflow(self.workspace_id, wid, payload)
        if not updated:
            raise CrmNotFoundError("Workflow not found.")
        return {"data": updated}

    def update_workflow_status(self, workflow_id: str, new_status: str) -> dict[str, Any]:
        return self.update_workflow(workflow_id, {"status": new_status})

    def duplicate_workflow(self, workflow_id: str) -> dict[str, Any]:
        self._require_write_permission()
        repo = self._require_configured()
        wid = _validate_uuid(workflow_id, "workflow_id")
        current = repo.get_workflow(self.workspace_id, wid)
        if not current:
            raise CrmNotFoundError("Workflow not found.")

        copy_payload = {
            "name": f"{current.get('name', 'Workflow')} (Copy)"[:200],
            "description": current.get("description", ""),
            "status": "Draft",
            "trigger_event": current.get("trigger_event", "manual.triggered"),
            "trigger_config": current.get("trigger_config") or {},
            "conditions": current.get("conditions") or {"logic": "AND", "rules": []},
            "actions": current.get("actions") or [],
            "else_actions": current.get("else_actions") or [],
            "template_key": current.get("template_key"),
            "requires_confirmation": bool(current.get("requires_confirmation")),
        }
        created = repo.create_workflow(self.workspace_id, copy_payload)
        return {"data": created}

    def delete_workflow(self, workflow_id: str) -> dict[str, Any]:
        self._require_write_permission()
        repo = self._require_configured()
        wid = _validate_uuid(workflow_id, "workflow_id")
        if not repo.delete_workflow(self.workspace_id, wid):
            raise CrmNotFoundError("Workflow not found.")
        return {"deleted": True}

    # ------------------------------------------------------------------
    # Execution History, Trigger Evaluation, Action Runner, Retries
    # ------------------------------------------------------------------
    def list_executions(
        self,
        *,
        workflow_id: str = "",
        status: str = "",
        trigger_event: str = "",
        page: int = 1,
        per_page: int = 50,
    ) -> dict[str, Any]:
        if page < 1:
            raise CrmValidationError("page must be at least 1.")
        if per_page < 1 or per_page > 100:
            raise CrmValidationError("per_page must be between 1 and 100.")

        repo = self._require_configured()
        wid = _validate_uuid(workflow_id, "workflow_id") if workflow_id.strip() else None
        norm_status = ""
        if status.strip():
            norm_status = _require_choice(
                status,
                "status",
                ("Success", "Failed", "Skipped", "Pending Confirmation"),
            )
        norm_trigger = (
            _require_choice(trigger_event, "trigger_event", VALID_TRIGGER_IDS)
            if trigger_event.strip()
            else ""
        )

        rows, ready = repo.list_executions(self.workspace_id, workflow_id=wid)
        filtered = []
        for row in rows:
            if norm_status and row.get("status") != norm_status:
                continue
            if norm_trigger and row.get("trigger_event") != norm_trigger:
                continue
            filtered.append(row)

        total = len(filtered)
        start = (page - 1) * per_page
        return {
            "data": filtered[start : start + per_page],
            "meta": {"page": page, "per_page": per_page, "total": total, "persistence_ready": ready},
        }

    def run_workflow_manually(
        self,
        workflow_id: str,
        *,
        payload: dict[str, Any] | None = None,
        confirmed: bool = False,
    ) -> dict[str, Any]:
        self._require_write_permission()
        repo = self._require_configured()
        wid = _validate_uuid(workflow_id, "workflow_id")
        wf = repo.get_workflow(self.workspace_id, wid)
        if not wf:
            raise CrmNotFoundError("Workflow not found.")

        if payload is not None and not isinstance(payload, dict):
            raise CrmValidationError("payload must be a JSON object.")

        event_key = f"manual:{uuid.uuid4()}"
        execution = self._execute_single_workflow(
            wf,
            trigger_event=str(wf.get("trigger_event") or "manual.triggered"),
            trigger_payload=payload or {},
            event_key=event_key,
            is_manual=True,
            confirmed=confirmed,
        )
        return {"data": execution}

    def dispatch_event(
        self,
        trigger_event: str,
        payload: dict[str, Any],
        *,
        event_key: str,
    ) -> list[dict[str, Any]]:
        """Trigger all matching Active workflows safely with deduplication & loop protection."""
        if not self.supabase_configured or self.repository is None:
            return []
        if is_in_automation_context():
            return []

        repo = self.repository
        workflows, ready = repo.list_workflows(self.workspace_id)
        if not ready:
            return []

        executions: list[dict[str, Any]] = []
        for wf in workflows:
            if wf.get("status") != "Active":
                continue
            if wf.get("trigger_event") != trigger_event:
                continue
            trig_cfg = wf.get("trigger_config") or {}
            to_status = str(trig_cfg.get("to_status") or "").strip()
            if to_status:
                current_status = (
                    _extract_path_value(payload, "lead.status")
                    or _extract_path_value(payload, "project.status")
                    or _extract_path_value(payload, "invoice.status")
                    or _extract_path_value(payload, "task.status")
                )
                if str(current_status or "").lower() != to_status.lower():
                    continue

            # Duplicate execution prevention
            if repo.find_execution_by_event_key(self.workspace_id, str(wf["id"]), event_key):
                continue

            exec_row = self._execute_single_workflow(
                wf,
                trigger_event=trigger_event,
                trigger_payload=payload,
                event_key=event_key,
                is_manual=False,
                confirmed=False,
            )
            executions.append(exec_row)

        return executions

    def check_due_follow_ups(self, today: date | None = None) -> dict[str, Any]:
        """Scan pending follow-ups due today or overdue and trigger 'follow_up.due' workflows."""
        self._require_write_permission()
        repo = self._require_configured()
        ref_date = today or date.today()
        pending = repo.list_pending_follow_ups(self.workspace_id)

        triggered: list[dict[str, Any]] = []
        due_count = 0
        for fu in pending:
            raw_due = str(fu.get("due_date") or "").strip()
            if len(raw_due) < 10:
                continue
            try:
                due_d = date.fromisoformat(raw_due[:10])
            except ValueError:
                continue
            if due_d > ref_date:
                continue
            due_count += 1
            event_key = f"follow_up.due:{fu['id']}:{raw_due[:10]}"
            results = self.dispatch_event(
                "follow_up.due",
                {
                    "follow_up": fu,
                    "customer_id": fu.get("customer_id"),
                    "lead_id": fu.get("lead_id"),
                },
                event_key=event_key,
            )
            triggered.extend(results)

        return {
            "due_follow_ups_checked": due_count,
            "executions_created": len(triggered),
            "executions": triggered,
        }

    def retry_execution(
        self, execution_id: str, *, confirmed: bool = True
    ) -> dict[str, Any]:
        self._require_write_permission()
        repo = self._require_configured()
        eid = _validate_uuid(execution_id, "execution_id")
        existing = repo.get_execution(self.workspace_id, eid)
        if not existing:
            raise CrmNotFoundError("Execution record not found.")

        if existing.get("status") != "Failed":
            raise CrmValidationError(
                "Only failed executions can be retried."
            )

        wf = repo.get_workflow(self.workspace_id, str(existing["workflow_id"]))
        if not wf:
            raise CrmNotFoundError("Parent workflow no longer exists.")

        retry_count = int(existing.get("retry_count") or 0) + 1
        new_event_key = f"retry:{eid}:{retry_count}:{uuid.uuid4().hex[:8]}"
        retried = self._execute_single_workflow(
            wf,
            trigger_event=str(existing.get("trigger_event") or wf.get("trigger_event")),
            trigger_payload=existing.get("trigger_payload") or {},
            event_key=new_event_key,
            is_manual=True,
            confirmed=confirmed,
            retry_count=retry_count,
            parent_execution_id=eid,
        )
        return {"data": retried}

    def confirm_execution(self, execution_id: str) -> dict[str, Any]:
        self._require_write_permission()
        repo = self._require_configured()
        eid = _validate_uuid(execution_id, "execution_id")
        existing = repo.get_execution(self.workspace_id, eid)
        if not existing:
            raise CrmNotFoundError("Execution record not found.")

        if existing.get("status") != "Pending Confirmation":
            raise CrmValidationError("This execution is not awaiting confirmation.")

        wf = repo.get_workflow(self.workspace_id, str(existing["workflow_id"]))
        if not wf:
            raise CrmNotFoundError("Parent workflow no longer exists.")

        payload = existing.get("trigger_payload") or {}
        branch = str(existing.get("branch_taken") or "THEN")
        actions = (
            (wf.get("actions") or [])
            if branch == "THEN"
            else (wf.get("else_actions") or [])
        )
        now_iso = _utc_now_iso()

        try:
            with enter_automation_context(f"confirm:{eid}"):
                results = self._run_action_list(
                    actions,
                    wf=wf,
                    payload=payload,
                    event_key=str(existing.get("event_key") or eid),
                )
            updated = repo.update_execution(
                self.workspace_id,
                eid,
                {
                    "status": "Success",
                    "action_results": results,
                    "error_message": None,
                    "completed_at": now_iso,
                },
            )
            self._increment_workflow_counters(wf, success=True, now_iso=now_iso)
            return {"data": updated}
        except Exception as exc:
            updated = repo.update_execution(
                self.workspace_id,
                eid,
                {
                    "status": "Failed",
                    "error_message": str(exc),
                    "completed_at": now_iso,
                },
            )
            self._increment_workflow_counters(wf, success=False, now_iso=now_iso)
            return {"data": updated}

    def _increment_workflow_counters(
        self, wf: dict[str, Any], *, success: bool, now_iso: str
    ) -> None:
        if self.repository is None:
            return
        self.repository.update_workflow(
            self.workspace_id,
            str(wf["id"]),
            {
                "execution_count": int(wf.get("execution_count") or 0) + 1,
                "success_count": int(wf.get("success_count") or 0) + (1 if success else 0),
                "failure_count": int(wf.get("failure_count") or 0) + (0 if success else 1),
                "last_executed_at": now_iso,
            },
        )

    def _execute_single_workflow(
        self,
        wf: dict[str, Any],
        *,
        trigger_event: str,
        trigger_payload: dict[str, Any],
        event_key: str,
        is_manual: bool,
        confirmed: bool,
        retry_count: int = 0,
        parent_execution_id: str | None = None,
    ) -> dict[str, Any]:
        repo = self._require_configured()
        now_iso = _utc_now_iso()
        matched = evaluate_conditions(wf.get("conditions"), trigger_payload)

        if matched:
            branch_taken = "THEN"
            selected_actions = wf.get("actions") or []
        elif wf.get("else_actions"):
            branch_taken = "ELSE"
            selected_actions = wf.get("else_actions") or []
        else:
            branch_taken = "NONE"
            selected_actions = []

        if branch_taken == "NONE" or not selected_actions:
            return repo.create_execution(
                self.workspace_id,
                {
                    "workflow_id": str(wf["id"]),
                    "workflow_name": str(wf.get("name") or "Workflow"),
                    "trigger_event": trigger_event,
                    "trigger_payload": trigger_payload,
                    "event_key": event_key,
                    "status": "Skipped",
                    "branch_taken": "NONE",
                    "condition_matched": matched,
                    "action_results": [],
                    "error_message": None,
                    "is_manual": is_manual,
                    "retry_count": retry_count,
                    "parent_execution_id": parent_execution_id,
                    "started_at": now_iso,
                    "completed_at": now_iso,
                },
            )

        if bool(wf.get("requires_confirmation")) and not confirmed:
            return repo.create_execution(
                self.workspace_id,
                {
                    "workflow_id": str(wf["id"]),
                    "workflow_name": str(wf.get("name") or "Workflow"),
                    "trigger_event": trigger_event,
                    "trigger_payload": trigger_payload,
                    "event_key": event_key,
                    "status": "Pending Confirmation",
                    "branch_taken": branch_taken,
                    "condition_matched": matched,
                    "action_results": [
                        {"type": a.get("type"), "status": "awaiting_confirmation"}
                        for a in selected_actions
                    ],
                    "error_message": None,
                    "is_manual": is_manual,
                    "retry_count": retry_count,
                    "parent_execution_id": parent_execution_id,
                    "started_at": now_iso,
                    "completed_at": None,
                },
            )

        record_marker = str(
            trigger_payload.get("record_id")
            or _extract_path_value(trigger_payload, "customer.id")
            or _extract_path_value(trigger_payload, "lead.id")
            or _extract_path_value(trigger_payload, "project.id")
            or _extract_path_value(trigger_payload, "task.id")
            or _extract_path_value(trigger_payload, "invoice.id")
            or event_key
        )
        visit_key = f"{wf['id']}:{record_marker}"
        action_results: list[dict[str, Any]] = []

        try:
            with enter_automation_context(visit_key):
                action_results = self._run_action_list(
                    selected_actions,
                    wf=wf,
                    payload=trigger_payload,
                    event_key=event_key,
                )
            exec_row = repo.create_execution(
                self.workspace_id,
                {
                    "workflow_id": str(wf["id"]),
                    "workflow_name": str(wf.get("name") or "Workflow"),
                    "trigger_event": trigger_event,
                    "trigger_payload": trigger_payload,
                    "event_key": event_key,
                    "status": "Success",
                    "branch_taken": branch_taken,
                    "condition_matched": matched,
                    "action_results": action_results,
                    "error_message": None,
                    "is_manual": is_manual,
                    "retry_count": retry_count,
                    "parent_execution_id": parent_execution_id,
                    "started_at": now_iso,
                    "completed_at": _utc_now_iso(),
                },
            )
            self._increment_workflow_counters(wf, success=True, now_iso=now_iso)
            return exec_row
        except (
            CrmValidationError,
            CrmNotFoundError,
            CrmConflictError,
            SchemaNotInitializedError,
            DatabaseUnavailableError,
            RuntimeError,
            ValueError,
        ) as exc:
            exec_row = repo.create_execution(
                self.workspace_id,
                {
                    "workflow_id": str(wf["id"]),
                    "workflow_name": str(wf.get("name") or "Workflow"),
                    "trigger_event": trigger_event,
                    "trigger_payload": trigger_payload,
                    "event_key": event_key,
                    "status": "Failed",
                    "branch_taken": branch_taken,
                    "condition_matched": matched,
                    "action_results": action_results,
                    "error_message": str(exc),
                    "is_manual": is_manual,
                    "retry_count": retry_count,
                    "parent_execution_id": parent_execution_id,
                    "started_at": now_iso,
                    "completed_at": _utc_now_iso(),
                },
            )
            self._increment_workflow_counters(wf, success=False, now_iso=now_iso)
            return exec_row

    def _run_action_list(
        self,
        actions: list[dict[str, Any]],
        *,
        wf: dict[str, Any],
        payload: dict[str, Any],
        event_key: str,
    ) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        last_created_task_id: str | None = None
        today = date.today()

        for idx, action in enumerate(actions, start=1):
            action_type = str(action.get("type") or "")

            if action_type == "create_task":
                if self.tasks_service is None:
                    raise DatabaseUnavailableError("Tasks service is unavailable.")
                title = _render_template_text(action.get("title"), payload, 200) or "Automated task"
                description = _render_template_text(action.get("description"), payload, 2000)
                due_days = int(action.get("due_in_days", 2))
                due_date = (today + timedelta(days=due_days)).isoformat()
                customer_id = (
                    action.get("customer_id")
                    or payload.get("customer_id")
                    or _extract_path_value(payload, "customer.id")
                    or _extract_path_value(payload, "lead.customer_id")
                    or _extract_path_value(payload, "project.customer_id")
                    or _extract_path_value(payload, "invoice.customer_id")
                )
                project_id = (
                    action.get("project_id")
                    or payload.get("project_id")
                    or _extract_path_value(payload, "project.id")
                    or _extract_path_value(payload, "invoice.project_id")
                )
                task_payload: dict[str, Any] = {
                    "title": title,
                    "description": description,
                    "priority": action.get("priority", "Medium"),
                    "status": "Todo",
                    "due_date": due_date,
                }
                if customer_id:
                    task_payload["customer_id"] = customer_id
                if project_id:
                    task_payload["project_id"] = project_id
                if action.get("assigned_to"):
                    task_payload["assigned_to"] = action.get("assigned_to")
                created_task = self.tasks_service.create_task(task_payload)
                last_created_task_id = str(created_task.get("id") or "")
                results.append(
                    {
                        "step": idx,
                        "type": "create_task",
                        "status": "completed",
                        "record_id": last_created_task_id,
                        "summary": f"Created task '{created_task.get('title', title)}'",
                    }
                )

            elif action_type == "assign_task":
                if self.tasks_service is None:
                    raise DatabaseUnavailableError("Tasks service is unavailable.")
                target_task_id = (
                    action.get("task_id")
                    or payload.get("task_id")
                    or _extract_path_value(payload, "task.id")
                    or last_created_task_id
                )
                if not target_task_id:
                    raise CrmValidationError(
                        "assign_task requires a task_id from the action, trigger payload, or a prior create_task step."
                    )
                assignee = _validate_uuid(action.get("assigned_to"), "assigned_to")
                updated_task = self.tasks_service.update_task(
                    str(target_task_id), {"assigned_to": assignee}
                )
                results.append(
                    {
                        "step": idx,
                        "type": "assign_task",
                        "status": "completed",
                        "record_id": str(updated_task.get("id") or target_task_id),
                        "summary": f"Assigned task to {assignee}",
                    }
                )

            elif action_type == "create_follow_up":
                if self.crm_service is None:
                    raise DatabaseUnavailableError("CRM service is unavailable.")
                customer_id = (
                    action.get("customer_id")
                    or payload.get("customer_id")
                    or _extract_path_value(payload, "customer.id")
                    or _extract_path_value(payload, "lead.customer_id")
                    or _extract_path_value(payload, "project.customer_id")
                    or _extract_path_value(payload, "invoice.customer_id")
                )
                lead_id = (
                    action.get("lead_id")
                    or payload.get("lead_id")
                    or _extract_path_value(payload, "lead.id")
                )
                if not customer_id and not lead_id:
                    raise CrmValidationError(
                        "create_follow_up requires a customer_id or lead_id in the trigger payload."
                    )
                due_days = int(action.get("due_in_days", 2))
                due_date = (today + timedelta(days=due_days)).isoformat()
                title = _render_template_text(action.get("title"), payload, 250) or "Follow-up reminder"
                notes = _render_template_text(action.get("notes"), payload, 2000)
                fu_payload: dict[str, Any] = {
                    "title": title,
                    "due_date": due_date,
                    "notes": notes,
                    "status": "Pending",
                }
                if customer_id:
                    fu_payload["customer_id"] = customer_id
                if lead_id:
                    fu_payload["lead_id"] = lead_id
                created_fu = self.crm_service.create_follow_up(fu_payload)
                results.append(
                    {
                        "step": idx,
                        "type": "create_follow_up",
                        "status": "completed",
                        "record_id": str(created_fu.get("id") or ""),
                        "summary": f"Scheduled follow-up '{created_fu.get('title', title)}' for {due_date}",
                    }
                )

            elif action_type == "update_record":
                record_type = str(action.get("record_type") or "").strip().lower()
                fields = action.get("fields") or {}
                if not isinstance(fields, dict) or not fields:
                    raise CrmValidationError("update_record requires non-empty fields.")
                target_id = (
                    action.get("record_id")
                    or payload.get(f"{record_type}_id")
                    or _extract_path_value(payload, f"{record_type}.id")
                )
                if not target_id:
                    raise CrmValidationError(
                        f"update_record requires a {record_type} ID in the action or trigger payload."
                    )
                if record_type == "customer" and self.crm_service is not None:
                    self.crm_service.update_customer(str(target_id), fields)
                elif record_type == "lead" and self.crm_service is not None:
                    self.crm_service.update_lead(str(target_id), fields)
                elif record_type == "project" and self.projects_service is not None:
                    self.projects_service.update_project(str(target_id), fields)
                elif record_type == "task" and self.tasks_service is not None:
                    self.tasks_service.update_task(str(target_id), fields)
                else:
                    raise CrmValidationError(
                        f"Unsupported update_record target '{record_type}'."
                    )
                results.append(
                    {
                        "step": idx,
                        "type": "update_record",
                        "status": "completed",
                        "record_id": str(target_id),
                        "summary": f"Updated {record_type} record ({', '.join(fields.keys())})",
                    }
                )

            elif action_type == "send_notification":
                title = _render_template_text(action.get("title"), payload, 200) or wf.get("name", "Automation Notification")
                desc = _render_template_text(action.get("description"), payload, 1000)
                severity = str(action.get("severity") or "Medium")
                persisted = False
                alert_id: str | None = None
                if self.pulse_repository is not None:
                    now_iso = _utc_now_iso()
                    fp = f"automation:{wf['id']}:{event_key}:{idx}"
                    try:
                        created_alert = self.pulse_repository.insert_alert(
                            self.workspace_id,
                            {
                                "fingerprint": fp,
                                "severity": severity,
                                "status": "Active",
                                "category": "crm",
                                "rule_code": "AUTOMATION_NOTIFICATION",
                                "title": title,
                                "description": desc,
                                "why_it_matters": f"Generated automatically by workflow '{wf.get('name', 'Workflow')}'.",
                                "recommended_action": "Review the affected workflow execution or open Workflow Automation.",
                                "module": "Workflow Automation",
                                "module_section": "pulse",
                                "record_type": "workflow",
                                "record_id": _validate_uuid(str(wf["id"]), "workflow_id"),
                                "record_label": str(wf.get("name") or "Workflow"),
                                "metric_value": severity,
                                "due_date": None,
                                "first_detected_at": now_iso,
                                "last_detected_at": now_iso,
                                "acknowledged_at": None,
                                "resolved_at": None,
                                "resolved_by": None,
                                "last_condition_active": True,
                            },
                        )
                        persisted = True
                        alert_id = str(created_alert.get("id") or "")
                    except SchemaNotInitializedError:
                        persisted = False

                results.append(
                    {
                        "step": idx,
                        "type": "send_notification",
                        "status": "completed",
                        "record_id": alert_id,
                        "persisted_to_pulse": persisted,
                        "summary": f"Notification dispatched: '{title}'",
                    }
                )

        return results
