# Insight-to-Action · Phase 3

A founder needs to know which customer to follow up with and how much remains unpaid. Pulse supplies the alert, Finance owns the invoice, and Copilot can help interpret the available records. There is no automatic payment, reminder or change of business status.

## Rehearse the case offline

Open `Review/NexFlow-Intelligence.html` in a browser after extracting the archive. It uses a sample workspace. No login or network is needed. The accompanying `Review/NexFlow-Insight-to-Action.mp4` records the same interaction, with a pointer added to make clicks visible.

1. Select **Financial Health**. Read the deductions for an overdue invoice and for spending above collections. Press Escape to return. **Critical** filters the six open alerts to three.
2. Choose **Overdue invoice INV-9001**. **Inspect invoice** shows a $6,000 total, $1,000 paid and $5,000 outstanding. **Why it matters** shows the backend explanation and detection times. The recommended action comes from Pulse.
3. Choose **Ask Copilot**. Compare the editable question with the source record on the right. On a phone use **Source**. Try a different question. The offline composer allows drafting only. The page displays no model output.
4. Choose **Open invoice**. Offline, the read-only dialog displays the available invoice fields. The connected application follows the Finance route and fetches the invoice by UUID. A permitted operator can choose **Record Payment** to review the form. Stop there during a demonstration. Recording a payment requires a real receipt and explicit submission.

## In a configured workspace

Sign in with an approved account, open `/#pulse` and select an actual alert. In Copilot, check the number, edit the question, then send deliberately. Only the question text and an optional conversation UUID are sent in the chat body. Copilot retrieves its own bounded context. Expand the response sources and compare them with the invoice before acting. A general Finance source opens the module. The separate **Open invoice** control uses the original Pulse UUID. A source summary cannot establish that a model saw one specific invoice. If the invoice changed after detection, rely on the refreshed Finance record and review the alert again.

An existing custom draft is preserved. Choosing a question replaces it. The remove-context control detaches the alert and clears its suggested draft. It leaves prior turns intact. Clear conversation starts a new local conversation after confirmation. The backend provides no delete-history endpoint. Stop aborts the browser request. The provider can still complete it and quota or history may be affected. Retry sends the stored failed question again. No partial response is simulated.

## Code ownership and record resolution

| Existing capability | Phase 3 addition |
|---|---|
| Flask risk rules, score, persistence, history and status updates | Interactive gauge, factor drill-downs, severity filters, searchable queue, detail view and status confirmation |
| Supabase session, workspace profile, permissions and typed fetch | In-memory alert handoff within the keyed workspace. No new auth provider, session storage or API |
| Groq retrieval, conversation IDs, suggestions and module summaries | Shared response renderer, expandable sources, copy, abort, retry, editable record questions, inline invoice and phone dialog |
| Existing operation pages, invoice drawer and payment form | Allowlisted links, workspace and identity checks, native invoice dialog, responsive controls and confirmation for payment removal |
| Phase 2 dashboard review | Independent intelligence review with the same React components and an exported upstream test case |

`frontend/src/modules/intelligence/links.ts` checks the source against known destinations, current view access and the selected workspace when available. Only an expected type and UUID get a specific destination. Missing IDs, workspace-level issues or mismatched types fall back to the allowed module. Unknown modules or denied access have no link. `useRecordLink` consumes the parameter once with `history.replaceState`. These links are routing instructions, never credentials.

| Pulse record | Destination | Behavior |
|---|---|---|
| finance / invoice | `#finance?record=<uuid>` | Invoice detail and existing actions |
| projects / project | `#projects?record=<uuid>` | Project detail |
| tasks / task | `#tasks?record=<uuid>` | Task detail |
| sales / lead | `#sales?record=<uuid>` | Sales pipeline lead detail |
| customers / follow_up | `#customers?followUp=<uuid>` | CRM follow-ups, all statuses, focus matching row or report missing |
| finance / workspace | `#finance` | No guessed invoice |

## How the score is obtained

The source is `backend/app/pulse/service.py` at `8ecbb23`. The UI never computes a replacement health band. Each pillar starts at 25, is floored at zero and the four results are added. No data yields a null score and a dash. The bands begin at 80 for Healthy, 60 for Attention Needed and 40 for At Risk. Lower numeric scores are Critical. These rules describe operational signals, not a credit rating or a forecast.

| Pillar | Existing deductions | Exported test |
|---|---|---:|
| Financial Health | 6 per overdue unpaid invoice up to 15, 6 for monthly deficit, 2 for at least two due soon | 13 |
| Project Delivery | 7 per delayed project up to 16, 4 per at-risk deadline up to 6, 3 if a high-priority project is on hold | 18 |
| Task Execution | 5 per high or critical overdue task and 3 per other overdue task, combined cap 18. Another 4 if overdue exceeds 30% of open tasks, 1 for any unscheduled urgent task | 16 |
| Pipeline & CRM | 4 per missed close up to 12, 4 per overdue follow-up up to 8, 2 per stale deal up to 5 | 17 |

The example totals 64/100. The charts show returned points divided by maximum points, severity counts as proportions of their sum and invoice paid amount divided by positive total. Visual ratios are bounded to the track. The balance is the API field. No trend or financial prediction is synthesized.

## Reproducing the snapshot

From `nexflow` with the backend test packages installed, run `python redesign-docs/export_intelligence.py` only when intentionally refreshing the sample. It captures the first result from `test_pulse_detects_all_risks_deduplicates_and_auto_resolves` using the in-memory repository and Finance serializer, and reads the server question list. This fixture has invoice totals without a payment ledger. It cannot establish who paid or when. A fresh run changes timestamps and generated alert IDs. Review the JSON diff before rebuilding. The preview does not import the browser protocol tests or their parser tokens. Production loads neither sample entry.

See [QA](QA_REPORT.md), [contracts](../docs/API_CONTRACTS.md) and [remaining integration work](BACKEND_ISSUES.md).

## Phase 4 · A second entry point

In [Business Nexus](BUSINESS_NEXUS.md), select an overdue invoice and choose **Review in Pulse**. The link passes its invoice UUID. Pulse checks the workspace, Finance section, invoice type and exact record ID before selecting an alert. When no matching alert exists, return to the invoice in Nexus. **View in Nexus** pivots back from a supported alert. The Phase 3 linked question and invoice action remain available. A direct Nexus question instead opens a plain, editable draft and clears older alert context.

The Phase 3 Intelligence file retains INV-9001. The independent Phase 4 Nexus sample uses INV-1042 because its in-memory Finance history includes a real child payment row for demonstration. Do not merge the datasets or treat either as live. Source navigation from the sample is read-only.

## Phase 5 connection

A verified automatic invoice event in [Workflow Studio](WORKFLOW_STUDIO.md) can open its exact invoice in Finance, Nexus or Pulse when authorized. The existing search for the corresponding Pulse alert can report no match. A saved Automation notification can return to its parent workflow by UUID. The studio prepares an editable question using the workflow name, event and optional recorded outcome. It does not automatically submit a chat, initiate an automation through Copilot or record a payment.
