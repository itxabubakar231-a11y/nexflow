from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.customers.service import CrmNotFoundError, CrmValidationError
from app.pulse.service import PulseService
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError

pulse_bp = Blueprint("pulse", __name__, url_prefix="/api/pulse")


def _service() -> PulseService:
    return PulseService.from_app_config(
        current_app.config,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
    )


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _handle_pulse_errors(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except CrmValidationError as exc:
            return _error_response("validation_error", str(exc), 400)
        except CrmNotFoundError as exc:
            return _error_response("not_found", str(exc), 404)
        except SchemaNotInitializedError as exc:
            return _error_response("schema_not_initialized", str(exc), 503)
        except DatabaseUnavailableError as exc:
            return _error_response("database_unavailable", str(exc), 503)

    return wrapper


@pulse_bp.get("/overview")
@_handle_pulse_errors
def get_pulse_overview():
    return jsonify(_service().get_overview(sync=True)), 200


@pulse_bp.post("/scan")
@_handle_pulse_errors
def run_pulse_scan():
    return jsonify(_service().run_scan()), 200


@pulse_bp.get("/alerts")
@_handle_pulse_errors
def list_pulse_alerts():
    try:
        page = int(request.args.get("page", "1"))
        per_page = int(request.args.get("per_page", "50"))
    except ValueError as exc:
        raise CrmValidationError("page and per_page must be integers.") from exc

    include_history_raw = request.args.get("include_history", "true").strip().lower()
    include_history = include_history_raw not in {"false", "0", "no"}

    result = _service().list_alerts(
        status=request.args.get("status", ""),
        severity=request.args.get("severity", ""),
        category=request.args.get("category", ""),
        search=request.args.get("search", ""),
        include_history=include_history,
        page=page,
        per_page=per_page,
    )
    return jsonify(result), 200


@pulse_bp.patch("/alerts/<alert_id>/status")
@_handle_pulse_errors
def update_pulse_alert_status(alert_id: str):
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise CrmValidationError("Request body must be valid JSON.")
    if "status" not in payload:
        raise CrmValidationError("status is required.")
    return jsonify(_service().update_alert_status(alert_id, str(payload.get("status", "")))), 200
