from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.automation.dispatcher import dispatch_domain_event

from app.customers.service import (
    CrmConflictError,
    CrmNotFoundError,
    CrmValidationError,
)
from app.projects.service import ProjectsService
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError

projects_bp = Blueprint("projects", __name__, url_prefix="/api/projects")


def _service() -> ProjectsService:
    return ProjectsService.from_app_config(
        current_app.config,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
    )


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _handle_project_errors(fn):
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


@projects_bp.get("/overview")
@_handle_project_errors
def get_projects_overview():
    return jsonify(_service().get_overview()), 200


@projects_bp.get("")
@_handle_project_errors
def list_projects():
    try:
        page = int(request.args.get("page", "1"))
        per_page = int(request.args.get("per_page", "50"))
    except ValueError as exc:
        raise CrmValidationError("page and per_page must be integers.") from exc

    result = _service().list_projects(
        search=request.args.get("search", ""),
        status=request.args.get("status", ""),
        customer_id=request.args.get("customer_id", ""),
        deadline_filter=request.args.get("deadline_filter", ""),
        sort_by=request.args.get("sort_by", "created_at"),
        sort_dir=request.args.get("sort_dir", "desc"),
        page=page,
        per_page=per_page,
    )
    return jsonify(result), 200


@projects_bp.post("")
@_handle_project_errors
def create_project():
    body = _json_body()
    allow_duplicate = bool(body.get("allow_duplicate", False))
    created = _service().create_project(body, allow_duplicate=allow_duplicate)
    dispatch_domain_event(
        "project.created",
        {
            "project": created,
            "project_id": created.get("id"),
            "customer_id": created.get("customer_id"),
        },
        event_key=f"project.created:{created.get('id')}",
    )
    return jsonify({"data": created}), 201


@projects_bp.get("/<project_id>")
@_handle_project_errors
def get_project_detail(project_id: str):
    return jsonify({"data": _service().get_project_detail(project_id)}), 200


@projects_bp.patch("/<project_id>")
@_handle_project_errors
def update_project(project_id: str):
    body = _json_body()
    updated = _service().update_project(project_id, body)
    if "status" in body:
        dispatch_domain_event(
            "project.status_changed",
            {
                "project": updated,
                "project_id": updated.get("id"),
                "customer_id": updated.get("customer_id"),
            },
            event_key=f"project.status_changed:{project_id}:{updated.get('status')}:{updated.get('updated_at', '')}",
        )
    return jsonify({"data": updated}), 200


@projects_bp.delete("/<project_id>")
@_handle_project_errors
def delete_project(project_id: str):
    _service().delete_project(project_id)
    return jsonify({"deleted": True}), 200
