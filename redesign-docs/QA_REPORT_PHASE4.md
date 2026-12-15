# Phase 4 QA · 15 December 2026

**Local verification passed.** The [final output](PHASE4_RESULTS.txt) contains the install, build, suite, comparison and recording results. The [Phase 3 QA report](QA_REPORT_PHASE3.md), `BUILD_RESULTS.txt` and `BROWSER_CHECKS.txt` remain historical evidence. Local tests used Node 24.24.0, Vite 7.3.8, Python 3.12, Playwright 1.62.0 and headless Chromium 158.0.8127.0.

## Results

| Executed check | Outcome | Scope |
|---|---:|---|
| Clean install and `npm run build` | Passed | `tsc --noEmit` and Vite, 3,419 modules. Lazy Nexus JS 31.75 kB, 11.77 kB gzip. CSS 16.23 kB, 4.62 kB gzip |
| Standalone review builds | 3 passed | Design 3,358 modules, Intelligence 2,742, Nexus 2,752 |
| Backend pytest | 57 passed | Existing upstream regressions including auth and business services, 1.30 s |
| Flask contract checks | 14 passed | Actual local test client without provider settings, in both auth enforcement modes |
| `tests/nexus.test.mjs` | 12 passed | Nine reference pairs including a fixture variant for invoice-to-deal, unrelated names, missing keys, scoped grants, mixed tenants, malformed IDs, type collisions, stale detail, search, routing, filters and both layouts for zero to six neighbors |
| `verify_ui.py` | 73 passed | Dashboard, shortcuts, keyboard, dialogs, search, chart, sample separation, empty response and simulated failure |
| `verify_routes.py` | 48 passed | 16 routes × 1440, 390 and 320 px. Includes the unconfigured Nexus gate with zero nodes |
| `verify_auth.py` | 51 passed | Actual frontend and SDK, intercepted requests for session, membership, invitation, recovery, access and workspace headers |
| `verify_intelligence.py` | 44 passed | Historical sample, intercepted alerts and errors, source inspection, editable context, invoice drawer and payment form |
| `verify_nexus.py` | 33 passed | Offline map, filtering, exact balance, expansion, source summary, Pulse, drafts, keyboard, drag, fit, reset, list, touch and motion |
| `verify_nexus_auth.py` | 30 passed | Actual client and SDK with intercepted session, module and detail responses. All source drawers, parent invoice, no-grant cases, request scope, partial, empty, failed, denied, retry, paging, stale data and workspace switch |
| `verify_phase4.py` | Passed | 88 backend and Supabase files, 14 selected frontend files and six PNGs identical to the supplied source archive. 19 sample markers absent from 59 production outputs. Expected IDs present in the standalone file |
| Video decode | Passed | Screen capture encoded as 1,390 H.264 frames, 1600 × 1080, 30 fps, 46.33 s, silent with eight timed captions |

The six browser suites total **279 checks**. These are assertions and scenarios within their suites. The backend tests, Flask probes and Node tests are counted separately. npm printed environment and esbuild install-script notices. The build succeeded with the existing install policy.

## What the evidence establishes

- **Real local execution.** The backend ran locally without credentials. The disconnected probes exercised actual route behavior. The Nexus export ran the Flask test client against upstream in-memory test repositories and the real Pulse calculation with synthetic customers, deals, projects, tasks, an invoice and its payment. No production database was used.
- **Standalone file.** Chromium opened the inline HTML from disk. The walkthrough reached the mapped alert, invoice inspection, linked draft and read-only source with no HTTP requests or page errors. The screenshots show that labeled case. Phone and tablet views are Chromium emulations. The desktop test used 1540 × 1000. Geometry checks also ran at 320, 360, 390, 430, 768, 820, 1024, 1280, 1440 and 1672 px with reduced motion. The phone test inspected computed animation and transition values.
- **Intercepted integration.** The configured Vite session used a loopback-only provider URL. Playwright intercepted the auth and API protocols. The suite reached Customers, Sales, Projects, Tasks and Finance drawers by UUID and opened and closed the existing Record Payment form without submitting. A payment reached its parent. Foreign rows were omitted, an unrelated alert was rejected and a late payment response after workspace change could not repopulate the prior view. The Nexus suite observed no business writes, automatic chat or remote traffic.
- **Preservation.** Newly rendered login and signup at 1440 and 390 px and the dashboard sample at 1672 and 390 px matched the Phase 3 PNG bytes. The comparison covers those six states only. All original backend and Supabase files matched. The production scan checks known markers and complements the separate entry points.
- **Live checks pending.** No hosted Supabase authentication, production RBAC, two-tenant live inspection, persistence, email delivery, Groq inference, external deployment or financial mutation was tested. The previous live HTTP 500 report remains unverified. Browser coverage is Chromium only. See [integration boundaries](BACKEND_ISSUES.md).

## Repeat the local run

Start in `nexflow` in a clean environment without configured service credentials. Use a Python virtual environment and Node 24. The checked-in review fixture is frozen. Running `python redesign-docs/export_nexus.py` intentionally replaces it with new IDs and time-sensitive service calculations. Use that only when refreshing the case. The following steps use the supplied snapshot.

```bash
python -m pip install -r backend/requirements.txt playwright==1.62.0
python -m playwright install chromium
(cd backend && python -m pytest -q)
python redesign-docs/verify_api.py
(
  cd frontend
  npm ci --no-audit --no-fund
  node --test tests/nexus.test.mjs
  npm run build
  node build-design.mjs
  node build-design.mjs --intelligence
  node build-design.mjs --nexus
)
```

A compatible local Chromium can be selected via `BROWSER_EXE`. This run used a separately installed Chromium 158 executable after the default browser download was unavailable. Use the same browser, OS and font environment for byte-level comparisons.

In two separate terminals from `nexflow` start `python -m flask --app backend/run.py run --host 127.0.0.1 --port 5000 --no-reload` and `(cd frontend && npm run preview -- --host 127.0.0.1 --port 5173 --strictPort)`. In a third terminal run the following commands.

```bash
export CAPTURES_DIR="$PWD/../qa-captures"
export PREVIEW_PATH="$(python -c "from pathlib import Path; print(Path('frontend/dist-review/NexFlow-Design-Preview.html').resolve().as_uri())")"
python redesign-docs/verify_ui.py
python redesign-docs/verify_routes.py
python redesign-docs/verify_intelligence.py
python redesign-docs/verify_nexus.py
```

Stop both servers. In a disposable terminal in `nexflow/frontend` start the intercepted mode. The values below are test-only placeholders.

```bash
VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=local-test-only npm run dev -- --host 127.0.0.1 --strictPort
```

In the third terminal from `nexflow` run the two SDK suites. Stop the temporary server afterward.

```bash
python redesign-docs/verify_auth.py
python redesign-docs/verify_nexus_auth.py
```

To compare against the original uploaded ZIP, set its path and keep the same captures directory. Omit the last argument to skip the PNG byte check.

```bash
python redesign-docs/verify_phase4.py ../NexFlow-Emerald-Phase3.zip "$CAPTURES_DIR"
```

Windows users can follow the [PowerShell setup](MASTER_CONTEXT.md) and the [prior report](QA_REPORT_PHASE3.md) for environment variable syntax. The additional commands are `node --test tests/nexus.test.mjs` and `node build-design.mjs --nexus` from frontend, plus `verify_nexus.py`, `verify_nexus_auth.py` and `verify_phase4.py` as above from the project root.
