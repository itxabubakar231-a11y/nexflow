from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.automation.dispatcher import dispatch_domain_event

from app.customers.service import (
    CrmConflictError,
    CrmNotFoundError,
    CrmValidationError,
)
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError
from app.tasks.service import TasksService

tasks_bp = Blueprint("tasks", __name__, url_prefix="/api/tasks")


def _service() -> TasksService:
    return TasksService.from_app_config(
        current_app.config,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
    )


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _handle_task_errors(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except CrmValidationError as exc:
            return _error_response("validation_error", str(exc), 400)
        except CrmNotFoundError as exc:
            return _error_response("not_found", str(exc), 404)
        except CrmConflictError as exc:
            return _error_response("conflict", str(exc), 409)
        except SchemaNotInitializedError as exc:
            return _error_response("schema_not_initialized", str(exc), 503)
        except DatabaseUnavailableError as exc:
            return _error_response("database_unavailable", str(exc), 503)

    return wrapper


def _json_body() -> dict:
    payload = request.get_json(silent=True)
    if payload is None:
        raise CrmValidationError("Request body must be valid JSON.")
    return payload


@tasks_bp.get("/overview")
@_handle_task_errors
def get_tasks_overview():
    return jsonify(_service().get_overview()), 200


@tasks_bp.get("")
@_handle_task_errors
def list_tasks():
    try:
        page = int(request.args.get("page", "1"))
        per_page = int(request.args.get("per_page", "50"))
    except ValueError as exc:
        raise CrmValidationError("page and per_page must be integers.") from exc

    due_filter = (
        request.args.get("due_filter")
        or request.args.get("due_date_filter")
        or ""
    )
    result = _service().list_tasks(
        search=request.args.get("search", ""),
        status=request.args.get("status", ""),
        priority=request.args.get("priority", ""),
        project_id=request.args.get("project_id", ""),
        customer_id=request.args.get("customer_id", ""),
        due_filter=due_filter,
        sort_by=request.args.get("sort_by", "created_at"),
        sort_dir=request.args.get("sort_dir", "desc"),
        page=page,
        per_page=per_page,
    )
    return jsonify(result), 200


@tasks_bp.post("")
@_handle_task_errors
def create_task():
    created = _service().create_task(_json_body())
    dispatch_domain_event(
        "task.created",
        {
            "task": created,
            "task_id": created.get("id"),
            "project_id": created.get("project_id"),
            "customer_id": created.get("customer_id"),
        },
        event_key=f"task.created:{created.get('id')}",
    )
    return jsonify({"data": created}), 201


@tasks_bp.get("/<task_id>")
@_handle_task_errors
def get_task_detail(task_id: str):
    return jsonify({"data": _service().get_task_detail(task_id)}), 200


@tasks_bp.patch("/<task_id>")
@_handle_task_errors
def update_task(task_id: str):
    body = _json_body()
    updated = _service().update_task(task_id, body)
    if "status" in body and updated.get("status") == "Completed":
        dispatch_domain_event(
            "task.completed",
            {
                "task": updated,
                "task_id": updated.get("id"),
                "project_id": updated.get("project_id"),
                "customer_id": updated.get("customer_id"),
            },
            event_key=f"task.completed:{task_id}:{updated.get('updated_at', '')}",
        )
    return jsonify({"data": updated}), 200


@tasks_bp.patch("/<task_id>/status")
@_handle_task_errors
def update_task_status(task_id: str):
    body = _json_body()
    result = _service().update_task_status(task_id, body.get("status"))
    task_obj = result["task"]
    if (
        task_obj.get("status") == "Completed"
        and result.get("previous_status") != "Completed"
    ):
        dispatch_domain_event(
            "task.completed",
            {
                "task": task_obj,
                "task_id": task_obj.get("id"),
                "project_id": task_obj.get("project_id"),
                "customer_id": task_obj.get("customer_id"),
                "previous_status": result.get("previous_status"),
            },
            event_key=f"task.completed:{task_id}:{task_obj.get('updated_at', '')}",
        )
    return (
        jsonify(
            {
                "data": task_obj,
                "previous_status": result["previous_status"],
                "project_progress_synced": result["project_progress_synced"],
            }
        ),
        200,
    )


@tasks_bp.delete("/<task_id>")
@_handle_task_errors
def delete_task(task_id: str):
    _service().delete_task(task_id)
    return jsonify({"deleted": True}), 200
