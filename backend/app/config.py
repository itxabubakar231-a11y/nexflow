import os


def parse_cors_origins(raw: str | list[str] | tuple[str, ...] | None) -> list[str]:
    """Parse comma-separated or list-valued CORS origins into normalized origin strings."""
    if raw is None:
        return []
    if isinstance(raw, (list, tuple)):
        items = [str(item).strip().rstrip("/") for item in raw]
    else:
        items = [item.strip().rstrip("/") for item in str(raw).split(",")]
    return [item for item in items if item]


class Config:
    """Base configuration loaded from environment variables."""

    FLASK_ENV = os.getenv("FLASK_ENV", "development")
    SECRET_KEY = os.getenv("FLASK_SECRET_KEY", "dev-insecure-placeholder-key")
    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173")
    FRONTEND_APP_URL = os.getenv("FRONTEND_APP_URL", "")
    DEFAULT_WORKSPACE_ID = os.getenv(
        "DEFAULT_WORKSPACE_ID", "00000000-0000-0000-0000-000000000001"
    )

    SUPABASE_URL = os.getenv("SUPABASE_URL", "")
    SUPABASE_PUBLISHABLE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")
    SUPABASE_SECRET_KEY = os.getenv("SUPABASE_SECRET_KEY", "")

    # Legacy variable names preserved for backward compatibility
    SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")
    SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")

    GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
    GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
    GROQ_TIMEOUT_SECONDS = float(os.getenv("GROQ_TIMEOUT_SECONDS", "20"))
    COPILOT_RATE_LIMIT_PER_MINUTE = int(
        os.getenv("COPILOT_RATE_LIMIT_PER_MINUTE", "30")
    )
    COPILOT_AUTH_TOKEN = os.getenv("COPILOT_AUTH_TOKEN", "")
    AUTOMATION_AUTH_TOKEN = os.getenv("AUTOMATION_AUTH_TOKEN", "")
    TEAM_AUTH_TOKEN = os.getenv("TEAM_AUTH_TOKEN", "")
    AUTH_REQUIRED = os.getenv("AUTH_REQUIRED", "false").strip().lower() == "true"
    SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")
    SUPABASE_JWT_AUDIENCE = os.getenv("SUPABASE_JWT_AUDIENCE", "authenticated")
    SMTP_HOST = os.getenv("SMTP_HOST", "")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USERNAME = os.getenv("SMTP_USERNAME", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM_EMAIL = os.getenv("SMTP_FROM_EMAIL", "")
    SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").strip().lower() != "false"
