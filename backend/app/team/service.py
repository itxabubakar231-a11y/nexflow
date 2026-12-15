from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import secrets
import smtplib
from typing import Any

from flask import g, has_request_context

from app.config import parse_cors_origins
from app.customers.service import (
    CrmConflictError,
    CrmNotFoundError,
    CrmValidationError,
    _clean_text,
    _validate_choice,
    _validate_email,
    _validate_uuid,
)
from app.rbac import (
    PERMISSION_FLAGS,
    RBAC_MODULES,
    ROLE_RANK,
    VALID_MODULE_KEYS,
    WORKSPACE_ROLES,
    build_effective_matrix,
    has_module_permission,
    resolve_role,
)
from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    SchemaNotInitializedError,
    is_supabase_configured,
    resolve_supabase_key,
    resolve_workspace_id,
)
from app.team.repository import SupabaseTeamRepository, TeamRepository

MEMBER_STATUSES = ("Active", "Inactive")
INVITATION_STATUSES = ("Pending", "Accepted", "Expired", "Revoked")


class TeamAuthError(Exception):
    """Raised when team bearer authentication fails (401)."""


class TeamPermissionError(Exception):
    """Raised when an actor lacks RBAC permission or attempts privilege escalation (403)."""


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_iso(dt: datetime | None = None) -> str:
    return (dt or _utc_now()).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_iso_dt(value: Any) -> datetime | None:
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed
    except ValueError:
        return None


def _deliver_invitation_email(
    *,
    smtp_config: dict[str, Any],
    recipient_email: str,
    recipient_name: str,
    role: str,
    token: str,
    inviter_name: str,
    expires_at: str,
) -> tuple[bool, str, str]:
    """Attempt real SMTP delivery only when configured; never claim delivery otherwise."""
    host = str(smtp_config.get("SMTP_HOST") or "").strip()
    from_email = str(smtp_config.get("SMTP_FROM_EMAIL") or "").strip()
    if not host or not from_email:
        return (
            False,
            "not_configured",
            "Email delivery is not configured on the backend; share the invitation token/link manually.",
        )

    port = int(smtp_config.get("SMTP_PORT") or 587)
    username = str(smtp_config.get("SMTP_USERNAME") or "").strip()
    password = str(smtp_config.get("SMTP_PASSWORD") or "")
    app_url = str(smtp_config.get("FRONTEND_APP_URL") or "http://localhost:5173").rstrip("/")
    invite_link = f"{app_url}/#team?invite={token}"

    msg = EmailMessage()
    msg["Subject"] = f"You are invited to join NexFlow as {role}"
    msg["From"] = from_email
    msg["To"] = recipient_email
    greeting = f"Hello {recipient_name}," if recipient_name else "Hello,"
    msg.set_content(
        f"{greeting}\n\n"
        f"{inviter_name} invited you to join their NexFlow workspace with the '{role}' role.\n\n"
        f"Invitation token: {token}\n"
        f"Accept link: {invite_link}\n"
        f"Expires at: {expires_at}\n"
    )

    try:
        with smtplib.SMTP(host, port, timeout=10) as client:
            if bool(smtp_config.get("SMTP_USE_TLS", True)):
                client.starttls()
            if username:
                client.login(username, password)
            client.send_message(msg)
        return True, "sent", f"Invitation email delivered to {recipient_email}."
    except Exception as exc:
        return False, "failed", f"Email delivery failed ({exc}); token remains saved."


class TeamService:
    """Service layer for Team Management, Invitations, Teams, RBAC, and Audit Logs."""

    def __init__(
        self,
        repository: TeamRepository | None = None,
        *,
        workspace_id: str = DEFAULT_WORKSPACE_ID,
        supabase_configured: bool = False,
        actor_role: str = "Owner",
        actor_member_id: str | None = None,
        actor_name: str = "Workspace Admin",
        smtp_config: dict[str, Any] | None = None,
    ):
        self.repository = repository
        self.workspace_id = workspace_id
        self.supabase_configured = supabase_configured
        self.actor_role = actor_role
        self.actor_member_id = actor_member_id
        self.actor_name = actor_name or "Workspace Admin"
        self.smtp_config = smtp_config or {}

    @staticmethod
    def verify_request_auth(
        config: dict[str, Any], auth_header: str | None = None
    ) -> None:
        configured_token = str(config.get("TEAM_AUTH_TOKEN") or "").strip()
        if not configured_token:
            return
        header = (auth_header or "").strip()
        if not header.startswith("Bearer "):
            raise TeamAuthError("Authentication token required for Team Management.")
        provided = header[7:].strip()
        if provided != configured_token:
            raise TeamAuthError("Invalid authentication token.")

    @classmethod
    def from_app_config(
        cls,
        config: dict[str, Any],
        requested_workspace_id: str | None = None,
        requested_role: str | None = None,
        requested_actor_id: str | None = None,
        requested_actor_name: str | None = None,
        auth_header: str | None = None,
    ) -> "TeamService":
        auth_ctx = getattr(g, "auth_context", None) if has_request_context() else None
        if isinstance(auth_ctx, dict) and auth_ctx.get("authenticated"):
            role = resolve_role(str(auth_ctx.get("role") or "Viewer"), default="Viewer")
            member_obj = auth_ctx.get("member") or {}
            actor_id = (
                str(member_obj["id"])
                if isinstance(member_obj, dict) and member_obj.get("id")
                else None
            )
            actor_name = (
                str(auth_ctx.get("full_name") or "").strip() or "Workspace Member"
            )
            requested_workspace_id = str(auth_ctx.get("workspace_id") or requested_workspace_id or "")
        else:
            cls.verify_request_auth(config, auth_header)
            role = resolve_role(requested_role, default="Owner")

            actor_id = None
            if requested_actor_id and requested_actor_id.strip():
                actor_id = _validate_uuid(requested_actor_id, "X-Actor-Id")

            actor_name = _clean_text(requested_actor_name, "X-Actor-Name", 150) or "Workspace Admin"

        supabase_url = str(config.get("SUPABASE_URL", "")).strip()
        api_key = resolve_supabase_key(config)
        configured = is_supabase_configured(supabase_url, api_key)

        try:
            workspace_id = resolve_workspace_id(
                requested_workspace_id,
                str(config.get("DEFAULT_WORKSPACE_ID", DEFAULT_WORKSPACE_ID)),
            )
        except ValueError as exc:
            raise CrmValidationError("X-Workspace-Id must be a valid UUID.") from exc

        repo = (
            SupabaseTeamRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        configured_origins = parse_cors_origins(config.get("CORS_ORIGINS"))
        frontend_app_url = str(config.get("FRONTEND_APP_URL") or "").strip().rstrip("/")
        if not frontend_app_url:
            frontend_app_url = configured_origins[0] if configured_origins else "http://localhost:5173"

        return cls(
            repository=repo,
            workspace_id=workspace_id,
            supabase_configured=configured,
            actor_role=role,
            actor_member_id=actor_id,
            actor_name=actor_name,
            smtp_config={
                "SMTP_HOST": config.get("SMTP_HOST", ""),
                "SMTP_PORT": config.get("SMTP_PORT", 587),
                "SMTP_USERNAME": config.get("SMTP_USERNAME", ""),
                "SMTP_PASSWORD": config.get("SMTP_PASSWORD", ""),
                "SMTP_FROM_EMAIL": config.get("SMTP_FROM_EMAIL", ""),
                "SMTP_USE_TLS": config.get("SMTP_USE_TLS", True),
                "FRONTEND_APP_URL": frontend_app_url,
            },
        )

    def _require_repo(self) -> TeamRepository:
        if not self.supabase_configured or self.repository is None:
            raise DatabaseUnavailableError(
                "Supabase PostgreSQL is not configured. Configure SUPABASE_URL and "
                "SUPABASE_SECRET_KEY in backend/.env."
            )
        return self.repository

    def _resolve_actor_context(
        self, repo: TeamRepository
    ) -> tuple[str, str | None, str, dict[str, dict[str, dict[str, bool]]]]:
        """Resolve authoritative actor role & name from workspace membership when X-Actor-Id is provided."""
        overrides, _ = repo.list_permission_overrides(self.workspace_id)
        matrix = build_effective_matrix(overrides)

        resolved_role = self.actor_role
        resolved_name = self.actor_name
        resolved_id = self.actor_member_id

        if self.actor_member_id:
            try:
                member = repo.get_member(self.workspace_id, self.actor_member_id)
            except SchemaNotInitializedError:
                member = None
            if not member:
                raise TeamPermissionError(
                    "Actor member record not found in this workspace."
                )
            if member.get("status") != "Active":
                raise TeamPermissionError(
                    "Inactive workspace members cannot perform actions."
                )
            resolved_role = str(member.get("role") or "Viewer")
            resolved_name = str(member.get("full_name") or resolved_name)
            resolved_id = str(member.get("id"))

        return resolved_role, resolved_id, resolved_name, matrix

    def _authorize(
        self,
        repo: TeamRepository,
        action: str,
        *,
        module_key: str = "team",
    ) -> tuple[str, str | None, str, dict[str, dict[str, dict[str, bool]]]]:
        role, actor_id, actor_name, matrix = self._resolve_actor_context(repo)
        if not has_module_permission(role, module_key, action, matrix):
            raise TeamPermissionError(
                f"Role '{role}' does not have '{action}' permission for {module_key}."
            )
        return role, actor_id, actor_name, matrix

    @staticmethod
    def _ensure_not_elevating(actor_role: str, target_role: str) -> None:
        if ROLE_RANK.get(target_role, 0) > ROLE_RANK.get(actor_role, 0):
            raise TeamPermissionError(
                f"Role '{actor_role}' cannot assign or elevate a member to '{target_role}'."
            )

    @staticmethod
    def _ensure_last_owner_safe(
        members: list[dict[str, Any]],
        target_member: dict[str, Any],
        *,
        next_role: str | None = None,
        next_status: str | None = None,
        is_deleting: bool = False,
    ) -> None:
        was_active_owner = (
            target_member.get("role") == "Owner"
            and target_member.get("status") == "Active"
        )
        if not was_active_owner:
            return

        will_lose_owner = (
            is_deleting
            or (next_role is not None and next_role != "Owner")
            or (next_status is not None and next_status != "Active")
        )
        if not will_lose_owner:
            return

        active_owners = [
            m
            for m in members
            if m.get("role") == "Owner" and m.get("status") == "Active"
        ]
        if len(active_owners) <= 1:
            raise CrmConflictError(
                "Cannot remove, deactivate, or demote the last active workspace Owner."
            )

    def _sync_expired_invitations(
        self, repo: TeamRepository, invitations: list[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        now = _utc_now()
        result: list[dict[str, Any]] = []
        for inv in invitations:
            if inv.get("status") == "Pending":
                exp = _parse_iso_dt(inv.get("expires_at"))
                if exp is not None and exp <= now:
                    updated = repo.update_invitation(
                        self.workspace_id,
                        str(inv["id"]),
                        {"status": "Expired"},
                    )
                    result.append(updated or {**inv, "status": "Expired"})
                    continue
            result.append(inv)
        return result

    def _record_audit(
        self,
        repo: TeamRepository,
        *,
        actor_member_id: str | None,
        actor_name: str,
        actor_role: str,
        action: str,
        target_type: str,
        target_id: str | None,
        target_label: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        try:
            repo.create_activity_log(
                self.workspace_id,
                {
                    "actor_member_id": actor_member_id,
                    "actor_name": actor_name,
                    "actor_role": actor_role,
                    "action": action,
                    "target_type": target_type,
                    "target_id": target_id,
                    "target_label": target_label,
                    "details": details or {},
                },
            )
        except SchemaNotInitializedError:
            pass

    @staticmethod
    def _serialize_member(
        member: dict[str, Any],
        team_map: dict[str, dict[str, Any]],
    ) -> dict[str, Any]:
        team = team_map.get(str(member.get("team_id") or ""))
        return {
            **member,
            "team_name": team.get("name") if team else None,
            "department": team.get("department") if team else None,
        }

    # ------------------------------------------------------------------
    # Overview & Permissions
    # ------------------------------------------------------------------
    def get_overview(self) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, matrix = self._authorize(repo, "view")

        members, mem_ready = repo.list_members(self.workspace_id)
        teams, team_ready = repo.list_teams(self.workspace_id)
        invitations, inv_ready = repo.list_invitations(self.workspace_id)
        logs, log_ready = repo.list_activity_logs(self.workspace_id)
        persistence_ready = mem_ready and team_ready and inv_ready and log_ready

        if inv_ready and invitations:
            invitations = self._sync_expired_invitations(repo, invitations)

        active_members = sum(1 for m in members if m.get("status") == "Active")
        pending_invitations = sum(1 for i in invitations if i.get("status") == "Pending")

        role_counts = {role: 0 for role in WORKSPACE_ROLES}
        for m in members:
            r = str(m.get("role") or "")
            if r in role_counts:
                role_counts[r] += 1

        return {
            "summary": {
                "total_members": len(members),
                "active_members": active_members,
                "inactive_members": len(members) - active_members,
                "pending_invitations": pending_invitations,
                "teams_count": len(teams),
                "role_counts": role_counts,
            },
            "recent_activity": logs[:10],
            "persistence_ready": persistence_ready,
            "actor": {
                "id": actor_id,
                "name": actor_name,
                "role": actor_role,
                "permissions": matrix.get(actor_role, {}),
            },
        }

    def get_permissions(self) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, _, _, matrix = self._authorize(repo, "view")
        _, ready = repo.list_permission_overrides(self.workspace_id)
        return {
            "roles": list(WORKSPACE_ROLES),
            "modules": list(RBAC_MODULES),
            "matrix": matrix,
            "can_manage": has_module_permission(actor_role, "team", "manage", matrix),
            "persistence_ready": ready,
        }

    def update_permissions(self, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, _ = self._authorize(repo, "manage")
        if actor_role not in {"Owner", "Admin"}:
            raise TeamPermissionError(
                "Only workspace Owners or Admins may modify role permission matrices."
            )
        if not isinstance(data, dict) or not isinstance(data.get("updates"), list):
            raise CrmValidationError("updates must be a non-empty list of permission rules.")

        updates = data["updates"]
        if not updates:
            raise CrmValidationError("Provide at least one permission update.")

        changed_summary: list[dict[str, str]] = []
        for idx, item in enumerate(updates, start=1):
            if not isinstance(item, dict):
                raise CrmValidationError(f"updates[{idx}] must be an object.")
            role = resolve_role(str(item.get("role") or ""), default="")
            if role == "Owner":
                raise TeamPermissionError(
                    "Owner role permissions cannot be restricted."
                )
            self._ensure_not_elevating(actor_role, role)

            module_key = str(item.get("module_key") or "").strip().lower()
            if module_key not in VALID_MODULE_KEYS:
                raise CrmValidationError(
                    f"module_key must be one of: {', '.join(VALID_MODULE_KEYS)}."
                )

            flags = {flag: bool(item.get(flag, False)) for flag in PERMISSION_FLAGS}
            repo.save_permission_override(self.workspace_id, role, module_key, flags)
            changed_summary.append({"role": role, "module_key": module_key})

        self._record_audit(
            repo,
            actor_member_id=actor_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action="permission.updated",
            target_type="permission",
            target_id=None,
            target_label=f"{len(changed_summary)} role permission rule(s)",
            details={"updates": changed_summary},
        )
        return self.get_permissions()

    # ------------------------------------------------------------------
    # Member Directory & Management
    # ------------------------------------------------------------------
    def list_members(
        self,
        *,
        search: str = "",
        role: str = "",
        status: str = "",
        team_id: str = "",
        sort_by: str = "joined_at",
        sort_dir: str = "desc",
    ) -> dict[str, Any]:
        repo = self._require_repo()
        self._authorize(repo, "view")

        norm_role = resolve_role(role, default="") if role.strip() else ""
        norm_status = (
            _validate_choice(status, "status", MEMBER_STATUSES, "Active")
            if status.strip()
            else ""
        )
        norm_team = _validate_uuid(team_id, "team_id") if team_id.strip() else ""
        term = search.strip().lower()

        members, ready = repo.list_members(self.workspace_id)
        teams, _ = repo.list_teams(self.workspace_id)
        team_map = {str(t["id"]): t for t in teams}

        filtered = []
        for m in members:
            if norm_role and m.get("role") != norm_role:
                continue
            if norm_status and m.get("status") != norm_status:
                continue
            if norm_team and str(m.get("team_id") or "") != norm_team:
                continue
            serialized = self._serialize_member(m, team_map)
            if term:
                haystack = " ".join(
                    [
                        str(serialized.get("full_name") or ""),
                        str(serialized.get("email") or ""),
                        str(serialized.get("job_title") or ""),
                        str(serialized.get("team_name") or ""),
                    ]
                ).lower()
                if term not in haystack:
                    continue
            filtered.append(serialized)

        reverse = sort_dir.strip().lower() != "asc"
        if sort_by == "full_name":
            filtered.sort(key=lambda r: str(r.get("full_name") or "").lower(), reverse=reverse)
        elif sort_by == "role":
            filtered.sort(key=lambda r: ROLE_RANK.get(str(r.get("role") or ""), 0), reverse=reverse)
        elif sort_by == "status":
            filtered.sort(key=lambda r: str(r.get("status") or ""), reverse=reverse)
        else:
            filtered.sort(key=lambda r: str(r.get("joined_at") or ""), reverse=reverse)

        return {
            "data": filtered,
            "meta": {"total": len(filtered), "persistence_ready": ready},
        }

    def get_member_detail(self, member_id: str) -> dict[str, Any]:
        repo = self._require_repo()
        self._authorize(repo, "view")
        mid = _validate_uuid(member_id, "member_id")
        member = repo.get_member(self.workspace_id, mid)
        if not member:
            raise CrmNotFoundError("Team member not found.")
        teams, _ = repo.list_teams(self.workspace_id)
        team_map = {str(t["id"]): t for t in teams}
        logs, _ = repo.list_activity_logs(self.workspace_id)
        member_logs = [
            log
            for log in logs
            if str(log.get("target_id") or "") == mid
            or str(log.get("actor_member_id") or "") == mid
        ][:20]
        return {
            "data": {
                "member": self._serialize_member(member, team_map),
                "activity": member_logs,
            }
        }

    def create_member(self, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, _ = self._authorize(repo, "create")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        full_name = _clean_text(data.get("full_name"), "full_name", 200, required=True)
        email = _validate_email(data.get("email"), "email")
        if not email:
            raise CrmValidationError("email is required.")

        if repo.find_member_by_email(self.workspace_id, email):
            raise CrmConflictError("A workspace member with this email already exists.")

        role = resolve_role(str(data.get("role") or "Member"), default="Member")
        self._ensure_not_elevating(actor_role, role)

        status = _validate_choice(data.get("status"), "status", MEMBER_STATUSES, "Active")
        team_id: str | None = None
        if data.get("team_id") is not None and str(data.get("team_id")).strip() != "":
            team_id = _validate_uuid(data.get("team_id"), "team_id")
            if not repo.get_team(self.workspace_id, team_id):
                raise CrmValidationError(
                    "Referenced team does not exist in this workspace."
                )

        created = repo.create_member(
            self.workspace_id,
            {
                "full_name": full_name,
                "email": email,
                "job_title": _clean_text(data.get("job_title"), "job_title", 150),
                "phone": _clean_text(data.get("phone"), "phone", 50),
                "role": role,
                "team_id": team_id,
                "status": status,
                "joined_at": _utc_iso(),
            },
        )
        teams, _ = repo.list_teams(self.workspace_id)
        team_map = {str(t["id"]): t for t in teams}

        self._record_audit(
            repo,
            actor_member_id=actor_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action="member.added",
            target_type="member",
            target_id=str(created["id"]),
            target_label=f"{full_name} ({email})",
            details={"role": role, "status": status, "team_id": team_id},
        )
        return {"data": self._serialize_member(created, team_map)}

    def update_member(self, member_id: str, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, _ = self._authorize(repo, "edit")
        mid = _validate_uuid(member_id, "member_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        current = repo.get_member(self.workspace_id, mid)
        if not current:
            raise CrmNotFoundError("Team member not found.")

        all_members, _ = repo.list_members(self.workspace_id)
        payload: dict[str, Any] = {}
        audit_events: list[tuple[str, dict[str, Any]]] = []

        if "full_name" in data:
            payload["full_name"] = _clean_text(
                data.get("full_name"), "full_name", 200, required=True
            )
        if "job_title" in data:
            payload["job_title"] = _clean_text(data.get("job_title"), "job_title", 150)
        if "phone" in data:
            payload["phone"] = _clean_text(data.get("phone"), "phone", 50)

        if "role" in data:
            next_role = resolve_role(str(data.get("role") or ""), default="")
            # Prevent privilege escalation and unauthorized self-elevation
            self._ensure_not_elevating(actor_role, next_role)
            if ROLE_RANK.get(str(current.get("role") or ""), 0) > ROLE_RANK.get(actor_role, 0):
                raise TeamPermissionError(
                    f"Role '{actor_role}' cannot modify a higher-privileged member."
                )
            if actor_id and actor_id == mid and next_role != current.get("role"):
                if ROLE_RANK.get(next_role, 0) > ROLE_RANK.get(str(current.get("role") or ""), 0):
                    raise TeamPermissionError(
                        "Members cannot elevate their own role privileges."
                    )
            self._ensure_last_owner_safe(all_members, current, next_role=next_role)
            if next_role != current.get("role"):
                payload["role"] = next_role
                audit_events.append(
                    (
                        "member.role_changed",
                        {"from_role": current.get("role"), "to_role": next_role},
                    )
                )

        if "status" in data:
            next_status = _validate_choice(
                data.get("status"), "status", MEMBER_STATUSES, "Active"
            )
            self._ensure_last_owner_safe(all_members, current, next_status=next_status)
            if next_status != current.get("status"):
                payload["status"] = next_status
                audit_events.append(
                    (
                        "member.deactivated" if next_status == "Inactive" else "member.reactivated",
                        {"status": next_status},
                    )
                )

        if "team_id" in data:
            raw_tid = data.get("team_id")
            if raw_tid is None or str(raw_tid).strip() == "":
                payload["team_id"] = None
            else:
                tid = _validate_uuid(raw_tid, "team_id")
                if not repo.get_team(self.workspace_id, tid):
                    raise CrmValidationError(
                        "Referenced team does not exist in this workspace."
                    )
                payload["team_id"] = tid
            if payload.get("team_id") != current.get("team_id"):
                audit_events.append(
                    (
                        "member.team_updated",
                        {
                            "from_team_id": current.get("team_id"),
                            "to_team_id": payload.get("team_id"),
                        },
                    )
                )

        updated = repo.update_member(self.workspace_id, mid, payload) if payload else current
        if not updated:
            raise CrmNotFoundError("Team member not found.")

        for act, details in (audit_events or [("member.updated", payload)]):
            self._record_audit(
                repo,
                actor_member_id=actor_id,
                actor_name=actor_name,
                actor_role=actor_role,
                action=act,
                target_type="member",
                target_id=mid,
                target_label=f"{updated.get('full_name')} ({updated.get('email')})",
                details=details,
            )

        teams, _ = repo.list_teams(self.workspace_id)
        team_map = {str(t["id"]): t for t in teams}
        return {"data": self._serialize_member(updated, team_map)}

    def delete_member(self, member_id: str) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, _ = self._authorize(repo, "delete")
        mid = _validate_uuid(member_id, "member_id")

        current = repo.get_member(self.workspace_id, mid)
        if not current:
            raise CrmNotFoundError("Team member not found.")

        if ROLE_RANK.get(str(current.get("role") or ""), 0) > ROLE_RANK.get(actor_role, 0):
            raise TeamPermissionError(
                f"Role '{actor_role}' cannot remove a higher-privileged member."
            )

        all_members, _ = repo.list_members(self.workspace_id)
        self._ensure_last_owner_safe(all_members, current, is_deleting=True)

        if not repo.delete_member(self.workspace_id, mid):
            raise CrmNotFoundError("Team member not found.")

        self._record_audit(
            repo,
            actor_member_id=actor_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action="member.removed",
            target_type="member",
            target_id=mid,
            target_label=f"{current.get('full_name')} ({current.get('email')})",
            details={"previous_role": current.get("role")},
        )
        return {"deleted": True}

    # ------------------------------------------------------------------
    # Invitation Management
    # ------------------------------------------------------------------
    def list_invitations(self, *, status: str = "") -> dict[str, Any]:
        repo = self._require_repo()
        self._authorize(repo, "view")
        norm_status = (
            _validate_choice(status, "status", INVITATION_STATUSES, "Pending")
            if status.strip()
            else ""
        )
        rows, ready = repo.list_invitations(self.workspace_id)
        if ready and rows:
            rows = self._sync_expired_invitations(repo, rows)

        teams, _ = repo.list_teams(self.workspace_id)
        team_map = {str(t["id"]): t for t in teams}

        filtered = []
        for inv in rows:
            if norm_status and inv.get("status") != norm_status:
                continue
            team = team_map.get(str(inv.get("team_id") or ""))
            filtered.append({**inv, "team_name": team.get("name") if team else None})

        return {
            "data": filtered,
            "meta": {"total": len(filtered), "persistence_ready": ready},
        }

    def create_invitation(self, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, _ = self._authorize(repo, "create")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        email = _validate_email(data.get("email"), "email")
        if not email:
            raise CrmValidationError("email is required.")

        if repo.find_member_by_email(self.workspace_id, email):
            raise CrmConflictError(
                "A member with this email already belongs to the workspace."
            )

        existing_pending = repo.find_pending_invitation_by_email(self.workspace_id, email)
        if existing_pending:
            exp = _parse_iso_dt(existing_pending.get("expires_at"))
            if exp is not None and exp <= _utc_now():
                repo.update_invitation(
                    self.workspace_id,
                    str(existing_pending["id"]),
                    {"status": "Expired"},
                )
            else:
                raise CrmConflictError(
                    f"A pending invitation for {email} already exists."
                )

        role = resolve_role(str(data.get("role") or "Member"), default="Member")
        self._ensure_not_elevating(actor_role, role)

        full_name = _clean_text(data.get("full_name"), "full_name", 200)
        team_id: str | None = None
        if data.get("team_id") is not None and str(data.get("team_id")).strip() != "":
            team_id = _validate_uuid(data.get("team_id"), "team_id")
            if not repo.get_team(self.workspace_id, team_id):
                raise CrmValidationError(
                    "Referenced team does not exist in this workspace."
                )

        expires_days = data.get("expires_in_days", 7)
        try:
            days_int = int(expires_days)
        except (TypeError, ValueError) as exc:
            raise CrmValidationError("expires_in_days must be an integer.") from exc
        if days_int < 1 or days_int > 90:
            raise CrmValidationError("expires_in_days must be between 1 and 90.")

        token = secrets.token_urlsafe(32)
        expires_at = _utc_iso(_utc_now() + timedelta(days=days_int))

        email_sent, delivery_status, delivery_note = _deliver_invitation_email(
            smtp_config=self.smtp_config,
            recipient_email=email,
            recipient_name=full_name,
            role=role,
            token=token,
            inviter_name=actor_name,
            expires_at=expires_at,
        )

        created = repo.create_invitation(
            self.workspace_id,
            {
                "email": email,
                "full_name": full_name,
                "role": role,
                "team_id": team_id,
                "token": token,
                "status": "Pending",
                "email_sent": email_sent,
                "email_delivery_status": delivery_status,
                "invited_by_id": actor_id,
                "invited_by_name": actor_name,
                "expires_at": expires_at,
                "resend_count": 0,
            },
        )

        self._record_audit(
            repo,
            actor_member_id=actor_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action="invitation.created",
            target_type="invitation",
            target_id=str(created["id"]),
            target_label=email,
            details={
                "role": role,
                "email_sent": email_sent,
                "email_delivery_status": delivery_status,
            },
        )
        return {"data": created, "delivery_message": delivery_note}

    def resend_invitation(
        self, invitation_id: str, *, expires_in_days: int = 7
    ) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, _ = self._authorize(repo, "edit")
        iid = _validate_uuid(invitation_id, "invitation_id")
        inv = repo.get_invitation(self.workspace_id, iid)
        if not inv:
            raise CrmNotFoundError("Invitation not found.")

        if inv.get("status") in {"Accepted", "Revoked"}:
            raise CrmValidationError(
                f"Cannot resend an invitation with status '{inv.get('status')}'."
            )

        new_token = secrets.token_urlsafe(32)
        new_expiry = _utc_iso(_utc_now() + timedelta(days=expires_in_days))
        email_sent, delivery_status, delivery_note = _deliver_invitation_email(
            smtp_config=self.smtp_config,
            recipient_email=str(inv["email"]),
            recipient_name=str(inv.get("full_name") or ""),
            role=str(inv.get("role") or "Member"),
            token=new_token,
            inviter_name=actor_name,
            expires_at=new_expiry,
        )
        updated = repo.update_invitation(
            self.workspace_id,
            iid,
            {
                "token": new_token,
                "status": "Pending",
                "expires_at": new_expiry,
                "email_sent": email_sent,
                "email_delivery_status": delivery_status,
                "resend_count": int(inv.get("resend_count") or 0) + 1,
            },
        )
        self._record_audit(
            repo,
            actor_member_id=actor_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action="invitation.resent",
            target_type="invitation",
            target_id=iid,
            target_label=str(inv.get("email")),
            details={
                "email_sent": email_sent,
                "email_delivery_status": delivery_status,
            },
        )
        return {"data": updated, "delivery_message": delivery_note}

    def revoke_invitation(self, invitation_id: str) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, _ = self._authorize(repo, "edit")
        iid = _validate_uuid(invitation_id, "invitation_id")
        inv = repo.get_invitation(self.workspace_id, iid)
        if not inv:
            raise CrmNotFoundError("Invitation not found.")
        if inv.get("status") != "Pending":
            raise CrmValidationError(
                "Only Pending invitations can be revoked."
            )

        updated = repo.update_invitation(
            self.workspace_id,
            iid,
            {"status": "Revoked", "revoked_at": _utc_iso()},
        )
        self._record_audit(
            repo,
            actor_member_id=actor_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action="invitation.revoked",
            target_type="invitation",
            target_id=iid,
            target_label=str(inv.get("email")),
            details={"role": inv.get("role")},
        )
        return {"data": updated}

    def accept_invitation(self, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repo()
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        token = _clean_text(data.get("token"), "token", 300, required=True)
        inv = repo.find_invitation_by_token(self.workspace_id, token)
        if not inv:
            raise CrmNotFoundError("Invitation token is invalid for this workspace.")

        status = str(inv.get("status") or "")
        if status == "Revoked":
            raise CrmValidationError("This invitation has been revoked.")
        if status == "Accepted":
            raise CrmConflictError("This invitation has already been accepted.")

        exp = _parse_iso_dt(inv.get("expires_at"))
        if status == "Expired" or (exp is not None and exp <= _utc_now()):
            if status == "Pending":
                repo.update_invitation(
                    self.workspace_id, str(inv["id"]), {"status": "Expired"}
                )
            raise CrmValidationError("This invitation has expired.")

        email = str(inv["email"]).strip().lower()
        if repo.find_member_by_email(self.workspace_id, email):
            raise CrmConflictError("A member with this email already exists in the workspace.")

        full_name = (
            _clean_text(data.get("full_name"), "full_name", 200)
            or str(inv.get("full_name") or "").strip()
            or email.split("@")[0]
        )
        job_title = _clean_text(data.get("job_title"), "job_title", 150)

        now_iso = _utc_iso()
        member = repo.create_member(
            self.workspace_id,
            {
                "full_name": full_name,
                "email": email,
                "job_title": job_title,
                "phone": "",
                "role": str(inv.get("role") or "Member"),
                "team_id": inv.get("team_id"),
                "status": "Active",
                "joined_at": now_iso,
            },
        )
        updated_inv = repo.update_invitation(
            self.workspace_id,
            str(inv["id"]),
            {"status": "Accepted", "accepted_at": now_iso},
        )

        self._record_audit(
            repo,
            actor_member_id=str(member["id"]),
            actor_name=full_name,
            actor_role=str(member.get("role") or "Member"),
            action="invitation.accepted",
            target_type="invitation",
            target_id=str(inv["id"]),
            target_label=email,
            details={"member_id": member["id"], "role": member["role"]},
        )
        return {"data": {"member": member, "invitation": updated_inv}}

    # ------------------------------------------------------------------
    # Teams & Departments
    # ------------------------------------------------------------------
    def list_teams(self) -> dict[str, Any]:
        repo = self._require_repo()
        self._authorize(repo, "view")
        teams, ready = repo.list_teams(self.workspace_id)
        members, _ = repo.list_members(self.workspace_id)
        member_map = {str(m["id"]): m for m in members}

        enriched = []
        for team in teams:
            tid = str(team["id"])
            team_members = [m for m in members if str(m.get("team_id") or "") == tid]
            lead = member_map.get(str(team.get("lead_member_id") or ""))
            enriched.append(
                {
                    **team,
                    "lead_name": lead.get("full_name") if lead else None,
                    "member_count": len(team_members),
                    "members": [
                        {
                            "id": m["id"],
                            "full_name": m["full_name"],
                            "email": m["email"],
                            "role": m["role"],
                            "status": m["status"],
                        }
                        for m in team_members
                    ],
                }
            )
        return {"data": enriched, "meta": {"total": len(enriched), "persistence_ready": ready}}

    def create_team(self, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, _ = self._authorize(repo, "create")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        name = _clean_text(data.get("name"), "name", 150, required=True)
        if repo.find_team_by_name(self.workspace_id, name):
            raise CrmConflictError(f"A team named '{name}' already exists in this workspace.")

        lead_id: str | None = None
        if data.get("lead_member_id") is not None and str(data.get("lead_member_id")).strip() != "":
            lead_id = _validate_uuid(data.get("lead_member_id"), "lead_member_id")
            if not repo.get_member(self.workspace_id, lead_id):
                raise CrmValidationError(
                    "Team lead must be an existing member of this workspace."
                )

        member_ids = self._validate_member_id_list(repo, data.get("member_ids"))

        created = repo.create_team(
            self.workspace_id,
            {
                "name": name,
                "department": _clean_text(data.get("department"), "department", 150),
                "description": _clean_text(data.get("description"), "description", 1000),
                "lead_member_id": lead_id,
            },
        )
        tid = str(created["id"])
        for mid in member_ids:
            repo.update_member(self.workspace_id, mid, {"team_id": tid})

        self._record_audit(
            repo,
            actor_member_id=actor_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action="team.created",
            target_type="team",
            target_id=tid,
            target_label=name,
            details={"lead_member_id": lead_id, "assigned_count": len(member_ids)},
        )
        return {"data": created}

    def update_team(self, team_id: str, data: dict[str, Any]) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, _ = self._authorize(repo, "edit")
        tid = _validate_uuid(team_id, "team_id")
        if not isinstance(data, dict):
            raise CrmValidationError("Request body must be a JSON object.")

        current = repo.get_team(self.workspace_id, tid)
        if not current:
            raise CrmNotFoundError("Team not found.")

        payload: dict[str, Any] = {}
        if "name" in data:
            next_name = _clean_text(data.get("name"), "name", 150, required=True)
            dup = repo.find_team_by_name(self.workspace_id, next_name)
            if dup and str(dup["id"]) != tid:
                raise CrmConflictError(f"Another team named '{next_name}' already exists.")
            payload["name"] = next_name
        if "department" in data:
            payload["department"] = _clean_text(data.get("department"), "department", 150)
        if "description" in data:
            payload["description"] = _clean_text(data.get("description"), "description", 1000)
        if "lead_member_id" in data:
            raw_lead = data.get("lead_member_id")
            if raw_lead is None or str(raw_lead).strip() == "":
                payload["lead_member_id"] = None
            else:
                lead_id = _validate_uuid(raw_lead, "lead_member_id")
                if not repo.get_member(self.workspace_id, lead_id):
                    raise CrmValidationError(
                        "Team lead must belong to this workspace."
                    )
                payload["lead_member_id"] = lead_id

        updated = repo.update_team(self.workspace_id, tid, payload) if payload else current

        if "member_ids" in data:
            desired_ids = set(self._validate_member_id_list(repo, data.get("member_ids")))
            members, _ = repo.list_members(self.workspace_id)
            for m in members:
                mid = str(m["id"])
                in_team = str(m.get("team_id") or "") == tid
                if mid in desired_ids and not in_team:
                    repo.update_member(self.workspace_id, mid, {"team_id": tid})
                elif in_team and mid not in desired_ids:
                    repo.update_member(self.workspace_id, mid, {"team_id": None})

        self._record_audit(
            repo,
            actor_member_id=actor_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action="team.updated",
            target_type="team",
            target_id=tid,
            target_label=str((updated or current).get("name")),
            details={"fields": list(data.keys())},
        )
        return {"data": updated}

    def delete_team(self, team_id: str) -> dict[str, Any]:
        repo = self._require_repo()
        actor_role, actor_id, actor_name, _ = self._authorize(repo, "delete")
        tid = _validate_uuid(team_id, "team_id")
        current = repo.get_team(self.workspace_id, tid)
        if not current:
            raise CrmNotFoundError("Team not found.")
        if not repo.delete_team(self.workspace_id, tid):
            raise CrmNotFoundError("Team not found.")

        self._record_audit(
            repo,
            actor_member_id=actor_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action="team.deleted",
            target_type="team",
            target_id=tid,
            target_label=str(current.get("name")),
            details={},
        )
        return {"deleted": True}

    def _validate_member_id_list(
        self, repo: TeamRepository, raw: Any
    ) -> list[str]:
        if raw is None:
            return []
        if not isinstance(raw, list):
            raise CrmValidationError("member_ids must be a list of member UUIDs.")
        validated: list[str] = []
        for idx, item in enumerate(raw, start=1):
            mid = _validate_uuid(item, f"member_ids[{idx}]")
            if not repo.get_member(self.workspace_id, mid):
                raise CrmValidationError(
                    "All assigned team members must belong to this workspace."
                )
            if mid not in validated:
                validated.append(mid)
        return validated

    # ------------------------------------------------------------------
    # Audit Logs
    # ------------------------------------------------------------------
    def list_activity_logs(
        self,
        *,
        action: str = "",
        target_type: str = "",
        page: int = 1,
        per_page: int = 50,
    ) -> dict[str, Any]:
        if page < 1:
            raise CrmValidationError("page must be at least 1.")
        if per_page < 1 or per_page > 100:
            raise CrmValidationError("per_page must be between 1 and 100.")

        repo = self._require_repo()
        self._authorize(repo, "view")
        logs, ready = repo.list_activity_logs(self.workspace_id)

        act_filter = action.strip().lower()
        target_filter = target_type.strip().lower()
        filtered = []
        for log in logs:
            if act_filter and act_filter not in str(log.get("action") or "").lower():
                continue
            if target_filter and str(log.get("target_type") or "").lower() != target_filter:
                continue
            filtered.append(log)

        total = len(filtered)
        start = (page - 1) * per_page
        return {
            "data": filtered[start : start + per_page],
            "meta": {"page": page, "per_page": per_page, "total": total, "persistence_ready": ready},
        }
