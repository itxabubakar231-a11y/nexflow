# Intelligent Workflow Studio

**NexFlow · Emerald Edition · Phase 5 · 15 December 2026**

A team reviewing a partial payment needs to know whether someone will follow up. The studio shows the event, the rule that evaluated it, the proposed actions and the records created after approval. It distinguishes a local comparison from an execution stored by Flask.

## Try the case in one minute

Download `NexFlow-Workflow-Studio.html` and open it in a full browser such as Chrome or Edge. The file contains its own scripts, fonts, styles and sample data. In the extracted package it lives in `Review/`. If a file viewer blocks scripts, open the downloaded file directly in a browser.

1. Start on **Invoice collection follow-up**. Select the forest-green trigger, then **Match all rules**. The inspector shows a recorded $8,000 balance and the invoice status **Partially Paid**.
2. Choose **Test conditions**. Replace `8000` with `0` in `invoice.balance_due`. The route changes to **Skip**. Reset the inputs to see the matching branch and the approval requirement. Choose **Done**.
3. Select **Create task** and **Create follow-up**. Inspect the priority, dates and title templates. On small screens the inspector follows the diagram.
4. Open **Latest run** or select **INV-1042** in history. **Open task** and **Open follow-up** inspect the records returned by the two completed actions. Reopen the run to inspect the invoice, visit Business Nexus or Business Pulse, or prepare a Copilot draft.
5. Choose **All workflows** and **Failed** in history. The lead example failed because its input lacked a customer or lead identifier. Use the workflow name menu to find **Deal qualification**, which has an explicit Else action. **Explore settings** and **Templates** allow changes up to review.

The HTML is a frozen, labeled case. You can compare inputs and review saved outcomes without sending messages, executing actions or saving edits. Nexus and Pulse show the earlier invoice snapshot. Use the captioned MP4 to see a fresh approval and the two new records in an actual local Flask run. It uses synthetic workspace data and in-memory repositories. No payment was posted.

## How the example works

| Stage | Evidence |
|---|---|
| Source | The Phase 4 Orbit Freight case provides INV-1042, its existing payment and linked customer and project UUIDs. The exporter constructs the event payload and key in the same form as the Finance payment handler. |
| Dispatch | The exporter calls `AutomationService.dispatch_event` for `invoice.payment_status_changed`. The active rule matches once. Replaying the same event key produces no additional execution. |
| Conditions | `invoice.balance_due greater_than 0` AND `invoice.status in Partially Paid, Overdue`. Comparison uses the values in the event. An unpaid balance on its own cannot emit an event. |
| Decision | The matching branch waits in `Pending Confirmation`. The task and CRM stores remain unchanged. The rule has no Else actions, so an unmatched input produces `Skipped`. |
| Approval | After explicit approval the service creates a High priority Todo task titled “Review balance on INV-1042” due in one day, followed by a Pending CRM reminder titled “Confirm payment date for INV-1042” due in two days. Offsets use the service date when the actions run. |
| Verification | The two result IDs match the new records. Both belong to the invoice customer. The task also has the invoice project ID. Tests open each destination by its returned identifier. |

`redesign-docs/export_studio.py` creates the frozen case with the upstream test client, a controlled clock and local stores. It also exercises a separate pending manual run, an empty skipped run and a failed lead run. Four rules and these outcomes are saved in `frontend/review/studio.json`. The MP4 starts from a separate pending event. Browser requests in that recording pass through the real Flask handlers using a signed test identity, local membership and in-memory persistence.

## Architecture and original contribution

The existing MIT project supplies the server-side execution engine, event emitters, templates, auth, role checks, repositories, schema, API client and destination modules. The Phase 5 contribution is the rule explorer, interactive comparison, guarded editor, review and execution flow, filterable reports, source navigation, sample export and verification. This was AI-assisted implementation under the supplied product brief. Preserve upstream attribution. No change to production dependencies, SQL, server code, provider settings or API contracts was needed.

| Source below `frontend/src/` | Responsibility |
|---|---|
| `pages/WorkflowAutomationPage.tsx` | Preserves `#automation`. Loads scoped data, selects a rule, opens templates, gates commands, handles denial and preflights runs. |
| `modules/automation/studio.ts` | Typed event and action labels, payload scope checks, control permissions, condition comparison, record routing and draft generation. |
| `modules/automation/RuleMap.tsx` | Interactive trigger, condition group, ordered Then and Else steps, SVG paths, inspector and local comparison. The drawing follows actual element positions. |
| `modules/automation/WorkflowBuilderModal.tsx` | Loads real templates or saved rules. Configures the event, condition group and ordered action lists. Shows a review step before saving. |
| `modules/automation/ManualRunModal.tsx` | Separate reviews for manual execution, approval, retry, due check, activation, deactivation, duplication and deletion. |
| `modules/automation/History.tsx` | Workspace and rule scope, status and event filters, eight-row pages, error recovery, recorded results and typed links. |
| `App.tsx` and `modules/pulse/PulseAlertCard.tsx` | Editable Copilot draft and return from a workspace-matched workflow notification. |
| `studio-preview.tsx` and `styles/studio.css` | Separate sample entry and scoped UI. The production entry imports no fixture. |

## What the engine actually accepts

The source of truth is `backend/app/automation/{templates,routes,service}.py`, the business route emitters, SQL 0007 and the existing TypeScript contracts. The editor uses the catalog from the current workspace.

| Origin | Event IDs |
|---|---|
| Customer and sales routes | `customer.created`, `lead.created`, `lead.status_changed` |
| Projects | `project.created`, `project.status_changed` |
| Tasks | `task.created`, `task.completed` |
| Finance | `invoice.created`, `invoice.payment_status_changed` |
| Explicit operations | `follow_up.due` through the due check, `manual.triggered` for manual rules |

An automatic dispatch considers Active rules for the exact event and optional `trigger_config.to_status`. The editor offers that filter for lead, project and invoice status changes. The server checks the workspace, workflow and event key for duplicate dispatch and suppresses nested dispatch while running actions. No polling job or clock-based payment detector was added. The due check must be requested explicitly.

One flat AND or OR group reads dotted payload fields. An empty group matches. Operators are `equals`, `not_equals`, `contains`, `not_contains`, `greater_than`, `greater_or_equal`, `less_than`, `less_or_equal`, `is_empty`, `is_not_empty` and `in`. The last uses comma-separated alternatives. The editor accepts event field paths. A path can be absent in a particular payload.

**Test conditions** evaluates only the group against editable scalar strings. It can populate selected, permitted fields from a matching non-manual event in the ten recent executions returned by overview. Missing or restricted values remain blank. It uses decimal comparisons without coercing large input strings through JavaScript Number. The parity checks cover a finite sample of inputs. This check cannot verify dispatch eligibility, rule freshness, target existence, business validation, action permissions or execution. It creates no history. The server owns all real outcomes.

| Action | Operational limits |
|---|---|
| `create_task` | Creates a Todo task with configured priority, optional assignee, relative date and available customer or project context. |
| `assign_task` | Needs an assignee UUID. Task resolution checks explicit action ID, event ID, nested task ID and then the last task created in the branch. |
| `create_follow_up` | Requires a customer or lead ID resolvable from configuration or event. Creates a CRM reminder. |
| `update_record` | Only customer, lead, project or task. Destination services validate IDs and fields. The editor requires approval for rules containing this action. An existing rule can have different approval settings. |
| `send_notification` | Attempts to persist an in-app Pulse alert. The report distinguishes `persisted_to_pulse` from merely completing this step. No email or external messaging. |

## Controls, permissions and history

- The app requires a configured session, matching auth user and synchronized active workspace, plus Automation view permission. It remounts the workspace on identity, workspace or permission changes, aborts stale reads, rejects mismatched data and clears protected content on access denial. No unauthorized fallback data is supplied.
- Writes also need `overview.can_edit`, a server write role (Owner, Admin, Manager or Member) and the method-specific Automation grant. POST requires create, PATCH edit and DELETE delete. Viewer has no mutation controls. The due check additionally requires CRM visibility and an active due rule. Server-side downstream writes use Automation service authority. Separate target-module write checks cannot be assumed.
- **Run manually** accepts a workspace-scoped JSON object stored in execution history. It can run Draft and Inactive rules and bypasses event status filters. It sends `confirmed: false`. If approval is disabled, matching actions can write immediately after the user's review.
- **Approve and run** uses the recorded branch and original payload with the current saved actions. **Retry execution** reevaluates the original input under the current definition, creating a linked execution with immediate confirmation. Earlier steps may already have written data. Inspect the destination records before retrying. The client refetches the definition before manual run, approval and retry. This cannot prevent a concurrent edit after the read.
- **Check due follow-ups** checks every pending reminder due today or earlier and can run all matching active rules in this workspace. The event key includes the reminder ID and due date. Deactivation stops new automatic matches. Deletion also removes the workflow's history. Neither undoes earlier business changes.
- `Success`, `Failed`, `Pending Confirmation` and `Skipped` are separate recorded results. A failed execution can arrive with HTTP 200. Counters track successful and failed runs. No atomic rollback, exactly-once guarantee, automatic retry or immutable historical rule snapshot is assumed.
- Only scoped event UUIDs from automatic events open source records. The due reminder projection omits a nested workspace field and is accepted only within a verified execution. Manual input and retries never become source links. Only completed, typed task and reminder results link directly. An update result omits the target type and has no guessed destination.
- Invoice events hand their exact ID to Finance, Nexus or Pulse when allowed. An alert may be unavailable. The existing Pulse overview can synchronize alerts. A visible `AUTOMATION_NOTIFICATION` with a workspace-matched workflow ID can return to `#automation?workflow=UUID`. Missing workflows produce a warning. Ask Copilot prepares a draft using workflow name, event and optional outcome without copying raw payloads or errors. It requires Copilot view and create permission. No request is sent until a user submits it.

## Continuation

See [HANDOFF](../HANDOFF.md), [QA](QA_REPORT.md), [file inventory](CHANGED_FILES.md), [API notes](../docs/API_CONTRACTS.md) and [submission checklist](../HACKATHON_COMPLIANCE.md). Phase 5 stops here. Hosted authentication, live persistence and permissions, provider verification, deployment, GitHub submission and the live event demonstration remain pending.

For a future Phase 6 session attach `NexFlow-Emerald-Phase5.zip`, select GPT-6.2 High, paste the instruction below and append the approved Phase 6 brief.

> Use GPT-6.2 High. Continue from the complete NexFlow-Emerald-Phase5.zip, in the extracted nexflow folder. Do not apply any patch to this source. Read AGENTS.md and HANDOFF.md first, then all required docs files, redesign-docs/MASTER_CONTEXT.md, PHASE_PROGRESS.md, WORKFLOW_STUDIO.md, BUSINESS_NEXUS.md, INSIGHT_TO_ACTION.md, QA_REPORT.md, BACKEND_ISSUES.md, CHANGED_FILES.md and HACKATHON_COMPLIANCE.md. Verify the local baseline against the archive and preserve backend 8ecbb23187a98a00fc5328700abb971bdada7cf0 and newer verified team changes. Check git status and HEAD only in an actual checkout. Reproduce the local checks in QA_REPORT.md with Node 24 and Python 3.12. Keep Phases 1–5, existing routes, grants, confirmations, production and preview separation intact. Treat Flask as authoritative. Distinguish offline fixtures, local Flask execution and authorized live evidence. No push, deployment, migration, submission, external send, financial mutation or backend contract change without specific authorization. Implement only the Phase 6 scope I supply in this message. If it is missing, wait for it. Update continuity and evidence, then stop after that scope.
