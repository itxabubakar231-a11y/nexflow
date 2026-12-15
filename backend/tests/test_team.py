from datetime import datetime, timedelta, timezone
import uuid

from app import create_app
from app.supabase_client import SchemaNotInitializedError
from app.team.service import TeamService


class InMemoryTeamRepository:
    def __init__(self, *, persistence_ready: bool = True):
        self.persistence_ready = persistence_ready
        self.members_by_ws: dict[str, dict[str, dict]] = {}
        self.teams_by_ws: dict[str, dict[str, dict]] = {}
        self.invitations_by_ws: dict[str, dict[str, dict]] = {}
        self.permissions_by_ws: dict[str, dict[tuple[str, str], dict]] = {}
        self.logs_by_ws: dict[str, list[dict]] = {}

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    def list_members(self, workspace_id: str) -> tuple[list[dict], bool]:
        if not self.persistence_ready:
            return [], False
        return [dict(r) for r in self.members_by_ws.get(workspace_id, {}).values()], True

    def get_member(self, workspace_id: str, member_id: str) -> dict | None:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'team_members' missing.")
        row = self.members_by_ws.get(workspace_id, {}).get(member_id)
        return dict(row) if row else None

    def find_member_by_email(self, workspace_id: str, email: str) -> dict | None:
        low = email.strip().lower()
        for row in self.members_by_ws.get(workspace_id, {}).values():
            if str(row.get("email") or "").strip().lower() == low:
                return dict(row)
        return None

    def create_member(self, workspace_id: str, payload: dict) -> dict:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'team_members' missing.")
        mid = str(uuid.uuid4())
        now = self._now()
        row = {**payload, "id": mid, "workspace_id": workspace_id, "created_at": now, "updated_at": now}
        self.members_by_ws.setdefault(workspace_id, {})[mid] = row
        return dict(row)

    def update_member(self, workspace_id: str, member_id: str, payload: dict) -> dict | None:
        ws = self.members_by_ws.get(workspace_id, {})
        existing = ws.get(member_id)
        if not existing:
            return None
        updated = {**existing, **payload, "updated_at": self._now()}
        ws[member_id] = updated
        return dict(updated)

    def delete_member(self, workspace_id: str, member_id: str) -> bool:
        ws = self.members_by_ws.get(workspace_id, {})
        removed = ws.pop(member_id, None) is not None
        if removed:
            for team in self.teams_by_ws.get(workspace_id, {}).values():
                if team.get("lead_member_id") == member_id:
                    team["lead_member_id"] = None
        return removed

    def list_teams(self, workspace_id: str) -> tuple[list[dict], bool]:
        if not self.persistence_ready:
            return [], False
        return [dict(r) for r in self.teams_by_ws.get(workspace_id, {}).values()], True

    def get_team(self, workspace_id: str, team_id: str) -> dict | None:
        row = self.teams_by_ws.get(workspace_id, {}).get(team_id)
        return dict(row) if row else None

    def find_team_by_name(self, workspace_id: str, name: str) -> dict | None:
        low = name.strip().lower()
        for row in self.teams_by_ws.get(workspace_id, {}).values():
            if str(row.get("name") or "").strip().lower() == low:
                return dict(row)
        return None

    def create_team(self, workspace_id: str, payload: dict) -> dict:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'teams' missing.")
        tid = str(uuid.uuid4())
        now = self._now()
        row = {**payload, "id": tid, "workspace_id": workspace_id, "created_at": now, "updated_at": now}
        self.teams_by_ws.setdefault(workspace_id, {})[tid] = row
        return dict(row)

    def update_team(self, workspace_id: str, team_id: str, payload: dict) -> dict | None:
        ws = self.teams_by_ws.get(workspace_id, {})
        existing = ws.get(team_id)
        if not existing:
            return None
        updated = {**existing, **payload, "updated_at": self._now()}
        ws[team_id] = updated
        return dict(updated)

    def delete_team(self, workspace_id: str, team_id: str) -> bool:
        removed = self.teams_by_ws.get(workspace_id, {}).pop(team_id, None) is not None
        if removed:
            for m in self.members_by_ws.get(workspace_id, {}).values():
                if m.get("team_id") == team_id:
                    m["team_id"] = None
        return removed

    def list_invitations(self, workspace_id: str) -> tuple[list[dict], bool]:
        if not self.persistence_ready:
            return [], False
        return [dict(r) for r in self.invitations_by_ws.get(workspace_id, {}).values()], True

    def get_invitation(self, workspace_id: str, invitation_id: str) -> dict | None:
        row = self.invitations_by_ws.get(workspace_id, {}).get(invitation_id)
        return dict(row) if row else None

    def find_pending_invitation_by_email(self, workspace_id: str, email: str) -> dict | None:
        low = email.strip().lower()
        for row in self.invitations_by_ws.get(workspace_id, {}).values():
            if row.get("status") == "Pending" and str(row.get("email") or "").lower() == low:
                return dict(row)
        return None

    def find_invitation_by_token(self, workspace_id: str, token: str) -> dict | None:
        for row in self.invitations_by_ws.get(workspace_id, {}).values():
            if row.get("token") == token:
                return dict(row)
        return None

    def create_invitation(self, workspace_id: str, payload: dict) -> dict:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'team_invitations' missing.")
        iid = str(uuid.uuid4())
        now = self._now()
        row = {**payload, "id": iid, "workspace_id": workspace_id, "created_at": now, "updated_at": now}
        self.invitations_by_ws.setdefault(workspace_id, {})[iid] = row
        return dict(row)

    def update_invitation(self, workspace_id: str, invitation_id: str, payload: dict) -> dict | None:
        ws = self.invitations_by_ws.get(workspace_id, {})
        existing = ws.get(invitation_id)
        if not existing:
            return None
        updated = {**existing, **payload, "updated_at": self._now()}
        ws[invitation_id] = updated
        return dict(updated)

    def list_permission_overrides(self, workspace_id: str) -> tuple[list[dict], bool]:
        if not self.persistence_ready:
            return [], False
        return [dict(v) for v in self.permissions_by_ws.get(workspace_id, {}).values()], True

    def save_permission_override(
        self, workspace_id: str, role: str, module_key: str, payload: dict[str, bool]
    ) -> dict:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'team_role_permissions' missing.")
        ws = self.permissions_by_ws.setdefault(workspace_id, {})
        now = self._now()
        row = {
            "id": str(uuid.uuid4()),
            "workspace_id": workspace_id,
            "role": role,
            "module_key": module_key,
            **payload,
            "created_at": now,
            "updated_at": now,
        }
        ws[(role, module_key)] = row
        return dict(row)

    def list_activity_logs(self, workspace_id: str) -> tuple[list[dict], bool]:
        if not self.persistence_ready:
            return [], False
        rows = list(self.logs_by_ws.get(workspace_id, []))
        rows.reverse()
        return rows, True

    def create_activity_log(self, workspace_id: str, payload: dict) -> dict:
        row = {**payload, "id": str(uuid.uuid4()), "workspace_id": workspace_id, "created_at": self._now()}
        self.logs_by_ws.setdefault(workspace_id, []).append(row)
        return dict(row)


def _patch_team_app(monkeypatch, repo=None, auth_token=""):
    repo = repo or InMemoryTeamRepository()

    def fake_from_app_config(
        cls,
        config,
        requested_workspace_id=None,
        requested_role=None,
        requested_actor_id=None,
        requested_actor_name=None,
        auth_header=None,
    ):
        cls.verify_request_auth(config, auth_header)
        from app.customers.service import CrmValidationError
        from app.rbac import resolve_role
        from app.supabase_client import DEFAULT_WORKSPACE_ID, resolve_workspace_id

        role = resolve_role(requested_role, default="Owner")
        actor_id = requested_actor_id.strip() if requested_actor_id else None
        try:
            ws = resolve_workspace_id(
                requested_workspace_id,
                str(config.get("DEFAULT_WORKSPACE_ID", DEFAULT_WORKSPACE_ID)),
            )
        except ValueError as exc:
            raise CrmValidationError("X-Workspace-Id must be a valid UUID.") from exc

        return cls(
            repository=repo,
            workspace_id=ws,
            supabase_configured=True,
            actor_role=role,
            actor_member_id=actor_id,
            actor_name=requested_actor_name or "Workspace Admin",
            smtp_config={},
        )

    monkeypatch.setattr(TeamService, "from_app_config", classmethod(fake_from_app_config))
    app = create_app()
    app.config["TESTING"] = True
    app.config["TEAM_AUTH_TOKEN"] = auth_token
    return app.test_client(), repo


def test_team_members_crud_teams_and_last_owner_protection(monkeypatch):
    client, _ = _patch_team_app(monkeypatch)

    # Create Owner and Member
    owner_res = client.post(
        "/api/team/members",
        json={"full_name": "Amna Mirza", "email": "amna@nexflow.io", "role": "Owner", "job_title": "Founder"},
    )
    assert owner_res.status_code == 201
    owner_id = owner_res.get_json()["data"]["id"]

    # Last owner protection: cannot demote, deactivate, or delete the only active Owner
    assert (
        client.patch(f"/api/team/members/{owner_id}", json={"role": "Admin"}).status_code == 409
    )
    assert (
        client.patch(f"/api/team/members/{owner_id}", json={"status": "Inactive"}).status_code == 409
    )
    assert client.delete(f"/api/team/members/{owner_id}").status_code == 409

    # Create a team with owner as lead and assign second member
    mem_res = client.post(
        "/api/team/members",
        json={"full_name": "Zain Ali", "email": "zain@nexflow.io", "role": "Manager"},
    )
    assert mem_res.status_code == 201
    mem_id = mem_res.get_json()["data"]["id"]

    team_res = client.post(
        "/api/team/teams",
        json={
            "name": "Engineering",
            "department": "Product & Tech",
            "lead_member_id": owner_id,
            "member_ids": [owner_id, mem_id],
        },
    )
    assert team_res.status_code == 201
    team_id = team_res.get_json()["data"]["id"]

    # Filter members by team and verify enrichment
    dir_res = client.get(f"/api/team/members?team_id={team_id}")
    assert dir_res.status_code == 200
    assert dir_res.get_json()["meta"]["total"] == 2
    assert all(m["team_name"] == "Engineering" for m in dir_res.get_json()["data"])

    # Deactivate and reactivate Manager
    assert client.patch(f"/api/team/members/{mem_id}", json={"status": "Inactive"}).status_code == 200
    assert client.patch(f"/api/team/members/{mem_id}", json={"status": "Active"}).status_code == 200

    # Activity logs captured member, team, and status updates
    logs = client.get("/api/team/activity").get_json()["data"]
    actions = {row["action"] for row in logs}
    assert {"member.added", "team.created", "member.deactivated", "member.reactivated"}.issubset(actions)


def test_team_invitations_expiry_revoke_resend_and_accept(monkeypatch):
    client, repo = _patch_team_app(monkeypatch)
    ws = "00000000-0000-0000-0000-000000000001"

    # Invite user -> honest unconfigured email status + unique token
    inv_res = client.post(
        "/api/team/invitations",
        json={"email": "noor@nexflow.io", "full_name": "Noor Fatima", "role": "Member"},
    )
    assert inv_res.status_code == 201
    inv_data = inv_res.get_json()["data"]
    assert inv_data["email_sent"] is False
    assert inv_data["email_delivery_status"] == "not_configured"
    assert len(inv_data["token"]) >= 32

    # Duplicate pending invitation blocked
    dup_res = client.post(
        "/api/team/invitations",
        json={"email": "noor@nexflow.io", "role": "Viewer"},
    )
    assert dup_res.status_code == 409

    # Accept invitation creates active workspace member
    acc_res = client.post(
        "/api/team/invitations/accept",
        json={"token": inv_data["token"], "job_title": "Operations Specialist"},
    )
    assert acc_res.status_code == 201
    assert acc_res.get_json()["data"]["member"]["role"] == "Member"
    assert acc_res.get_json()["data"]["invitation"]["status"] == "Accepted"

    # Re-accepting used token fails
    assert (
        client.post("/api/team/invitations/accept", json={"token": inv_data["token"]}).status_code == 409
    )

    # Expired invitation auto-marks Expired and rejects accept, then Resend restores Pending
    inv2 = client.post(
        "/api/team/invitations",
        json={"email": "tariq@nexflow.io", "role": "Viewer"},
    ).get_json()["data"]
    repo.update_invitation(
        ws,
        inv2["id"],
        {"expires_at": (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")},
    )
    listed = client.get("/api/team/invitations").get_json()["data"]
    assert next(i for i in listed if i["id"] == inv2["id"])["status"] == "Expired"
    assert client.post("/api/team/invitations/accept", json={"token": inv2["token"]}).status_code == 400

    resent = client.post(f"/api/team/invitations/{inv2['id']}/resend").get_json()["data"]
    assert resent["status"] == "Pending"
    assert resent["resend_count"] == 1

    # Revoke invitation blocks acceptance
    revoked = client.post(f"/api/team/invitations/{inv2['id']}/revoke").get_json()["data"]
    assert revoked["status"] == "Revoked"
    assert client.post("/api/team/invitations/accept", json={"token": resent["token"]}).status_code == 400


def test_team_rbac_escalation_prevention_and_workspace_isolation(monkeypatch):
    client, _ = _patch_team_app(monkeypatch, auth_token="team-token")
    ws_a = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    ws_b = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"

    # Missing token -> 401
    assert client.get("/api/team/overview", headers={"X-Workspace-Id": ws_a}).status_code == 401

    auth_a = {"Authorization": "Bearer team-token", "X-Workspace-Id": ws_a}
    member_a = client.post(
        "/api/team/members",
        headers=auth_a,
        json={"full_name": "Member A", "email": "mema@ws-a.io", "role": "Member"},
    ).get_json()["data"]

    # Member A cannot self-elevate to Owner or edit RBAC matrix -> 403
    elevate = client.patch(
        f"/api/team/members/{member_a['id']}",
        headers={**auth_a, "X-Actor-Id": member_a["id"]},
        json={"role": "Owner"},
    )
    assert elevate.status_code == 403

    # Viewer cannot invite or create teams -> 403
    assert (
        client.post(
            "/api/team/teams",
            headers={**auth_a, "X-User-Role": "Viewer"},
            json={"name": "Blocked Team"},
        ).status_code
        == 403
    )

    # Admin can customize Viewer permission on tasks, but cannot restrict Owner
    assert (
        client.put(
            "/api/team/permissions",
            headers={**auth_a, "X-User-Role": "Owner"},
            json={"updates": [{"role": "Owner", "module_key": "finance", "can_view": False}]},
        ).status_code
        == 403
    )
    perm_ok = client.put(
        "/api/team/permissions",
        headers={**auth_a, "X-User-Role": "Admin"},
        json={
            "updates": [
                {
                    "role": "Viewer",
                    "module_key": "tasks",
                    "can_view": True,
                    "can_create": True,
                    "can_edit": False,
                    "can_delete": False,
                    "can_manage": False,
                }
            ]
        },
    )
    assert perm_ok.status_code == 200
    assert perm_ok.get_json()["matrix"]["Viewer"]["tasks"]["can_create"] is True

    # Workspace B cannot see Workspace A members or add them to a Workspace B team
    auth_b = {"Authorization": "Bearer team-token", "X-Workspace-Id": ws_b}
    assert client.get(f"/api/team/members/{member_a['id']}", headers=auth_b).status_code == 404
    cross_team = client.post(
        "/api/team/teams",
        headers=auth_b,
        json={"name": "WS-B Ops", "member_ids": [member_a["id"]]},
    )
    assert cross_team.status_code == 400
