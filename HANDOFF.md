# NexFlow · Emerald Edition · Phase 6 emergency handoff

**Frontend source frozen for integration, conditional release candidate. Do not begin a new design or feature phase.** The next step is the [deployment runbook](DEPLOYMENT.md), beginning with the outstanding release gates. Evaluation time supplied by the team: 10 AM PKT, 15 December 2026.

## Recovered baseline

The actual input was `NexFlow-Emerald-Phase5(3).zip`, SHA-256 `a31801a39d6992b9710e55602728c11ced1efce568c527bddde408c630af2a41`. Its handoff identifies Phase 5 as complete and Phase 6 as not started. The interrupted model's unexported edits cannot be recovered from this snapshot. The supplied backend and Supabase baseline identifies `8ecbb23187a98a00fc5328700abb971bdada7cf0` (88 files); all those files are retained byte for byte. This ZIP has no Git history; remote HEAD and any newer team changes were not inspected. The original Phase 5 handoff is [retained](HANDOFF_PHASE5.md).

## Essential refinements actually present

- Team: independently settled directory reads, explicit unavailable states, no false zero counts, token acceptance independent of directory readiness. Signed-in acceptance uses `/api/auth/accept-invite` with the existing session; never falls back after an authenticated error. A verified response triggers the existing workspace switch. Existing grants and sign-up invitation bootstrap remain authoritative.
- Finance: shared Emerald confirmation for destructive operations, including payment deletion; failed deletions remain visible and retryable. Invoice entry validates required customer, due dates, tax and every line item without silently discarding invalid rows.
- CRM, Projects and Tasks: deletion guards and inline failure states; scoped customer profile validation and cancellation on selection changes. Sales and Analytics: unavailable data distinguished from empty results; responsive chart and invoice-table containment.
- Dashboard, auth, Copilot, Pulse, Insight-to-Action, Nexus and Studio remain intact. No new runtime dependency, endpoint, server or migration change. No fabricated live data or preview fallback.

## Verification and release decision

39 dependency-free frontend tests passed (24 inherited + 15 new). The three new pure logic modules passed strict TypeScript checking. All 92 TS/TSX source files parsed without syntax errors. The updated Team browser regression was authored and syntax-checked, not executed. `npm ci` failed because dependencies could not be fetched (registry DNS EAI_AGAIN); the actual `npm run build` attempt failed at TypeScript dependency resolution, before Vite. Flask installation also failed; pytest stopped during collection with 13 missing-Flask errors. No browser or hosted checks were run in Phase 6. Phase 5's prior successful results are historical, not new evidence. See [QA](redesign-docs/QA_REPORT.md) and [results](redesign-docs/PHASE6_RESULTS.txt).

**Do not treat this archive as a production-verified build.** In a network-enabled environment run the clean install, production build, Flask tests and authenticated browser acceptance check in the runbook before release. Resolve only concrete blocking defects if found; otherwise do not reopen design. The reported live dashboard HTTP 500, real workspace membership, migration 0009, Groq, SMTP and deployment remain unverified.

## Package and merge

Extract the ZIP. `nexflow/` already contains the complete Phase 6 candidate; do not apply a patch to it. `Review/Phase6-only.patch` is an optional delta for a separate clean checkout with the exact supplied Phase 5 source. Inspect `git status`, confirm baseline, run `git apply --check`, then apply locally. For other baselines, integrate on a review branch and preserve any newer verified backend/team changes; never reset the team repository to the old commit. Verify archive files from the extraction root with `sha256sum -c Review/SHA256SUMS.txt` (or PowerShell `Get-FileHash`). The four offline HTML previews and approved reference are inherited Phase 5 material, not a new build or live evidence. Historical video, screenshots and earlier patches remain in the original Phase 5 archive and were not duplicated here.

No push, deployment, live migration, external send, financial mutation or submission was performed. No credentials are packaged. Preserve original authorship and disclose AI assistance. Freeze the frontend at this candidate pending verification; integration and deployment are the only next priorities.
