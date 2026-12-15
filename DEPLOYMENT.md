# NexFlow Phase 6 · Integration and deployment runbook

**Release candidate, not yet production-verified.** This runbook follows the supplied repository configuration. Use the team's actual authorized project URLs, credentials and branch; placeholders below are not live values. Do not disable authentication to make the demo appear to work. Do not apply remote migrations, send invitations or mutate real financial records without team approval.

## 1. Extract and integrate safely

Extract `NexFlow-Emerald-Phase6.zip` and open `nexflow/`. The extracted source is already updated. In the actual team Git checkout (not the extracted snapshot), check:

```bash
git status --short
git rev-parse HEAD
git merge-base --is-ancestor 8ecbb23187a98a00fc5328700abb971bdada7cf0 HEAD
```

The final command must return zero for a checkout that contains the verified backend commit. Do not force-reset if it fails. Review with the backend teammate. The source archive contains no history. Create a review branch (example `git switch -c emerald-phase6-release`). If the checkout exactly matches the supplied Phase 5 source, use the optional patch from the extraction folder:

```bash
git apply --stat /path/to/Review/Phase6-only.patch
git apply --check /path/to/Review/Phase6-only.patch
git apply /path/to/Review/Phase6-only.patch
```

For a different baseline (including an upstream-only checkout), the patch is not the full Emerald implementation: review and merge the extracted frontend and associated documentation/test changes rather than blindly applying it. Retain all newer verified backend and Supabase files. Never copy private `.env` files into Git. Review `git diff`, build and test, then commit and push the reviewed branch only when authorized.

## 2. Supabase and local configuration

Confirm the existing Supabase project, authentication provider, workspace memberships, role permissions and migration history with the owner. The supplied backend expects migration `0009_auth_workspace_links.sql` and the preceding eight migrations. For a new empty approved database only, apply `supabase/migrations/0001` through `0009` in numerical order using the complete supplied SQL files. Do not rerun them against an existing shared database or apply any remote schema change without authorization; inspect the migration history/schema first. Confirm workspace provisioning and an approved test account.

Install Python 3.12 and Node.js 24 LTS (the source also supports Node 22.12+). In PowerShell, from the extracted project:

```powershell
Set-Location .\nexflow\backend
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Set `backend/.env` privately (replace all placeholders):

```dotenv
FLASK_ENV=development
FLASK_PORT=5000
FLASK_SECRET_KEY=REPLACE_WITH_RANDOM_SERVER_SECRET
CORS_ORIGINS=http://127.0.0.1:5173,http://localhost:5173
FRONTEND_APP_URL=http://127.0.0.1:5173
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_KEY
SUPABASE_SECRET_KEY=YOUR_SERVER_ONLY_KEY
GROQ_API_KEY=YOUR_SERVER_ONLY_GROQ_KEY
GROQ_MODEL=openai/gpt-oss-120b
AUTH_REQUIRED=true
SUPABASE_JWT_AUDIENCE=authenticated
```

Generate a private Flask secret with `python -c "import secrets; print(secrets.token_hex(32))"`. Keep `AUTH_REQUIRED=true` for the live integrated app after the owner confirms migration 0009. The optional legacy `SUPABASE_JWT_SECRET` is only for a project that actually uses HS256; modern projects use JWKS. Configure SMTP using the existing example's `SMTP_*` settings only if authorized; otherwise delivery is explicitly not configured. Never put the server key, Groq key, SMTP password or JWT secret in frontend variables. Groq model availability and quota must be checked with the actual account.

In a second PowerShell terminal, from the extraction root:

```powershell
Set-Location .\nexflow\frontend
Copy-Item .env.example .env
npm.cmd ci
```

Set `frontend/.env`:

```dotenv
VITE_API_BASE_URL=
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_KEY
```

Blank API base uses Vite's dev proxy to localhost:5000. Use the same Supabase project in both files. In Supabase Authentication URL Configuration allow the exact local origin and the production Vercel origin, with the login/recovery redirect destinations used by the source (`http://127.0.0.1:5173/#login`, `http://127.0.0.1:5173/#reset-password`, and the corresponding HTTPS production destinations; allow the exact origin/root as needed by provider redirect matching). Set the production Site URL to the actual HTTPS frontend origin. Verify recovery and confirmation links; never use an unrestricted production redirect wildcard.

## 3. Mandatory local release gates

Run the Flask tests in `backend` and frontend commands in `frontend`. Do not proceed if a command fails.

```powershell
# Terminal 1: backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe run.py
# Terminal 2: frontend
npm.cmd ci
node --experimental-strip-types --test tests/nexus.test.mjs tests/studio.test.mjs tests/phase6.test.mjs
npm.cmd run build
npm.cmd run dev -- --host 127.0.0.1 --strictPort
```

On macOS/Linux use `.venv/bin/python` instead of the Windows executable and `npm` instead of `npm.cmd`. For Node 24 the explicit strip-types flag is optional. Open `http://127.0.0.1:5173/`. `npm run build` includes full TypeScript checking before Vite. To verify the built app against local Flask, set `VITE_API_BASE_URL=http://127.0.0.1:5000` before building in a private test environment, then serve `npm run preview -- --host 127.0.0.1 --port 5173 --strictPort` (stop dev server first). Vite's dev proxy is not a hosted proxy. Rebuild with production settings for deployment.

### Browser regression (isolated provider fixtures, not live)

Use a separate disposable terminal, with no real provider secrets in the browser. Stop the integrated frontend before starting this fixture server. Install the existing QA tools in the backend venv (not in the application dependency list):

```powershell
# From nexflow
.\backend\.venv\Scripts\python.exe -m pip install playwright Pillow
.\backend\.venv\Scripts\python.exe -m playwright install chromium
# In a separate terminal from frontend
$env:VITE_API_BASE_URL=''
$env:VITE_SUPABASE_URL='http://127.0.0.1:54321'
$env:VITE_SUPABASE_PUBLISHABLE_KEY='local-test-only'
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

From `nexflow` in the first terminal:

```powershell
$env:CAPTURES_DIR = Join-Path (Get-Location) '..\qa-captures'
.\backend\.venv\Scripts\python.exe redesign-docs/verify_auth.py
.\backend\.venv\Scripts\python.exe redesign-docs/verify_nexus_auth.py
.\backend\.venv\Scripts\python.exe redesign-docs/verify_studio_auth.py
```

For Bash use `VITE_API_BASE_URL='' VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=local-test-only npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` and `backend/.venv/bin/python`. The Team fixture returns 503 for the directory, rejects the first token, then accepts a valid retry. It asserts bearer-authenticated acceptance and absence of a legacy fallback. The new regression has not been run in this handoff. Use the historical QA report for additional route and layout test harnesses. Stop the fixture server and restore the real local environment before connecting real services.

### Essential manual checks (approved disposable workspace)

- Sign in and verify selected workspace and permissions. Open the seven operational modules and all signature routes; desktop and 390/320px phone widths. Inspect charts with actual nonempty data and a failed request; no false empty-state claims or overflow.
- CRM: switch customer records quickly and retry a failed profile. Confirm no previous customer's details are shown. Projects/Tasks/CRM/Finance: cancel deletion and ensure no write; confirm only on disposable data; handle a server rejection without false success.
- Finance: invalid customer/dates/line items must not send a create/update request. Open a disposable invoice, cancel payment deletion, then confirm on approved test data; inspect the refresh and error handling. Never delete real finance records merely to test.
- Team: with a verified signed-in account that can access Team, open `/#team`, Invitations. Simulate an unavailable directory only in a local test/fixture. Token control stays usable and blank submit is disabled. An invalid token gives an error; retry the matching valid token. Network request must be `POST /api/auth/accept-invite` with Bearer session and JSON token. No legacy `/api/team/invitations/accept` fallback. Verify `GET /api/auth/me` in the selected workspace and the returned membership before relying on the dashboard. Users without an existing accessible workspace must use the original signup invitation bootstrap; no route-grant bypass is introduced.
- Business Nexus: select linked records and verify evidence links. Studio: **Test conditions** is no-write; approvals, manual runs and due checks can write. Keep these within disposable data and authorized grants. Pulse/Copilot: verify actual scoped data and Groq responses, not offline samples.

## 4. Railway backend

Use the team's existing Railway service if available; otherwise create one from the authorized repository/branch. Root directory **`backend`**. Keep the checked-in `railway.json` (Railpack, health path `/api/health`, existing start command):

```bash
gunicorn --bind 0.0.0.0:${PORT:-5000} --workers 2 --threads 4 --timeout 120 run:app
```

Configure the server variables from section 2 with `FLASK_ENV=production`, `AUTH_REQUIRED=true`, and the real Supabase/Groq keys. Set `CORS_ORIGINS=https://YOUR-VERCEL-DOMAIN` (comma-separated exact approved origins only), `FRONTEND_APP_URL=https://YOUR-VERCEL-DOMAIN`, and a private random `FLASK_SECRET_KEY`. Railway supplies its `PORT`; do not hardcode an external port. Preserve any existing team-specific settings. Use the actual Railway public HTTPS domain in the next section. No source-level backend change is needed for Phase 6.

## 5. Vercel frontend

Use the reviewed source branch in the existing Vercel project or import the authorized repository. Root directory **`frontend`**; Framework **Vite**; install `npm ci`; build `npm run build`; output `dist`. Keep `frontend/vercel.json`. Use Node 24 if available (otherwise compatible Node 22.12+). Add these production variables before build:

```dotenv
VITE_API_BASE_URL=https://YOUR-RAILWAY-DOMAIN
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_KEY
```

No `/api` suffix or trailing path in API base. Vite injects these at build time, so redeploy after changing them. Do not expose private keys. Set the Railway allowed origins and Supabase redirect settings to the final Vercel origin and redeploy backend/frontend if required. Use the actual public HTTPS URLs, not these placeholders.

## 6. Hosted smoke test before submitting

Use the real backend URL (examples below are Bash, or use `curl.exe` on Windows):

```bash
API=https://YOUR-RAILWAY-DOMAIN
ORIGIN=https://YOUR-VERCEL-DOMAIN
curl -i "$API/api/health"
curl -i -X OPTIONS "$API/api/auth/me" -H "Origin: $ORIGIN" -H 'Access-Control-Request-Method: GET' -H 'Access-Control-Request-Headers: authorization,x-workspace-id,content-type'
curl -i "$API/api/auth/me"
curl -i "$API/api/dashboard/overview"
```

Expect health 200 (process check, not proof of database health), a successful preflight with the correct origin and allowed headers, and authentication rejection (401) on the two protected requests without a session. Inspect browser Network after actual sign-in: verified `/api/auth/me`, scoped workspace header, authorized dashboard 200, real data-status and permissions, no secret in console or browser bundle. The prior dashboard HTTP 500 is unresolved until reproduced and fixed with the actual backend logs; see `redesign-docs/BACKEND_ISSUES.md`. Do not suppress errors or switch to demo data. Test the Team invite path with a disposable approved account and real backend token; SMTP delivery must be verified separately if claimed. Verify Groq, Supabase persistence, role denial and cross-workspace access independently. If an acceptance response succeeds but workspace profile fails, inspect the profile response/permissions rather than retrying a consumed token blindly.

Publish/submit the verified branch and working URLs only when these gates pass and the owner authorizes them. Keep the original attribution and disclose AI assistance; historical offline demonstrations are not live proof. No hosted credentials, URLs, deployment, eligibility or final submission have been verified in this handoff.
