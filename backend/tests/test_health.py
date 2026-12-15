from app import create_app
from app.config import Config, parse_cors_origins


def test_health_endpoint():
    app = create_app()
    client = app.test_client()

    response = client.get("/api/health")

    assert response.status_code == 200
    payload = response.get_json()
    assert payload["status"] == "ok"
    assert payload["service"] == "nexflow-backend"
    assert "environment" in payload


def test_parse_cors_origins_handles_comma_separated_and_lists():
    assert parse_cors_origins("https://nexflow.vercel.app/, http://localhost:5173 ") == [
        "https://nexflow.vercel.app",
        "http://localhost:5173",
    ]
    assert parse_cors_origins(["https://app.example.com/"]) == ["https://app.example.com"]
    assert parse_cors_origins("") == []


def test_cors_supports_multiple_origins_and_workspace_headers():
    class MultiOriginConfig(Config):
        CORS_ORIGINS = "http://localhost:5173,https://nexflow-prod.vercel.app"

    app = create_app(MultiOriginConfig)
    client = app.test_client()

    preflight = client.options(
        "/api/health",
        headers={
            "Origin": "https://nexflow-prod.vercel.app",
            "Access-Control-Request-Method": "PATCH",
            "Access-Control-Request-Headers": "Content-Type, Authorization, X-Workspace-Id, X-User-Role, X-Actor-Id, X-Actor-Name",
        },
    )
    assert preflight.status_code in (200, 204)
    assert preflight.headers.get("Access-Control-Allow-Origin") == "https://nexflow-prod.vercel.app"
    allowed_headers = (preflight.headers.get("Access-Control-Allow-Headers") or "").lower()
    for required in ("x-workspace-id", "x-user-role", "x-actor-id", "x-actor-name", "authorization", "content-type"):
        assert required in allowed_headers

    disallowed = client.get(
        "/api/health",
        headers={"Origin": "https://untrusted.example.com"},
    )
    assert disallowed.status_code == 200
    assert disallowed.headers.get("Access-Control-Allow-Origin") is None
