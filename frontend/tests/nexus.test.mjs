// Node 24, built-in runner and TypeScript stripping. Only the saved Flask test export.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  graphFor,
  neighbors,
  defaultFocus,
  validDetail,
  promptFor,
  matches,
  emptyRows,
} from '../src/modules/nexus/graph.ts';
import { nexusScope } from '../src/modules/nexus/access.ts';
import { arrange, connections, connector, dimensions } from '../src/modules/nexus/layout.ts';
const {
  workspace: ws,
  rows,
  detail,
  pulse,
} = JSON.parse(readFileSync(new URL('../review/nexus.json', import.meta.url)));
const keys = Object.keys(rows);
const graph = (input = rows, sources = keys, pay = detail.payments) =>
  graphFor(ws, input, sources, pay);
const inv = rows.invoice[0],
  cust = rows.customer[0],
  other = rows.customer[1].id;
const get = (g, kind, id) => g.nodes.get(kind + ':' + id);
test('Flask fixture has one exact Pulse invoice and real detail IDs', () => {
  assert.ok(validDetail(ws, inv, detail));
  assert.equal(detail.payments[0].invoice_id, inv.id);
  assert.ok(
    pulse.alerts.some(
      (a) => a.workspace_id === ws && a.record_id === inv.id && a.record_type === 'invoice'
    )
  );
  assert.equal(inv.balance_due, inv.total_amount - inv.paid_amount);
});
test('Every edge is a typed FK, including all nine supported pairs', () => {
  const r = structuredClone(rows);
  r.invoice[0].opportunity_id = detail.project.opportunity_id;
  const g = graph(r);
  const pairs = new Set();
  for (const e of g.edges) {
    const a = g.nodes.get(e.from),
      b = g.nodes.get(e.to);
    const row = (r[b.kind] ?? detail.payments).find((row) => row.id === b.id);
    assert.equal(row[e.field], a.id);
    assert.equal(row.workspace_id, ws);
    pairs.add([a.kind, b.kind, e.field].join('/'));
  }
  assert.deepEqual(
    pairs,
    new Set([
      'customer/deal/customer_id',
      'customer/project/customer_id',
      'customer/task/customer_id',
      'customer/invoice/customer_id',
      'deal/project/opportunity_id',
      'deal/invoice/opportunity_id',
      'project/task/project_id',
      'project/invoice/project_id',
      'invoice/payment/invoice_id',
    ])
  );
  assert.equal(graph().edges.length, 13);
});
test('A shared label, orphaned FK and indirect project path do not establish customer links', () => {
  const r = structuredClone(rows);
  r.deal[0].company_name = cust.company_name;
  r.deal[0].customer_id = null;
  r.project[0].opportunity_id = other;
  const g = graph(r);
  assert.equal(g.adjacent.get('deal:' + r.deal[0].id).length, 0);
  const missing = r.task.find((t) => !t.customer_id);
  assert.deepEqual(
    g.adjacent.get('task:' + missing.id).map((n) => n.kind),
    ['project']
  );
  assert.ok(![...g.nodes.values()].some((n) => n.kind === 'contact'));
});
test('Mixed tenant, missing workspace, malformed UUID and duplicate records are omitted', () => {
  const r = structuredClone(rows);
  r.customer[0].workspace_id = other;
  delete r.project[0].workspace_id;
  r.deal[0].id = 'no';
  r.invoice.push(inv);
  const g = graph(r);
  assert.equal(g.skipped, true);
  assert.ok(!get(g, 'customer', cust.id));
  assert.ok(!get(g, 'project', r.project[0].id));
  assert.ok(!get(g, 'deal', 'no'));
  assert.equal(g.nodes.size, 8);
  assert.equal(graphFor('', r, keys).nodes.size, 0);
});
test('Same UUID in two entity types remains distinct', () => {
  const r = structuredClone(rows);
  r.deal[0].id = cust.id;
  const g = graph(r);
  assert.equal(get(g, 'deal', cust.id).title, r.deal[0].title);
  assert.equal(get(g, 'customer', cust.id).title, cust.company_name);
});
test('Permission allowlist excludes denied endpoints, nodes, joined labels and payment children', () => {
  const g = graph(rows, ['task', 'invoice']);
  assert.equal(g.nodes.size, 4);
  assert.equal(g.edges.length, 1);
  assert.ok(![...g.nodes.values()].some((n) => matches(n, cust.company_name)));
  assert.equal(graph(rows, ['customer']).nodes.size, 2);
});
test('Scope requires active user, session and matching verified workspace, explicit view flags', () => {
  const account = {
    isAuthConfigured: true,
    user: { id: other },
    workspaceSyncStatus: 'synced',
    session: { access_token: 'fixture' },
    activeWorkspaceId: ws,
    authMe: {
      authenticated: true,
      auth_user_id: other,
      workspace_id: ws,
      permissions: { finance: { can_view: true }, crm: { can_view: false } },
    },
  };
  assert.deepEqual(nexusScope(account), { workspace: ws, sources: ['invoice'] });
  for (const changes of [
    { activeWorkspaceId: other },
    { session: null },
    { user: { id: ws } },
    { workspaceSyncStatus: 'syncing' },
    { isAuthConfigured: false },
    { authMe: null },
  ]) {
    assert.equal(nexusScope({ ...account, ...changes }), null);
  }
});
test('Stale invoice state, tenant or parent mismatch rejects payment details', () => {
  for (const changes of [
    { id: other },
    { workspace_id: other },
    { paid_amount: 1 },
    { customer_id: other },
    { updated_at: 'stale' },
  ])
    assert.ok(!validDetail(ws, inv, { ...detail, invoice: { ...inv, ...changes } }));
  for (const changes of [
    { invoice_id: other },
    { workspace_id: other },
    { id: null },
    { amount: null },
  ]) {
    assert.ok(
      !validDetail(ws, inv, { ...detail, payments: [{ ...detail.payments[0], ...changes }] })
    );
  }
  assert.ok(!validDetail(ws, inv, { ...detail, payments: null }));
});
test('Source hashes consume validated UUIDs and payments open the parent invoice', () => {
  const expected = {
    customer: 'customers',
    deal: 'sales',
    project: 'projects',
    task: 'tasks',
    invoice: 'finance',
    payment: 'finance',
  };
  for (const n of graph().nodes.values())
    assert.equal(
      n.source,
      '#' + expected[n.kind] + '?record=' + (n.kind === 'payment' ? inv.id : n.id)
    );
});
test('Filters remove endpoints and links, no empty placeholder nodes', () => {
  const g = graph(),
    root = defaultFocus(g, []);
  assert.equal(root.title, cust.company_name);
  assert.equal(neighbors(g, root.key, []).length, 6);
  const filtered = [root, ...neighbors(g, root.key, ['deal', 'project'])];
  assert.equal(filtered.length, 3);
  assert.equal(connections(g.edges, filtered).length, 2);
  assert.equal(defaultFocus(graph(emptyRows()), []), undefined);
});
test('Search, read-only question and overdue state use the record facts', () => {
  const g = graph(),
    n = get(g, 'invoice', inv.id);
  assert.ok(matches(n, 'inv-1042'));
  assert.ok(matches(n, 'Integration milestone'));
  assert.ok(matches(n, inv.id));
  assert.equal(n.risk, 'Overdue');
  assert.match(promptFor(n), /INV-1042.*4,000.*8,000/);
  assert.equal(get(g, 'payment', detail.payments[0].id).risk, '');
});
test('Compact and desktop layouts are deterministic and collision-free for 0–6 neighbors', () => {
  const g = graph(),
    root = defaultFocus(g, []);
  for (const small of [true, false])
    for (let count = 0; count <= 6; count++) {
      const others = neighbors(g, root.key, []).slice(0, count);
      const links = connections(g.edges, [root, ...others]);
      const points = arrange(root, others, links, small),
        { width, height } = dimensions(small);
      assert.deepEqual(points, arrange(root, others, links, small));
      for (const [i, a] of points.entries())
        for (const b of points.slice(i + 1)) {
          assert.ok(Math.abs(a.x - b.x) > width || Math.abs(a.y - b.y) > height);
          assert.doesNotMatch(connector(a, b, small).d, /NaN|undefined/);
        }
    }
});
