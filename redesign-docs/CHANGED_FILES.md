# Phase 6 delta from supplied Phase 5 ZIP

No source paths deleted. All 88 backend and Supabase files and frontend manifests are unchanged. Optional `Review/Phase6-only.patch` contains only changes to `nexflow/`. Existing offline HTML remains historical.

## Modified paths

- `HACKATHON_COMPLIANCE.md`
- `HANDOFF.md`
- `README.md`
- `docs/CURRENT_TASK.md`
- `docs/MODULE_STATUS.md`
- `frontend/src/components/RevenueExpenseChart.tsx`
- `frontend/src/modules/analytics/AnalyticsChartsPanel.tsx`
- `frontend/src/modules/crm/ConfirmDeleteModal.tsx`
- `frontend/src/modules/crm/CustomerProfileDrawer.tsx`
- `frontend/src/modules/finance/InvoiceDetailDrawer.tsx`
- `frontend/src/modules/finance/InvoiceFormModal.tsx`
- `frontend/src/pages/BusinessAnalyticsPage.tsx`
- `frontend/src/pages/CrmPage.tsx`
- `frontend/src/pages/FinancePage.tsx`
- `frontend/src/pages/ProjectsPage.tsx`
- `frontend/src/pages/SalesPipelinePage.tsx`
- `frontend/src/pages/TasksPage.tsx`
- `frontend/src/pages/TeamManagementPage.tsx`
- `frontend/src/styles/emerald.css`
- `redesign-docs/CHANGED_FILES.md`
- `redesign-docs/MASTER_CONTEXT.md`
- `redesign-docs/PHASE_PROGRESS.md`
- `redesign-docs/QA_REPORT.md`
- `redesign-docs/verify_auth.py`

## Added paths

- `DEPLOYMENT.md`
- `HANDOFF_PHASE5.md`
- `frontend/src/modules/crm/profile.ts`
- `frontend/src/modules/finance/invoiceValidation.ts`
- `frontend/src/modules/team/directory.ts`
- `frontend/tests/phase6.test.mjs`
- `redesign-docs/PHASE6_RESULTS.txt`
- `redesign-docs/QA_REPORT_PHASE5.md`

---

Historical Phase 5 inventory follows. Earlier media and patches are retained in the original input, not duplicated here.

# Phase 5 changes from the supplied Phase 4 archive

47 paths changed under `nexflow/`. This includes 14 frontend paths and 33 documentation, testing and evidence paths. 18 source paths were added. No files were deleted. 10 review files were created or updated outside the project. The inventory compares file contents with the original ZIP.

**Dependencies.** No change to the frontend manifest, lockfile or Python requirements. All 88 supplied backend and Supabase files match. See [credits](DEPENDENCIES.md), [studio architecture](WORKFLOW_STUDIO.md) and [test evidence](QA_REPORT.md).

**Scope.** The existing Automation route now renders an interactive rule map, local condition comparison, guarded editor, confirmation flow, filterable history and linked records. Pulse can reopen a workflow. Copilot accepts an editable draft. The server and typed API stay unchanged. `Review/Phase5-only.patch` is relative to the exact Phase 4 `nexflow/` tree. The full archive requires no patch.

## Frontend paths relative to nexflow

| Status | File |
|---|---|
| Modified | `frontend/build-design.mjs` |
| Added | `frontend/review/studio.json` |
| Modified | `frontend/src/App.tsx` |
| Added | `frontend/src/modules/automation/History.tsx` |
| Modified | `frontend/src/modules/automation/ManualRunModal.tsx` |
| Added | `frontend/src/modules/automation/RuleMap.tsx` |
| Modified | `frontend/src/modules/automation/WorkflowBuilderModal.tsx` |
| Added | `frontend/src/modules/automation/studio.ts` |
| Modified | `frontend/src/modules/pulse/PulseAlertCard.tsx` |
| Modified | `frontend/src/pages/WorkflowAutomationPage.tsx` |
| Added | `frontend/src/studio-preview.tsx` |
| Added | `frontend/src/styles/studio.css` |
| Added | `frontend/studio.html` |
| Added | `frontend/tests/studio.test.mjs` |

## Project notes, checks and evidence relative to nexflow

| Status | File |
|---|---|
| Modified | `API_CONTRACTS.md` |
| Modified | `HACKATHON_COMPLIANCE.md` |
| Modified | `HANDOFF.md` |
| Added | `HANDOFF_PHASE4.md` |
| Modified | `README.md` |
| Modified | `docs/API_CONTRACTS.md` |
| Modified | `docs/ARCHITECTURE.md` |
| Modified | `docs/CURRENT_TASK.md` |
| Modified | `docs/DATABASE_SCHEMA.md` |
| Modified | `docs/DESIGN_SYSTEM.md` |
| Modified | `docs/DEVELOPMENT_RULES.md` |
| Modified | `docs/MODULE_STATUS.md` |
| Modified | `docs/PROJECT_OVERVIEW.md` |
| Modified | `redesign-docs/ANIMATION_SYSTEM.md` |
| Modified | `redesign-docs/BACKEND_ISSUES.md` |
| Modified | `redesign-docs/BUSINESS_NEXUS.md` |
| Modified | `redesign-docs/CHANGED_FILES.md` |
| Modified | `redesign-docs/DEPENDENCIES.md` |
| Modified | `redesign-docs/DESIGN_SYSTEM.md` |
| Modified | `redesign-docs/INSIGHT_TO_ACTION.md` |
| Modified | `redesign-docs/MASTER_CONTEXT.md` |
| Added | `redesign-docs/PHASE5_RESULTS.txt` |
| Modified | `redesign-docs/PHASE_PROGRESS.md` |
| Modified | `redesign-docs/QA_REPORT.md` |
| Added | `redesign-docs/QA_REPORT_PHASE4.md` |
| Modified | `redesign-docs/VISUAL_AUDIT.md` |
| Added | `redesign-docs/WORKFLOW_STUDIO.md` |
| Added | `redesign-docs/export_studio.py` |
| Added | `redesign-docs/studio_harness.py` |
| Added | `redesign-docs/verify_phase5.py` |
| Added | `redesign-docs/verify_studio.py` |
| Added | `redesign-docs/verify_studio_auth.py` |
| Added | `redesign-docs/verify_studio_parity.py` |

## Review files relative to the extraction folder

| Status | File |
|---|---|
| Added | `Review/Captures/Studio-Condition.png` |
| Added | `Review/Captures/Studio-Desktop.png` |
| Added | `Review/Captures/Studio-Mobile.png` |
| Added | `Review/Captures/Studio-Run.png` |
| Added | `Review/Captures/Studio-Tablet.png` |
| Added | `Review/NexFlow-Workflow-Studio.html` |
| Added | `Review/NexFlow-Workflow-Studio.mp4` |
| Added | `Review/Phase5-only.patch` |
| Modified | `Review/SHA256SUMS.txt` |
| Modified | `Review/START-HERE.txt` |

---

# Phase 4 changes from the supplied Phase 3 archive

52 paths changed under `nexflow/`. This includes 21 frontend paths and 31 documentation, testing and evidence paths. 22 source paths were added. No files were deleted. 10 review files were created or updated outside the project. The inventory compares file contents with the original ZIP.

**Dependencies.** No change to the frontend manifest, lockfile or Python requirements. All 88 supplied backend and Supabase files match. See [credits](DEPENDENCIES.md), [relationship architecture](BUSINESS_NEXUS.md) and [test evidence](QA_REPORT.md).

**Scope.** The route is lazy. Permissions restrict source loading and graph construction. The map reads declared foreign keys and asks for payment details on demand. Pulse and Copilot reuse existing workflows. `Review/Phase4-only.patch` is relative to the exact Phase 3 `nexflow/` tree. The full archive requires no patch.

## Frontend paths relative to nexflow

| Status | File |
|---|---|
| Modified | `frontend/build-design.mjs` |
| Added | `frontend/nexus.html` |
| Added | `frontend/review/nexus.json` |
| Modified | `frontend/src/App.tsx` |
| Modified | `frontend/src/intelligence-preview.tsx` |
| Modified | `frontend/src/layouts/workspace.ts` |
| Added | `frontend/src/modules/nexus/Controls.tsx` |
| Added | `frontend/src/modules/nexus/Inspector.tsx` |
| Added | `frontend/src/modules/nexus/MapView.tsx` |
| Added | `frontend/src/modules/nexus/Node.tsx` |
| Added | `frontend/src/modules/nexus/access.ts` |
| Added | `frontend/src/modules/nexus/graph.ts` |
| Added | `frontend/src/modules/nexus/layout.ts` |
| Modified | `frontend/src/modules/pulse/PulseAlertCard.tsx` |
| Added | `frontend/src/nexus-preview.tsx` |
| Added | `frontend/src/pages/BusinessNexusPage.tsx` |
| Modified | `frontend/src/pages/BusinessPulsePage.tsx` |
| Modified | `frontend/src/preview.tsx` |
| Added | `frontend/src/services/nexus.ts` |
| Added | `frontend/src/styles/nexus.css` |
| Added | `frontend/tests/nexus.test.mjs` |

## Project notes, checks and evidence relative to nexflow

| Status | File |
|---|---|
| Modified | `API_CONTRACTS.md` |
| Modified | `HACKATHON_COMPLIANCE.md` |
| Modified | `HANDOFF.md` |
| Added | `HANDOFF_PHASE3.md` |
| Modified | `README.md` |
| Modified | `docs/API_CONTRACTS.md` |
| Modified | `docs/ARCHITECTURE.md` |
| Modified | `docs/CURRENT_TASK.md` |
| Modified | `docs/DATABASE_SCHEMA.md` |
| Modified | `docs/DESIGN_SYSTEM.md` |
| Modified | `docs/DEVELOPMENT_RULES.md` |
| Modified | `docs/MODULE_STATUS.md` |
| Modified | `docs/PROJECT_OVERVIEW.md` |
| Modified | `redesign-docs/ANIMATION_SYSTEM.md` |
| Modified | `redesign-docs/BACKEND_ISSUES.md` |
| Added | `redesign-docs/BUSINESS_NEXUS.md` |
| Modified | `redesign-docs/CHANGED_FILES.md` |
| Modified | `redesign-docs/DEPENDENCIES.md` |
| Modified | `redesign-docs/DESIGN_SYSTEM.md` |
| Modified | `redesign-docs/INSIGHT_TO_ACTION.md` |
| Modified | `redesign-docs/MASTER_CONTEXT.md` |
| Added | `redesign-docs/PHASE4_RESULTS.txt` |
| Modified | `redesign-docs/PHASE_PROGRESS.md` |
| Modified | `redesign-docs/QA_REPORT.md` |
| Added | `redesign-docs/QA_REPORT_PHASE3.md` |
| Modified | `redesign-docs/VISUAL_AUDIT.md` |
| Added | `redesign-docs/export_nexus.py` |
| Added | `redesign-docs/verify_nexus.py` |
| Added | `redesign-docs/verify_nexus_auth.py` |
| Added | `redesign-docs/verify_phase4.py` |
| Modified | `redesign-docs/verify_routes.py` |

## Review files relative to the extraction folder

| Status | File |
|---|---|
| Added | `Review/Captures/Nexus-Customer.png` |
| Added | `Review/Captures/Nexus-Desktop.png` |
| Added | `Review/Captures/Nexus-Mobile.png` |
| Added | `Review/Captures/Nexus-Payments.png` |
| Added | `Review/Captures/Nexus-Tablet.png` |
| Added | `Review/NexFlow-Business-Nexus.html` |
| Added | `Review/NexFlow-Business-Nexus.mp4` |
| Added | `Review/Phase4-only.patch` |
| Modified | `Review/SHA256SUMS.txt` |
| Modified | `Review/START-HERE.txt` |

---

# Phase 3 changes from the approved Phase 2 tree

52 paths changed, including 25 frontend files and 27 documentation, test or evidence files. 12 paths were added. No source paths were deleted. No new package or version changes. All 88 upstream backend and SQL files match commit `8ecbb23187a98a00fc5328700abb971bdada7cf0`. See [dependency credits](DEPENDENCIES.md).

## Technical decisions

- Extend the shared hook in the keyed workspace so drafts, conversation ID and attached alert survive internal navigation. Identity and workspace changes clear that state. Keep the authenticated API client and add an optional abort signal.
- Distinguish module summaries from UUID-bearing Pulse links. Allowlist route and type combinations. Fetch the invoice through Finance and verify the workspace and ID. No LLM-generated links or client scoring model.
- Use semantic controls, compact SVG and CSS. Render a limited text-only Markdown subset with React nodes. No HTML parser, streaming simulation or new chart package. Native focus management and isolated Escape events handle nested dialogs.
- Reuse the invoice and payment workflow. Require confirmation for deleting a payment and updating alert status. No automatic operational edits.
- Build the sample through a separate entry. Keep runtime tests and protocol fixtures out of the application. The full comparison against the upstream tree includes earlier Emerald work. Use only the patch appropriate to your baseline.

## Frontend

| Status | Path |
|---|---|
| Modified | `frontend/build-design.mjs` |
| Added | `frontend/intelligence.html` |
| Added | `frontend/review/intelligence.json` |
| Modified | `frontend/src/App.tsx` |
| Modified | `frontend/src/components/Dialog.tsx` |
| Modified | `frontend/src/hooks/useCopilot.ts` |
| Modified | `frontend/src/hooks/useRecordLink.ts` |
| Added | `frontend/src/intelligence-preview.tsx` |
| Modified | `frontend/src/layouts/DashboardLayout.tsx` |
| Added | `frontend/src/modules/copilot/Answer.tsx` |
| Modified | `frontend/src/modules/copilot/CopilotRail.tsx` |
| Added | `frontend/src/modules/copilot/answer.css` |
| Modified | `frontend/src/modules/finance/InvoiceDetailDrawer.tsx` |
| Added | `frontend/src/modules/finance/invoice-drawer.css` |
| Added | `frontend/src/modules/intelligence/SourceRecord.tsx` |
| Added | `frontend/src/modules/intelligence/links.ts` |
| Modified | `frontend/src/modules/pulse/HealthScoreCard.tsx` |
| Modified | `frontend/src/modules/pulse/PulseAlertCard.tsx` |
| Modified | `frontend/src/pages/BusinessPulsePage.tsx` |
| Modified | `frontend/src/pages/CopilotPage.tsx` |
| Modified | `frontend/src/pages/CrmPage.tsx` |
| Modified | `frontend/src/pages/SalesPipelinePage.tsx` |
| Modified | `frontend/src/services/api.ts` |
| Modified | `frontend/src/styles/dashboard.css` |
| Added | `frontend/src/styles/intelligence.css` |

## Handoff, test and evidence files

| Status | Path |
|---|---|
| Modified | `API_CONTRACTS.md` |
| Modified | `HACKATHON_COMPLIANCE.md` |
| Modified | `HANDOFF.md` |
| Modified | `README.md` |
| Modified | `docs/API_CONTRACTS.md` |
| Modified | `docs/ARCHITECTURE.md` |
| Modified | `docs/CURRENT_TASK.md` |
| Modified | `docs/DATABASE_SCHEMA.md` |
| Modified | `docs/DESIGN_SYSTEM.md` |
| Modified | `docs/DEVELOPMENT_RULES.md` |
| Modified | `docs/MODULE_STATUS.md` |
| Modified | `docs/PROJECT_OVERVIEW.md` |
| Modified | `redesign-docs/ANIMATION_SYSTEM.md` |
| Modified | `redesign-docs/BACKEND_ISSUES.md` |
| Modified | `redesign-docs/BROWSER_CHECKS.txt` |
| Modified | `redesign-docs/BUILD_RESULTS.txt` |
| Modified | `redesign-docs/CHANGED_FILES.md` |
| Modified | `redesign-docs/DEPENDENCIES.md` |
| Modified | `redesign-docs/DESIGN_SYSTEM.md` |
| Added | `redesign-docs/INSIGHT_TO_ACTION.md` |
| Modified | `redesign-docs/MASTER_CONTEXT.md` |
| Modified | `redesign-docs/PHASE_PROGRESS.md` |
| Modified | `redesign-docs/QA_REPORT.md` |
| Modified | `redesign-docs/VISUAL_AUDIT.md` |
| Added | `redesign-docs/export_intelligence.py` |
| Modified | `redesign-docs/verify_auth.py` |
| Added | `redesign-docs/verify_intelligence.py` |
