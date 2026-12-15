from datetime import date, datetime, timezone
import uuid

from app import create_app
from app.automation.service import AutomationService, enter_automation_context, is_in_automation_context
from app.customers.service import CrmService
from app.projects.service import ProjectsService
from app.supabase_client import SchemaNotInitializedError
from app.tasks.service import TasksService
from tests.test_crm import InMemoryCrmRepository
from tests.test_projects import InMemoryProjectsRepository
from tests.test_pulse import InMemoryPulseRepository
from tests.test_tasks import InMemoryTasksRepository


class InMemoryAutomationRepository:
    def __init__(self, *, persistence_ready: bool = True):
        self.persistence_ready = persistence_ready
        self.workflows_by_ws: dict[str, dict[str, dict]] = {}
        self.executions_by_ws: dict[str, dict[str, dict]] = {}
        self.pending_follow_ups_by_ws: dict[str, list[dict]] = {}

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    def list_workflows(self, workspace_id: str) -> tuple[list[dict], bool]:
        if not self.persistence_ready:
            return [], False
        rows = list(self.workflows_by_ws.get(workspace_id, {}).values())
        return [dict(r) for r in rows], True

    def get_workflow(self, workspace_id: str, workflow_id: str) -> dict | None:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'automation_workflows' missing.")
        row = self.workflows_by_ws.get(workspace_id, {}).get(workflow_id)
        return dict(row) if row else None

    def create_workflow(self, workspace_id: str, payload: dict) -> dict:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'automation_workflows' missing.")
        now = self._now()
        wid = str(uuid.uuid4())
        row = {
            "execution_count": 0,
            "success_count": 0,
            "failure_count": 0,
            "last_executed_at": None,
            **payload,
            "id": wid,
            "workspace_id": workspace_id,
            "created_at": now,
            "updated_at": now,
        }
        self.workflows_by_ws.setdefault(workspace_id, {})[wid] = row
        return dict(row)

    def update_workflow(self, workspace_id: str, workflow_id: str, payload: dict) -> dict | None:
        ws = self.workflows_by_ws.get(workspace_id, {})
        existing = ws.get(workflow_id)
        if not existing:
            return None
        updated = {**existing, **payload, "updated_at": self._now()}
        ws[workflow_id] = updated
        return dict(updated)

    def delete_workflow(self, workspace_id: str, workflow_id: str) -> bool:
        ws = self.workflows_by_ws.get(workspace_id, {})
        return ws.pop(workflow_id, None) is not None

    def list_executions(
        self, workspace_id: str, workflow_id: str | None = None
    ) -> tuple[list[dict], bool]:
        if not self.persistence_ready:
            return [], False
        rows = list(self.executions_by_ws.get(workspace_id, {}).values())
        if workflow_id:
            rows = [r for r in rows if r.get("workflow_id") == workflow_id]
        rows.sort(key=lambda r: str(r.get("started_at") or ""), reverse=True)
        return [dict(r) for r in rows], True

    def get_execution(self, workspace_id: str, execution_id: str) -> dict | None:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'automation_executions' missing.")
        row = self.executions_by_ws.get(workspace_id, {}).get(execution_id)
        return dict(row) if row else None

    def find_execution_by_event_key(
        self, workspace_id: str, workflow_id: str, event_key: str
    ) -> dict | None:
        for row in self.executions_by_ws.get(workspace_id, {}).values():
            if row.get("workflow_id") == workflow_id and row.get("event_key") == event_key:
                return dict(row)
        return None

    def create_execution(self, workspace_id: str, payload: dict) -> dict:
        if not self.persistence_ready:
            raise SchemaNotInitializedError("Database table 'automation_executions' missing.")
        now = self._now()
        eid = str(uuid.uuid4())
        row = {**payload, "id": eid, "workspace_id": workspace_id, "created_at": now, "updated_at": now}
        self.executions_by_ws.setdefault(workspace_id, {})[eid] = row
        return dict(row)

    def update_execution(self, workspace_id: str, execution_id: str, payload: dict) -> dict | None:
        ws = self.executions_by_ws.get(workspace_id, {})
        existing = ws.get(execution_id)
        if not existing:
            return None
        updated = {**existing, **payload, "updated_at": self._now()}
        ws[execution_id] = updated
        return dict(updated)

    def list_pending_follow_ups(self, workspace_id: str) -> list[dict]:
        return list(self.pending_follow_ups_by_ws.get(workspace_id, []))


def _build_automation_test_client(
    monkeypatch,
    *,
    auto_repo=None,
    crm_repo=None,
    proj_repo=None,
    tasks_repo=None,
    pulse_repo=None,
    auth_token: str = "",
):
    auto_repo = auto_repo or InMemoryAutomationRepository()
    crm_repo = crm_repo or InMemoryCrmRepository()
    proj_repo = proj_repo or InMemoryProjectsRepository()
    tasks_repo = tasks_repo or InMemoryTasksRepository(shared_projects_repo=proj_repo)
    pulse_repo = pulse_repo or InMemoryPulseRepository()

    def fake_from_app_config(
        cls,
        config,
        requested_workspace_id=None,
        requested_role=None,
        auth_header=None,
    ):
        cls.verify_request_auth(config, auth_header)
        role = cls.resolve_role(requested_role)
        from app.customers.service import CrmValidationError
        from app.supabase_client import DEFAULT_WORKSPACE_ID, resolve_workspace_id

        try:
            ws = resolve_workspace_id(
                requested_workspace_id,
                str(config.get("DEFAULT_WORKSPACE_ID", DEFAULT_WORKSPACE_ID)),
            )
        except ValueError as exc:
            raise CrmValidationError("X-Workspace-Id must be a valid UUID.") from exc

        return cls(
            repository=auto_repo,
            workspace_id=ws,
            supabase_configured=True,
            role=role,
            tasks_service=TasksService(
                repository=tasks_repo,
                projects_repository=proj_repo,
                crm_repository=crm_repo,
                workspace_id=ws,
                supabase_configured=True,
            ),
            crm_service=CrmService(
                repository=crm_repo,
                workspace_id=ws,
                supabase_configured=True,
            ),
            projects_service=ProjectsService(
                repository=proj_repo,
                crm_repository=crm_repo,
                workspace_id=ws,
                supabase_configured=True,
            ),
            pulse_repository=pulse_repo,
        )

    monkeypatch.setattr(AutomationService, "from_app_config", classmethod(fake_from_app_config))
    app = create_app()
    app.config["TESTING"] = True
    app.config["AUTOMATION_AUTH_TOKEN"] = auth_token
    return app.test_client(), {
        "auto_repo": auto_repo,
        "crm_repo": crm_repo,
        "proj_repo": proj_repo,
        "tasks_repo": tasks_repo,
        "pulse_repo": pulse_repo,
    }


def test_automation_crud_templates_if_else_and_real_actions(monkeypatch):
    client, repos = _build_automation_test_client(monkeypatch)
    ws = "00000000-0000-0000-0000-000000000001"
    crm_service = CrmService(repository=repos["crm_repo"], workspace_id=ws, supabase_configured=True)
    customer = crm_service.create_customer({"full_name": "Dana Lee", "company_name": "Helios AI"})
    assignee_id = "99999999-9999-9999-9999-999999999999"

    tpl_resp = client.get("/api/automation/templates")
    assert tpl_resp.status_code == 200
    assert len(tpl_resp.get_json()["templates"]) == 5

    # Create Active workflow with IF/ELSE + create_task + assign_task + create_follow_up + send_notification
    create_resp = client.post(
        "/api/automation/workflows",
        json={
            "name": "High Value Lead Automation",
            "description": "Fast-track leads >= $5,000",
            "status": "Active",
            "trigger_event": "lead.created",
            "conditions": {
                "logic": "AND",
                "rules": [
                    {"field": "lead.estimated_value", "operator": "greater_or_equal", "value": "5000"},
                ],
            },
            "actions": [
                {
                    "type": "create_task",
                    "title": "Qualify {{lead.title}}",
                    "priority": "Urgent",
                    "due_in_days": 1,
                },
                {
                    "type": "assign_task",
                    "assigned_to": assignee_id,
                },
                {
                    "type": "create_follow_up",
                    "title": "Executive call for {{lead.title}}",
                    "due_in_days": 1,
                },
                {
                    "type": "send_notification",
                    "title": "VIP lead: {{lead.title}}",
                    "severity": "High",
                },
            ],
            "else_actions": [
                {
                    "type": "create_follow_up",
                    "title": "Standard outreach: {{lead.title}}",
                    "due_in_days": 3,
                }
            ],
        },
    )
    assert create_resp.status_code == 201
    wf_id = create_resp.get_json()["data"]["id"]

    # Duplicate workflow creates Draft copy
    dup_resp = client.post(f"/api/automation/workflows/{wf_id}/duplicate")
    assert dup_resp.status_code == 201
    assert dup_resp.get_json()["data"]["status"] == "Draft"
    assert dup_resp.get_json()["data"]["name"].endswith("(Copy)")

    # Run manual IF-true branch (estimated_value = 8000)
    run_true = client.post(
        f"/api/automation/workflows/{wf_id}/run",
        json={
            "payload": {
                "customer_id": customer["id"],
                "lead": {"title": "Enterprise Rollout", "estimated_value": 8000},
            }
        },
    )
    assert run_true.status_code == 200
    exec_true = run_true.get_json()["data"]
    assert exec_true["status"] == "Success"
    assert exec_true["branch_taken"] == "THEN"
    assert len(exec_true["action_results"]) == 4

    tasks = repos["tasks_repo"].list_tasks(ws)
    assert len(tasks) == 1
    assert tasks[0]["title"] == "Qualify Enterprise Rollout"
    assert tasks[0]["assigned_to"] == assignee_id
    assert len(repos["crm_repo"].list_follow_ups(ws)) == 1
    alerts, _ = repos["pulse_repo"].list_alerts(ws)
    assert len(alerts) == 1

    # Run manual ELSE branch (estimated_value = 1200)
    run_else = client.post(
        f"/api/automation/workflows/{wf_id}/run",
        json={
            "payload": {
                "customer_id": customer["id"],
                "lead": {"title": "Starter Package", "estimated_value": 1200},
            }
        },
    )
    assert run_else.status_code == 200
    exec_else = run_else.get_json()["data"]
    assert exec_else["status"] == "Success"
    assert exec_else["branch_taken"] == "ELSE"
    assert exec_else["condition_matched"] is False
    assert len(repos["crm_repo"].list_follow_ups(ws)) == 2


def test_automation_dedup_loop_guard_and_safe_retries(monkeypatch):
    client, repos = _build_automation_test_client(monkeypatch)
    ws = "00000000-0000-0000-0000-000000000001"
    crm_service = CrmService(repository=repos["crm_repo"], workspace_id=ws, supabase_configured=True)
    customer = crm_service.create_customer({"full_name": "Sam Patel", "company_name": "Orbit"})

    wf_resp = client.post(
        "/api/automation/workflows",
        json={
            "name": "Due Follow-Up Task Creator",
            "status": "Active",
            "trigger_event": "follow_up.due",
            "conditions": {"logic": "OR", "rules": []},
            "actions": [
                {"type": "create_task", "title": "Handle {{follow_up.title}}", "priority": "High", "due_in_days": 0}
            ],
        },
    )
    assert wf_resp.status_code == 201
    wf_id = wf_resp.get_json()["data"]["id"]

    # Seed a due follow-up and test check-due duplicate prevention
    repos["auto_repo"].pending_follow_ups_by_ws[ws] = [
        {
            "id": "aaaaaaaa-1111-1111-1111-111111111111",
            "customer_id": customer["id"],
            "lead_id": None,
            "title": "Renewal Call",
            "due_date": date.today().isoformat(),
            "status": "Pending",
        }
    ]
    c1 = client.post("/api/automation/check-due")
    c2 = client.post("/api/automation/check-due")
    assert c1.status_code == 200 and c1.get_json()["executions_created"] == 1
    assert c2.status_code == 200 and c2.get_json()["executions_created"] == 0

    # Loop protection verification
    with enter_automation_context("wf:rec"):
        assert is_in_automation_context() is True
        service = AutomationService(
            repository=repos["auto_repo"],
            workspace_id=ws,
            supabase_configured=True,
        )
        assert service.dispatch_event("follow_up.due", {}, event_key="should-not-run") == []

    # Failure + Safe Retry workflow
    fail_wf = client.post(
        "/api/automation/workflows",
        json={
            "name": "Consequential Customer Note Update",
            "status": "Active",
            "trigger_event": "manual.triggered",
            "actions": [
                {
                    "type": "update_record",
                    "record_type": "customer",
                    "fields": {"status": "Onboarding"},
                }
            ],
            "requires_confirmation": True,
        },
    ).get_json()["data"]

    # Run without customer_id and confirmed=True -> Failed execution
    failed_exec = client.post(
        f"/api/automation/workflows/{fail_wf['id']}/run",
        json={"payload": {}, "confirmed": True},
    ).get_json()["data"]
    assert failed_exec["status"] == "Failed"
    assert "customer" in failed_exec["error_message"].lower()

    # Retrying a non-Failed execution must fail validation; let's test Pending Confirmation too
    pending_exec = client.post(
        f"/api/automation/workflows/{fail_wf['id']}/run",
        json={"payload": {"customer_id": customer["id"]}, "confirmed": False},
    ).get_json()["data"]
    assert pending_exec["status"] == "Pending Confirmation"
    cannot_retry = client.post(f"/api/automation/executions/{pending_exec['id']}/retry")
    assert cannot_retry.status_code == 400

    # Confirm Pending Confirmation updates customer in CRM
    confirmed_resp = client.post(f"/api/automation/executions/{pending_exec['id']}/confirm")
    assert confirmed_resp.status_code == 200
    assert confirmed_resp.get_json()["data"]["status"] == "Success"
    assert repos["crm_repo"].get_customer(ws, customer["id"])["status"] == "Onboarding"

    # Update failed execution payload -> safe retry increments retry_count & succeeds
    repos["auto_repo"].update_execution(
        ws, failed_exec["id"], {"trigger_payload": {"customer_id": customer["id"]}}
    )
    retried = client.post(f"/api/automation/executions/{failed_exec['id']}/retry")
    assert retried.status_code == 200
    retried_data = retried.get_json()["data"]
    assert retried_data["status"] == "Success"
    assert retried_data["retry_count"] == 1
    assert retried_data["parent_execution_id"] == failed_exec["id"]


def test_automation_permissions_auth_workspace_isolation_and_schema_fallback(monkeypatch):
    client, _ = _build_automation_test_client(monkeypatch, auth_token="secret-auto-token")
    ws_a = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    ws_b = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"

    # Missing bearer token -> 401
    unauth = client.get("/api/automation/overview", headers={"X-Workspace-Id": ws_a})
    assert unauth.status_code == 401

    auth_headers_a = {
        "Authorization": "Bearer secret-auto-token",
        "X-Workspace-Id": ws_a,
    }
    # Viewer role cannot create or trigger workflows -> 403
    viewer_create = client.post(
        "/api/automation/workflows",
        headers={**auth_headers_a, "X-User-Role": "Viewer"},
        json={"name": "Blocked", "trigger_event": "manual.triggered", "actions": []},
    )
    assert viewer_create.status_code == 403

    # Owner creates workflow in Workspace A; Workspace B cannot access/delete it
    created = client.post(
        "/api/automation/workflows",
        headers=auth_headers_a,
        json={"name": "WS-A Workflow", "trigger_event": "manual.triggered", "actions": []},
    )
    assert created.status_code == 201
    wf_id = created.get_json()["data"]["id"]

    ws_b_headers = {"Authorization": "Bearer secret-auto-token", "X-Workspace-Id": ws_b}
    assert client.get(f"/api/automation/workflows/{wf_id}", headers=ws_b_headers).status_code == 404
    assert client.delete(f"/api/automation/workflows/{wf_id}", headers=ws_b_headers).status_code == 404

    # Missing schema fallback returns persistence_ready: false cleanly
    unmigrated_repo = InMemoryAutomationRepository(persistence_ready=False)
    unmig_client, _ = _build_automation_test_client(monkeypatch, auto_repo=unmigrated_repo)
    ov = unmig_client.get("/api/automation/overview")
    assert ov.status_code == 200
    assert ov.get_json()["persistence_ready"] is False
    cr = unmig_client.post(
        "/api/automation/workflows",
        json={"name": "Test", "trigger_event": "manual.triggered"},
    )
    assert cr.status_code == 503
    assert cr.get_json()["error"]["code"] == "schema_not_initialized"
