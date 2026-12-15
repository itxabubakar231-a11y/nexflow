import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  actionHint,
  checkRule,
  evaluate,
  idOK,
  validWorkflow,
  validRun,
  validateInput,
  payloadScoped,
  safeInputs,
  sourceLinks,
  resultLink,
  scopeOf,
  permissions,
  question,
  nameFor,
  titleFor,
} from '../src/modules/automation/studio.ts';
const {
  workflows,
  workspace: ws,
  catalog,
  runs,
  overview,
  task,
  followUp,
} = JSON.parse(readFileSync(new URL('../review/studio.json', import.meta.url)));
const [invoice, deal] = workflows,
  [run, pending, skipped, failed] = runs;
const other = '00000000-0000-4000-8000-000000000099';
const sample = { preview: true };
const profile = {
  workspace_id: ws,
  auth_user_id: 'user',
  role: 'Member',
  authenticated: true,
  permissions: { automation: { can_view: true, can_create: true, can_edit: false } },
};
const account = {
  auth: {
    authMe: profile,
    isAuthConfigured: true,
    workspaceSyncStatus: 'synced',
    session: { access_token: 'test' },
    activeWorkspaceId: ws,
    user: { id: 'user' },
  },
  canView: () => false,
};
test('Catalog represented exactly, including five supported actions and eleven triggers', () => {
  assert.deepEqual(Object.keys(titleFor).sort(), catalog.triggers.map((t) => t.id).sort());
  assert.deepEqual(Object.keys(nameFor).sort(), catalog.actions.map((t) => t.id).sort());
  assert.equal(catalog.operators.length, 11);
  for (const w of workflows) assert.ok(validWorkflow(w, ws));
});
test('Server workflow order and relative due dates', () => {
  assert.deepEqual(invoice.actions.map(actionHint), ['High · Due in 1 day', 'CRM · Due in 2 days']);
  assert.deepEqual(
    run.action_results.map((a) => a.type),
    invoice.actions.map((a) => a.type)
  );
  assert.deepEqual(
    run.action_results.map((a) => a.record_id),
    [task.id, followUp.id]
  );
  assert.equal(task.customer_id, followUp.customer_id);
});
test('Each exported outcome preserves the server branch and workspace', () => {
  assert.deepEqual(
    runs.map((e) => e.status),
    ['Success', 'Pending Confirmation', 'Skipped', 'Failed']
  );
  for (const e of runs) assert.equal(validRun(e, ws, e.workflow_id), true);
  assert.equal(skipped.branch_taken, 'NONE');
  assert.equal(pending.completed_at, null);
  assert.equal(failed.status, 'Failed');
});
test('Manual, mismatched and unauthorized event data cannot create source links', () => {
  assert.deepEqual(sourceLinks(pending, sample), []);
  assert.deepEqual(sourceLinks(run, account), []);
  assert.deepEqual(
    sourceLinks({ ...run, trigger_payload: { ...run.trigger_payload, invoice_id: other } }, sample),
    []
  );
  assert.deepEqual(
    sourceLinks(run, sample).map((l) => l.hash),
    ['#finance?record=', '#nexus?invoice=', '#pulse?invoice='].map(
      (prefix) => prefix + run.trigger_payload.invoice_id
    )
  );
});
test('Completed action types alone authorize typed links, never pending placeholders or ambiguous updates', () => {
  const [a, b] = run.action_results;
  assert.equal(resultLink(a, sample).hash, '#tasks?record=' + task.id);
  assert.equal(resultLink(b, sample).hash, '#customers?followUp=' + followUp.id);
  for (const r of [
    pending.action_results[0],
    { ...a, type: 'update_record' },
    { ...a, type: 'send_notification', persisted_to_pulse: false },
    { ...a, record_id: 'not an ID' },
  ])
    assert.equal(resultLink(r, sample), undefined);
  assert.equal(resultLink(a, account), undefined);
});
test('Identity, active workspace, explicit flags and server write role required', () => {
  const a = account.auth;
  assert.equal(scopeOf(a), ws);
  for (const changes of [
    { activeWorkspaceId: other },
    { workspaceSyncStatus: 'error' },
    { session: null },
    { user: { id: 'different' } },
    { authMe: { ...profile, permissions: {} } },
  ])
    assert.equal(scopeOf({ ...a, ...changes }), null);
  assert.deepEqual(permissions(account, overview, false), {
    create: true,
    edit: false,
    remove: false,
    ask: false,
  });
  assert.equal(permissions(account, { ...overview, can_edit: false }, false).create, false);
  assert.equal(permissions(account, overview, true).create, false);
});
test('Nested tenant mismatch, broken UUID, malformed branch and unknown trigger rejected', () => {
  assert.ok(!payloadScoped({ invoice: [{ workspace_id: other }] }, ws));
  assert.ok(!idOK(''));
  assert.ok(!validWorkflow({ ...invoice, trigger_event: 'daily' }, ws));
  assert.ok(!validWorkflow({ ...invoice, status: 'Scheduled' }, ws));
  assert.ok(!validWorkflow({ ...invoice, workspace_id: other }, ws));
  assert.ok(!validRun({ ...run, branch_taken: 'BOTH' }, ws));
  assert.ok(!validRun({ ...run, trigger_payload: { invoice: { workspace_id: other } } }, ws));
  assert.ok(!validRun(run, ws, other));
});
test('Condition preview checks finite decimal strings without losing significant digits', () => {
  const cmp = (operator, value, input) => checkRule({ field: 'x', operator, value }, input);
  assert.equal(cmp('equals', '100.0', '1e2'), true);
  assert.equal(cmp('greater_than', '9007199254740992', '9007199254740993'), true);
  assert.equal(cmp('less_than', '-0.010', '-.1'), true);
  assert.equal(cmp('greater_or_equal', '0', '-0'), true);
  assert.equal(cmp('less_or_equal', '3', ''), false);
  assert.equal(cmp('not_equals', 'Open', ' open '), false);
  assert.equal(cmp('contains', 'ice', 'Invoice'), true);
  assert.equal(cmp('not_contains', 'abc', 'x'), true);
  assert.equal(cmp('is_empty', '', ' '), true);
  assert.equal(cmp('is_not_empty', '', '0'), true);
  assert.equal(cmp('in', 'a, b, c', ' B '), true);
});
test('Recorded event preview, masked values, local branch changes and unconditional rules', () => {
  const m = safeInputs(invoice, run, sample);
  assert.equal(evaluate(invoice, m).branch, 'THEN');
  assert.equal(evaluate(invoice, m.set('invoice.balance_due', '0')).branch, 'NONE');
  assert.equal(evaluate(deal, new Map()).branch, 'ELSE');
  assert.equal(evaluate(workflows[2], new Map()).branch, 'THEN');
  assert.ok([...safeInputs(invoice, run, account).values()].every((v) => v === ''));
  assert.ok([...safeInputs(invoice, pending, sample).values()].every((v) => v === ''));
});
test('Builder and template validation keep active rule and action constraints', () => {
  for (const t of catalog.templates) assert.equal(validateInput(t, catalog), '');
  for (const edits of [
    { name: ' ' },
    { actions: [] },
    { actions: [{ type: 'assign_task', assigned_to: 'abc' }] },
    { actions: [{ type: 'create_task', title: 'X', due_in_days: 366 }] },
    { actions: [{ type: 'update_record', record_type: 'task', fields: {} }] },
  ])
    assert.ok(validateInput({ ...invoice, ...edits }, catalog));
  assert.equal(validateInput({ ...invoice, status: 'Draft', actions: [] }, catalog), '');
});
test('Copilot draft never includes payload values, UUIDs or error diagnostics', () => {
  const q = question(invoice, run);
  assert.ok(q.includes(invoice.name) && q.includes(run.status));
  assert.ok(!q.includes(run.id) && !q.includes(run.trigger_payload.invoice.invoice_number));
});

test('Due CRM dispatch accepts the scoped projected follow-up ID without a nested workspace', () => {
  const event = {
    ...run,
    trigger_event: 'follow_up.due',
    trigger_payload: { follow_up: { id: followUp.id } },
  };
  assert.equal(sourceLinks(event, sample)[0].hash, '#customers?followUp=' + followUp.id);
  assert.equal(
    sourceLinks(
      { ...event, trigger_payload: { follow_up: { id: followUp.id, workspace_id: other } } },
      sample
    ).length,
    0
  );
});
