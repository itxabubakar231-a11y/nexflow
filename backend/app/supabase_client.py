from collections.abc import Mapping
from http import client as http_client
import json
from typing import Any
from urllib import error as urllib_error
from urllib import parse as urllib_parse
from urllib import request as urllib_request
import uuid

from flask import g, has_request_context

PLACEHOLDER_VALUES = {
    "",
    "your_supabase_project_url",
    "your_supabase_publishable_key",
    "your_supabase_secret_key",
    "your_supabase_anon_key",
    "your_supabase_service_role_key",
}

DEFAULT_WORKSPACE_ID = "00000000-0000-0000-0000-000000000001"


class DatabaseUnavailableError(Exception):
    """Raised when a configured Supabase database cannot be reached or queried."""


class SchemaNotInitializedError(DatabaseUnavailableError):
    """Raised when a required Supabase table does not exist yet."""


def is_placeholder(value: str | None) -> bool:
    """Return True when a config value is empty or still an example placeholder."""
    return (value or "").strip() in PLACEHOLDER_VALUES


def resolve_supabase_key(config: Mapping[str, Any]) -> str:
    """Select the highest-priority configured Supabase API key."""
    candidates = (
        config.get("SUPABASE_SECRET_KEY", ""),
        config.get("SUPABASE_SERVICE_ROLE_KEY", ""),
        config.get("SUPABASE_PUBLISHABLE_KEY", ""),
        config.get("SUPABASE_ANON_KEY", ""),
    )
    for candidate in candidates:
        cleaned = str(candidate or "").strip()
        if not is_placeholder(cleaned):
            return cleaned
    return ""


def is_jwt_key(api_key: str) -> bool:
    """Return True for legacy JWT Supabase keys (eyJ...) and False for opaque keys."""
    key = (api_key or "").strip()
    return key.startswith("eyJ") and key.count(".") == 2


def build_supabase_headers(api_key: str, extra: dict[str, str] | None = None) -> dict[str, str]:
    """Build PostgREST request headers for opaque or legacy JWT Supabase keys."""
    key = (api_key or "").strip()
    headers = {
        "apikey": key,
        "Accept": "application/json",
    }
    if is_jwt_key(key):
        headers["Authorization"] = f"Bearer {key}"
    if extra:
        headers.update(extra)
    return headers


def is_supabase_configured(supabase_url: str, supabase_key: str) -> bool:
    """Return True only when real (non-placeholder) Supabase settings exist."""
    url = (supabase_url or "").strip()
    key = (supabase_key or "").strip()
    if is_placeholder(url) or is_placeholder(key):
        return False
    return url.startswith("http://") or url.startswith("https://")


def resolve_workspace_id(
    requested_workspace_id: str | None,
    default_workspace_id: str = DEFAULT_WORKSPACE_ID,
) -> str:
    """Validate and return the active tenant workspace UUID."""
    if has_request_context():
        auth_ctx = getattr(g, "auth_context", None)
        if isinstance(auth_ctx, dict) and auth_ctx.get("workspace_id"):
            if not requested_workspace_id or not requested_workspace_id.strip():
                return str(auth_ctx["workspace_id"])
    raw_id = (requested_workspace_id or default_workspace_id or DEFAULT_WORKSPACE_ID).strip()
    parsed = uuid.UUID(raw_id)
    return str(parsed)


class SupabaseRestClient:
    """Lightweight, parameterized PostgREST HTTP client for Supabase PostgreSQL."""

    def __init__(self, supabase_url: str, api_key: str, timeout: float = 12.0):
        self.base_url = supabase_url.rstrip("/")
        self.api_key = api_key.strip()
        self.timeout = timeout

    @staticmethod
    def _parse_error_payload(error_body: str) -> tuple[str, str]:
        if not error_body:
            return "", ""
        try:
            parsed = json.loads(error_body)
            if isinstance(parsed, dict):
                return (
                    str(parsed.get("code") or "").strip(),
                    str(parsed.get("message") or parsed.get("hint") or "").strip(),
                )
        except json.JSONDecodeError:
            pass
        return "", error_body.strip()

    def _request(
        self,
        method: str,
        table: str,
        params: dict[str, str] | list[tuple[str, str]] | None = None,
        payload: dict[str, Any] | None = None,
        extra_headers: dict[str, str] | None = None,
        allow_missing_table: bool = False,
    ) -> Any:
        query = urllib_parse.urlencode(params or {})
        url = f"{self.base_url}/rest/v1/{table}"
        if query:
            url = f"{url}?{query}"

        body_bytes = None
        headers = build_supabase_headers(self.api_key, extra_headers)
        if payload is not None:
            body_bytes = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"

        max_attempts = 2 if method == "GET" else 1
        last_network_exc: Exception | None = None

        for attempt in range(max_attempts):
            req = urllib_request.Request(
                url,
                data=body_bytes,
                headers=headers,
                method=method,
            )

            try:
                with urllib_request.urlopen(req, timeout=self.timeout) as resp:
                    raw_body = resp.read().decode("utf-8")
                    return json.loads(raw_body) if raw_body else []
            except urllib_error.HTTPError as exc:
                error_body = exc.read().decode("utf-8", errors="ignore")
                pg_code, pg_message = self._parse_error_payload(error_body)
                lower_msg = pg_message.lower()

                is_schema_cache_miss = pg_code == "PGRST205" or "schema cache" in lower_msg
                is_relation_missing = pg_code == "42P01" or "does not exist" in lower_msg

                if is_schema_cache_miss or is_relation_missing:
                    if allow_missing_table:
                        return []
                    if is_schema_cache_miss and not is_relation_missing:
                        raise SchemaNotInitializedError(
                            f"Table '{table}' is not visible in Supabase's API schema cache (PGRST205). "
                            "If you already applied the SQL migration, wait a moment or run "
                            "\"NOTIFY pgrst, 'reload schema';\" in Supabase SQL Editor; otherwise apply "
                            "the SQL migrations in supabase/migrations/ first."
                        ) from exc
                    raise SchemaNotInitializedError(
                        f"Database table '{table}' has not been created yet. "
                        "Apply the SQL migrations in supabase/migrations/ first."
                    ) from exc

                detail = f" ({pg_code}: {pg_message})" if (pg_code or pg_message) else ""
                raise DatabaseUnavailableError(
                    f"Supabase request failed on '{table}' (HTTP {exc.code}){detail}."
                ) from exc
            except (
                urllib_error.URLError,
                TimeoutError,
                OSError,
                http_client.HTTPException,
                json.JSONDecodeError,
            ) as exc:
                last_network_exc = exc
                if attempt + 1 < max_attempts and not isinstance(exc, json.JSONDecodeError):
                    continue
                raise DatabaseUnavailableError(
                    f"Failed to connect to Supabase while accessing '{table}'."
                ) from exc

        raise DatabaseUnavailableError(
            f"Failed to connect to Supabase while accessing '{table}'."
        ) from last_network_exc

    def select(
        self,
        table: str,
        params: dict[str, str] | list[tuple[str, str]],
        allow_missing_table: bool = False,
    ) -> list[dict[str, Any]]:
        result = self._request(
            "GET",
            table,
            params=params,
            allow_missing_table=allow_missing_table,
        )
        return result if isinstance(result, list) else []

    def insert(self, table: str, payload: dict[str, Any]) -> dict[str, Any]:
        result = self._request(
            "POST",
            table,
            payload=payload,
            extra_headers={"Prefer": "return=representation"},
        )
        if isinstance(result, list) and result:
            return result[0]
        if isinstance(result, dict):
            return result
        raise DatabaseUnavailableError(f"Unexpected response while inserting into '{table}'.")

    def update(
        self,
        table: str,
        params: dict[str, str] | list[tuple[str, str]],
        payload: dict[str, Any],
    ) -> list[dict[str, Any]]:
        result = self._request(
            "PATCH",
            table,
            params=params,
            payload=payload,
            extra_headers={"Prefer": "return=representation"},
        )
        return result if isinstance(result, list) else []

    def delete(
        self,
        table: str,
        params: dict[str, str] | list[tuple[str, str]],
    ) -> list[dict[str, Any]]:
        result = self._request(
            "DELETE",
            table,
            params=params,
            extra_headers={"Prefer": "return=representation"},
        )
        return result if isinstance(result, list) else []
