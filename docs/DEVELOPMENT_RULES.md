# NexFlow — Development Rules

## 1. Coding Standards
- **Frontend (TypeScript / React)**:
  - Use strict TypeScript (`strict: true`); avoid `any`.
  - Keep components small, focused, and typed.
  - Place API calls inside `src/services/` and shared interfaces inside `src/types/`—never scatter raw `fetch` calls across UI components.
  - Follow `docs/DESIGN_SYSTEM.md` for all colors, spacing, and plain-language labels.
- **Backend (Python / Flask)**:
  - Follow PEP 8 naming and clean modular monolith boundaries (`backend/app/<module>/`).
  - Validate all request inputs at the route boundary and return consistent JSON errors (`docs/API_CONTRACTS.md`).
  - Keep domain business logic out of route handlers where practical (route -> service -> data access).

## 2. Testing Rules
- Every backend endpoint and business rule must have unit/integration tests under `backend/tests/` using `pytest`.
- Frontend changes must pass `npm run build` (including TypeScript type checking via `tsc`) before being marked complete.
- Never claim tests pass without running them after the final edit.

## 3. Security Rules
- **Zero hardcoded secrets**: Never store API keys, database passwords, or tokens in source code or documentation.
- **Environment separation**:
  - `.env` files are strictly local and must remain gitignored.
  - Only `.env.example` files with placeholder variable names may be committed.
  - Private keys (`SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `FLASK_SECRET_KEY`) must only exist on the backend, never in `frontend/` or `VITE_*` variables.
- Enforce authentication and workspace ownership checks server-side on all protected endpoints.

## 4. Git Workflow Rules
- Work on focused feature branches (e.g., `feat/customers-module`, `fix/health-check`) rather than committing unfinished experiments directly to `main`.
- Keep commits atomic and descriptive (e.g., `feat(backend): add customers CRUD endpoints`).
- Review `git status` and `git diff` before committing to verify no `.env` files, build artifacts, or unintended changes are staged.
- Update `docs/MODULE_STATUS.md`, `docs/CURRENT_TASK.md`, and `docs/API_CONTRACTS.md` as part of completing any module.
