# NexFlow · Emerald Edition

NexFlow helps a small team find the unpaid invoices, delayed projects and overdue tasks that need action today. A founder can inspect a metric, open its source module and see who owns the next step. The financial chart separates collected revenue from pipeline value.

**Phase 6 conditional release candidate** · [Deployment and remaining gates](DEPLOYMENT.md) · [Workflow Studio](redesign-docs/WORKFLOW_STUDIO.md) · [Business Nexus](redesign-docs/BUSINESS_NEXUS.md) · [Insight-to-Action](redesign-docs/INSIGHT_TO_ACTION.md) · [Handoff](HANDOFF.md) · [Local setup](redesign-docs/MASTER_CONTEXT.md) · [Tests](redesign-docs/QA_REPORT.md) · [Hackathon checklist](HACKATHON_COMPLIANCE.md)

The recovered Phase 5 baseline has targeted Phase 6 fixes. The current production build and live integration are not verified; see the handoff and QA report. Offline previews are inherited Phase 5 samples. Historical recordings and captures are in the original Phase 5 ZIP, not duplicated here.

## Try Workflow Studio

Open `Review/NexFlow-Workflow-Studio.html` offline or the [studio example](http://127.0.0.1:5173/studio.html) in Vite. Test the effect of changing an $8,000 invoice balance to zero. Inspect the saved run, task and reminder. The [case guide](redesign-docs/WORKFLOW_STUDIO.md) explains the exact operations. The MP4 records approval through the local Flask engine with sample records. Build the isolated example from `frontend` with `node build-design.mjs --studio`.

In a verified workspace open **Automation** at `/#automation`. Use **Test conditions** for a local comparison. **Run manually** can change real data even for a draft. The server controls execution. Hosted integration remains to be verified.

## Try Business Nexus

Open `Review/NexFlow-Business-Nexus.html` from the extracted package, or visit [the isolated Nexus example](http://127.0.0.1:5173/nexus.html) with Vite running. Follow Orbit Freight to INV-1042, verify the payment, then review the matching Pulse alert and edit the Copilot question. The [walkthrough](redesign-docs/BUSINESS_NEXUS.md) includes the exact relationships and limitations. Rebuild this sample from `frontend` with `node build-design.mjs --nexus`.

## What works in the source

- Business Nexus at `/#nexus` maps the signed-in workspace’s permitted customers, opportunities, projects, tasks, invoices and expanded payment histories. It uses existing source drawers and scoped GET requests. No graph dependency was added.

- The dashboard has four headline metrics, a six-month financial chart, a four-part Business Pulse score, six permission-aware shortcuts, priority alerts, recent activity and a Copilot panel.
- Operations cover customers and leads, the sales pipeline, projects, tasks, finance, analytics, Pulse, Copilot, workflow automation and team permissions. Documents is a planned module. See [module status](docs/MODULE_STATUS.md).
- Authentication uses Supabase email and password, sign-up confirmation, password recovery and workspace membership. The client waits for the Flask profile before showing a configured user’s workspace.
- The read-only Copilot uses a server-side Groq integration. It can return module summaries and follow-up questions. Specific invoice IDs come from Pulse. The overview in the rail comes from dashboard data and can be read without generating an AI reply.

## Run locally

Use Node 22.12+ or Node 24 and Python 3.11+. Start two terminals at the repository root. PowerShell users can run these commands without changing execution policy.

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe run.py
```

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --strictPort
```

Open the [application](http://127.0.0.1:5173/), [login](http://127.0.0.1:5173/#login) or [signup](http://127.0.0.1:5173/#signup). The [separate design preview](http://127.0.0.1:5173/design.html) uses labeled examples and works with Vite alone. With no private configuration the application shows setup notices. It never substitutes the preview for missing API records.

For a configured run, use the two local `.env.example` templates under frontend and backend. Keep secrets on the server. Verify the correct project, redirect origins, migration history through 0009 and authentication enforcement with the backend owner. Read [backend limitations](redesign-docs/BACKEND_ISSUES.md) before using shared data. No schema change is required to inspect the offline preview.

## Earlier walkthroughs and builds

1. In the dashboard preview, open revenue and compare current collections with outstanding balances. Switch the chart to Compare and inspect a month.
2. Open [the intelligence preview](http://127.0.0.1:5173/intelligence.html) or the extracted `Review/NexFlow-Intelligence.html`. Filter Critical alerts, inspect INV-9001, choose Ask Copilot and then Open invoice. Sending and writes are disabled. The [walkthrough](redesign-docs/INSIGHT_TO_ACTION.md) describes the connected path into the payment form.
3. In the app, show the actual sign-in, account creation and recovery pages. A working live demo additionally needs an approved workspace and access to its services. Use only non-sensitive demonstration data.
4. For the local production bundle use `npm.cmd run build` in frontend. Run `node build-design.mjs` separately to export the standalone dashboard and `node build-design.mjs --intelligence` to export the separate intelligence preview. See [reproduction commands](redesign-docs/QA_REPORT.md) for browser and backend tests.

## Architecture and dependencies

React 19, TypeScript and Vite render the client with Tailwind, Geist, Newsreader, Lucide, Motion and Recharts. Supabase JS manages authentication. The typed client calls a Flask REST API. Flask checks memberships and permissions, accesses Supabase PostgreSQL, and sends permitted Copilot requests to Groq. See [architecture](docs/ARCHITECTURE.md), [API contracts](docs/API_CONTRACTS.md), [database](docs/DATABASE_SCHEMA.md), [design](docs/DESIGN_SYSTEM.md), [dependency credits](redesign-docs/DEPENDENCIES.md) and [development rules](docs/DEVELOPMENT_RULES.md).

## Contributions and license

This edition continues [the NexFlow repository](https://github.com/amna-mirza-07/nexflow). The team supplied the product, existing workflows and approved visual direction. The authentication backend and migration came from [8ecbb23](https://github.com/amna-mirza-07/nexflow/commit/8ecbb23187a98a00fc5328700abb971bdada7cf0). ChatGPT/Codex assisted with the Emerald frontend, testing and documentation. The [contribution record](HACKATHON_COMPLIANCE.md) distinguishes that work from upstream code and lists the evidence still needed from team members.

The project retains the [MIT License](LICENSE), copyright 2026 Amna Zamir Mirza. Third-party packages and typefaces retain their own licenses.
