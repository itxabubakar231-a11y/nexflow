from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from typing import Any

from app.customers.repository import CrmRepository, SupabaseCrmRepository
from app.customers.service import (
    CrmNotFoundError,
    CrmValidationError,
    _clean_text,
    _validate_choice,
    _validate_optional_date,
    _validate_uuid,
)
from app.projects.repository import ProjectsRepository, SupabaseProjectsRepository
from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    is_supabase_configured,
    resolve_supabase_key,
    resolve_workspace_id,
)
from app.tasks.repository import SupabaseTasksRepository, TasksRepository

TASK_STATUSES = ("Todo", "In Progress", "In Review", "Completed")
TASK_PRIORITIES = ("Low", "Medium", "High", "Urgent")
COMPLETED_TASK_STATUSES = {"completed", "done"}
NON_PENDING_TASK_STATUSES = {"completed", "done", "cancelled", "archived"}

PRIORITY_RANK = {"Urgent": 4, "High": 3, "Medium": 2, "Low": 1}
STATUS_RANK = {"Todo": 1, "In Progress": 2, "In Review": 3, "Completed": 4}


def _parse_optional_date(value: Any) -> date | None:
    if not value or not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None


def _validate_date_order(start_date: str | None, due_date: str | None) -> None:
    if start_date and due_date:
        if date.fromisoformat(due_date) < date.fromisoformat(start_date):
            raise CrmValidationError("Due date cannot be earlier than the start date.")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def compute_project_task_progress(tasks: list[dict[str, Any]]) -> dict[str, Any]:
    """Calculate project task summary and progress percentage from linked tasks."""
    total_tasks = len(tasks)
    completed_tasks = sum(
        1
        for task in tasks
        if str(task.get("status", "")).strip().lower() in COMPLETED_TASK_STATUSES
    )
    progress_percentage = (
        round((completed_tasks / total_tasks) * 100) if total_tasks > 0 else None
    )
    return {
        "tasks_module_ready": total_tasks > 0,
        "total_tasks": total_tasks,
        "completed_tasks": completed_tasks,
        "progress_percentage": progress_percentage,
        "progress_source": "tasks" if total_tasks > 0 else "manual",
    }


def _serialize_task(
    row: dict[str, Any],
    project_map: dict[str, dict[str, Any]] | None = None,
    customer_map: dict[str, dict[str, Any]] | None = None,
    today: date | None = None,
) -> dict[str, Any]:
    ref_date = today or date.today()
    normalized = dict(row)

    due = _parse_optional_date(normalized.get("due_date"))
    status_lower = str(normalized.get("status", "Todo")).strip().lower()
    normalized["is_overdue"] = bool(
        status_lower not in NON_PENDING_TASK_STATUSES
        and due is not None
        and due < ref_date
    )

    project_id = str(normalized.get("project_id") or "")
    customer_id = str(normalized.get("customer_id") or "")

    if project_map is not None:
        project = project_map.get(project_id)
        normalized["project_name"] = project.get("name", "") if project else ""
        if not customer_id and project and project.get("customer_id"):
            customer_id = str(project.get("customer_id"))

    if customer_map is not None:
        customer = customer_map.get(customer_id)
        normalized["customer_name"] = customer.get("full_name", "") if customer else ""
        normalized["company_name"] = (
            customer.get("company_name", "") if customer else ""
        )

    return normalized


class TasksService:
    """Business logic, validation, and cross-module sync for Module 05 (Tasks)."""

    def __init__(
        self,
        repository: TasksRepository | None,
        projects_repository: ProjectsRepository | None = None,
        crm_repository: CrmRepository | None = None,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
        supabase_configured: bool = False,
    ):
        self.repository = repository
        self.projects_repository = projects_repository
        self.crm_repository = crm_repository
        self.workspace_id = workspace_id
        self.supabase_configured = supabase_configured

    @classmethod
    def from_app_config(
        cls, config: dict[str, Any], requested_workspace_id: str | None = None
    ) -> "TasksService":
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
            SupabaseTasksRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        projects_repository = (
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
            projects_repository=projects_repository,
            crm_repository=crm_repository,
            workspace_id=workspace_id,
            supabase_configured=configured,
        )

    def _require_repository(self) -> TasksRepository:
        if not self.supabase_configured or self.repository is None:
            raise DatabaseUnavailableError(
                "Supabase PostgreSQL is not configured. Configure SUPABASE_URL and "
                "SUPABASE_SECRET_KEY in backend/.env."
            )
        return self.repository

    @staticmethod
    def compute_overview(
        tasks: list[dict[str, Any]], today: date | None = None
    ) -> dict[str, Any]:
        """Compute accurate task status counts, overdue count, and completion rate."""
        ref_date = today or date.today()
        total = len(tasks)
        todo = 0
        in_progress = 0
        in_review = 0
        completed = 0
        pending = 0
        overdue = 0

        for task in tasks:
            lower_status = str(task.get("status", "Todo")).strip().lower()
            if lower_status == "todo":
                todo += 1
            elif lower_status in {"in progress", "in_progress"}:
                in_progress += 1
            elif lower_status in {"in review", "in_review"}:
                in_review += 1
            elif lower_status in COMPLETED_TASK_STATUSES:
                completed += 1

            is_pending = lower_status not in NON_PENDING_TASK_STATUSES
            if is_pending:
                pending += 1
                due = _parse_optional_date(task.get("due_date"))
                if due is not None and due < ref_date:
                    overdue += 1

        completion_rate = (
            round((completed / total) * 100, 1) if total > 0 else None
        )

        return {
            "total_tasks": total,
            "todo_tasks": todo,
            "in_progress_tasks": in_progress,
            "in_review_tasks": in_review,
            "completed_tasks": completed,
            "pending_tasks": pending,
            "overdue_tasks": overdue,
            "completion_rate": completion_rate,
        }

    def get_overview(self, today: date | None = None) -> dict[str, Any]:
        repo = self._require_repository()
        tasks = repo.list_tasks(self.workspace_id)
        return self.compute_overview(tasks, today=today)

    def _load_lookup_maps(
        self,
    ) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
        project_map: dict[str, dict[str, Any]] = {}
        customer_map: dict[str, dict[str, Any]] = {}

        if self.projects_repository is None and self.crm_repository is None:
            return project_map, customer_map

        with ThreadPoolExecutor(max_workers=2) as executor:
            proj_future = (
                executor.submit(self.projects_repository.list_projects, self.workspace_id)
                if self.projects_repository is not None
                else None
            )
            cust_future = (
                executor.submit(self.crm_repository.list_customers, self.workspace_id)
                if self.crm_repository is not None
                else None
            )
            if proj_future is not None:
                for proj in proj_future.result():
                    project_map[str(proj.get("id"))] = proj
            if cust_future is not None:
                for cust in cust_future.result():
                    customer_map[str(cust.get("id"))] = cust

        return project_map, customer_map

    def _sync_project_progress(self, project_id: str | None) -> bool:
        """Recalculate and persist project progress from its non-deleted tasks."""
        if not project_id or self.projects_repository is None or self.repository is None:
            return False

        project = self.projects_repository.get_project(self.workspace_id, project_id)
        if not project:
            return False

        tasks = self.repository.list_tasks_by_project(self.workspace_id, project_id)
        summary = compute_project_task_progress(tasks)
        next_progress = (
            summary["progress_percentage"]
            if summary["progress_percentage"] is not None
            else 0
        )
        self.projects_repository.update_project(
            self.workspace_id,
            project_id,
            {"progress_percentage": next_progress},
        )
        return True

    def list_tasks(
        self,
        search: str = "",
        status: str = "",
        priority: str = "",
        project_id: str = "",
        customer_id: str = "",
        due_filter: str = "",
        sort_by: str = "created_at",
        sort_dir: str = "desc",
        page: int = 1,
        per_page: int = 50,
        today: date | None = None,
    ) -> dict[str, Any]:
        repo = self._require_repository()

        if status and status not in TASK_STATUSES:
            raise CrmValidationError(f"Invalid task status filter '{status}'.")
        if priority and priority not in TASK_PRIORITIES:
            raise CrmValidationError(f"Invalid task priority filter '{priority}'.")
        pid = _validate_uuid(project_id, "project_id") if project_id else ""
        cid = _validate_uuid(customer_id, "customer_id") if customer_id else ""

        if sort_by not in {"created_at", "due_date", "priority", "status", "title"}:
            raise CrmValidationError(f"Invalid sort_by field '{sort_by}'.")
        if sort_dir not in {"asc", "desc"}:
            raise CrmValidationError("sort_dir must be 'asc' or 'desc'.")

        page = max(1, page)
        per_page = max(1, min(200, per_page))

        with ThreadPoolExecutor(max_workers=2) as executor:
            lookups_future = executor.submit(self._load_lookup_maps)
            rows_future = executor.submit(
                repo.list_tasks,
                self.workspace_id,
                status=status.strip(),
                priority=priority.strip(),
                project_id=pid,
                customer_id=cid,
            )
            project_map, customer_map = lookups_future.result()
            rows = rows_future.result()

        ref_date = today or date.today()
        needle = search.strip().lower()
        filtered: list[dict[str, Any]] = []

        for row in rows:
            serialized = _serialize_task(
                row,
                project_map=project_map,
                customer_map=customer_map,
                today=ref_date,
            )

            if needle:
                haystack = " ".join(
                    [
                        str(serialized.get("title", "")),
                        str(serialized.get("description", "")),
                        str(serialized.get("project_name", "")),
                        str(serialized.get("customer_name", "")),
                        str(serialized.get("company_name", "")),
                    ]
                ).lower()
                if needle not in haystack:
                    continue

            if due_filter:
                due_date = _parse_optional_date(serialized.get("due_date"))
                if due_filter == "overdue":
                    if not serialized["is_overdue"]:
                        continue
                elif due_filter == "today":
                    if due_date != ref_date:
                        continue
                elif due_filter == "this_week":
                    if (
                        due_date is None
                        or due_date < ref_date
                        or due_date > ref_date + timedelta(days=7)
                    ):
                        continue
                elif due_filter == "this_month":
                    if (
                        due_date is None
                        or due_date.year != ref_date.year
                        or due_date.month != ref_date.month
                    ):
                        continue
                elif due_filter == "no_date":
                    if due_date is not None:
                        continue
                else:
                    raise CrmValidationError(f"Invalid due_filter '{due_filter}'.")

            filtered.append(serialized)

        sorted_rows = self._sort_tasks(filtered, sort_by=sort_by, sort_dir=sort_dir)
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
    def _sort_tasks(
        tasks: list[dict[str, Any]], sort_by: str, sort_dir: str
    ) -> list[dict[str, Any]]:
        reverse = sort_dir == "desc"

        if sort_by == "due_date":
            with_date = [
                row
                for row in tasks
                if _parse_optional_date(row.get("due_date")) is not None
            ]
            without_date = [
                row
                for row in tasks
                if _parse_optional_date(row.get("due_date")) is None
            ]
            with_date.sort(key=lambda row: str(row.get("due_date")), reverse=reverse)
            return with_date + without_date

        if sort_by == "priority":
            return sorted(
                tasks,
                key=lambda row: PRIORITY_RANK.get(str(row.get("priority", "Medium")), 2),
                reverse=reverse,
            )

        if sort_by == "status":
            return sorted(
                tasks,
                key=lambda row: STATUS_RANK.get(str(row.get("status", "Todo")), 1),
                reverse=reverse,
            )

        if sort_by == "title":
            return sorted(
                tasks,
                key=lambda row: str(row.get("title", "")).lower(),
                reverse=reverse,
            )

        return sorted(
            tasks,
            key=lambda row: str(row.get("created_at") or ""),
            reverse=reverse,
        )

    def get_task_detail(
        self, task_id: str, today: date | None = None
    ) -> dict[str, Any]:
        repo = self._require_repository()
        tid = _validate_uuid(task_id, "task_id")
        task = repo.get_task(self.workspace_id, tid)
        if not task:
            raise CrmNotFoundError("Task not found.")

        project = None
        customer = None
        project_map: dict[str, dict[str, Any]] = {}
        customer_map: dict[str, dict[str, Any]] = {}

        if task.get("project_id") and self.projects_repository is not None:
            project = self.projects_repository.get_project(
                self.workspace_id, str(task["project_id"])
            )
            if project:
                project_map[str(project["id"])] = project

        effective_cid = task.get("customer_id") or (
            project.get("customer_id") if project else None
        )
        if effective_cid and self.crm_repository is not None:
            customer = self.crm_repository.get_customer(
                self.workspace_id, str(effective_cid)
            )
            if customer:
                customer_map[str(customer["id"])] = customer

        serialized = _serialize_task(
            task,
            project_map=project_map,
            customer_map=customer_map,
            today=today,
        )
        return {
            "task": serialized,
            "project": project,
            "customer": customer,
        }

    def _validate_associations(
        self, project_id_raw: Any, customer_id_raw: Any
    ) -> tuple[str | None, str | None, dict[str, Any] | None, dict[str, Any] | None]:
        project_id: str | None = None
        customer_id: str | None = None
        project_record: dict[str, Any] | None = None
        customer_record: dict[str, Any] | None = None

        if project_id_raw is not None and str(project_id_raw).strip() != "":
            project_id = _validate_uuid(project_id_raw, "project_id")
            if self.projects_repository is not None:
                project_record = self.projects_repository.get_project(
                    self.workspace_id, project_id
                )
                if not project_record:
                    raise CrmValidationError(
                        "Associated project does not exist in this workspace."
                    )

        if customer_id_raw is not None and str(customer_id_raw).strip() != "":
            customer_id = _validate_uuid(customer_id_raw, "customer_id")
            if self.crm_repository is not None:
                customer_record = self.crm_repository.get_customer(
                    self.workspace_id, customer_id
                )
                if not customer_record:
                    raise CrmValidationError(
                        "Associated customer does not exist in this workspace."
                    )
        elif project_record and project_record.get("customer_id"):
            customer_id = str(project_record["customer_id"])
            if self.crm_repository is not None:
                customer_record = self.crm_repository.get_customer(
                    self.workspace_id, customer_id
                )

        return project_id, customer_id, project_record, customer_record

    def create_task(
        self, data: dict[str, Any], today: date | None = None
    ) -> dict[str, Any]:
        repo = self._require_repository()
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        title = _clean_text(data.get("title"), "title", 200, required=True)
        description = _clean_text(data.get("description"), "description", 4000)

        project_id, customer_id, project_record, customer_record = (
            self._validate_associations(
                data.get("project_id"), data.get("customer_id")
            )
        )

        assigned_to: str | None = None
        if data.get("assigned_to") is not None and str(data.get("assigned_to")).strip() != "":
            assigned_to = _validate_uuid(data.get("assigned_to"), "assigned_to")

        start_date = _validate_optional_date(data.get("start_date"), "start_date")
        due_date = _validate_optional_date(data.get("due_date"), "due_date")
        _validate_date_order(start_date, due_date)

        status = _validate_choice(data.get("status"), "status", TASK_STATUSES, "Todo")
        priority = _validate_choice(
            data.get("priority"), "priority", TASK_PRIORITIES, "Medium"
        )

        payload: dict[str, Any] = {
            "project_id": project_id,
            "customer_id": customer_id,
            "title": title,
            "description": description,
            "assigned_to": assigned_to,
            "status": status,
            "priority": priority,
            "start_date": start_date,
            "due_date": due_date,
            "completed_at": _utc_now_iso() if status == "Completed" else None,
        }

        created = repo.create_task(self.workspace_id, payload)
        if project_id:
            self._sync_project_progress(project_id)

        project_map = (
            {str(project_record["id"]): project_record} if project_record else {}
        )
        customer_map = (
            {str(customer_record["id"]): customer_record} if customer_record else {}
        )
        return _serialize_task(
            created,
            project_map=project_map,
            customer_map=customer_map,
            today=today,
        )

    def update_task(
        self, task_id: str, data: dict[str, Any], today: date | None = None
    ) -> dict[str, Any]:
        repo = self._require_repository()
        tid = _validate_uuid(task_id, "task_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        current = repo.get_task(self.workspace_id, tid)
        if not current:
            raise CrmNotFoundError("Task not found.")

        old_project_id = (
            str(current.get("project_id")) if current.get("project_id") else None
        )
        payload: dict[str, Any] = {}

        if "title" in data:
            payload["title"] = _clean_text(data.get("title"), "title", 200, required=True)
        if "description" in data:
            payload["description"] = _clean_text(
                data.get("description"), "description", 4000
            )

        if "project_id" in data:
            raw_pid = data.get("project_id")
            if raw_pid is None or str(raw_pid).strip() == "":
                payload["project_id"] = None
            else:
                pid, _, project_rec, _ = self._validate_associations(raw_pid, None)
                payload["project_id"] = pid
                if "customer_id" not in data and not current.get("customer_id") and project_rec:
                    payload["customer_id"] = project_rec.get("customer_id")

        if "customer_id" in data:
            raw_cid = data.get("customer_id")
            if raw_cid is None or str(raw_cid).strip() == "":
                payload["customer_id"] = None
            else:
                _, cid, _, _ = self._validate_associations(None, raw_cid)
                payload["customer_id"] = cid

        if "assigned_to" in data:
            raw_assignee = data.get("assigned_to")
            if raw_assignee is None or str(raw_assignee).strip() == "":
                payload["assigned_to"] = None
            else:
                payload["assigned_to"] = _validate_uuid(raw_assignee, "assigned_to")

        next_start = current.get("start_date")
        next_due = current.get("due_date")
        if "start_date" in data:
            next_start = _validate_optional_date(data.get("start_date"), "start_date")
            payload["start_date"] = next_start
        if "due_date" in data:
            next_due = _validate_optional_date(data.get("due_date"), "due_date")
            payload["due_date"] = next_due
        _validate_date_order(next_start, next_due)

        if "priority" in data:
            payload["priority"] = _validate_choice(
                data.get("priority"), "priority", TASK_PRIORITIES, "Medium"
            )

        if "status" in data:
            next_status = _validate_choice(
                data.get("status"), "status", TASK_STATUSES, "Todo"
            )
            payload["status"] = next_status
            if next_status == "Completed":
                payload["completed_at"] = current.get("completed_at") or _utc_now_iso()
            else:
                payload["completed_at"] = None

        if not payload:
            raise CrmValidationError("No valid fields provided for update.")

        updated = repo.update_task(self.workspace_id, tid, payload)
        if not updated:
            raise CrmNotFoundError("Task not found.")

        new_project_id = (
            str(updated.get("project_id")) if updated.get("project_id") else None
        )
        if old_project_id and old_project_id != new_project_id:
            self._sync_project_progress(old_project_id)
        if new_project_id:
            self._sync_project_progress(new_project_id)

        project_map, customer_map = self._load_lookup_maps()
        return _serialize_task(
            updated,
            project_map=project_map,
            customer_map=customer_map,
            today=today,
        )

    def update_task_status(
        self, task_id: str, status_value: Any, today: date | None = None
    ) -> dict[str, Any]:
        repo = self._require_repository()
        tid = _validate_uuid(task_id, "task_id")

        if status_value is None or not str(status_value).strip():
            raise CrmValidationError("status is required.")
        next_status = _validate_choice(status_value, "status", TASK_STATUSES, "Todo")

        current = repo.get_task(self.workspace_id, tid)
        if not current:
            raise CrmNotFoundError("Task not found.")

        previous_status = str(current.get("status", "Todo"))
        payload = {
            "status": next_status,
            "completed_at": (
                (current.get("completed_at") or _utc_now_iso())
                if next_status == "Completed"
                else None
            ),
        }

        updated = repo.update_task(self.workspace_id, tid, payload)
        if not updated:
            raise CrmNotFoundError("Task not found.")

        project_id = (
            str(updated.get("project_id")) if updated.get("project_id") else None
        )
        synced = self._sync_project_progress(project_id)

        project_map, customer_map = self._load_lookup_maps()
        serialized = _serialize_task(
            updated,
            project_map=project_map,
            customer_map=customer_map,
            today=today,
        )
        return {
            "task": serialized,
            "previous_status": previous_status,
            "project_progress_synced": synced,
        }

    def delete_task(self, task_id: str) -> None:
        repo = self._require_repository()
        tid = _validate_uuid(task_id, "task_id")

        current = repo.get_task(self.workspace_id, tid)
        if not current:
            raise CrmNotFoundError("Task not found.")

        project_id = (
            str(current.get("project_id")) if current.get("project_id") else None
        )
        deleted = repo.delete_task(self.workspace_id, tid)
        if not deleted:
            raise CrmNotFoundError("Task not found.")

        if project_id:
            self._sync_project_progress(project_id)
