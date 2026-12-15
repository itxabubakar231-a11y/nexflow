from http import client as http_client
import json
import socket
from typing import Any
from urllib import error as urllib_error
from urllib import request as urllib_request

GROQ_CHAT_COMPLETIONS_URL = "https://api.groq.com/openai/v1/chat/completions"
DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
PLACEHOLDER_GROQ_KEYS = {"", "your_groq_api_key"}


class CopilotProviderError(Exception):
    """Raised when the Groq AI provider cannot complete a request."""

    def __init__(
        self,
        message: str,
        *,
        code: str = "ai_provider_unavailable",
        status_code: int = 503,
    ):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


class CopilotRateLimitError(CopilotProviderError):
    """Raised when Groq or Copilot rate limits are exceeded."""

    def __init__(self, message: str):
        super().__init__(message, code="rate_limited", status_code=429)


class CopilotTimeoutError(CopilotProviderError):
    """Raised when the Groq API request times out."""

    def __init__(self, message: str):
        super().__init__(message, code="ai_timeout", status_code=504)


def is_groq_configured(api_key: str | None) -> bool:
    cleaned = (api_key or "").strip()
    return cleaned not in PLACEHOLDER_GROQ_KEYS


class GroqChatClient:
    """Lightweight stdlib HTTP client for the Groq Chat Completions API."""

    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_GROQ_MODEL,
        timeout: float = 20.0,
        endpoint: str = GROQ_CHAT_COMPLETIONS_URL,
    ):
        self.api_key = (api_key or "").strip()
        self.model = (model or DEFAULT_GROQ_MODEL).strip() or DEFAULT_GROQ_MODEL
        self.timeout = max(2.0, min(60.0, float(timeout)))
        self.endpoint = endpoint

    def complete_chat(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float = 0.2,
        max_tokens: int = 2400,
    ) -> str:
        if not is_groq_configured(self.api_key):
            raise CopilotProviderError(
                "Groq AI is not configured on the backend. Add GROQ_API_KEY in backend/.env.",
                code="ai_not_configured",
                status_code=503,
            )

        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        body_bytes = json.dumps(payload).encode("utf-8")
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "NexFlow-Backend/1.0",
        }
        req = urllib_request.Request(
            self.endpoint,
            data=body_bytes,
            headers=headers,
            method="POST",
        )

        try:
            with urllib_request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8")
                parsed: dict[str, Any] = json.loads(raw)
        except urllib_error.HTTPError as exc:
            if exc.code == 429:
                raise CopilotRateLimitError(
                    "AI Copilot is currently rate-limited by the provider. Please wait a few seconds and try again."
                ) from exc
            if exc.code in {401, 403}:
                raise CopilotProviderError(
                    "AI provider authentication failed. Check the backend GROQ_API_KEY configuration.",
                    code="ai_auth_failed",
                    status_code=503,
                ) from exc
            if exc.code == 408 or exc.code == 504:
                raise CopilotTimeoutError(
                    "AI Copilot took too long to respond. Please try a shorter question."
                ) from exc
            raise CopilotProviderError(
                "AI Copilot is temporarily unavailable right now. Please try again shortly.",
                code="ai_provider_unavailable",
                status_code=503,
            ) from exc
        except (TimeoutError, socket.timeout) as exc:
            raise CopilotTimeoutError(
                "AI Copilot request timed out while waiting for a response. Please try again."
            ) from exc
        except (
            urllib_error.URLError,
            OSError,
            http_client.HTTPException,
            json.JSONDecodeError,
        ) as exc:
            if isinstance(exc, urllib_error.URLError) and isinstance(
                exc.reason, (TimeoutError, socket.timeout)
            ):
                raise CopilotTimeoutError(
                    "AI Copilot request timed out while waiting for a response. Please try again."
                ) from exc
            raise CopilotProviderError(
                "Unable to reach the AI Copilot provider right now. Please try again shortly.",
                code="ai_provider_unavailable",
                status_code=503,
            ) from exc

        choices = parsed.get("choices")
        if not isinstance(choices, list) or not choices:
            raise CopilotProviderError(
                "AI provider returned an empty response. Please try again."
            )
        first = choices[0] or {}
        message_obj = first.get("message") or {}
        content = str(message_obj.get("content") or "").strip()
        if not content:
            if first.get("finish_reason") == "length":
                raise CopilotProviderError(
                    "AI Copilot exceeded its response token budget before finishing. Please ask a more specific question."
                )
            raise CopilotProviderError(
                "AI provider returned an empty answer. Please try again."
            )
        return content
