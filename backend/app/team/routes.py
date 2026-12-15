from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.customers.service import CrmConflictError, CrmNotFoundError, CrmValidationError
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError
from app.team.service import TeamAuthError, TeamPermissionError, TeamService

team_bp = Blueprint("team", __name__, url_prefix="/api/team")


def _service() -> TeamService:
    return TeamService.from_app_config(
        current_app.config,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
        requested_role=request.headers.get("X-User-Role"),
        requested_actor_id=request.headers.get("X-Actor-Id"),
        requested_actor_name=request.headers.get("X-Actor-Name"),
        auth_header=request.headers.get("Authorization"),
    )


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _handle_team_errors(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except TeamAuthError as exc:
            return _error_response("unauthorized", str(exc), 401)
        except TeamPermissionError as exc:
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


@team_bp.get("/overview")
@_handle_team_errors
def get_team_overview():
    return jsonify(_service().get_overview()), 200


@team_bp.get("/members")
@_handle_team_errors
def list_members():
    return (
        jsonify(
            _service().list_members(
                search=request.args.get("search", ""),
                role=request.args.get("role", ""),
                status=request.args.get("status", ""),
                team_id=request.args.get("team_id", ""),
                sort_by=request.args.get("sort_by", "joined_at"),
                sort_dir=request.args.get("sort_dir", "desc"),
            )
        ),
        200,
    )


@team_bp.post("/members")
@_handle_team_errors
def create_member():
    return jsonify(_service().create_member(_json_body())), 201


@team_bp.get("/members/<member_id>")
@_handle_team_errors
def get_member_detail(member_id: str):
    return jsonify(_service().get_member_detail(member_id)), 200


@team_bp.patch("/members/<member_id>")
@_handle_team_errors
def update_member(member_id: str):
    return jsonify(_service().update_member(member_id, _json_body())), 200


@team_bp.delete("/members/<member_id>")
@_handle_team_errors
def delete_member(member_id: str):
    return jsonify(_service().delete_member(member_id)), 200


@team_bp.get("/invitations")
@_handle_team_errors
def list_invitations():
    return jsonify(_service().list_invitations(status=request.args.get("status", ""))), 200


@team_bp.post("/invitations")
@_handle_team_errors
def create_invitation():
    return jsonify(_service().create_invitation(_json_body())), 201


@team_bp.post("/invitations/<invitation_id>/resend")
@_handle_team_errors
def resend_invitation(invitation_id: str):
    body = request.get_json(silent=True) or {}
    days = int(body.get("expires_in_days", 7)) if isinstance(body, dict) else 7
    return jsonify(_service().resend_invitation(invitation_id, expires_in_days=days)), 200


@team_bp.post("/invitations/<invitation_id>/revoke")
@_handle_team_errors
def revoke_invitation(invitation_id: str):
    return jsonify(_service().revoke_invitation(invitation_id)), 200


@team_bp.post("/invitations/accept")
@_handle_team_errors
def accept_invitation():
    return jsonify(_service().accept_invitation(_json_body())), 201


@team_bp.get("/teams")
@_handle_team_errors
def list_teams():
    return jsonify(_service().list_teams()), 200


@team_bp.post("/teams")
@_handle_team_errors
def create_team():
    return jsonify(_service().create_team(_json_body())), 201


@team_bp.patch("/teams/<team_id>")
@_handle_team_errors
def update_team(team_id: str):
    return jsonify(_service().update_team(team_id, _json_body())), 200


@team_bp.delete("/teams/<team_id>")
@_handle_team_errors
def delete_team(team_id: str):
    return jsonify(_service().delete_team(team_id)), 200


@team_bp.get("/permissions")
@_handle_team_errors
def get_permissions():
    return jsonify(_service().get_permissions()), 200


@team_bp.put("/permissions")
@_handle_team_errors
def update_permissions():
    return jsonify(_service().update_permissions(_json_body())), 200


@team_bp.get("/activity")
@_handle_team_errors
def list_activity_logs():
    try:
        page = int(request.args.get("page", "1"))
        per_page = int(request.args.get("per_page", "50"))
    except ValueError as exc:
        raise CrmValidationError("page and per_page must be integers.") from exc
    return (
        jsonify(
            _service().list_activity_logs(
                action=request.args.get("action", ""),
                target_type=request.args.get("target_type", ""),
                page=page,
                per_page=per_page,
            )
        ),
        200,
    )
