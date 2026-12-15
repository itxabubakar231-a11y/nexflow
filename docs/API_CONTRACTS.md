# NexFlow — API Contracts

All backend endpoints are served by the Flask REST API under the `/api` prefix. Frontend services in `frontend/src/services/` must stay synchronized with this document. Workspace scoping uses `X-Workspace-Id` (optional UUID header, defaulting to `DEFAULT_WORKSPACE_ID` until Auth is implemented).

## 1. Implemented Endpoints

### Health Check
- **`GET /api/health`** -> `{"status": "ok", "service": "nexflow-backend", "environment": "development"}`.

### Dashboard Overview
- **`GET /api/dashboard/overview`**
  - Aggregates read-only metrics from `customers`, `leads`, `projects`, `invoices`, `invoice_payments`, `expenses`, `tasks`, `activity_logs`, `pulse_alerts`, `follow_ups`, and `customer_interactions`.
  - Includes `sales_summary`, `projects_summary`, `tasks_summary`, and `finance_summary` (`total_revenue`, `total_expenses`, `net_profit`, `outstanding_invoice_amount`, `paid_invoices_count`, `unpaid_invoices_count`). Revenue reflects recorded `invoice_payments` only—creating unpaid/draft invoices does not count as revenue.

### CRM Overview, Customers, Leads & Follow-ups (Module 02)
- **`GET /api/crm/overview`**
- **`GET /api/customers`**, **`POST /api/customers`**, **`GET /api/customers/<id>`**, **`PATCH /api/customers/<id>`**, **`DELETE /api/customers/<id>`**
- **`GET /api/customers/<id>/interactions`**, **`POST /api/customers/<id>/interactions`**, **`GET /api/interactions`**
- **`GET /api/leads`**, **`POST /api/leads`**, **`GET /api/leads/<id>`**, **`PATCH /api/leads/<id>`**, **`DELETE /api/leads/<id>`**
- **`GET /api/follow-ups`**, **`POST /api/follow-ups`**, **`PATCH /api/follow-ups/<id>`**, **`DELETE /api/follow-ups/<id>`**

### Sales Pipeline (Module 03)
- **`GET /api/sales/pipeline`**, **`GET /api/sales/analytics`**
- **`GET /api/sales/opportunities/<lead_id>`** (includes `linked_project` if one exists)
- **`PATCH /api/sales/opportunities/<lead_id>/stage`** (returns `transitioned_to_won`, `existing_project_id`, `downstream_modules.projects_ready`)
- **`PATCH /api/sales/opportunities/<lead_id>`**
- **`POST /api/sales/opportunities/<lead_id>/won-actions`** — Creates a linked `projects` record (`create_project: true`) and/or a linked `Draft` invoice (`create_invoice: true`, enforcing duplicate prevention unless `allow_duplicate: true`), without recording any payment or revenue.

### Project Management (Module 04)
- **`GET /api/projects/overview`**
  - Returns `200 OK`: `{"total_projects": 0, "active_projects": 0, "planning_projects": 0, "on_hold_projects": 0, "completed_projects": 0, "delayed_projects": 0, "overall_completion_percentage": null}`.
- **`GET /api/projects`**
  - Optional query params: `search`, `status` (`Planning | In Progress | On Hold | Completed`), `customer_id`, `deadline_filter` (`delayed | this_month | next_30_days | no_date`), `sort_by` (`created_at | deadline | progress_percentage | name`), `sort_dir` (`asc | desc`), `page`, `per_page`.
  - Returns `200 OK`: `{"data": Project[], "meta": {"page": number, "per_page": number, "total": number}}`.
- **`POST /api/projects`**
  - Body: `name` (required), `customer_id` (required UUID), optional `opportunity_id` (must reference a `Won` lead), `description`, `start_date`, `deadline` (`>= start_date`), `budget` (`>= 0` `NUMERIC(12, 2)`), `status`, `priority`, `progress_percentage` (`0..100`), `notes`, `allow_duplicate`.
  - Returns `201 Created` (`{"data": Project}`), `400 validation_error`, or `409 conflict`.
- **`GET /api/projects/<project_id>`**
  - Returns `200 OK`: `{"data": {"project": Project, "customer": Customer, "opportunity": Lead | null, "tasks": [], "task_summary": {"tasks_module_ready": boolean, "total_tasks": number, "completed_tasks": number, "progress_source": "tasks" | "manual"}, "activities": CustomerInteraction[]}}`.
- **`PATCH /api/projects/<project_id>`** — Validates and updates project fields. Returns `200 OK`.
- **`DELETE /api/projects/<project_id>`** — Deletes project. Returns `200 OK` (`{"deleted": true}`).
- **Task-Driven Progress Calculation Rule**: When a project has `>= 1` non-deleted linked task in `tasks`, `progress_percentage` is computed as `round((completed_tasks / total_tasks) * 100)` (`progress_source: "tasks"`). Projects with `0` tasks preserve manual `progress_percentage` (`progress_source: "manual"`), and deleting the last linked task resets `progress_percentage` to `0` so deleted tasks never remain counted.

### Task Management (Module 05)
- **`GET /api/tasks/overview`**
  - Returns `200 OK`: `{"total_tasks": 0, "todo_tasks": 0, "in_progress_tasks": 0, "in_review_tasks": 0, "completed_tasks": 0, "pending_tasks": 0, "overdue_tasks": 0, "completion_rate": null}`.
- **`GET /api/tasks`**
  - Optional query params: `search`, `status` (`Todo | In Progress | In Review | Completed`), `priority` (`Low | Medium | High | Urgent`), `project_id`, `customer_id`, `due_filter` (`overdue | today | this_week | this_month | no_date`), `sort_by` (`created_at | due_date | priority | status | title`), `sort_dir` (`asc | desc`), `page`, `per_page`.
  - Returns `200 OK`: `{"data": Task[], "meta": {"page": number, "per_page": number, "total": number}}`.
- **`POST /api/tasks`**
  - Body: `title` (required), optional `project_id` (UUID in workspace), `customer_id` (UUID in workspace; auto-inherits linked project's customer if omitted), `assigned_to` (optional UUID), `description`, `status`, `priority`, `start_date`, `due_date` (`>= start_date`).
  - Automatically sets `completed_at` when created as `Completed` and syncs linked project progress. Returns `201 Created` (`{"data": Task}`).
- **`GET /api/tasks/<task_id>`**
  - Returns `200 OK`: `{"data": {"task": Task, "project": Project | null, "customer": Customer | null}}`.
- **`PATCH /api/tasks/<task_id>`** — Validates and updates task fields, manages `completed_at`, and recalculates progress on affected project(s). Returns `200 OK`.
- **`PATCH /api/tasks/<task_id>/status`** — Updates task `status` (`Todo | In Progress | In Review | Completed`), sets/clears `completed_at`, and syncs linked project progress. Returns `200 OK` (`{"data": Task, "previous_status": string, "project_progress_synced": boolean}`).
- **`DELETE /api/tasks/<task_id>`** — Deletes task only (never deletes linked projects/customers) and recalculates linked project progress. Returns `200 OK` (`{"deleted": true}`).

### Financial Management (Module 06)
- **`GET /api/finance/overview`**
  - Returns `200 OK`: `{"total_revenue": number, "total_expenses": number, "net_profit": number, "outstanding_invoice_amount": number, "paid_invoices_count": number, "unpaid_invoices_count": number, "draft_invoices_count": number, "overdue_invoices_count": number, "monthly_trends": [{"month": string, "label": string, "revenue": number, "expenses": number, "net": number}], "currency": "USD"}`.
- **`GET /api/finance/invoices`**
  - Optional query params: `search`, `status` (`Draft | Sent | Partially Paid | Paid | Overdue | Cancelled`), `customer_id`, `project_id`, `overdue_only` (`true | false`), `sort_by` (`created_at | issue_date | due_date | total_amount | invoice_number`), `sort_dir` (`asc | desc`), `page`, `per_page`.
- **`POST /api/finance/invoices`**
  - Body: `customer_id` (required UUID), optional `project_id` / `opportunity_id`, optional `invoice_number` (auto-generated as `INV-XXXX` if omitted), `title`, `issue_date`, `due_date` (`>= issue_date`), `status` (`Draft | Sent | Overdue | Cancelled`), `tax_rate` (`0..100`), `notes`, `items` (required non-empty array of `{description, quantity > 0, unit_price >= 0}`). Returns `201 Created`.
- **`GET /api/finance/invoices/<invoice_id>`**
  - Returns `200 OK`: `{"data": {"invoice": Invoice, "items": InvoiceItem[], "payments": InvoicePayment[], "customer": Customer | null, "project": Project | null, "opportunity": Lead | null}}`.
- **`PATCH /api/finance/invoices/<invoice_id>`** — Updates invoice metadata and/or replaces line items with exact `Decimal` recalculation; rejects reductions where `total_amount < paid_amount`.
- **`DELETE /api/finance/invoices/<invoice_id>`** — Deletes invoice and cascades its items/payments without deleting customers or projects.
- **`POST /api/finance/invoices/<invoice_id>/payments`**
  - Body: `amount` (`> 0` and `<= balance_due`), `payment_date`, `payment_method`, `reference`, `notes`. Rejects payments on `Cancelled` or fully `Paid` invoices or amounts exceeding `balance_due`. Recalculates `paid_amount` and sets invoice status to `Paid` or `Partially Paid`. Returns `201 Created` (`{"data": {"payment": InvoicePayment, "invoice": Invoice}}`).
- **`DELETE /api/finance/payments/<payment_id>`** — Deletes payment record and recalculates parent invoice `paid_amount` and `status`.
- **`GET /api/finance/expenses`**
  - Optional query params: `search`, `category`, `payment_method`, `project_id`, `customer_id`, `date_from`, `date_to`, `sort_by` (`expense_date | amount | created_at | category`), `sort_dir` (`asc | desc`), `page`, `per_page`.
- **`POST /api/finance/expenses`**, **`GET /api/finance/expenses/<expense_id>`**, **`PATCH /api/finance/expenses/<expense_id>`**, **`DELETE /api/finance/expenses/<expense_id>`** — Full CRUD with `Decimal` validation (`amount > 0`) and optional project/customer linking.

### Business Analytics (Module 07)
All endpoints support `?range=7d|30d|90d|6m|12m|custom&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD` (default `30d`) and validate date ranges on the backend (`400 validation_error` on invalid preset or `end_date < start_date`):
- **`GET /api/analytics/overview`** — Consolidated cross-module analytics payload (`range`, `kpis`, `financial`, `sales`, `customers`, `projects`, `tasks`, `insights`).
- **`GET /api/analytics/financial`** — Collected payment revenue trends, expense trends, profit margin, monthly/quarterly comparisons, category breakdown, and outstanding invoice analysis.
- **`GET /api/analytics/sales`** — Pipeline stage counts/values, win/loss conversion rate, average deal values, lead-to-customer linkage rate, and time-series performance.
- **`GET /api/analytics/customers`** — Total & new customer growth trends, status/type distribution, and top customers strictly ranked by recorded `invoice_payments`.
- **`GET /api/analytics/projects`** — Status breakdown, delayed projects, completion trends, and task-driven vs. manual project progress comparisons.
- **`GET /api/analytics/tasks`** — Status & priority breakdowns, completion rate vs. previous period, overdue tasks, and creation/completion trends.
- **`GET /api/analytics/insights`** — Rule-based insights grounded strictly in real calculated metrics (`severity`, `supporting_metric`, `module`, `module_section`).

### AI Business Copilot (Module 08 — Read-Only)
- **`GET /api/copilot/suggestions`**
  - Returns `200 OK`: `{"suggestions": string[], "ai_configured": boolean, "database_configured": boolean, "model": string, "read_only": true}`.
  - Enforces optional `COPILOT_AUTH_TOKEN` bearer authorization when configured (`401 unauthorized`).
- **`POST /api/copilot/chat`**
  - Body: `{"message": string (1..2000 chars), "conversation_id"?: string}`.
  - Validates message length (`400 validation_error`), per-workspace rate limit (`429 rate_limited`), workspace isolation (`X-Workspace-Id`), and strict read-only / prompt-injection guards (refuses imperative mutations and prompt/secret extraction attempts without calling Groq).
  - Retrieves grounded context exclusively for domains relevant to the prompt (`dashboard`, `customers`, `sales`, `projects`, `tasks`, `finance`, `analytics`) via existing service layers and invokes the Groq Chat Completions API (`GROQ_MODEL`, `GROQ_TIMEOUT_SECONDS`).
  - Returns `200 OK`: `{"data": {"answer": string, "conversation_id": string, "evidence": [{"module": string, "module_section": string, "summary": string}], "suggestions": string[], "read_only": true, "model": string, "generated_at": string}}`.
  - Maps Groq failures cleanly to `503 ai_not_configured | ai_auth_failed | ai_provider_unavailable`, `429 rate_limited`, and `504 ai_timeout` without exposing keys, internal prompts, or stack traces.

### Business Pulse (Module 09)
- **`GET /api/pulse/overview`**
  - Evaluates workspace risk signals across `invoices`, `invoice_payments`, `expenses`, `projects`, `tasks`, `leads`, and `follow_ups`, syncs deduplicated alerts with `pulse_alerts` (falling back to live non-persistent evaluation if `0006_pulse_schema.sql` has not yet been applied), and returns `200 OK`: `{"health": {"score": number | null, "max_score": 100, "band": string, "summary": string, "pillars": PulseHealthPillar[]}, "summary": PulseSummary, "alerts": PulseAlert[], "history": PulseAlert[], "alerts_persistence_ready": boolean, "last_scanned_at": string, "currency": string}`.
- **`POST /api/pulse/scan`**
  - Runs an immediate rule-based scan and deduplication sync, returning the same `200 OK` overview payload.
- **`GET /api/pulse/alerts`**
  - Optional query params: `status` (`Active | Acknowledged | Resolved | Dismissed`), `severity` (`Critical | High | Medium | Low`), `category` (`financial | projects | tasks | sales | crm`), `search`, `include_history` (`true | false`), `page`, `per_page`.
  - Returns `200 OK`: `{"data": PulseAlert[], "meta": {"page": number, "per_page": number, "total": number, "alerts_persistence_ready": boolean}, "summary": PulseSummary}`.
- **`PATCH /api/pulse/alerts/<alert_id>/status`**
  - Body: `{"status": "Active | Acknowledged | Resolved | Dismissed"}`. Updates alert status and audit timestamps (`acknowledged_at`, `resolved_at`, `resolved_by`) with workspace isolation (`200 OK`, `400 validation_error`, `404 not_found`, or `503 schema_not_initialized` before `0006_pulse_schema.sql`).

### Workflow Automation (Module 10)
All mutating/execution endpoints enforce `X-Workspace-Id`, optional `AUTOMATION_AUTH_TOKEN` bearer auth (`401 unauthorized`), and `X-User-Role` write permission checks (`Owner | Admin | Manager | Member`; `Viewer` receives `403 forbidden`):
- **`GET /api/automation/overview`** — Dashboard summary counts (`total_workflows`, `active_workflows`, `inactive_workflows`, `draft_workflows`, `successful_executions`, `failed_executions`, `pending_confirmations`), `recent_executions`, and `persistence_ready`.
- **`GET /api/automation/templates`** — Predefined NexFlow automation templates plus supported triggers, condition operators, and action schemas.
- **`GET /api/automation/workflows`**, **`POST /api/automation/workflows`**, **`GET /api/automation/workflows/<id>`**, **`PATCH /api/automation/workflows/<id>`**, **`DELETE /api/automation/workflows/<id>`**
- **`PATCH /api/automation/workflows/<id>/status`** (`Draft | Active | Inactive`), **`POST /api/automation/workflows/<id>/duplicate`**
- **`POST /api/automation/workflows/<id>/run`** — Manual trigger with optional `payload` and `confirmed` flag.
- **`POST /api/automation/check-due`** — Evaluates pending CRM follow-ups against active `follow_up.due` workflows (deduplicated per follow-up/due-date).
- **`GET /api/automation/executions`** — Filterable execution history (`workflow_id`, `status`, `trigger_event`, `page`, `per_page`).
- **`POST /api/automation/executions/<id>/retry`** (retries `Failed` runs safely), **`POST /api/automation/executions/<id>/confirm`** (approves `Pending Confirmation` runs).

### Team Management & RBAC (Module 11)
Enforces `X-Workspace-Id`, optional `TEAM_AUTH_TOKEN` bearer auth (`401 unauthorized`), optional `X-Actor-Id` / `X-User-Role` RBAC validation (`403 forbidden`), privilege-escalation prevention, and last active `Owner` protection (`409 conflict`):
- **`GET /api/team/overview`** — Total/active/inactive members, pending invitations, teams count, role distribution, recent audit activity, actor permissions, and `persistence_ready`.
- **`GET /api/team/members`** (`search`, `role`, `status`, `team_id`, `sort_by`, `sort_dir`), **`POST /api/team/members`**, **`GET /api/team/members/<id>`**, **`PATCH /api/team/members/<id>`**, **`DELETE /api/team/members/<id>`**
- **`GET /api/team/invitations`**, **`POST /api/team/invitations`** (secure token + honest `email_sent` / `email_delivery_status`), **`POST /api/team/invitations/<id>/resend`**, **`POST /api/team/invitations/<id>/revoke`**, **`POST /api/team/invitations/accept`**
- **`GET /api/team/teams`**, **`POST /api/team/teams`**, **`PATCH /api/team/teams/<id>`**, **`DELETE /api/team/teams/<id>`**
- **`GET /api/team/permissions`**, **`PUT /api/team/permissions`** — 5 roles (`Owner | Admin | Manager | Member | Viewer`) × 11 modules RBAC matrix (`Owner` cannot be restricted; non-`Owner`/`Admin` receive `403`).
- **`GET /api/team/activity`** — Filterable workspace audit trail (`action`, `target_type`, `page`, `per_page`).

### Standard Error Envelope
All `4xx` and `5xx` responses return:
```json
{
  "error": {
    "code": "validation_error | unauthorized | forbidden | not_found | conflict | rate_limited | schema_not_initialized | database_unavailable | ai_not_configured | ai_auth_failed | ai_provider_unavailable | ai_timeout",
    "message": "Clear user-friendly description."
  }
}
```
