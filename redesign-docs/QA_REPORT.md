# Phase 6 QA · 15 December 2026

**Conditional candidate, not production-verified.** This session recovered the actual Phase 5 ZIP and applied only essential fixes. No screenshots or recordings were regenerated. The historical results below are preserved separately in [QA_REPORT_PHASE5.md](QA_REPORT_PHASE5.md).

| Gate | Actual result this session |
|---|---|
| Inherited Nexus and Studio unit tests | 24 passed |
| New Phase 6 regression tests | 15 passed |
| Three new pure TypeScript logic modules | Strict type-check passed |
| Frontend TypeScript/TSX syntax parsing | 92 files, no parse errors |
| Updated Team browser fixture | Python syntax check passed; browser execution not run |
| Clean npm install | Failed: npm registry DNS EAI_AGAIN |
| Production build | Attempted; TypeScript failed resolving missing dependencies; Vite not reached |
| Flask dependencies / pytest | Install failed; 13 collection errors (Flask missing), no passing backend tests claimed |
| Browser, hosted integration and deployment | Not verified in Phase 6 |

The updated unit tests exercise independent Team directory failure, signed-in token routing and no legacy fallback, blank and rejected tokens, verified workspace responses, invoice field constraints and customer profile scope. The browser fixture also exercises directory failure, invalid-token retry, bearer routing and subsequent workspace selection; execution is a release gate. Historical Phase 5 browser/build/backend evidence remains available but is not a substitute for running this source.

Commands and observed outputs: [PHASE6_RESULTS.txt](PHASE6_RESULTS.txt). Complete [deployment and regression runbook](../DEPLOYMENT.md). Stop feature work and run the outstanding gates on a network-enabled machine. If the build or browser checks fail, fix only release-blocking defects. No live tests or remote mutations were performed.

---

## Historical Phase 5 report (not re-run)

# Phase 5 QA · 15 December 2026

**Local verification passed.** See the [actual command output](PHASE5_RESULTS.txt) and [previous report](QA_REPORT_PHASE4.md). The studio was run in headless Chromium 158.0.8127.0 with Playwright 1.62.0, Node 24.24.0, Python 3.12.16 and Vite 7.3.8.

## Executed checks

| Check | Result | Coverage |
|---|---:|---|
| Clean install and production build | Passed | `npm ci --offline --no-fund --no-audit`, 136 packages, `tsc --noEmit` and Vite. 3,423 modules. Studio JS 55.39 kB, 17.66 gzip. CSS 16.75 kB, 4.73 gzip |
| Separate standalone builds | 4 passed | Design 3,358 modules, Intelligence 2,742, Nexus 2,752, Studio 2,760 |
| Existing backend pytest | 57 passed | Existing service and route regressions, 1.53 s |
| `verify_api.py` | 14 passed | Actual disconnected Flask routes with auth enforcement off and on |
| `tests/nexus.test.mjs` | 12 passed | Foreign keys, identifier scope, navigation and geometry |
| `tests/studio.test.mjs` | 12 passed | Trigger and action inventory, branch and result order, workspace and role checks, validation, source and result links, exact decimals, template and draft behavior |
| `verify_studio_parity.py` | 1,386 matched | 14 strings × 9 targets × 11 operators, client comparator versus Python `evaluate_rule` |
| `verify_ui.py` | 73 passed | Dashboard, search, keyboard, filters, chart, empty and failed loads |
| `verify_routes.py` | 48 passed | 16 routes at widths of 1440, 390 and 320 px |
| `verify_auth.py` | 51 passed | SDK and browser session, invites, recovery, permissions and workspace headers with intercepted traffic |
| `verify_intelligence.py` | 44 passed | Pulse, alert inspection, draft and Finance navigation with offline and intercepted examples |
| `verify_nexus.py` | 33 passed | Standalone relationships, payment, Pulse, filtering, interaction, keyboard, motion and geometry |
| `verify_nexus_auth.py` | 30 passed | SDK with simulated provider responses, exact drawer routes, stale reads, inaccessible modules, partial loads and tenant changes |
| `verify_studio.py` | 40 passed | Labeled offline preview, keyboard selection, branches, input comparison, records, errors, templates, history filters, layout and reduced motion. Zero HTTP requests and page exceptions |
| `verify_studio_auth.py` | 46 passed | Actual local Flask engine and middleware with signed test identity and memory repositories. Fifteen local command attempts including a denied mutation. No off-host requests or uncaught browser errors |
| `verify_phase5.py` | Passed | Source comparison, review artifacts, screenshot checks and sample marker isolation |
| Recorded demo | Passed | Real Chromium capture, 688 sampled browser frames, 1,513 encoded H.264 frames, 1600 × 1080 at 30 fps, 50.43 seconds. Silent, nine timed captions. Full decode passed |

The eight browser suites contain **365 checks**, including 279 inherited and 86 Studio checks. Backend, contract, Node and comparison tests are separate counts. The parity vectors cover selected scalar cases only. npm emitted environment and esbuild installation policy warnings. Compilation and all builds succeeded without a dependency change.

## What ran locally

**Studio execution.** The fixture exporter assembled the existing payment event shape for INV-1042 using the Phase 4 Nexus sample. No new payment request was made. The actual Flask engine accepted the event, deduplicated the repeated key and held the task and follow-up until approved. The completed action IDs matched the records and customer relationships. The recording starts from a separate pending event. It verifies exactly one local confirmation, one new task and one new CRM reminder.

**Authentication and persistence.** The Vite client used its SDK on a loopback-only origin. The local harness intercepted provider transport and public key discovery. The upstream middleware checked a short-lived locally signed test identity and membership against in-memory stores. Automation calls entered the Flask test client. CRM and Tasks read back local records. Finance, Pulse overview and other supporting reads were fixtures. The reverse workflow link was tested with the actual notification row inserted into the intercepted Pulse overview. This cannot establish hosted Pulse synchronization.

**Negative and authorization tests.** The suite checks erroneous JSON, cross-workspace input, cancelled commands, skipped manual runs, failed retries with parent ID, approval, draft editing, activation, deactivation, draft duplication, deletion, due scans, duplicate suppression, filters and paging. It verifies missing storage, overview and history failure, read denial, mutation denial, a real Viewer POST rejection, granular grants, inaccessible Finance, mixed workspaces and stale data after a workspace switch. HTTP 200 alone never established execution success.

**Screens and preservation.** The desktop capture uses a 1540 × 1080 viewport. The phone capture is a full 390 × 1729 page from a 390 × 844 touch viewport. Additional width checks covered 320, 360, 430, 768, 820, 1024, 1180, 1280, 1440 and 1672 px. Reduced-motion assertions at 320 and 390 px checked node, inspector, latest result and branch styles. The full signed flow also ran with reduced motion.

All 88 original backend and Supabase files, 108 unchanged frontend files and 52 historical review artifacts matched the Phase 4 ZIP byte for byte. Both dashboard captures, four login and sign-up captures and the mobile Nexus capture matched their historical PNGs exactly. The initial comparison of the desktop Nexus capture with motion enabled showed small pixel differences, with maximum per-channel differences of 25, 20 and 22 out of 255 on the final run. To isolate rendering variation, the preservation check rerendered the archived and rebuilt Nexus HTML in the same browser with reduced motion. Those two PNGs were byte-identical. All 19 known review markers were absent from 60 production artifacts. All ten expected Studio sample IDs were present in the offline file.

**Outstanding evidence.** No live Supabase login, persisted workspace records, cross-tenant production check, Groq inference, real email, external send, payment change, migration, remote Git operation or deployment was performed. The earlier live HTTP 500 remains unverified. Browser coverage is Chromium with device emulation. A separately authorized live integration still needs the [backend checklist](BACKEND_ISSUES.md).

## Reproduce

Use an isolated clean copy under `nexflow` with no provider credentials. Use Node 24, Python 3.12 and a dedicated Python environment. The packaged samples are frozen. Running `python redesign-docs/export_studio.py` is optional and replaces the Studio sample with new IDs. If deliberately regenerating, do so before building. Reuse the supplied Nexus snapshot.

```bash
python -m pip install -r backend/requirements.txt playwright==1.62.0 Pillow
python -m playwright install chromium
(cd backend && python -m pytest -q)
python redesign-docs/verify_api.py
python redesign-docs/verify_studio_parity.py
(
  cd frontend
  npm ci --no-audit --no-fund
  node --test tests/nexus.test.mjs tests/studio.test.mjs
  npm run build
  node build-design.mjs
  node build-design.mjs --intelligence
  node build-design.mjs --nexus
  node build-design.mjs --studio
)
```

Set `BROWSER_EXE` if using a separately installed Chromium. This run used the Chromium 158 executable from `@sparticuz/chromium`. Exact PNG comparison requires the same OS, fonts and browser version. Start two separate terminals at `nexflow`. Run `python -m flask --app backend/run.py run --host 127.0.0.1 --port 5000 --no-reload` in the first and `(cd frontend && npm run preview -- --host 127.0.0.1 --port 5173 --strictPort)` in the second. In a third terminal from `nexflow` run the following.

```bash
export CAPTURES_DIR="$PWD/../qa-captures"
export PREVIEW_PATH="$(python -c "from pathlib import Path; print(Path('frontend/dist-review/NexFlow-Design-Preview.html').resolve().as_uri())")"
python redesign-docs/verify_ui.py
python redesign-docs/verify_routes.py
python redesign-docs/verify_intelligence.py
python redesign-docs/verify_nexus.py
python redesign-docs/verify_studio.py
```

Stop the two servers. Start the Vite development server in a separate disposable terminal from `nexflow/frontend` using these test-only placeholders.

```bash
VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=local-test-only npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

From the third terminal run these checks. Set the Phase 4 path to the actual baseline ZIP. Omit the captures argument to skip image comparisons. Keep the sibling `Review` folder intact.

```bash
python redesign-docs/verify_auth.py
python redesign-docs/verify_nexus_auth.py
python redesign-docs/verify_studio_auth.py
python redesign-docs/verify_phase5.py ../NexFlow-Emerald-Phase4.zip "$CAPTURES_DIR"
```

Stop Vite afterward. Windows setup is in [MASTER_CONTEXT](MASTER_CONTEXT.md). The [previous QA report](QA_REPORT_PHASE4.md) covers the historical matrix. See [Workflow Studio](WORKFLOW_STUDIO.md) for the exact case and safety limits.
