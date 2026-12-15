from dataclasses import dataclass
from typing import Any
import uuid

import jwt

from app.supabase_client import is_supabase_configured


class AuthTokenError(Exception):
    """Raised when a bearer token is missing, malformed, expired, or fails verification."""

    def __init__(self, message: str, *, code: str = "unauthorized", status_code: int = 401):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


@dataclass(frozen=True)
class VerifiedAuthUser:
    """Verified Supabase Auth user identity extracted from a valid JWT."""

    auth_user_id: str
    email: str
    full_name: str
    workspace_name: str
    raw_claims: dict[str, Any]


class SupabaseJwtVerifier:
    """Verifies Supabase Auth JWTs using JWKS (ES256/RS256) or optional HS256 secret."""

    _jwks_clients: dict[str, jwt.PyJWKClient] = {}

    def __init__(
        self,
        *,
        supabase_url: str,
        jwt_secret: str = "",
        audience: str = "authenticated",
    ):
        self.supabase_url = (supabase_url or "").strip().rstrip("/")
        self.jwt_secret = (jwt_secret or "").strip()
        self.audience = (audience or "authenticated").strip()

    @classmethod
    def from_app_config(cls, config: dict[str, Any]) -> "SupabaseJwtVerifier":
        return cls(
            supabase_url=str(config.get("SUPABASE_URL", "")),
            jwt_secret=str(config.get("SUPABASE_JWT_SECRET", "")),
            audience=str(config.get("SUPABASE_JWT_AUDIENCE", "authenticated")),
        )

    def _get_jwks_client(self) -> jwt.PyJWKClient:
        if not is_supabase_configured(self.supabase_url, "configured-url-check"):
            raise AuthTokenError(
                "Supabase Auth issuer URL is not configured on the backend.",
                code="auth_not_configured",
                status_code=503,
            )
        jwks_url = f"{self.supabase_url}/auth/v1/.well-known/jwks.json"
        client = self._jwks_clients.get(jwks_url)
        if client is None:
            client = jwt.PyJWKClient(
                jwks_url,
                cache_jwk_set=True,
                lifespan=300,
                timeout=8,
                headers={"User-Agent": "NexFlow-Backend/1.0"},
            )
            self._jwks_clients[jwks_url] = client
        return client

    @staticmethod
    def extract_bearer_token(auth_header: str | None) -> str:
        header = (auth_header or "").strip()
        if not header:
            raise AuthTokenError("Authorization Bearer token is required.")
        parts = header.split(" ", 1)
        if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
            raise AuthTokenError("Authorization header must use Bearer <token> format.")
        return parts[1].strip()

    def verify_token(self, token: str) -> VerifiedAuthUser:
        cleaned = (token or "").strip()
        if cleaned.count(".") != 2:
            raise AuthTokenError("Invalid authentication token format.")

        try:
            header = jwt.get_unverified_header(cleaned)
        except jwt.InvalidTokenError as exc:
            raise AuthTokenError("Invalid authentication token header.") from exc

        alg = str(header.get("alg") or "").strip().upper()
        expected_issuer = f"{self.supabase_url}/auth/v1" if self.supabase_url else None

        try:
            if alg.startswith("HS"):
                if not self.jwt_secret:
                    raise AuthTokenError(
                        "Symmetric HS256 token verification requires SUPABASE_JWT_SECRET on the backend."
                    )
                claims = jwt.decode(
                    cleaned,
                    self.jwt_secret,
                    algorithms=[alg],
                    audience=self.audience or None,
                    issuer=expected_issuer,
                    options={"verify_aud": bool(self.audience), "verify_iss": bool(expected_issuer)},
                )
            else:
                jwks_client = self._get_jwks_client()
                signing_key = jwks_client.get_signing_key_from_jwt(cleaned)
                claims = jwt.decode(
                    cleaned,
                    signing_key.key,
                    algorithms=["ES256", "ES384", "RS256", "RS384", "EdDSA"],
                    audience=self.audience or None,
                    issuer=expected_issuer,
                    options={"verify_aud": bool(self.audience), "verify_iss": bool(expected_issuer)},
                )
        except jwt.ExpiredSignatureError as exc:
            raise AuthTokenError("Your session has expired. Please sign in again.") from exc
        except jwt.PyJWKClientConnectionError as exc:
            raise AuthTokenError(
                "Unable to fetch Supabase signing keys (JWKS) right now.",
                code="auth_provider_unavailable",
                status_code=503,
            ) from exc
        except (jwt.InvalidTokenError, jwt.PyJWKClientError, ValueError) as exc:
            raise AuthTokenError("Invalid or unverified authentication token.") from exc

        sub = str(claims.get("sub") or "").strip()
        try:
            auth_user_id = str(uuid.UUID(sub))
        except ValueError as exc:
            raise AuthTokenError("Authentication token subject must be a valid UUID.") from exc

        email = str(claims.get("email") or "").strip().lower()
        if not email:
            raise AuthTokenError("Authentication token is missing an email claim.")

        user_meta = claims.get("user_metadata")
        if not isinstance(user_meta, dict):
            user_meta = {}

        full_name = str(user_meta.get("full_name") or user_meta.get("name") or "").strip()
        if not full_name:
            full_name = email.split("@", 1)[0]
        workspace_name = str(user_meta.get("workspace_name") or "").strip()

        return VerifiedAuthUser(
            auth_user_id=auth_user_id,
            email=email,
            full_name=full_name,
            workspace_name=workspace_name,
            raw_claims=claims,
        )
