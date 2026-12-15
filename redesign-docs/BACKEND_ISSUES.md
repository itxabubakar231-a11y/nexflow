# Backend evidence and integration checklist

The archive includes the actual [8ecbb23](https://github.com/amna-mirza-07/nexflow/commit/8ecbb23187a98a00fc5328700abb971bdada7cf0) server, its tests and SQL 0009. Their source bytes were checked against the upstream snapshot. The missing auth endpoints reported in Phase 1 are now registered locally. Their earlier 404 result belongs to the older checkout.

## Local Flask results

The application factory ran in two disconnected configurations with no credential on any request. `verify_api.py` records 14 checks. The normal browser run also used a local Flask server through the Vite proxy.

| Request | Compatibility mode | AUTH_REQUIRED enabled |
|---|---|---|
| GET /api/health | 200 ok | 200 ok |
| GET /api/auth/me | 401 unauthorized | 401 unauthorized |
| POST /api/auth/bootstrap | 401 unauthorized | 401 unauthorized |
| POST /api/auth/accept-invite | 401 unauthorized | 401 unauthorized |
| GET /api/dashboard/overview | 200 unconfigured | 401 unauthorized |
| GET /api/copilot/suggestions | 200, AI and database flags false | 401 unauthorized |
| GET /api/pulse/overview | 503 database_unavailable | 401 unauthorized |

A healthy process does not establish a usable database. The reported HTTP 500 **remains unverified**. It did not arise on this disconnected dashboard. A separate browser test injected a plain 500 to verify the failure and retry interface. The hardened endpoint can still return `internal_error`. The team needs the original failing environment and its server logs to diagnose the underlying exception.

## Authorized integration run still needed

1. Confirm the target branch contains at least the teammate’s revision. Compare active environment names with `backend/.env.example` and `frontend/.env.example`. Keep all real secrets out of Git, screenshots, browser logs and chat. Browser variables are public. Use only `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and, for a separate API origin, `VITE_API_BASE_URL`. Keep it blank for the local proxy.
2. Match the backend `SUPABASE_URL`, appropriate database credential, issuer and audience to the same project. The upstream verifier uses project JWKS for asymmetric tokens and can use the server-side `SUPABASE_JWT_SECRET` for supported legacy tokens. Check `CORS_ORIGINS`, `FRONTEND_APP_URL` and allowed Supabase redirects for the exact origin, login and reset paths. Production frontend values require a fresh build.
3. Ask the database owner to confirm the installed migration history. 0009 requires the earlier schema, including team members and the update timestamp function. Check workspace rows, auth links and constraints. **No SQL was applied.** Do not run or repeat migrations without explicit authorization.
4. In an approved test environment, verify session restoration, confirmation/resend, password recovery mail, sign-out, existing and new memberships, invitation email matching, inactive membership denial and cross-workspace permissions. Check `AUTH_REQUIRED` explicitly. Its default false preserves compatibility and permits unauthenticated module requests. Do not infer protection from the frontend login view.
5. Reproduce the exact dashboard request with an approved account. Record time, path, response status, sanitized error code and matching server trace. Verify selected workspace, database grants, missing relations and query errors. Repeat with a permitted empty and a populated workspace. Check that 200 represents the expected connected state before marking the incident resolved.
6. Check Pulse separately. Configure Groq on the server for a live inference check. Confirm the configured model, chat reply, evidence links, retry behavior and workspace scope. A suggestion list alone proves neither provider connectivity nor an answer. Use non-sensitive test data.

See [contracts](../docs/API_CONTRACTS.md) and [test procedures](QA_REPORT.md).

## Phase 3 hosting and authorization checklist

- **Railway** uses `backend` as the service root. The supplied `railway.json` uses Railpack and Gunicorn bound to the assigned PORT with two workers, four threads, a 120-second timeout and `/api/health`. Confirm the actual process settings, logs and frontend origin in the authorized target. Keep Supabase privileged credentials, JWT secret when required and `GROQ_API_KEY` server-side. Groq defaults to `openai/gpt-oss-120b` with a 20-second timeout unless overridden.
- **Vercel** uses `frontend` as root. `vercel.json` builds with `npm run build` and serves `dist` with SPA rewrites. Set `VITE_API_BASE_URL` to the Railway origin without a second `/api` prefix. The local Vite proxy is not part of that static build. Check CORS preflight for Authorization, X-Workspace-Id and Content-Type, the hosted reset redirect and accepted sign-in origin. Never deploy `dist-review` as the app.
- **Authorization** needs testing with real memberships. Require enforcement for a protected installation. The supplied server ships with compatibility defaults. Audit cross-module access to information summarized inside Pulse and Copilot. Their route guards check their own module. Hiding a source link does not redact text returned by the server or prove that underlying retrieval respects all source-module restrictions.
- **Persistence** requires verifying 0006 and 0009. Reading the Pulse overview can synchronize alerts. Capture a sanitized overview, check alert and invoice UUIDs and verify the invoice against the active workspace before following up. Do not mutate records for a demo.
- **Inference** is unverified. The server’s conversation history is in process, keyed by workspace and conversation. Worker routing or restarts can lose context. The current Finance selection is bounded to up to ten overdue invoices and twelve recent or open invoices, so a requested invoice can be missing. Server evidence carries no record IDs. Check the visible invoice even after an answer.

Local fixture tests exercised failures, a read-only profile and the path to the payment form. The live HTTP 500, Supabase project settings, token acceptance, hosted CORS and model responses remain unresolved or unverified. No external service was configured by this work.

## Phase 4 · Confirm before a connected demo

All 88 supplied backend and Supabase files match the Phase 3 ZIP. No new endpoint, grant, SQL or persistence assumption was introduced. The supplied archive records upstream 8ecbb23. This review cannot establish the current remote HEAD or a hosted database version.

1. With an approved test environment, verify the configured auth requirement, project selection, migrations through 0009 and role grants with the owner. The inherited legacy `AUTH_REQUIRED=False` path is unsuitable as evidence of signed-in enforcement. Nexus requires an authenticated, synchronized profile even in that mode.
2. With authorized non-sensitive records, compare the returned IDs, page totals, currency, due dates and payment history against Finance and the related customer. Check a restricted role and a second permitted workspace, including a switch while detail is pending. Confirm backend denials separately from browser filtering.
3. Check the approved Pulse environment before invoking its existing overview, which may synchronize alerts. Confirm only the exact invoice opens. Provider inference, email and payment submission were outside local QA. Only perform actions authorized separately.

`export_nexus.py` uses in-memory test repositories. It does not diagnose the previously reported live 500 or establish real service availability. See [QA](QA_REPORT.md).

## Phase 5 · Workflow execution limits

All 88 supplied backend and Supabase files match Phase 4. The local integration suite ran existing automation handlers, permission middleware, a signed ephemeral test identity and memory repositories. The SDK transport, key discovery and selected business reads were intercepted. Real provider behavior remains unverified. A recorded payment-shaped fixture was dispatched directly. No financial request was sent.

Before a live demonstration confirm the intended project, migration history including 0007 and 0009, roles and overrides in two workspaces, Automation storage readiness, task and CRM readback and Pulse visibility with the authorized team. Review downstream service authority separately. Existing automation POSTs can write through internal services. The UI grant check cannot add server-side per-destination authorization. Review manual payloads, approvals and retries in a disposable test workspace only when authorized.

The service evaluates event dispatch inline and checks due reminders on explicit request. Pending approvals use the stored branch and current actions. Retries can repeat writes. A failed step does not prove earlier actions rolled back. Confirm actual results in history and source records after any timeout. A notification can be completed without a saved Pulse alert. No scheduling, background processing, email delivery or financial mutation is asserted.
