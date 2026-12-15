# NexFlow — Database Schema

> **Migration Files**: `supabase/migrations/0001_crm_schema.sql`, `supabase/migrations/0002_crm_grants.sql`, `supabase/migrations/0003_projects_schema.sql`, `supabase/migrations/0004_tasks_schema.sql`, `supabase/migrations/0005_finance_schema.sql`, `supabase/migrations/0006_pulse_schema.sql`, `supabase/migrations/0007_automation_schema.sql`, and `supabase/migrations/0008_team_schema.sql`. Apply SQL migrations in Supabase SQL Editor or via Supabase CLI (`supabase db push`).

## 1. Core Design Principles
- All tables live in **Supabase PostgreSQL** and are managed via SQL migration files in `supabase/migrations/`.
- Every domain record uses a `uuid` primary key (`gen_random_uuid()`) and standard audit timestamps (`created_at`, `updated_at`) maintained by `set_updated_at()`.
- Workspace scoping (`workspace_id`) and Row Level Security (`ENABLE ROW LEVEL SECURITY`) support clean multi-tenant isolation.
- Monetary columns use `NUMERIC(12, 2)`, never floating-point storage.

## 2. Implemented Schema

### Module 02 (CRM) & Module 03 (Sales Pipeline — `0001_crm_schema.sql`, `0002_crm_grants.sql`)
- **`customers`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `full_name` (`text` NOT NULL), `company_name` (`text`), `email` (`text`, unique per workspace when non-empty), `phone` (`text`), `website` (`text`), `customer_type` (`Prospect` | `Active Client` | `Enterprise` | `Partner` | `Other`), `status` (`Active` | `Onboarding` | `Inactive` | `Churned`), `address` (`text`), `notes` (`text`), `created_at`, `updated_at`.
- **`leads`** *(shared by CRM and Sales Pipeline)*:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `customer_id` (`uuid` FK -> `customers.id` ON DELETE SET NULL), `title` (`text` NOT NULL), `contact_name` (`text` NOT NULL), `company_name` (`text`), `email` (`text`), `phone` (`text`), `source` (`Inbound` | `Referral` | `Outbound` | `Website` | `Social` | `Event` | `Partner` | `Other`), `estimated_value` (`numeric(12, 2)` >= 0), `expected_close_date` (`date`), `assigned_to` (`text`), `follow_up_date` (`date`), `status` (`New` | `Contacted` | `Interested` | `Negotiation` | `Won` | `Lost`), `notes` (`text`), `created_at`, `updated_at`.
- **`customer_interactions`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `customer_id` (`uuid` FK -> `customers.id` ON DELETE CASCADE), `lead_id` (`uuid` FK -> `leads.id` ON DELETE SET NULL), `interaction_type`, `summary`, `notes`, `occurred_at`, `created_at`, `updated_at`.
- **`follow_ups`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `customer_id` (`uuid` FK -> `customers.id` ON DELETE CASCADE), `lead_id` (`uuid` FK -> `leads.id` ON DELETE CASCADE), `title`, `due_date`, `status`, `notes`, `completed_at`, `created_at`, `updated_at`.

### Module 04 (Project Management — `0003_projects_schema.sql`)
- **`projects`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `customer_id` (`uuid` NOT NULL FK -> `customers.id` ON DELETE CASCADE), `opportunity_id` (`uuid` nullable FK -> `leads.id` ON DELETE SET NULL), `name` (`text` NOT NULL), `description` (`text`), `start_date` (`date`), `deadline` (`date`, checked `>= start_date`), `budget` (`numeric(12, 2)` nullable, `>= 0`), `status` (`Planning` | `In Progress` | `On Hold` | `Completed`), `priority` (`Low` | `Medium` | `High` | `Urgent`), `progress_percentage` (`integer` `0..100`), `notes` (`text`), `created_at`, `updated_at`.
  - Includes `trg_projects_updated_at`, RLS enabled, and explicit `service_role` table grants.

### Module 05 (Task Management — `0004_tasks_schema.sql`)
- **`tasks`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `project_id` (`uuid` nullable FK -> `projects.id` ON DELETE SET NULL), `customer_id` (`uuid` nullable FK -> `customers.id` ON DELETE SET NULL), `title` (`text` NOT NULL), `description` (`text`), `assigned_to` (`uuid` nullable, ready for Module 11 Team Management), `status` (`Todo` | `In Progress` | `In Review` | `Completed`), `priority` (`Low` | `Medium` | `High` | `Urgent`), `start_date` (`date`), `due_date` (`date`, checked `>= start_date`), `completed_at` (`timestamptz`), `created_at`, `updated_at`.
  - Includes `trg_tasks_updated_at`, RLS enabled, workspace/status/priority/project/customer/due-date indexes, and explicit `service_role` table grants. Deletion of a task does not delete linked projects or customers (`ON DELETE SET NULL` on foreign keys).

### Module 06 (Financial Management — `0005_finance_schema.sql`)
- **`invoices`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `customer_id` (`uuid` nullable FK -> `customers.id` ON DELETE SET NULL), `project_id` (`uuid` nullable FK -> `projects.id` ON DELETE SET NULL), `opportunity_id` (`uuid` nullable FK -> `leads.id` ON DELETE SET NULL), `invoice_number` (`text` NOT NULL, unique case-insensitively per workspace), `title` (`text`), `issue_date` (`date`), `due_date` (`date`, checked `>= issue_date`), `status` (`Draft` | `Sent` | `Partially Paid` | `Paid` | `Overdue` | `Cancelled`), `subtotal` (`numeric(12, 2)`), `tax_rate` (`numeric(5, 2)` `0..100`), `tax_amount` (`numeric(12, 2)`), `total_amount` (`numeric(12, 2)`), `paid_amount` (`numeric(12, 2)` checked `<= total_amount`), `notes` (`text`), `created_at`, `updated_at`.
- **`invoice_items`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `invoice_id` (`uuid` NOT NULL FK -> `invoices.id` ON DELETE CASCADE), `description` (`text` NOT NULL), `quantity` (`numeric(10, 2)` `> 0`), `unit_price` (`numeric(12, 2)` `>= 0`), `line_total` (`numeric(12, 2)` `>= 0`), `sort_order` (`integer`), `created_at`, `updated_at`.
- **`invoice_payments`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `invoice_id` (`uuid` NOT NULL FK -> `invoices.id` ON DELETE CASCADE), `payment_date` (`date`), `amount` (`numeric(12, 2)` `> 0`), `payment_method` (`Bank Transfer` | `Card` | `Cash` | `Check` | `ACH` | `Wire` | `Other`), `reference` (`text`), `notes` (`text`), `created_at`, `updated_at`.
- **`expenses`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `project_id` (`uuid` nullable FK -> `projects.id` ON DELETE SET NULL), `customer_id` (`uuid` nullable FK -> `customers.id` ON DELETE SET NULL), `category`, `description` (`text` NOT NULL), `amount` (`numeric(12, 2)` `> 0`), `expense_date` (`date`), `payment_method`, `notes` (`text`), `created_at`, `updated_at`.
- All four tables include `updated_at` triggers, RLS enabled, and explicit `service_role` table grants.

### Module 09 (Business Pulse — `0006_pulse_schema.sql`)
- **`pulse_alerts`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `fingerprint` (`text` NOT NULL, unique per workspace via `uq_pulse_alerts_workspace_fingerprint`), `severity` (`Critical` | `High` | `Medium` | `Low`), `status` (`Active` | `Acknowledged` | `Resolved` | `Dismissed`), `category` (`financial` | `projects` | `tasks` | `sales` | `crm`), `rule_code` (`text`), `title`, `description`, `why_it_matters`, `recommended_action`, `module`, `module_section`, `record_type`, `record_id` (`uuid` nullable), `record_label`, `metric_value`, `due_date` (`date`), `first_detected_at`, `last_detected_at`, `acknowledged_at`, `resolved_at`, `resolved_by` (`auto` | `user`), `last_condition_active` (`boolean`), `created_at`, `updated_at`.
  - Includes `trg_pulse_alerts_updated_at`, RLS enabled, workspace/status/severity/category/record indexes, and explicit `service_role` grants.

### Module 10 (Workflow Automation — `0007_automation_schema.sql`)
- **`automation_workflows`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `name` (`text` NOT NULL), `description` (`text`), `status` (`Draft` | `Active` | `Inactive`), `trigger_event` (`customer.created` | `lead.created` | `lead.status_changed` | `project.created` | `project.status_changed` | `task.created` | `task.completed` | `invoice.created` | `invoice.payment_status_changed` | `follow_up.due` | `manual.triggered`), `trigger_config` (`jsonb`), `conditions` (`jsonb` `{logic: 'AND'|'OR', rules: []}`), `actions` (`jsonb`), `else_actions` (`jsonb`), `template_key` (`text`), `requires_confirmation` (`boolean`), `execution_count`, `success_count`, `failure_count`, `last_executed_at`, `created_at`, `updated_at`.
- **`automation_executions`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `workflow_id` (`uuid` FK -> `automation_workflows.id` ON DELETE CASCADE), `workflow_name`, `trigger_event`, `trigger_payload` (`jsonb`), `event_key` (`text`, deduplicated per `(workspace_id, workflow_id, event_key)` via `uq_automation_executions_dedup`), `status` (`Success` | `Failed` | `Skipped` | `Pending Confirmation`), `branch_taken` (`THEN` | `ELSE` | `NONE`), `condition_matched` (`boolean`), `action_results` (`jsonb`), `error_message` (`text`), `is_manual` (`boolean`), `retry_count` (`integer`), `parent_execution_id` (`uuid` self-FK), `started_at`, `completed_at`, `created_at`, `updated_at`.
- Both tables include `updated_at` triggers, RLS enabled, workspace/status/trigger/execution indexes, and explicit `service_role` grants.

### Module 11 (Team Management & RBAC — `0008_team_schema.sql`)
- **`teams`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `name` (`text` NOT NULL, unique per workspace), `department` (`text`), `description` (`text`), `lead_member_id` (`uuid` FK -> `team_members.id` ON DELETE SET NULL), `created_at`, `updated_at`.
- **`team_members`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `full_name` (`text` NOT NULL), `email` (`text` NOT NULL, unique per workspace), `job_title` (`text`), `phone` (`text`), `role` (`Owner` | `Admin` | `Manager` | `Member` | `Viewer`), `team_id` (`uuid` FK -> `teams.id` ON DELETE SET NULL), `status` (`Active` | `Inactive`), `joined_at`, `last_active_at`, `created_at`, `updated_at`.
- **`team_invitations`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `email` (`text` NOT NULL, unique when `status = 'Pending'`), `full_name` (`text`), `role` (`Owner` | `Admin` | `Manager` | `Member` | `Viewer`), `team_id` (`uuid` FK -> `teams.id` ON DELETE SET NULL), `token` (`text` NOT NULL UNIQUE), `status` (`Pending` | `Accepted` | `Expired` | `Revoked`), `email_sent` (`boolean`), `email_delivery_status` (`sent` | `not_configured` | `failed`), `invited_by_id` (`uuid`), `invited_by_name` (`text`), `expires_at`, `accepted_at`, `revoked_at`, `resend_count`, `created_at`, `updated_at`.
- **`team_role_permissions`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `role`, `module_key` (`dashboard` .. `team`), `can_view`, `can_create`, `can_edit`, `can_delete`, `can_manage`, `UNIQUE (workspace_id, role, module_key)`, `created_at`, `updated_at`.
- **`team_activity_logs`**:
  - `id` (`uuid` PK), `workspace_id` (`uuid`), `actor_member_id`, `actor_name`, `actor_role`, `action`, `target_type` (`member` | `invitation` | `team` | `permission`), `target_id`, `target_label`, `details` (`jsonb`), `created_at`.
- All five tables include RLS enabled, indexes, `updated_at` triggers (where applicable), and explicit `service_role` grants.

---

## 3. Planned Future Entities & Relationships

### Platform & Access
- **`workspaces`**, **`users` / `profiles`**.

### Operations & Intelligence
- **`pulse_snapshots`**, **`activity_logs`**, **`copilot_conversations`**, **`copilot_messages`**, **`documents`**.
