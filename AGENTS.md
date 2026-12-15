# NexFlow — Agent Instructions (`AGENTS.md`)

This file is the permanent instruction set for all AI coding agents working in the **NexFlow** repository.

## 1. Before Making Any Changes
- **Read project documentation first**: Always read `docs/CURRENT_TASK.md`, `docs/MODULE_STATUS.md`, `docs/ARCHITECTURE.md`, `docs/API_CONTRACTS.md`, `docs/DATABASE_SCHEMA.md`, `docs/DESIGN_SYSTEM.md`, and `docs/DEVELOPMENT_RULES.md` before starting work.
- **Inspect existing code before editing**: Search and read relevant files in `frontend/`, `backend/`, and `supabase/migrations/` before proposing or writing changes.

## 2. Code Preservation and Scope Discipline
- **Preserve existing functionality**: Never break working endpoints, UI flows, or tests.
- **Never rebuild the entire application unnecessarily**: Make targeted, incremental changes scoped to the active task.
- **Never overwrite working code without approval**: If an existing module works, extend or refactor carefully only with explicit user approval.
- **Maintain compatibility with existing modules**: Keep shared types, extensions, routes, and database tables backward-compatible across modules.

## 3. Technology Stack Compliance
Follow the confirmed NexFlow technology stack strictly:
- **Frontend**: React, TypeScript, Vite, Tailwind CSS, Recharts
- **Backend**: Python, Flask, REST APIs (modular monolith under `backend/app/`)
- **Database & Storage**: Supabase PostgreSQL, Supabase Storage
- **AI**: Groq API
- **Deployment**: Vercel (frontend), Railway (backend)
- **Version Control**: Git and GitHub

Do not introduce competing frameworks, ORMs, state managers, or styling systems without explicit approval.

## 4. Design & API Synchronization
- **Maintain consistent frontend design**: Follow `docs/DESIGN_SYSTEM.md` (palette, typography, spacing, and plain-language UX understandable by users without business expertise).
- **Keep frontend and backend API contracts synchronized**: Any backend endpoint addition or payload change must update `docs/API_CONTRACTS.md` and the corresponding frontend `services/` and `types/` definitions together.

## 5. Security & Secrets
- **Never hardcode API keys or passwords**: All secrets and environment-specific values must be read from environment variables.
- **Never commit `.env` files**: Only `.env.example` files with placeholder variable names may be committed.
- **Never expose private keys to the frontend**: Keys such as `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, and `FLASK_SECRET_KEY` belong strictly in backend environment configuration.

## 6. Verification & Documentation Updates
- **Test changes before marking features complete**: Run relevant backend tests, frontend typechecks/builds, and endpoint checks after edits.
- **Update project documentation after every completed module**: Update `docs/MODULE_STATUS.md`, `docs/CURRENT_TASK.md`, and any affected architecture, schema, or API contract docs before finishing a task.
