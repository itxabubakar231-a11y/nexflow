from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.automation.service import (
    AutomationAuthError,
    AutomationPermissionError,
    AutomationService,
)
from app.customers.service import CrmConflictError, CrmNotFoundError, CrmValidationError
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError

automation_bp = Blueprint("automation", __name__, url_prefix="/api/automation")


def _service() -> AutomationService:
    return AutomationService.from_app_config(
        current_app.config,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
        requested_role=request.headers.get("X-User-Role"),
        auth_header=request.headers.get("Authorization"),
    )


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _handle_automation_errors(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except AutomationAuthError as exc:
            return _error_response("unauthorized", str(exc), 401)
        except AutomationPermissionError as exc:
            return _error_response("forbidden", str(exc), 403)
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
    if not isinstance(payload, dict):
        raise CrmValidationError("Request body must be valid JSON.")
    return payload


@automation_bp.get("/overview")
@_handle_automation_errors
def get_automation_overview():
    return jsonify(_service().get_overview()), 200


@automation_bp.get("/templates")
@_handle_automation_errors
def get_automation_templates():
    return jsonify(_service().get_templates()), 200


@automation_bp.get("/workflows")
@_handle_automation_errors
def list_workflows():
    return (
        jsonify(
            _service().list_workflows(
                status=request.args.get("status", ""),
                trigger_event=request.args.get("trigger_event", ""),
                search=request.args.get("search", ""),
            )
        ),
        200,
    )


@automation_bp.post("/workflows")
@_handle_automation_errors
def create_workflow():
    return jsonify(_service().create_workflow(_json_body())), 201


@automation_bp.get("/workflows/<workflow_id>")
@_handle_automation_errors
def get_workflow(workflow_id: str):
    return jsonify(_service().get_workflow(workflow_id)), 200


@automation_bp.patch("/workflows/<workflow_id>")
@_handle_automation_errors
def update_workflow(workflow_id: str):
    return jsonify(_service().update_workflow(workflow_id, _json_body())), 200


@automation_bp.patch("/workflows/<workflow_id>/status")
@_handle_automation_errors
def update_workflow_status(workflow_id: str):
    body = _json_body()
    if "status" not in body:
        raise CrmValidationError("status is required.")
    return (
        jsonify(_service().update_workflow_status(workflow_id, str(body["status"]))),
        200,
    )


@automation_bp.post("/workflows/<workflow_id>/duplicate")
@_handle_automation_errors
def duplicate_workflow(workflow_id: str):
    return jsonify(_service().duplicate_workflow(workflow_id)), 201


@automation_bp.delete("/workflows/<workflow_id>")
@_handle_automation_errors
def delete_workflow(workflow_id: str):
    return jsonify(_service().delete_workflow(workflow_id)), 200


@automation_bp.post("/workflows/<workflow_id>/run")
@_handle_automation_errors
def run_workflow_manually(workflow_id: str):
    body = request.get_json(silent=True) or {}
    if not isinstance(body, dict):
        raise CrmValidationError("Request body must be a JSON object.")
    payload = body.get("payload")
    confirmed = bool(body.get("confirmed", False))
    return (
        jsonify(
            _service().run_workflow_manually(
                workflow_id,
                payload=payload,
                confirmed=confirmed,
            )
        ),
        200,
    )


@automation_bp.post("/check-due")
@_handle_automation_errors
def check_due_follow_ups():
    return jsonify(_service().check_due_follow_ups()), 200


@automation_bp.get("/executions")
@_handle_automation_errors
def list_executions():
    try:
        page = int(request.args.get("page", "1"))
        per_page = int(request.args.get("per_page", "50"))
    except ValueError as exc:
        raise CrmValidationError("page and per_page must be integers.") from exc

    return (
        jsonify(
            _service().list_executions(
                workflow_id=request.args.get("workflow_id", ""),
                status=request.args.get("status", ""),
                trigger_event=request.args.get("trigger_event", ""),
                page=page,
                per_page=per_page,
            )
        ),
        200,
    )


@automation_bp.post("/executions/<execution_id>/retry")
@_handle_automation_errors
def retry_execution(execution_id: str):
    body = request.get_json(silent=True) or {}
    confirmed = bool(body.get("confirmed", True)) if isinstance(body, dict) else True
    return (
        jsonify(_service().retry_execution(execution_id, confirmed=confirmed)),
        200,
    )


@automation_bp.post("/executions/<execution_id>/confirm")
@_handle_automation_errors
def confirm_execution(execution_id: str):
    return jsonify(_service().confirm_execution(execution_id)), 200
