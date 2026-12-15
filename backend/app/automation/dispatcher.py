from collections.abc import Mapping
from typing import Any

from flask import current_app, has_app_context, request

from app.supabase_client import DEFAULT_WORKSPACE_ID, is_supabase_configured, resolve_supabase_key


def dispatch_domain_event(
    trigger_event: str,
    payload: dict[str, Any],
    *,
    event_key: str,
    workspace_id: str | None = None,
    config: Mapping[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Safely dispatch a domain event to active workspace workflows without breaking callers."""
    from app.automation.service import AutomationService, is_in_automation_context

    if is_in_automation_context():
        return []

    cfg = config
    ws_id = workspace_id
    if cfg is None:
        if not has_app_context():
            return []
        cfg = current_app.config
        if ws_id is None:
            ws_id = request.headers.get("X-Workspace-Id")

    if bool(cfg.get("TESTING")) and not bool(cfg.get("ENABLE_AUTOMATION_DISPATCH_IN_TESTS")):
        return []

    supabase_url = str(cfg.get("SUPABASE_URL", "")).strip()
    api_key = resolve_supabase_key(cfg)
    if not is_supabase_configured(supabase_url, api_key):
        return []

    try:
        service = AutomationService.from_app_config(
            dict(cfg),
            requested_workspace_id=ws_id or str(cfg.get("DEFAULT_WORKSPACE_ID", DEFAULT_WORKSPACE_ID)),
        )
        return service.dispatch_event(
            trigger_event,
            payload,
            event_key=event_key,
        )
    except Exception:
        # Automation triggers must never cause primary module operations to fail.
        return []
