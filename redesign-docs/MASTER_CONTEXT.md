# NexFlow · Emerald Phase 6 integration map

Start with [Phase 6 handoff](../HANDOFF.md) and [deployment runbook](../DEPLOYMENT.md). The following engineering map describes the preserved Phase 5 architecture and historical review evidence. Phase 6 does not introduce an architectural change. Historical recordings and captures are in the original package.

---

# NexFlow · Emerald Phase 5 engineering map

Read [HANDOFF.md](../HANDOFF.md) first. This is a continuation of Phase 4 with upstream backend `8ecbb23`. The frontend is ready for local review. The [open integration checks](BACKEND_ISSUES.md) require a configured team environment.

## Review files

Start with `Review/NexFlow-Workflow-Studio.html` or the [studio example](http://127.0.0.1:5173/studio.html). The [walkthrough](WORKFLOW_STUDIO.md) separates recorded evidence from interactive comparison. Use the regular [Automation route](http://127.0.0.1:5173/#automation) with a verified account. Manual runs can write records, even on drafts.

Use `Review/NexFlow-Business-Nexus.html` for the [connected operations walkthrough](BUSINESS_NEXUS.md). In Vite use [the separate Nexus example](http://127.0.0.1:5173/nexus.html). The real [Business Nexus route](http://127.0.0.1:5173/#nexus) requires a synchronized signed-in profile and module view rights. All four offline files are separate examples.

Open `Review/NexFlow-Intelligence.html` for the [alert walkthrough](INSIGHT_TO_ACTION.md) or `Review/NexFlow-Design-Preview.html` for the isolated dashboard. The two samples are independent. For authentication use `/#login`, `/#signup`, `/#forgot-password` and `/#reset-password` in the regular application. These are actual Supabase forms. Without provider configuration the submit controls remain disabled. The archive ships no credentials.

## Run the application on Windows

Install Node.js 22.12+ or Node.js 24 with npm, and Python 3.11+. The checks used Node.js 24 and Python 3.12. Extract the archive. Start each terminal in the extracted folder containing both `nexflow` and `Review`. PowerShell commands use the explicit Windows executables so no activation script or policy change is needed.

**Terminal 1** starts the updated Flask app on port 5000.

```powershell
Set-Location .\nexflow\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe run.py
```

**Terminal 2** starts Vite on port 5173.

```powershell
Set-Location .\nexflow\frontend
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --strictPort
```

Open [the application](http://127.0.0.1:5173/) or [the separate design preview](http://127.0.0.1:5173/design.html). The [intelligence preview](http://127.0.0.1:5173/intelligence.html) also works without Flask. The application uses the existing API. With the example configuration it shows setup and service warnings. Copy your own environment settings only into the private files described in [Backend issues](BACKEND_ISSUES.md).

## Run on macOS or Linux

Start both terminals in the extracted folder. In the first terminal run

```bash
cd nexflow/backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python run.py
```

In the second terminal run

```bash
cd nexflow/frontend
npm ci
npm run dev -- --host 127.0.0.1 --strictPort
```

## Build and rerun checks

From `nexflow/frontend` on Windows use the following commands. On macOS or Linux replace `npm.cmd` with `npm`.

```powershell
npm.cmd run build
node build-design.mjs
node build-design.mjs --intelligence
node build-design.mjs --nexus
node build-design.mjs --studio
node --test tests/nexus.test.mjs tests/studio.test.mjs
npm.cmd run preview -- --host 127.0.0.1 --port 5173 --strictPort
```

Stop the development server first if using the same port. The standard build creates `dist/`. The separate review build creates `dist-review/NexFlow-Design-Preview.html`, `dist-review/NexFlow-Intelligence.html`, `dist-review/NexFlow-Business-Nexus.html` or `dist-review/NexFlow-Workflow-Studio.html`. Use Node 24 for both model suites. Keep those outputs separate. See [QA report](QA_REPORT.md) for browser and Flask test commands.

## Engineering map

| Responsibility | Entry point in frontend/src | Behavior |
|---|---|---|
| Routing and session | App.tsx, contexts/AuthContext.tsx | Hash routing and verified workspace synchronization. User or workspace changes remount the workspace, clearing its view and chat state. Other modules load on demand. |
| Authentication | pages/AuthPage.tsx, modules/auth/AuthWorkflowVisual.tsx, styles/auth.css | Shared forms, inline feedback, invitation, confirmation, recovery and a responsive SVG. |
| Shell | layouts/DashboardLayout.tsx, layouts/workspace.ts | Shared desktop navigation, responsive menu, profile, workspace membership, notifications and shortcuts. Customers maps to the CRM permission. |
| Search | layouts/WorkspaceSearch.tsx, hooks/useRecordLink.ts | Permission-filtered modules, plus customer, task, invoice and project list queries after two characters. A selected UUID opens the existing detail surface. |
| Dashboard | pages/DashboardPage.tsx, hooks/useDashboardOverview.ts | Fetches the overview, uses its data status and provides independent loading, unavailable and retry behavior. |
| Operational health | hooks/usePulseHealth.ts, modules/dashboard/PulsePanel.tsx | Shares one Pulse result between the sidebar and dashboard. A missing score remains unavailable. |
| Copilot | hooks/useCopilot.ts, modules/copilot/CopilotRail.tsx, pages/CopilotPage.tsx | Shared in-memory conversation, validation, requests, retry, suggestions and evidence. The initial brief is calculated locally from dashboard fields. |
| Intelligence | pages/BusinessPulsePage.tsx, modules/pulse, modules/intelligence, styles/intelligence.css | API-owned score, factors, alert lifecycle, invoice inspection, navigation and draft preparation. |
| Replies | modules/copilot/Answer.tsx, modules/copilot/answer.css | Safe text, lists, headings, scrollable tables, evidence and clipboard in both views. |
| Workflow Studio | pages/WorkflowAutomationPage.tsx, modules/automation and styles/studio.css | Scope, configuration, decisions, branch inspector, reviewed commands, reports and links. |
| Studio preview | studio-preview.tsx, studio.html and review/studio.json | Offline exported rule definitions and four local outcomes. |
| Business Nexus | pages/BusinessNexusPage.tsx, modules/nexus, services/nexus.ts and styles/nexus.css | Workspace and grant validation, typed joins, route handoffs, SVG map, list and record inspector. |
| Nexus preview | nexus-preview.tsx and nexus.html | Separate frozen Flask case with one linked bank transfer. No provider calls. |
| Intelligence preview | intelligence-preview.tsx and intelligence.html | Exported Pulse test and invoice, no network sends, separate entry and sample labels. |
| Preview | preview.tsx and the separate design.html entry | Uses the same CommandCenter components with a labeled sample model. No mock login, API handler or switching fallback is installed in the app. |

## Continuity

[Progress](PHASE_PROGRESS.md) · [Visual audit](VISUAL_AUDIT.md) · [Design](DESIGN_SYSTEM.md) · [Motion](ANIMATION_SYSTEM.md) · [QA](QA_REPORT.md) · [Backend](BACKEND_ISSUES.md) · [Files](CHANGED_FILES.md) · [Dependency credits](DEPENDENCIES.md) · [Auth contracts](../docs/API_CONTRACTS.md) · [Hackathon](../HACKATHON_COMPLIANCE.md).

Use the current archive and preserve any newer team work. Do not start the next phase automatically.
