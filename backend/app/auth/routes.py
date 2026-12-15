from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.auth.service import AuthMembershipError, AuthService
from app.auth.verifier import AuthTokenError, SupabaseJwtVerifier, VerifiedAuthUser
from app.customers.service import CrmValidationError
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _verify_request_user() -> VerifiedAuthUser:
    verifier = SupabaseJwtVerifier.from_app_config(current_app.config)
    token = verifier.extract_bearer_token(request.headers.get("Authorization"))
    return verifier.verify_token(token)


def _handle_auth_errors(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except AuthTokenError as exc:
            return _error_response(exc.code, str(exc), exc.status_code)
        except AuthMembershipError as exc:
            return _error_response(exc.code, str(exc), exc.status_code)
        except CrmValidationError as exc:
            return _error_response("validation_error", str(exc), 400)
        except SchemaNotInitializedError as exc:
            return _error_response("schema_not_initialized", str(exc), 503)
        except DatabaseUnavailableError as exc:
            return _error_response("database_unavailable", str(exc), 503)
        except Exception:
            current_app.logger.exception("Unhandled error inside auth endpoint.")
            return _error_response(
                "internal_error",
                "Authentication service encountered an unexpected server error.",
                500,
            )

    return wrapper


@auth_bp.get("/me")
@_handle_auth_errors
def get_auth_me():
    """Verify Supabase JWT and return active NexFlow workspace, role, and RBAC matrix."""
    verified_user = _verify_request_user()
    service = AuthService.from_app_config(current_app.config)
    payload = service.resolve_context(
        verified_user,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
    )
    return jsonify(payload), 200


@auth_bp.post("/bootstrap")
@_handle_auth_errors
def post_auth_bootstrap():
    """Provision or link workspace membership for a verified Supabase Auth user."""
    verified_user = _verify_request_user()
    body = request.get_json(silent=True)
    if body is None:
        body = {}
    if not isinstance(body, dict):
        raise CrmValidationError("Request body must be a JSON object.")

    service = AuthService.from_app_config(current_app.config)
    payload = service.bootstrap_user(
        verified_user,
        full_name=body.get("full_name"),
        workspace_name=body.get("workspace_name"),
        invite_token=body.get("invite_token"),
    )
    return jsonify(payload), 200


@auth_bp.post("/accept-invite")
@_handle_auth_errors
def post_auth_accept_invite():
    """Accept a pending workspace invitation under the authenticated user's verified email."""
    verified_user = _verify_request_user()
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise CrmValidationError("Request body must be a JSON object.")

    service = AuthService.from_app_config(current_app.config)
    payload = service.accept_invitation(
        verified_user,
        str(body.get("token") or ""),
        full_name_override=body.get("full_name"),
    )
    return jsonify(payload), 200
