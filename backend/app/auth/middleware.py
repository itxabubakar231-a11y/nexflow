from flask import Flask, current_app, g, jsonify, request

from app.auth.service import AuthMembershipError, AuthService
from app.auth.verifier import AuthTokenError, SupabaseJwtVerifier
from app.customers.service import CrmValidationError
from app.rbac import has_module_permission
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError

PREFIX_TO_MODULE: tuple[tuple[str, str], ...] = (
    ("/api/dashboard", "dashboard"),
    ("/api/crm", "crm"),
    ("/api/customers", "crm"),
    ("/api/leads", "crm"),
    ("/api/follow-ups", "crm"),
    ("/api/interactions", "crm"),
    ("/api/sales", "sales"),
    ("/api/projects", "projects"),
    ("/api/tasks", "tasks"),
    ("/api/finance", "finance"),
    ("/api/analytics", "analytics"),
    ("/api/copilot", "copilot"),
    ("/api/pulse", "pulse"),
    ("/api/automation", "automation"),
    ("/api/team", "team"),
)


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _resolve_module_for_path(path: str) -> str | None:
    for prefix, module_key in PREFIX_TO_MODULE:
        if path == prefix or path.startswith(f"{prefix}/"):
            return module_key
    return None


def _required_permission_flag(path: str, method: str) -> str:
    upper = method.upper()
    if upper in {"GET", "HEAD"}:
        return "can_view"
    if upper == "DELETE":
        return "can_delete"
    if path == "/api/team/permissions" and upper in {"PUT", "PATCH"}:
        return "can_manage"
    if path == "/api/pulse/scan" and upper == "POST":
        return "can_edit"
    if upper in {"PATCH", "PUT"}:
        return "can_edit"
    return "can_create"


def _is_legacy_static_service_token(
    config: dict, path: str, auth_header: str
) -> bool:
    if not auth_header.startswith("Bearer "):
        return False
    provided = auth_header[7:].strip()
    if not provided:
        return False

    module_key = _resolve_module_for_path(path)
    token_map = {
        "copilot": str(config.get("COPILOT_AUTH_TOKEN") or "").strip(),
        "automation": str(config.get("AUTOMATION_AUTH_TOKEN") or "").strip(),
        "team": str(config.get("TEAM_AUTH_TOKEN") or "").strip(),
    }
    expected = token_map.get(module_key or "", "")
    return bool(expected and provided == expected)


def register_auth_middleware(app: Flask) -> None:
    """Register Supabase JWT verification and workspace RBAC enforcement on /api/*."""

    @app.before_request
    def _enforce_supabase_auth_and_rbac():
        g.auth_context = None
        g.verified_user = None

        path = request.path or ""
        if request.method == "OPTIONS":
            return None
        if not path.startswith("/api/") or path == "/api/health" or path.startswith("/api/auth/"):
            return None

        auth_header = (request.headers.get("Authorization") or "").strip()
        auth_required = bool(current_app.config.get("AUTH_REQUIRED", False))

        if not auth_header:
            if not auth_required:
                return None
            return _error_response(
                "unauthorized",
                "Authentication is required. Provide a valid Bearer token.",
                401,
            )

        if not auth_required and _is_legacy_static_service_token(
            current_app.config, path, auth_header
        ):
            return None

        try:
            verifier = SupabaseJwtVerifier.from_app_config(current_app.config)
            token = verifier.extract_bearer_token(auth_header)
            verified_user = verifier.verify_token(token)
            g.verified_user = verified_user

            auth_service = AuthService.from_app_config(current_app.config)
            auth_context = auth_service.resolve_context(
                verified_user,
                requested_workspace_id=request.headers.get("X-Workspace-Id"),
            )
            g.auth_context = auth_context

            module_key = _resolve_module_for_path(path)
            if module_key:
                flag = _required_permission_flag(path, request.method)
                perms = auth_context.get("permissions") or {}
                role = str(auth_context.get("role") or "Viewer")
                full_matrix = {role: perms}
                allowed = has_module_permission(role, module_key, flag, matrix=full_matrix)
                if not allowed and module_key == "pulse" and flag == "can_edit":
                    allowed = has_module_permission(
                        role, module_key, "can_manage", matrix=full_matrix
                    ) or has_module_permission(
                        role, module_key, "can_create", matrix=full_matrix
                    )
                if not allowed:
                    return _error_response(
                        "forbidden",
                        f"Role '{role}' does not have '{flag}' permission for '{module_key}'.",
                        403,
                    )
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
            current_app.logger.exception("Unhandled error inside auth middleware.")
            return _error_response(
                "internal_error",
                "Authentication middleware encountered an unexpected server error.",
                500,
            )

        return None
