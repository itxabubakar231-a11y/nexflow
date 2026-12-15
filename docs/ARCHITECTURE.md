# NexFlow — System Architecture

## 1. High-Level Overview
NexFlow uses a decoupled client-server architecture with a **React + TypeScript** single-page application on the frontend and a **Python + Flask modular monolith** REST API on the backend, backed by **Supabase** (PostgreSQL + Storage) and **Groq** for AI inference.

```text
[ Browser / User ]
        │
        ▼
[ Frontend: React + TypeScript + Vite + Tailwind CSS + Recharts ]  (Vercel)
        │  HTTPS / REST JSON (/api/*)
        ▼
[ Backend: Python + Flask Modular Monolith ]                        (Railway)
        ├──► [ Supabase PostgreSQL ]   (Application data & migrations)
        ├──► [ Supabase Storage ]      (Future document uploads)
        └──► [ Groq API ]              (AI Copilot & intelligence)
```

## 2. Frontend Architecture (`frontend/`)
- **Framework**: React with TypeScript, bundled by Vite.
- **Styling**: Tailwind CSS following `docs/DESIGN_SYSTEM.md`.
- **Charts & Visualization**: Recharts for financial, sales, and operational charts.
- **Source Organization**:
  - `src/components/`: Reusable UI primitives.
  - `src/layouts/`: Shared navigation shells and page frames.
  - `src/pages/`: Top-level route views.
  - `src/modules/`: Feature-specific UI modules aligned with backend domains.
  - `src/services/`: Typed REST API clients communicating with Flask (`/api/*`).
  - `src/hooks/`: Reusable React hooks.
  - `src/types/`: Shared TypeScript interfaces matching `docs/API_CONTRACTS.md`.
  - `src/styles/`: Global styles and Tailwind theme tokens.

## 3. Backend Architecture (`backend/`)
NexFlow intentionally adopts a **modular monolith** rather than microservices to keep development fast, debugging straightforward, and deployments simple while maintaining clean domain boundaries.

- **Application Factory** (`app/__init__.py`): Initializes Flask, loads configuration (`app/config.py`), initializes extensions (`app/extensions.py`), and registers route blueprints.
- **Core Routes** (`app/routes/`): Shared infrastructure endpoints such as `GET /api/health`.
- **Domain Modules** (`app/<module>/`):
  - `dashboard/` (implemented: read-oriented cross-module aggregation layer)
  - `customers/` (implemented: CRM customers, leads, interactions, and follow-ups)
  - `sales/` (implemented: Kanban sales pipeline, analytics, and confirmed Won-Deal actions)
  - `finance/` (implemented: `Decimal` invoices, line items, partial/full payments, and expenses)
  - `projects/` (implemented: project lifecycle, budgets, deadlines, and task-synced progress)
  - `tasks/` (implemented: Kanban/list tasks, overdue tracking, and project progress sync)
  - `analytics/` (implemented: date-range KPIs, collected-revenue analytics, and rule-based insights)
  - `pulse/` (implemented: rule-based operational health score, deduplicated risk alerts, status/history tracking across Finance, Projects, Tasks, Sales, and CRM)
  - `automation/` (implemented: trigger-condition-action workflow engine, IF/ELSE branching, templates, execution history, deduplication, loop guard, and safe retries)
  - `copilot/` (implemented: read-only AI Business Copilot backed by Groq Chat Completions API and existing domain services)
  - `team/` + `app/rbac.py` (implemented: 5-role RBAC permission matrix across 11 modules, workspace member directory, invitations, departments/teams, and audit logs)
- Each domain module encapsulates its own routes/blueprints, service logic, and repository helpers without cross-module database spaghetti.
- **Deployment Configs**: `backend/Procfile` and `backend/railway.json` configure Gunicorn on Railway (`PORT`, `/api/health`); `frontend/vercel.json` configures Vite production builds and SPA rewrites on Vercel.

## 4. Data, Storage, and AI
- **Database**: Supabase PostgreSQL. Schema changes are versioned as SQL files under `supabase/migrations/`.
- **File Storage**: Supabase Storage for future document uploads, accessed via signed URLs or controlled backend endpoints.
- **AI**: Groq API invoked exclusively from the backend (`app/copilot/` and intelligence features) so `GROQ_API_KEY` never leaves the server.

## 5. Security Boundaries & Deployment
- **Frontend (Vercel)**: Receives only public configuration (`VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` / legacy `VITE_SUPABASE_ANON_KEY`).
- **Backend (Railway)**: Holds private secrets (`FLASK_SECRET_KEY`, `SUPABASE_SECRET_KEY` / legacy `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`). Opaque Supabase keys (`sb_secret_...` / `sb_publishable_...`) are sent using the `apikey` header without a JWT `Authorization: Bearer` header, while legacy JWT keys retain `Authorization: Bearer`.
- **CORS & Auth**: Frontend requests target the Flask REST API over HTTPS; authentication tokens and role checks are enforced server-side before database or AI calls.
