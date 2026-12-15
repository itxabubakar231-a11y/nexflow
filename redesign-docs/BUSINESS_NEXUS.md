# NexFlow · Business Nexus

**Emerald Edition · Phase 4 · 15 December 2026**

**Phase 5 continuity.** [Workflow Studio](WORKFLOW_STUDIO.md) opens the existing `#nexus?invoice=UUID` route from verified automatic Finance events. The sample reuses the Orbit Freight invoice snapshot. Opening a graph from the studio never fabricates a graph edge or inserts a new synthetic task into the older snapshot. The Phase 4 instructions below are historical. Use the [current handoff](../HANDOFF.md) to continue.

A founder reviewing an overdue invoice can check who owes the money, which delivery it covers and what has already arrived before contacting the customer. Business Nexus connects six existing record types through nine declared foreign keys. The source and offline demonstration are ready for local review. Live provider validation remains open.

## A one-minute demonstration

Download `Review/NexFlow-Business-Nexus.html` and open the saved file in Chrome or Edge. No installation, server or account is required. The sample runs entirely in the browser. The captioned screen recording is `Review/NexFlow-Business-Nexus.mp4`.

1. Find **Orbit Freight** using the map search. Its six neighbors and the customer make seven visible records. The ten lines include direct links among those neighbors. Hide Deals, then restore them to see the related lines disappear and return.
2. Select **INV-1042**. On a phone tap **Details**. Follow its two highlighted links to Orbit Freight and the completed API integration project. The sample invoice was due November 30, 2026. It is partially paid and overdue. Of $12,000 billed, $4,000 has arrived and $8,000 remains due.
3. Choose **Show payments**. Select **$4,000** to check the November 14 bank transfer, reference DEP-1042. Choose **Open parent invoice** to inspect the source. Close the read-only summary.
4. Select **INV-1042** again and choose **Review in Pulse**. Inspect the invoice on the matching alert, choose **Ask Copilot**, read or edit the question and use **Open invoice**. Sending and business changes are disabled in the sample.
5. To show why identifiers matter, reset and expand **Driver portal**. **Map depots** has a project ID and no customer ID. It appears next to its project and has no direct line to Orbit Freight.

The configured application opens the existing record drawers. It keeps control of payment entry in Finance. Nexus does not submit a payment, change an alert, contact a customer or send a chat. Navigating to Pulse invokes its existing overview request, which may synchronize alerts on the server.

## Relationship architecture

The schema below comes from `supabase/migrations`. The frontend reads `frontend/src/types/api.ts` using the unchanged client in `frontend/src/services/api.ts`. A sales opportunity is a `Lead`. The table shows the direction of each stored reference. The map supports traversal in both directions.

| Child field | Referenced primary key | Migration |
|---|---|---|
| `leads.customer_id` | `customers.id` | 0001 CRM |
| `projects.customer_id` | `customers.id` | 0003 Projects |
| `projects.opportunity_id` | `leads.id` | 0003 Projects |
| `tasks.customer_id` | `customers.id` | 0004 Tasks |
| `tasks.project_id` | `projects.id` | 0004 Tasks |
| `invoices.customer_id` | `customers.id` | 0005 Finance |
| `invoices.opportunity_id` | `leads.id` | 0005 Finance |
| `invoices.project_id` | `projects.id` | 0005 Finance |
| `invoice_payments.invoice_id` | `invoices.id` | 0005 Finance |

No independently addressable contact entity was found in the supplied schema and response models. The inspector can show customer name, phone and email or a lead's contact name. Names, phone numbers, amounts, matching text and nested labels never establish a connection. A shared project creates no implied customer, deal or payment link.

### Existing reads and destinations

| Permission with `can_view` | GET route | Response used | Existing source |
|---|---|---|---|
| crm | `/api/customers` | `data` | `#customers?record=<id>` |
| sales | `/api/sales/pipeline` | `opportunities` once across stages | `#sales?record=<id>` |
| projects | `/api/projects` | `data` and `meta` | `#projects?record=<id>` |
| tasks | `/api/tasks` | `data` and `meta` | `#tasks?record=<id>` |
| finance | `/api/finance/invoices` | `data` and `meta` | `#finance?record=<id>` |
| finance | `/api/finance/invoices/<id>` | `data.invoice` and `data.payments` on expansion | Parent invoice in Finance |

1. **Scope.** A configured session, synchronized authenticated profile, matching user IDs and matching active workspace UUID are required for operational data. The existing API client supplies the bearer and workspace headers. Nexus requests only explicitly permitted modules. The server retains authority over membership and record access. A missing grant yields no read for that module. A 401 or 403 suppresses the graph until a successful reload.
2. **Load.** Source groups run concurrently. Projects, tasks and invoices each read at most five sequential pages, requesting 100 rows per page. Insufficient or failed groups are disclosed. The customer and pipeline APIs supply arrays. Their server-side limits may affect completeness. No payment history query runs on mount. Refresh rebuilds the snapshot.
3. **Connect.** The graph requires a valid UUID, a usable title and the selected workspace on each row. A per-workspace `kind:UUID` key prevents cross-type collisions. Duplicate keys keep the first accepted row. A second pass joins only present endpoints after access checks. Filters and neighborhood pages remove lines whose endpoints are hidden. Invalid and dangling links disappear. Risk labels follow server overdue and delayed fields. Finance supplies the amounts. The display uses the existing USD formatter.
4. **Verify details.** The list invoice and detail must agree on workspace, ID, number, relationship IDs, status, totals, balance, due date and update timestamp. Every payment must have its own UUID, the same workspace, the requested invoice ID and a finite amount. An inconsistent detail is rejected as a unit. No payments are derived from the paid total. Selection changes cancel pending detail requests. Refresh, workspace, user and grant changes discard the relevant state. Graph state stays in memory.
5. **Act.** A permitted overdue invoice links to `#pulse?invoice=<uuid>`. A match requires the active workspace, `finance` section, `invoice` record type and exact `record_id`. An absent alert produces a message. The reverse route is `#nexus?invoice=<uuid>`. The existing Phase 3 alert context remains available. Direct Nexus **Ask Copilot** requires Copilot view and create grants. It clears any old alert attachment and replaces the current unsent draft with editable text. Invoice text includes the paid amount, balance and available due date. This creates no new AI retrieval capability.

### Interaction model

The starting focus favors the customer with the most direct connections, then the most connected available record. The map shows one hop and pages through six neighbors at a time. Flagged neighbors appear first. With at most six places, the layout checks at most 720 orders to keep related peripheral records near each other. It also renders verified links between visible peripheral records. Dense cases can still have crossing lines.

Select to inspect, **Expand** to recenter and the back arrow to retrace a prior focus. **List** exposes the loaded, filtered records without requiring spatial navigation. The search menu shows up to 60 matches. Search covers visible types, IDs, names, statuses and inspector fields, including loaded payments. Use `/` for search, Enter to choose, Escape to dismiss, Tab to reach controls and arrow keys on the focused map to pan. Use `+` or `-` to zoom and `0` or Home to fit. Drag empty canvas or use a mouse wheel. Touch users can switch **Pan** on and off to preserve normal page scrolling. **Reset view** clears filters, navigation and expanded histories. Reduced motion removes transitions.

### Implementation and authorship

The existing team implementation owns auth, role checks, data storage, financial calculations, record forms, alert scoring and AI inference. The Phase 4 contribution is the scoped cross-module loader, verified relationship model, bounded SVG layout, keyboard and touch exploration, linked inspector, exact Pulse handoff, editable question, isolated review case and regression coverage. ChatGPT/Codex assisted with implementation, tests, documentation and capture. The team should retain genuine upstream authorship and disclose assistance. No AWS usage, eligibility, measured savings or competition result is asserted.

| Source area under `frontend/src` | Responsibility |
|---|---|
| `App.tsx` and `layouts/workspace.ts` | Lazy route, navigation, scoped workspace and shared Copilot composer |
| `modules/nexus/access.ts` and `services/nexus.ts` | Grants, paginated reads, cancellation and failure handling |
| `modules/nexus/graph.ts` and `layout.ts` | Validation, search, facts, adjacency, placement and connector paths |
| `pages/BusinessNexusPage.tsx`, `modules/nexus/*.tsx` and `styles/nexus.css` | Interaction state, accessible buttons, SVG, filters, camera, inspector and compact layout |
| `pages/BusinessPulsePage.tsx` and `modules/pulse/PulseAlertCard.tsx` | Exact alert selection and return to the invoice |
| `nexus-preview.tsx` | Separate review application using the frozen `frontend/review/nexus.json` |

React, TypeScript, Lucide, SVG and existing CSS tokens suffice. No new production or development package, lockfile change, backend edit, database migration or API contract change. The source archive includes the exact file inventory in `nexflow/redesign-docs/CHANGED_FILES.md` and a frontend, test and documentation patch in `Review/Phase4-only.patch`.

## Verification and limits

| Local evidence | Result |
|---|---|
| Clean dependency install, strict TypeScript, Vite production build and all three offline builds | Passed |
| Upstream backend suite and disconnected Flask contract probes | 57 tests and 14 probes passed |
| Local graph model and layout | 12 tests passed |
| Chromium dashboard, routes, authentication and intelligence | 73 + 48 + 51 + 44 checks passed |
| Chromium offline Nexus and intercepted signed-in Nexus flows | 33 + 30 checks passed |
| Comparison with Phase 3 | All 88 backend and Supabase files identical. Six login, signup and dashboard screenshots identical |
| Fixture separation | 19 sample markers absent across 59 emitted production files. Offline walkthrough made zero external requests |

The 279 browser checks are assertions and scenarios. The example uses synthetic records created through local in-memory repositories and exported using actual Flask routes. The signed-in test uses browser protocol fixtures with the real client and SDK. No live Supabase, email, Groq, deployed workspace or payment was exercised. Screenshots are actual Chromium renders, including touch emulation. The silent video records the offline flow with a pointer and captions. See `redesign-docs/QA_REPORT.md` and `PHASE4_RESULTS.txt` for commands and output.

This is a bounded snapshot. Search has no server-wide reach. Missing links can reflect access, pagination, filters, source failures or missing foreign keys. Payment history is loaded per invoice. Data can change between independent reads. Refresh before relying on a balance. Full source forms and sending require the configured application. Each historical preview has a different dataset.

## Continue with GPT-6.2 High

Extract `NexFlow-Emerald-Phase4.zip` and attach it to the next session. The complete source is already patched. Use the following instruction.

> Continue from this exact NexFlow Emerald Phase 4 archive. Start in nexflow. Read AGENTS.md, HANDOFF.md, every required docs file, redesign-docs/BUSINESS_NEXUS.md, QA_REPORT.md, BACKEND_ISSUES.md, CHANGED_FILES.md and HACKATHON_COMPLIANCE.md. Treat the supplied Phase 3 snapshot with backend 8ecbb23187a98a00fc5328700abb971bdada7cf0 as the verified local baseline. Preserve subsequent verified upstream changes. Check Git status and HEAD only in an actual checkout. Do not apply a patch to this extracted source. Follow QA_REPORT.md to reproduce local checks with Node 24 and Python 3.12. Separate fixture results from authorized live evidence. Preserve the approved dashboard, auth, Pulse and Copilot, the nine foreign keys, verified workspace restrictions and preview separation. Report discrepancies before changing scope. Do not push, deploy, migrate, change backend contracts, send messages or perform financial mutations. Stop at Phase 4 unless I explicitly supply another task.
