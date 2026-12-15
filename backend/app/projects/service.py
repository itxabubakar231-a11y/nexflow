from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from app.customers.repository import CrmRepository, SupabaseCrmRepository
from app.customers.service import (
    CrmConflictError,
    CrmNotFoundError,
    CrmValidationError,
    _clean_text,
    _serialize_lead,
    _validate_choice,
    _validate_optional_date,
    _validate_uuid,
)
from app.projects.repository import ProjectsRepository, SupabaseProjectsRepository
from app.tasks.service import _serialize_task, compute_project_task_progress
from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    is_supabase_configured,
    resolve_supabase_key,
    resolve_workspace_id,
)

PROJECT_STATUSES = ("Planning", "In Progress", "On Hold", "Completed")
PROJECT_PRIORITIES = ("Low", "Medium", "High", "Urgent")


def _parse_optional_date(value: Any) -> date | None:
    if not value or not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None


def _validate_optional_budget(value: Any) -> str | None:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, bool):
        raise CrmValidationError("budget must be a non-negative number.")
    try:
        amount = Decimal(str(value).strip())
    except (InvalidOperation, ValueError) as exc:
        raise CrmValidationError("budget must be a valid numeric amount.") from exc
    if not amount.is_finite() or amount < Decimal("0"):
        raise CrmValidationError("budget must be zero or greater.")
    if amount > Decimal("9999999999.99"):
        raise CrmValidationError("budget exceeds maximum allowed amount.")
    return f"{amount.quantize(Decimal('0.01')):.2f}"


def _validate_progress_percentage(value: Any, default: int = 0) -> int:
    if value is None or (isinstance(value, str) and not value.strip()):
        return default
    if isinstance(value, bool):
        raise CrmValidationError("progress_percentage must be an integer between 0 and 100.")
    try:
        pct = int(value)
    except (ValueError, TypeError) as exc:
        raise CrmValidationError(
            "progress_percentage must be an integer between 0 and 100."
        ) from exc
    if pct < 0 or pct > 100:
        raise CrmValidationError("progress_percentage must be between 0 and 100.")
    return pct


def _validate_date_order(start_date: str | None, deadline: str | None) -> None:
    if start_date and deadline:
        if date.fromisoformat(deadline) < date.fromisoformat(start_date):
            raise CrmValidationError("Deadline cannot be earlier than the start date.")


def _serialize_project(
    row: dict[str, Any],
    customer_map: dict[str, dict[str, Any]] | None = None,
    today: date | None = None,
) -> dict[str, Any]:
    ref_date = today or date.today()
    normalized = dict(row)

    raw_budget = normalized.get("budget")
    if raw_budget is None or raw_budget == "":
        normalized["budget"] = None
    else:
        try:
            normalized["budget"] = float(
                Decimal(str(raw_budget)).quantize(Decimal("0.01"))
            )
        except (InvalidOperation, ValueError, TypeError):
            normalized["budget"] = None

    try:
        normalized["progress_percentage"] = int(
            normalized.get("progress_percentage") or 0
        )
    except (ValueError, TypeError):
        normalized["progress_percentage"] = 0

    deadline_date = _parse_optional_date(normalized.get("deadline"))
    normalized["is_delayed"] = bool(
        normalized.get("status") != "Completed"
        and deadline_date is not None
        and deadline_date < ref_date
    )

    if customer_map is not None:
        customer = customer_map.get(str(normalized.get("customer_id") or ""))
        normalized["customer_name"] = customer.get("full_name", "") if customer else ""
        normalized["company_name"] = (
            customer.get("company_name", "") if customer else ""
        )

    return normalized


class ProjectsService:
    """Business logic and validation layer for NexFlow Module 04 (Projects)."""

    def __init__(
        self,
        repository: ProjectsRepository | None,
        crm_repository: CrmRepository | None,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
        supabase_configured: bool = False,
    ):
        self.repository = repository
        self.crm_repository = crm_repository
        self.workspace_id = workspace_id
        self.supabase_configured = supabase_configured

    @classmethod
    def from_app_config(
        cls, config: dict[str, Any], requested_workspace_id: str | None = None
    ) -> "ProjectsService":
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
            SupabaseProjectsRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        crm_repository = (
            SupabaseCrmRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        return cls(
            repository=repository,
            crm_repository=crm_repository,
            workspace_id=workspace_id,
            supabase_configured=configured,
        )

    def _require_repositories(self) -> tuple[ProjectsRepository, CrmRepository]:
        if (
            not self.supabase_configured
            or self.repository is None
            or self.crm_repository is None
        ):
            raise DatabaseUnavailableError(
                "Supabase PostgreSQL is not configured. Configure SUPABASE_URL and "
                "SUPABASE_SECRET_KEY in backend/.env."
            )
        return self.repository, self.crm_repository

    @staticmethod
    def compute_overview(
        projects: list[dict[str, Any]], today: date | None = None
    ) -> dict[str, Any]:
        """Compute exact project status counts and overall completion percentage."""
        ref_date = today or date.today()
        total = len(projects)
        planning = 0
        in_progress = 0
        on_hold = 0
        completed = 0
        delayed = 0
        progress_sum = 0

        for project in projects:
            status = str(project.get("status", "Planning"))
            lower_status = status.strip().lower()
            if lower_status == "planning":
                planning += 1
            elif lower_status in {"in progress", "in_progress", "active"}:
                in_progress += 1
            elif lower_status in {"on hold", "on_hold"}:
                on_hold += 1
            elif lower_status in {"completed", "done"}:
                completed += 1

            deadline_date = _parse_optional_date(
                project.get("deadline") or project.get("due_date")
            )
            if (
                lower_status not in {"completed", "done", "archived", "cancelled"}
                and deadline_date is not None
                and deadline_date < ref_date
            ):
                delayed += 1

            try:
                pct = int(project.get("progress_percentage") or 0)
            except (ValueError, TypeError):
                pct = 0
            progress_sum += max(0, min(100, pct))

        overall_completion: float | None = (
            round(progress_sum / total, 1) if total > 0 else None
        )

        return {
            "total_projects": total,
            "active_projects": in_progress,
            "planning_projects": planning,
            "on_hold_projects": on_hold,
            "completed_projects": completed,
            "delayed_projects": delayed,
            "overall_completion_percentage": overall_completion,
        }

    @staticmethod
    def _group_tasks_by_project(
        tasks: list[dict[str, Any]],
    ) -> dict[str, list[dict[str, Any]]]:
        grouped: dict[str, list[dict[str, Any]]] = {}
        for task in tasks:
            pid = str(task.get("project_id") or "")
            if pid:
                grouped.setdefault(pid, []).append(task)
        return grouped

    @staticmethod
    def _apply_task_progress(
        serialized_project: dict[str, Any],
        project_tasks: list[dict[str, Any]],
    ) -> dict[str, Any]:
        summary = compute_project_task_progress(project_tasks)
        if summary["progress_percentage"] is not None:
            serialized_project["progress_percentage"] = summary["progress_percentage"]
        serialized_project["task_summary"] = {
            "tasks_module_ready": summary["tasks_module_ready"],
            "total_tasks": summary["total_tasks"],
            "completed_tasks": summary["completed_tasks"],
            "progress_source": summary["progress_source"],
        }
        return serialized_project

    def get_overview(self, today: date | None = None) -> dict[str, Any]:
        repo, _ = self._require_repositories()
        list_all_tasks = getattr(repo, "list_all_tasks", None)
        with ThreadPoolExecutor(max_workers=2) as executor:
            projects_future = executor.submit(repo.list_projects, self.workspace_id)
            tasks_future = (
                executor.submit(list_all_tasks, self.workspace_id)
                if callable(list_all_tasks)
                else None
            )
            projects = projects_future.result()
            all_tasks = tasks_future.result() if tasks_future is not None else []
        tasks_by_project = self._group_tasks_by_project(all_tasks)

        adjusted_projects: list[dict[str, Any]] = []
        for project in projects:
            proj_copy = dict(project)
            pid = str(proj_copy.get("id") or "")
            summary = compute_project_task_progress(tasks_by_project.get(pid, []))
            if summary["progress_percentage"] is not None:
                proj_copy["progress_percentage"] = summary["progress_percentage"]
            adjusted_projects.append(proj_copy)

        return self.compute_overview(adjusted_projects, today=today)

    def list_projects(
        self,
        search: str = "",
        status: str = "",
        customer_id: str = "",
        deadline_filter: str = "",
        sort_by: str = "created_at",
        sort_dir: str = "desc",
        page: int = 1,
        per_page: int = 50,
        today: date | None = None,
    ) -> dict[str, Any]:
        repo, crm_repo = self._require_repositories()

        if status and status not in PROJECT_STATUSES:
            raise CrmValidationError(f"Invalid project status filter '{status}'.")
        cid = _validate_uuid(customer_id, "customer_id") if customer_id else ""
        if sort_by not in {"created_at", "deadline", "progress_percentage", "name"}:
            raise CrmValidationError(f"Invalid sort_by field '{sort_by}'.")
        if sort_dir not in {"asc", "desc"}:
            raise CrmValidationError("sort_dir must be 'asc' or 'desc'.")

        page = max(1, page)
        per_page = max(1, min(100, per_page))

        list_all_tasks = getattr(repo, "list_all_tasks", None)
        with ThreadPoolExecutor(max_workers=3) as executor:
            customers_future = executor.submit(crm_repo.list_customers, self.workspace_id)
            projects_future = executor.submit(
                repo.list_projects,
                self.workspace_id,
                status=status.strip(),
                customer_id=cid,
            )
            tasks_future = (
                executor.submit(list_all_tasks, self.workspace_id)
                if callable(list_all_tasks)
                else None
            )
            customers = customers_future.result()
            all_rows = projects_future.result()
            all_tasks = tasks_future.result() if tasks_future is not None else []

        customer_map = {str(c.get("id")): c for c in customers}
        tasks_by_project = self._group_tasks_by_project(all_tasks)

        ref_date = today or date.today()
        needle = search.strip().lower()
        filtered: list[dict[str, Any]] = []

        for row in all_rows:
            serialized = _serialize_project(
                row, customer_map=customer_map, today=ref_date
            )
            self._apply_task_progress(
                serialized, tasks_by_project.get(str(serialized.get("id") or ""), [])
            )

            if needle:
                haystack = " ".join(
                    [
                        str(serialized.get("name", "")),
                        str(serialized.get("description", "")),
                        str(serialized.get("customer_name", "")),
                        str(serialized.get("company_name", "")),
                        str(serialized.get("notes", "")),
                    ]
                ).lower()
                if needle not in haystack:
                    continue

            if deadline_filter:
                deadline_date = _parse_optional_date(serialized.get("deadline"))
                if deadline_filter == "delayed":
                    if not serialized["is_delayed"]:
                        continue
                elif deadline_filter == "this_month":
                    if (
                        deadline_date is None
                        or deadline_date.year != ref_date.year
                        or deadline_date.month != ref_date.month
                    ):
                        continue
                elif deadline_filter == "next_30_days":
                    if (
                        deadline_date is None
                        or deadline_date < ref_date
                        or deadline_date > ref_date + timedelta(days=30)
                    ):
                        continue
                elif deadline_filter == "no_date":
                    if deadline_date is not None:
                        continue
                else:
                    raise CrmValidationError(
                        f"Invalid deadline_filter '{deadline_filter}'."
                    )

            filtered.append(serialized)

        sorted_rows = self._sort_projects(filtered, sort_by=sort_by, sort_dir=sort_dir)
        total = len(sorted_rows)
        start_idx = (page - 1) * per_page
        paginated = sorted_rows[start_idx : start_idx + per_page]

        return {
            "data": paginated,
            "meta": {
                "page": page,
                "per_page": per_page,
                "total": total,
            },
        }

    @staticmethod
    def _sort_projects(
        projects: list[dict[str, Any]], sort_by: str, sort_dir: str
    ) -> list[dict[str, Any]]:
        reverse = sort_dir == "desc"

        if sort_by == "deadline":
            with_date = [
                row for row in projects if _parse_optional_date(row.get("deadline")) is not None
            ]
            without_date = [
                row for row in projects if _parse_optional_date(row.get("deadline")) is None
            ]
            with_date.sort(key=lambda row: str(row.get("deadline")), reverse=reverse)
            return with_date + without_date

        if sort_by == "progress_percentage":
            return sorted(
                projects,
                key=lambda row: int(row.get("progress_percentage") or 0),
                reverse=reverse,
            )

        if sort_by == "name":
            return sorted(
                projects,
                key=lambda row: str(row.get("name", "")).lower(),
                reverse=reverse,
            )

        return sorted(
            projects,
            key=lambda row: str(row.get("created_at") or ""),
            reverse=reverse,
        )

    def get_project_detail(
        self, project_id: str, today: date | None = None
    ) -> dict[str, Any]:
        repo, crm_repo = self._require_repositories()
        pid = _validate_uuid(project_id, "project_id")
        project = repo.get_project(self.workspace_id, pid)
        if not project:
            raise CrmNotFoundError("Project not found.")

        customer = crm_repo.get_customer(
            self.workspace_id, str(project.get("customer_id"))
        )
        opportunity = None
        if project.get("opportunity_id"):
            lead = crm_repo.get_lead(
                self.workspace_id, str(project.get("opportunity_id"))
            )
            if lead:
                opportunity = _serialize_lead(lead)

        raw_tasks = repo.list_tasks_for_project(self.workspace_id, pid)
        tasks = [_serialize_task(task, today=today) for task in raw_tasks]
        task_progress = compute_project_task_progress(tasks)

        serialized_project = _serialize_project(
            project,
            customer_map={str(customer["id"]): customer} if customer else None,
            today=today,
        )

        # Calculate task-based progress only when real tasks exist; never fabricate percentages.
        if task_progress["progress_percentage"] is not None:
            serialized_project["progress_percentage"] = task_progress["progress_percentage"]

        activities = []
        if customer:
            activities = crm_repo.list_interactions(
                self.workspace_id, customer_id=str(customer["id"])
            )

        return {
            "project": serialized_project,
            "customer": customer,
            "opportunity": opportunity,
            "tasks": tasks,
            "task_summary": {
                "tasks_module_ready": task_progress["tasks_module_ready"],
                "total_tasks": task_progress["total_tasks"],
                "completed_tasks": task_progress["completed_tasks"],
                "progress_source": task_progress["progress_source"],
            },
            "activities": activities[:10],
        }

    def create_project(
        self,
        data: dict[str, Any],
        allow_duplicate: bool = False,
        today: date | None = None,
    ) -> dict[str, Any]:
        repo, crm_repo = self._require_repositories()
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        name = _clean_text(data.get("name"), "name", 200, required=True)
        raw_cid = data.get("customer_id")
        if raw_cid is None or str(raw_cid).strip() == "":
            raise CrmValidationError("customer_id is required.")
        customer_id = _validate_uuid(raw_cid, "customer_id")

        customer = crm_repo.get_customer(self.workspace_id, customer_id)
        if not customer:
            raise CrmValidationError(
                "Associated customer does not exist in this workspace."
            )

        opportunity_id: str | None = None
        raw_oid = data.get("opportunity_id")
        if raw_oid is not None and str(raw_oid).strip() != "":
            opportunity_id = _validate_uuid(raw_oid, "opportunity_id")
            lead = crm_repo.get_lead(self.workspace_id, opportunity_id)
            if not lead:
                raise CrmValidationError(
                    "Associated sales opportunity does not exist in this workspace."
                )
            if lead.get("status") != "Won":
                raise CrmValidationError(
                    "Only sales opportunities with status 'Won' can be linked to a project."
                )
            if not allow_duplicate:
                existing = repo.find_project_by_opportunity(
                    self.workspace_id, opportunity_id
                )
                if existing:
                    raise CrmConflictError(
                        f"A project ('{existing.get('name')}') already exists for this Won opportunity."
                    )

        start_date = _validate_optional_date(data.get("start_date"), "start_date")
        deadline = _validate_optional_date(data.get("deadline"), "deadline")
        _validate_date_order(start_date, deadline)

        payload = {
            "customer_id": customer_id,
            "opportunity_id": opportunity_id,
            "name": name,
            "description": _clean_text(data.get("description"), "description", 4000),
            "start_date": start_date,
            "deadline": deadline,
            "budget": _validate_optional_budget(data.get("budget")),
            "status": _validate_choice(
                data.get("status"), "status", PROJECT_STATUSES, "Planning"
            ),
            "priority": _validate_choice(
                data.get("priority"), "priority", PROJECT_PRIORITIES, "Medium"
            ),
            "progress_percentage": _validate_progress_percentage(
                data.get("progress_percentage"), default=0
            ),
            "notes": _clean_text(data.get("notes"), "notes", 4000),
        }

        created = repo.create_project(self.workspace_id, payload)
        return _serialize_project(
            created,
            customer_map={str(customer["id"]): customer},
            today=today,
        )

    def update_project(
        self,
        project_id: str,
        data: dict[str, Any],
        today: date | None = None,
    ) -> dict[str, Any]:
        repo, crm_repo = self._require_repositories()
        pid = _validate_uuid(project_id, "project_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        current = repo.get_project(self.workspace_id, pid)
        if not current:
            raise CrmNotFoundError("Project not found.")

        payload: dict[str, Any] = {}
        if "name" in data:
            payload["name"] = _clean_text(data.get("name"), "name", 200, required=True)
        if "description" in data:
            payload["description"] = _clean_text(
                data.get("description"), "description", 4000
            )
        if "customer_id" in data:
            raw_cid = data.get("customer_id")
            if raw_cid is None or str(raw_cid).strip() == "":
                raise CrmValidationError("customer_id is required.")
            cid = _validate_uuid(raw_cid, "customer_id")
            if not crm_repo.get_customer(self.workspace_id, cid):
                raise CrmValidationError(
                    "Associated customer does not exist in this workspace."
                )
            payload["customer_id"] = cid
        if "opportunity_id" in data:
            raw_oid = data.get("opportunity_id")
            if raw_oid is None or str(raw_oid).strip() == "":
                payload["opportunity_id"] = None
            else:
                oid = _validate_uuid(raw_oid, "opportunity_id")
                lead = crm_repo.get_lead(self.workspace_id, oid)
                if not lead:
                    raise CrmValidationError(
                        "Associated sales opportunity does not exist in this workspace."
                    )
                if lead.get("status") != "Won":
                    raise CrmValidationError(
                        "Only sales opportunities with status 'Won' can be linked to a project."
                    )
                existing = repo.find_project_by_opportunity(self.workspace_id, oid)
                if existing and str(existing.get("id")) != pid:
                    raise CrmConflictError(
                        f"Another project ('{existing.get('name')}') is already linked to this Won opportunity."
                    )
                payload["opportunity_id"] = oid

        next_start = current.get("start_date")
        next_deadline = current.get("deadline")
        if "start_date" in data:
            next_start = _validate_optional_date(data.get("start_date"), "start_date")
            payload["start_date"] = next_start
        if "deadline" in data:
            next_deadline = _validate_optional_date(data.get("deadline"), "deadline")
            payload["deadline"] = next_deadline
        _validate_date_order(next_start, next_deadline)

        if "budget" in data:
            payload["budget"] = _validate_optional_budget(data.get("budget"))
        if "status" in data:
            payload["status"] = _validate_choice(
                data.get("status"), "status", PROJECT_STATUSES, "Planning"
            )
        if "priority" in data:
            payload["priority"] = _validate_choice(
                data.get("priority"), "priority", PROJECT_PRIORITIES, "Medium"
            )
        if "progress_percentage" in data:
            payload["progress_percentage"] = _validate_progress_percentage(
                data.get("progress_percentage"), default=0
            )
        if "notes" in data:
            payload["notes"] = _clean_text(data.get("notes"), "notes", 4000)

        if not payload:
            raise CrmValidationError("No valid fields provided for update.")

        updated = repo.update_project(self.workspace_id, pid, payload)
        if not updated:
            raise CrmNotFoundError("Project not found.")

        customer = crm_repo.get_customer(
            self.workspace_id, str(updated.get("customer_id"))
        )
        return _serialize_project(
            updated,
            customer_map={str(customer["id"]): customer} if customer else None,
            today=today,
        )

    def delete_project(self, project_id: str) -> None:
        repo, _ = self._require_repositories()
        pid = _validate_uuid(project_id, "project_id")
        deleted = repo.delete_project(self.workspace_id, pid)
        if not deleted:
            raise CrmNotFoundError("Project not found.")
