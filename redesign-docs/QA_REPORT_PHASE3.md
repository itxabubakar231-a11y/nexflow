# Phase 3 QA · 15 December 2026

Local environment used Node 24.24.0, npm 11.21.3, Vite 7.3.8, Python 3.12.16, Playwright 1.62.0 and headless Chromium 158.0.8127.0. The production application and two separate review entries were built from the revised source after a clean dependency install.

| Check | Result | Coverage |
|---|---:|---|
| npm ci, TypeScript and Vite build | Passed | 3,409 modules transformed. Largest JS chunk was charts at 471.29 kB, 134.07 kB gzip |
| Separate offline design build | Passed | 3,358 modules for dashboard and 2,742 for intelligence. Both produced a standalone HTML file |
| Upstream pytest | 57 passed | Local backend tests, including authentication. No live Supabase project |
| Flask contract probes | 14 passed | Disconnected service in two auth configurations |
| Dashboard browser suite | 73 passed | Seven viewport sizes, navigation, search, keyboard, dialogs, chart, shortcuts, sample isolation, real setup, injected 500, pending request and in-memory empty database |
| Authentication and profile suite | 51 passed | Real frontend and SDK with loopback browser fixtures. All four modes at six widths, validation, password reveal, resend, session restoration, denied membership, bootstrap, verified invite, RBAC, recovery, Copilot send, clear, workspace headers and view-only roles |
| Application route matrix | 45 passed | 15 routes × 1440, 390 and 320 px. One level-one heading and no page-wide horizontal overflow in unconfigured states |
| Intelligence browser suite | 44 passed | Exported service snapshot, 320–1500 px, severity filters, inspection, keyboard, reduced motion, no network traffic during the offline flow, intercepted request states, context, copy, module evidence, invoice drawer and payment form |
| Preservation | Passed | Login and signup at 1440 and 390 plus dashboard at 1672 and 390 matched the prior PNG bytes. Unchanged auth sources, dependency manifests, lockfile and 88 upstream backend and migration files |
| Production isolation | Passed | Scanned emitted files for the sample invoice number, UUID, sample workspace and customer, parser markers and loopback credential. No matches. Review entry contains INV-9001 and excludes parser tokens |

The four browser suites total **213 checks**. These are assertions and scenario checks, not 213 distinct test files. See [browser output](BROWSER_CHECKS.txt) and [build, API and preservation logs](BUILD_RESULTS.txt). npm emitted environment and install-script notices. The build completed without changing install policy.

## What ran

- **Actual local services.** Flask started without secrets. The contract probes used its test client in both enforcement configurations. The unconfigured browser routes used Vite with a local Flask proxy. The upstream tests ran with their existing doubles. See [backend evidence](BACKEND_ISSUES.md).
- **Offline demonstration.** The sample export ran the existing Python risk calculation. The browser loaded the exported HTML from disk. The Pulse and Copilot screenshots use this labeled example. Desktop viewport was 1500 × 1000 and phone viewport was 390 × 844. Full-page screenshots extend beyond the viewport where needed.
- **Intercepted UI tests.** Local protocol responses exercised the actual production frontend. The test supplied an overview failure, a mismatched invoice, a 403, a held request, a 500 and retry, and parser tokens with a table, list, markup and test summary. It checked that the evidence button led only to Finance, then the separate Pulse link reached the matching invoice drawer and existing Record Payment form. No Finance write was requested. The 500 cases measure failure presentation only.
- **Corrections verified.** Dialog cleanup and nested cancellation now preserve keyboard return. Detaching a draft cannot submit the form. The mobile conversation test waits for responsive layout to settle. The script confirms nested dialogs, Shift+Enter, copy, stop and exact retry.
- **Boundaries.** Other record kinds were checked for target selection in the sample. The full operational route test focused on the invoice. These checks do not certify data access in a live workspace.

## Repeat locally

Start in the source root. Install the dependencies described in [the setup guide](MASTER_CONTEXT.md). For QA only, install `playwright==1.62.0` in a Python environment with the backend dependencies and install its Chromium browser. The optional `BROWSER_EXE` override points to a local Chromium executable. `CAPTURES_DIR` controls screenshot output. Use a clean local checkout without real service settings. These tests do not require any SQL.

```bash
python -m pip install -r backend/requirements.txt playwright==1.62.0
python -m playwright install chromium
(cd backend && python -m pytest -q)
python redesign-docs/verify_api.py
(cd frontend && npm ci && npm run build && node build-design.mjs && node build-design.mjs --intelligence)
```

In separate terminals run `python backend/run.py` and, from frontend, `npm run preview -- --host 127.0.0.1 --port 5173 --strictPort`. Then from the source root run the following.

```bash
export PREVIEW_PATH="$(python -c "from pathlib import Path; print(Path('frontend/dist-review/NexFlow-Design-Preview.html').resolve().as_uri())")"
python redesign-docs/verify_ui.py
python redesign-docs/verify_routes.py
python redesign-docs/verify_intelligence.py
```

On PowerShell use `npm.cmd` and set the file URL with `$env:PREVIEW_PATH = ([uri](Resolve-Path frontend/dist-review/NexFlow-Design-Preview.html).Path).AbsoluteUri`.

For the authentication fixture run, stop the preview server and start Vite in a **separate temporary shell** in frontend. These environment values are intentionally nonfunctional outside the intercepted local test. Never use a real service URL or actual key in this test.

```powershell
$env:VITE_SUPABASE_URL = "http://127.0.0.1:54321"
$env:VITE_SUPABASE_PUBLISHABLE_KEY = "local-test-only"
npm.cmd run dev -- --host 127.0.0.1 --strictPort
```

On POSIX shells use `VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=local-test-only npm run dev -- --host 127.0.0.1 --strictPort`. Run `python redesign-docs/verify_auth.py` at the root in a second shell. Stop that dev server and close the temporary shell afterward.

## Limits

The browser run used Chromium. Safari, Firefox, real device keyboards, assistive technology and live service integration are outstanding. The configured branch used simulated provider and API responses. No live account, email, database mutation, external model call, database migration or deployment took place. The injected 500 test measures UI handling only.
