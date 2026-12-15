from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.copilot.groq_client import CopilotProviderError
from app.copilot.service import CopilotAuthorizationError, CopilotService
from app.customers.service import CrmValidationError
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError

copilot_bp = Blueprint("copilot", __name__, url_prefix="/api/copilot")


def _service() -> CopilotService:
    return CopilotService.from_app_config(
        current_app.config,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
        auth_header=request.headers.get("Authorization"),
    )


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _handle_copilot_errors(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except CopilotAuthorizationError as exc:
            return _error_response("unauthorized", str(exc), 401)
        except CrmValidationError as exc:
            return _error_response("validation_error", str(exc), 400)
        except CopilotProviderError as exc:
            return _error_response(exc.code, str(exc), exc.status_code)
        except SchemaNotInitializedError as exc:
            return _error_response("schema_not_initialized", str(exc), 503)
        except DatabaseUnavailableError as exc:
            return _error_response("database_unavailable", str(exc), 503)

    return wrapper


@copilot_bp.get("/suggestions")
@_handle_copilot_errors
def get_copilot_suggestions():
    return jsonify(_service().get_suggestions()), 200


@copilot_bp.post("/chat")
@_handle_copilot_errors
def post_copilot_chat():
    payload = request.get_json(silent=True)
    if payload is None:
        raise CrmValidationError("Request body must be valid JSON.")
    result = _service().chat(payload)
    return jsonify({"data": result}), 200
