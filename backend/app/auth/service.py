from datetime import datetime, timezone
from typing import Any

from app.auth.repository import AuthRepository, SupabaseAuthRepository
from app.auth.verifier import VerifiedAuthUser
from app.customers.service import CrmValidationError, _clean_text, _validate_uuid
from app.rbac import build_effective_matrix, resolve_role
from app.supabase_client import (
    DEFAULT_WORKSPACE_ID,
    DatabaseUnavailableError,
    SchemaNotInitializedError,
    is_supabase_configured,
    resolve_supabase_key,
)


class AuthMembershipError(Exception):
    """Raised when an authenticated user lacks active workspace access (403)."""

    def __init__(self, message: str, *, code: str = "forbidden", status_code: int = 403):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_ts(value: Any) -> datetime | None:
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


class AuthService:
    """Resolves Supabase Auth users into NexFlow workspaces and RBAC permissions."""

    def __init__(
        self,
        *,
        repository: AuthRepository | None,
        supabase_configured: bool,
        default_workspace_id: str = DEFAULT_WORKSPACE_ID,
    ):
        self.repository = repository
        self.supabase_configured = supabase_configured
        self.default_workspace_id = default_workspace_id

    @classmethod
    def from_app_config(cls, config: dict[str, Any]) -> "AuthService":
        supabase_url = str(config.get("SUPABASE_URL", "")).strip()
        api_key = resolve_supabase_key(config)
        configured = is_supabase_configured(supabase_url, api_key)
        default_ws = str(config.get("DEFAULT_WORKSPACE_ID", DEFAULT_WORKSPACE_ID)).strip()
        repo = (
            SupabaseAuthRepository(supabase_url=supabase_url, api_key=api_key)
            if configured
            else None
        )
        return cls(
            repository=repo,
            supabase_configured=configured,
            default_workspace_id=default_ws or DEFAULT_WORKSPACE_ID,
        )

    def _require_repo(self) -> AuthRepository:
        if not self.supabase_configured or self.repository is None:
            raise DatabaseUnavailableError(
                "Supabase PostgreSQL is not configured. Configure SUPABASE_URL and "
                "SUPABASE_SECRET_KEY in backend/.env."
            )
        return self.repository

    def _sync_email_links(
        self, repo: AuthRepository, verified_user: VerifiedAuthUser
    ) -> list[dict[str, Any]]:
        linked = repo.list_members_by_auth_user(verified_user.auth_user_id)
        linked_keys = {
            (str(m.get("workspace_id")), str(m.get("id")))
            for m in linked
        }

        by_email = repo.find_members_by_email(verified_user.email)
        for candidate in by_email:
            key = (str(candidate.get("workspace_id")), str(candidate.get("id")))
            if key in linked_keys:
                continue
            existing_auth = candidate.get("auth_user_id")
            if existing_auth is None and str(candidate.get("status")) == "Active":
                updated = repo.link_member_auth_user(
                    str(candidate["id"]),
                    str(candidate["workspace_id"]),
                    verified_user.auth_user_id,
                )
                linked.append(updated or {**candidate, "auth_user_id": verified_user.auth_user_id})
                linked_keys.add(key)

        return linked

    def _build_auth_me(
        self,
        repo: AuthRepository,
        verified_user: VerifiedAuthUser,
        active_memberships: list[dict[str, Any]],
        selected_member: dict[str, Any],
    ) -> dict[str, Any]:
        workspace_id = str(selected_member["workspace_id"])
        ws_ids = list({str(m["workspace_id"]) for m in active_memberships})
        ws_rows = repo.list_workspaces_by_ids(ws_ids)
        ws_names = {str(w["id"]): str(w.get("name") or "NexFlow Workspace") for w in ws_rows}

        workspaces_summary = [
            {
                "id": str(m["workspace_id"]),
                "name": ws_names.get(
                    str(m["workspace_id"]),
                    "NexFlow Workspace"
                    if str(m["workspace_id"]) == self.default_workspace_id
                    else f"Workspace {str(m['workspace_id'])[:8]}",
                ),
                "role": resolve_role(str(m.get("role") or "Member"), default="Member"),
                "status": str(m.get("status") or "Active"),
            }
            for m in active_memberships
        ]

        role = resolve_role(str(selected_member.get("role") or "Member"), default="Member")
        overrides = repo.list_permission_overrides(workspace_id)
        matrix = build_effective_matrix(overrides)

        member_payload = {
            **selected_member,
            "team_name": selected_member.get("team_name"),
            "department": selected_member.get("department"),
        }

        return {
            "auth_user_id": verified_user.auth_user_id,
            "email": verified_user.email,
            "full_name": str(selected_member.get("full_name") or verified_user.full_name),
            "workspace_id": workspace_id,
            "workspace_name": ws_names.get(workspace_id, "NexFlow Workspace"),
            "workspaces": workspaces_summary,
            "member": member_payload,
            "role": role,
            "permissions": matrix.get(role, matrix["Viewer"]),
            "authenticated": True,
        }

    def resolve_context(
        self,
        verified_user: VerifiedAuthUser,
        requested_workspace_id: str | None = None,
    ) -> dict[str, Any]:
        repo = self._require_repo()

        target_workspace_id: str | None = None
        if requested_workspace_id and requested_workspace_id.strip():
            target_workspace_id = _validate_uuid(requested_workspace_id, "X-Workspace-Id")

        memberships = self._sync_email_links(repo, verified_user)
        active = [m for m in memberships if str(m.get("status")) == "Active"]

        if memberships and not active:
            raise AuthMembershipError(
                "Your workspace membership is inactive. Contact a workspace Owner or Admin.",
                code="forbidden",
                status_code=403,
            )

        if not active:
            raise AuthMembershipError(
                "No NexFlow workspace membership found for this user.",
                code="membership_required",
                status_code=403,
            )

        selected: dict[str, Any] | None = None
        if target_workspace_id:
            for item in active:
                if str(item.get("workspace_id")) == target_workspace_id:
                    selected = item
                    break
            if selected is None:
                raise AuthMembershipError(
                    "You do not have active membership in the requested workspace.",
                    code="forbidden",
                    status_code=403,
                )
        else:
            selected = active[0]

        return self._build_auth_me(repo, verified_user, active, selected)

    def _accept_invitation_record(
        self,
        repo: AuthRepository,
        verified_user: VerifiedAuthUser,
        invitation: dict[str, Any],
        full_name_override: str | None = None,
    ) -> str:
        status = str(invitation.get("status") or "")
        if status != "Pending":
            raise CrmValidationError(f"Invitation cannot be accepted (status: {status}).")

        expires_dt = _parse_ts(invitation.get("expires_at"))
        if expires_dt and expires_dt <= datetime.now(timezone.utc):
            raise CrmValidationError("This invitation has expired.")

        inv_email = str(invitation.get("email") or "").strip().lower()
        if inv_email != verified_user.email:
            raise AuthMembershipError(
                "This invitation belongs to a different email address.",
                code="forbidden",
                status_code=403,
            )

        workspace_id = str(invitation["workspace_id"])
        role = resolve_role(str(invitation.get("role") or "Member"), default="Member")
        display_name = (
            _clean_text(full_name_override, "full_name", 150)
            or _clean_text(str(invitation.get("full_name") or ""), "full_name", 150)
            or verified_user.full_name
        )

        existing_ws_members = repo.list_workspace_members(workspace_id)
        existing_member = next(
            (
                m
                for m in existing_ws_members
                if str(m.get("auth_user_id") or "") == verified_user.auth_user_id
                or str(m.get("email") or "").strip().lower() == verified_user.email
            ),
            None,
        )

        now = _now_iso()
        if existing_member:
            if existing_member.get("auth_user_id") is None:
                repo.link_member_auth_user(
                    str(existing_member["id"]),
                    workspace_id,
                    verified_user.auth_user_id,
                )
        else:
            created = repo.create_member(
                {
                    "workspace_id": workspace_id,
                    "auth_user_id": verified_user.auth_user_id,
                    "full_name": display_name,
                    "email": verified_user.email,
                    "role": role,
                    "team_id": invitation.get("team_id"),
                    "status": "Active",
                    "joined_at": now,
                    "last_active_at": now,
                }
            )
            repo.append_activity(
                {
                    "workspace_id": workspace_id,
                    "actor_member_id": created.get("id"),
                    "actor_name": display_name,
                    "actor_role": role,
                    "action": "invitation.accepted",
                    "target_type": "invitation",
                    "target_id": invitation.get("id"),
                    "target_label": verified_user.email,
                    "details": {"role": role, "via": "supabase_auth"},
                }
            )

        repo.mark_invitation_accepted(str(invitation["id"]), workspace_id, now)
        return workspace_id

    def bootstrap_user(
        self,
        verified_user: VerifiedAuthUser,
        *,
        full_name: str | None = None,
        workspace_name: str | None = None,
        invite_token: str | None = None,
    ) -> dict[str, Any]:
        repo = self._require_repo()

        cleaned_token = (invite_token or "").strip()
        if cleaned_token:
            return self.accept_invitation(
                verified_user,
                cleaned_token,
                full_name_override=full_name,
            )

        try:
            return self.resolve_context(verified_user)
        except AuthMembershipError as exc:
            if exc.code != "membership_required":
                raise

        # Auto-accept any matching active invitation by verified email.
        pending_invites = repo.find_pending_invitations_by_email(verified_user.email)
        now_dt = datetime.now(timezone.utc)
        for invite in pending_invites:
            expires_dt = _parse_ts(invite.get("expires_at"))
            if expires_dt and expires_dt <= now_dt:
                continue
            target_ws = self._accept_invitation_record(
                repo, verified_user, invite, full_name_override=full_name
            )
            return self.resolve_context(verified_user, requested_workspace_id=target_ws)

        display_name = (
            _clean_text(full_name, "full_name", 150)
            or verified_user.full_name
            or verified_user.email.split("@", 1)[0]
        )

        # If default workspace has no active Owner yet, link founding user there to preserve existing data.
        default_members = repo.list_workspace_members(self.default_workspace_id)
        has_active_owner = any(
            str(m.get("role")) == "Owner" and str(m.get("status")) == "Active"
            for m in default_members
        )
        now = _now_iso()

        if not has_active_owner:
            target_workspace_id = self.default_workspace_id
            created = repo.create_member(
                {
                    "workspace_id": target_workspace_id,
                    "auth_user_id": verified_user.auth_user_id,
                    "full_name": display_name,
                    "email": verified_user.email,
                    "role": "Owner",
                    "status": "Active",
                    "joined_at": now,
                    "last_active_at": now,
                }
            )
        else:
            ws_label = (
                _clean_text(workspace_name, "workspace_name", 120)
                or _clean_text(verified_user.workspace_name, "workspace_name", 120)
                or f"{display_name}'s Workspace"
            )
            try:
                workspace = repo.create_workspace(ws_label, verified_user.auth_user_id)
            except SchemaNotInitializedError:
                raise
            target_workspace_id = str(workspace["id"])
            created = repo.create_member(
                {
                    "workspace_id": target_workspace_id,
                    "auth_user_id": verified_user.auth_user_id,
                    "full_name": display_name,
                    "email": verified_user.email,
                    "role": "Owner",
                    "status": "Active",
                    "joined_at": now,
                    "last_active_at": now,
                }
            )

        repo.append_activity(
            {
                "workspace_id": target_workspace_id,
                "actor_member_id": created.get("id"),
                "actor_name": display_name,
                "actor_role": "Owner",
                "action": "workspace.bootstrapped",
                "target_type": "member",
                "target_id": created.get("id"),
                "target_label": verified_user.email,
                "details": {"role": "Owner"},
            }
        )

        return self.resolve_context(verified_user, requested_workspace_id=target_workspace_id)

    def accept_invitation(
        self,
        verified_user: VerifiedAuthUser,
        token: str,
        *,
        full_name_override: str | None = None,
    ) -> dict[str, Any]:
        repo = self._require_repo()
        cleaned = (token or "").strip()
        if not cleaned:
            raise CrmValidationError("Invitation token is required.")

        invitation = repo.find_pending_invitation_by_token(cleaned)
        if not invitation:
            raise CrmValidationError("Invalid or unknown invitation token.")

        target_ws = self._accept_invitation_record(
            repo, verified_user, invitation, full_name_override=full_name_override
        )
        return self.resolve_context(verified_user, requested_workspace_id=target_ws)
