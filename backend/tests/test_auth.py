from datetime import datetime, timedelta, timezone
from http import client as http_client
import json
from typing import Any
import uuid

from cryptography.hazmat.primitives.asymmetric import ec
import jwt

from app import create_app
from app.auth.repository import AuthRepository
from app.auth.service import AuthService
from app.auth.verifier import SupabaseJwtVerifier
from app.config import Config
from app.copilot.groq_client import CopilotProviderError, GroqChatClient
from app.supabase_client import DEFAULT_WORKSPACE_ID, DatabaseUnavailableError, SupabaseRestClient


def _make_es256_keys():
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    return private_key, public_key


def _mint_supabase_jwt(
    private_key,
    *,
    sub: str,
    email: str,
    issuer: str = "https://example.supabase.co/auth/v1",
    audience: str = "authenticated",
    expires_delta: timedelta = timedelta(minutes=30),
    user_metadata: dict[str, Any] | None = None,
) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": sub,
        "email": email,
        "aud": audience,
        "iss": issuer,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
        "user_metadata": user_metadata or {},
    }
    return jwt.encode(payload, private_key, algorithm="ES256", headers={"kid": "test-es256-kid"})


class InMemoryAuthRepository:
    def __init__(self):
        self.workspaces: dict[str, dict[str, Any]] = {
            DEFAULT_WORKSPACE_ID: {
                "id": DEFAULT_WORKSPACE_ID,
                "name": "NexFlow Workspace",
                "slug": "nexflow-workspace",
                "owner_auth_user_id": None,
            }
        }
        self.members: list[dict[str, Any]] = []
        self.invitations: list[dict[str, Any]] = []
        self.overrides: list[dict[str, Any]] = []
        self.activities: list[dict[str, Any]] = []

    def list_members_by_auth_user(self, auth_user_id: str) -> list[dict[str, Any]]:
        return [m for m in self.members if m.get("auth_user_id") == auth_user_id]

    def find_members_by_email(self, email: str) -> list[dict[str, Any]]:
        target = email.strip().lower()
        return [m for m in self.members if str(m.get("email", "")).strip().lower() == target]

    def link_member_auth_user(
        self, member_id: str, workspace_id: str, auth_user_id: str
    ) -> dict[str, Any]:
        for member in self.members:
            if member["id"] == member_id and member["workspace_id"] == workspace_id:
                member["auth_user_id"] = auth_user_id
                return member
        return {}

    def get_workspace(self, workspace_id: str) -> dict[str, Any] | None:
        return self.workspaces.get(workspace_id)

    def list_workspaces_by_ids(self, workspace_ids: list[str]) -> list[dict[str, Any]]:
        return [self.workspaces[ws_id] for ws_id in workspace_ids if ws_id in self.workspaces]

    def create_workspace(self, name: str, owner_auth_user_id: str) -> dict[str, Any]:
        ws_id = str(uuid.uuid4())
        ws = {
            "id": ws_id,
            "name": name,
            "slug": name.lower().replace(" ", "-"),
            "owner_auth_user_id": owner_auth_user_id,
        }
        self.workspaces[ws_id] = ws
        return ws

    def list_workspace_members(self, workspace_id: str) -> list[dict[str, Any]]:
        return [m for m in self.members if m["workspace_id"] == workspace_id]

    def create_member(self, payload: dict[str, Any]) -> dict[str, Any]:
        row = {
            "id": str(uuid.uuid4()),
            "job_title": "",
            "phone": "",
            "team_id": None,
            "team_name": None,
            "department": None,
            "created_at": payload.get("joined_at", ""),
            "updated_at": payload.get("joined_at", ""),
            **payload,
        }
        self.members.append(row)
        return row

    def find_pending_invitation_by_token(self, token: str) -> dict[str, Any] | None:
        for inv in self.invitations:
            if inv.get("token") == token:
                return inv
        return None

    def find_pending_invitations_by_email(self, email: str) -> list[dict[str, Any]]:
        target = email.strip().lower()
        return [
            inv
            for inv in self.invitations
            if inv.get("status") == "Pending"
            and str(inv.get("email", "")).strip().lower() == target
        ]

    def mark_invitation_accepted(
        self, invitation_id: str, workspace_id: str, accepted_at: str
    ) -> None:
        for inv in self.invitations:
            if inv["id"] == invitation_id and inv["workspace_id"] == workspace_id:
                inv["status"] = "Accepted"
                inv["accepted_at"] = accepted_at

    def list_permission_overrides(self, workspace_id: str) -> list[dict[str, Any]]:
        return [o for o in self.overrides if o["workspace_id"] == workspace_id]

    def append_activity(self, payload: dict[str, Any]) -> None:
        self.activities.append(payload)


def _patch_jwks(monkeypatch, public_key):
    class FakeSigningKey:
        key = public_key

    class FakeJWKClient:
        def get_signing_key_from_jwt(self, token: str):
            return FakeSigningKey()

    monkeypatch.setattr(
        SupabaseJwtVerifier,
        "_get_jwks_client",
        lambda self: FakeJWKClient(),
    )


class AuthTestConfig(Config):
    SUPABASE_URL = "https://example.supabase.co"
    SUPABASE_SECRET_KEY = "sb_secret_test_key"
    AUTH_REQUIRED = True


def test_es256_jwt_verification_rejects_invalid_and_expired_tokens(monkeypatch):
    private_key, public_key = _make_es256_keys()
    other_private, _ = _make_es256_keys()
    _patch_jwks(monkeypatch, public_key)

    repo = InMemoryAuthRepository()
    monkeypatch.setattr(
        AuthService,
        "from_app_config",
        classmethod(lambda cls, cfg: cls(repository=repo, supabase_configured=True)),
    )

    app = create_app(AuthTestConfig)
    client = app.test_client()

    # Health check stays public
    assert client.get("/api/health").status_code == 200

    # Protected route rejects missing token
    res_missing = client.get("/api/dashboard/overview")
    assert res_missing.status_code == 401
    assert res_missing.get_json()["error"]["code"] == "unauthorized"

    # Reject malformed token
    res_bad = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer not-a-jwt"},
    )
    assert res_bad.status_code == 401

    # Reject token signed with wrong EC key
    sub = str(uuid.uuid4())
    forged = _mint_supabase_jwt(other_private, sub=sub, email="founder@nexflow.io")
    res_forged = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {forged}"},
    )
    assert res_forged.status_code == 401

    # Reject expired token cleanly
    expired = _mint_supabase_jwt(
        private_key,
        sub=sub,
        email="founder@nexflow.io",
        expires_delta=timedelta(minutes=-5),
    )
    res_expired = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {expired}"},
    )
    assert res_expired.status_code == 401
    assert "expired" in res_expired.get_json()["error"]["message"].lower()

    # Valid ES256 token on /api/auth/me before membership -> 403 membership_required
    valid = _mint_supabase_jwt(
        private_key,
        sub=sub,
        email="founder@nexflow.io",
        user_metadata={"full_name": "Alex Founder"},
    )
    res_unlinked = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {valid}"},
    )
    assert res_unlinked.status_code == 403
    assert res_unlinked.get_json()["error"]["code"] == "membership_required"

    # Bootstrap links founding user as Owner of default workspace
    res_boot = client.post(
        "/api/auth/bootstrap",
        json={"full_name": "Alex Founder"},
        headers={"Authorization": f"Bearer {valid}"},
    )
    assert res_boot.status_code == 200
    boot_data = res_boot.get_json()
    assert boot_data["authenticated"] is True
    assert boot_data["workspace_id"] == DEFAULT_WORKSPACE_ID
    assert boot_data["role"] == "Owner"
    assert boot_data["permissions"]["finance"]["can_view"] is True


def test_workspace_isolation_and_rbac_enforcement_across_modules(monkeypatch):
    private_key, public_key = _make_es256_keys()
    _patch_jwks(monkeypatch, public_key)

    repo = InMemoryAuthRepository()
    ws_other = str(uuid.uuid4())
    repo.workspaces[ws_other] = {"id": ws_other, "name": "Other Workspace"}

    viewer_sub = str(uuid.uuid4())
    repo.create_member(
        {
            "workspace_id": DEFAULT_WORKSPACE_ID,
            "auth_user_id": viewer_sub,
            "full_name": "Viewer User",
            "email": "viewer@nexflow.io",
            "role": "Viewer",
            "status": "Active",
            "joined_at": "2026-12-01T00:00:00Z",
        }
    )

    monkeypatch.setattr(
        AuthService,
        "from_app_config",
        classmethod(lambda cls, cfg: cls(repository=repo, supabase_configured=True)),
    )

    app = create_app(AuthTestConfig)
    client = app.test_client()

    viewer_jwt = _mint_supabase_jwt(private_key, sub=viewer_sub, email="viewer@nexflow.io")

    # Viewer cannot spoof X-User-Role: Owner to create CRM customers
    res_create = client.post(
        "/api/customers",
        json={"full_name": "Blocked Customer"},
        headers={
            "Authorization": f"Bearer {viewer_jwt}",
            "X-User-Role": "Owner",
        },
    )
    assert res_create.status_code == 403
    assert res_create.get_json()["error"]["code"] == "forbidden"

    # Viewer has finance.can_view == False in rbac.py -> blocked from Finance
    res_finance = client.get(
        "/api/finance/overview",
        headers={"Authorization": f"Bearer {viewer_jwt}"},
    )
    assert res_finance.status_code == 403

    # Viewer cannot switch into another workspace they do not belong to
    res_cross_ws = client.get(
        "/api/auth/me",
        headers={
            "Authorization": f"Bearer {viewer_jwt}",
            "X-Workspace-Id": ws_other,
        },
    )
    assert res_cross_ws.status_code == 403

    # Even when AUTH_REQUIRED=False, passing an invalid Bearer token must still return 401 (never bypass)
    class CompatConfig(AuthTestConfig):
        AUTH_REQUIRED = False

    compat_app = create_app(CompatConfig)
    compat_client = compat_app.test_client()
    assert (
        compat_client.get(
            "/api/customers",
            headers={"Authorization": "Bearer forged.jwt.token"},
        ).status_code
        == 401
    )


def test_accept_invitation_verifies_authenticated_email(monkeypatch):
    private_key, public_key = _make_es256_keys()
    _patch_jwks(monkeypatch, public_key)

    repo = InMemoryAuthRepository()
    repo.invitations.append(
        {
            "id": str(uuid.uuid4()),
            "workspace_id": DEFAULT_WORKSPACE_ID,
            "email": "teammate@nexflow.io",
            "full_name": "Invited Teammate",
            "role": "Manager",
            "token": "valid_invite_token_123456",
            "status": "Pending",
            "expires_at": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
        }
    )

    monkeypatch.setattr(
        AuthService,
        "from_app_config",
        classmethod(lambda cls, cfg: cls(repository=repo, supabase_configured=True)),
    )

    app = create_app(AuthTestConfig)
    client = app.test_client()

    wrong_user_jwt = _mint_supabase_jwt(
        private_key, sub=str(uuid.uuid4()), email="stranger@nexflow.io"
    )
    res_mismatch = client.post(
        "/api/auth/accept-invite",
        json={"token": "valid_invite_token_123456"},
        headers={"Authorization": f"Bearer {wrong_user_jwt}"},
    )
    assert res_mismatch.status_code == 403

    teammate_jwt = _mint_supabase_jwt(
        private_key, sub=str(uuid.uuid4()), email="teammate@nexflow.io"
    )
    res_ok = client.post(
        "/api/auth/accept-invite",
        json={"token": "valid_invite_token_123456"},
        headers={"Authorization": f"Bearer {teammate_jwt}"},
    )
    assert res_ok.status_code == 200
    assert res_ok.get_json()["role"] == "Manager"


def test_dashboard_and_groq_socket_errors_never_return_unhandled_500(monkeypatch):
    # 1. Supabase socket disconnect converts cleanly to DatabaseUnavailableError (503), not 500
    def raise_remote_disconnect(req, timeout=12.0):
        raise http_client.RemoteDisconnected("Remote end closed connection")

    monkeypatch.setattr("app.supabase_client.urllib_request.urlopen", raise_remote_disconnect)
    client_db = SupabaseRestClient("https://example.supabase.co", "sb_secret_test")
    try:
        client_db.select("customers", params={"select": "id"})
        assert False, "Expected DatabaseUnavailableError"
    except DatabaseUnavailableError:
        pass

    # 2. Dashboard unexpected internal exception returns JSON 500 envelope, never raw HTML traceback
    class CrashConfig(Config):
        SUPABASE_URL = "https://example.supabase.co"
        SUPABASE_SECRET_KEY = "sb_secret_test"
        AUTH_REQUIRED = False

    monkeypatch.setattr(
        "app.dashboard.repository.SupabaseDashboardDataSource.fetch_raw_data",
        lambda self: (_ for _ in ()).throw(RuntimeError("unexpected crash")),
    )
    app = create_app(CrashConfig)
    res = app.test_client().get("/api/dashboard/overview")
    assert res.status_code == 500
    assert res.get_json()["error"]["code"] == "internal_error"

    # 3. Groq reasoning-length truncation returns CopilotProviderError (503) with clear message
    class FakeResp:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return json.dumps(
                {
                    "choices": [
                        {
                            "finish_reason": "length",
                            "message": {"role": "assistant", "content": ""},
                        }
                    ]
                }
            ).encode("utf-8")

    monkeypatch.setattr("app.copilot.groq_client.urllib_request.urlopen", lambda req, timeout=20.0: FakeResp())
    groq = GroqChatClient(api_key="gsk_test_key")
    try:
        groq.complete_chat([{"role": "user", "content": "Summarize"}])
        assert False, "Expected CopilotProviderError"
    except CopilotProviderError as exc:
        assert exc.status_code == 503
        assert "token budget" in str(exc).lower()
