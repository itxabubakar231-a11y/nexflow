# API contracts · Emerald Phase 5

The canonical [API contract reference](docs/API_CONTRACTS.md) covers Supabase sessions, workspace headers, endpoints, request bodies, response envelopes and failure handling. The [runtime evidence](redesign-docs/BACKEND_ISSUES.md) distinguishes unconfigured Flask behavior from browser fixtures. Keep contractual changes in the canonical document alongside `frontend/src/services/api.ts` and `frontend/src/types/api.ts`.

Phase 3 keeps the upstream endpoints unchanged. See [handoff rules](docs/API_CONTRACTS.md#phase-3-intelligence-boundaries) and the [record map](redesign-docs/INSIGHT_TO_ACTION.md). Do not add a record identifier to Copilot evidence unless the backend contract changes.

## Business Nexus

The [Nexus reads](docs/API_CONTRACTS.md#phase-4-business-nexus) and [relationship table](redesign-docs/BUSINESS_NEXUS.md) describe the current frontend consumer. No route, request body, permission name, response field or SQL change was added. UI hash parameters are browser navigation state.

## Workflow Studio

The [automation consumer notes](docs/API_CONTRACTS.md#phase-5-workflow-studio) and [workflow guide](redesign-docs/WORKFLOW_STUDIO.md) document the existing routes, statuses, limits and permissions. The new hash parameter identifies a saved workflow in the current workspace. The condition test runs in memory. No API or schema additions were made.
