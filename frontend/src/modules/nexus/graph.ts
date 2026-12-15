import type {
  Customer,
  Lead,
  Project,
  Task,
  Invoice,
  InvoicePayment,
  InvoiceDetailData,
} from '../../types/api';
import { formatCurrency as money, formatShortDate as date } from '../dashboard/formatters.ts';

export const kinds = ['customer', 'deal', 'project', 'task', 'invoice', 'payment'] as const;
export type Kind = (typeof kinds)[number];
export type Source = Exclude<Kind, 'payment'>;
export const modules = {
  customer: 'crm',
  deal: 'sales',
  project: 'projects',
  task: 'tasks',
  invoice: 'finance',
  payment: 'finance',
} as const;
export const labels = {
  customer: 'Customer',
  deal: 'Deal',
  project: 'Project',
  task: 'Task',
  invoice: 'Invoice',
  payment: 'Payment',
};
export interface Rows {
  customer: Customer[];
  deal: Lead[];
  project: Project[];
  task: Task[];
  invoice: Invoice[];
}
export function emptyRows(): Rows {
  return { customer: [], deal: [], project: [], task: [], invoice: [] };
}
export type Key = `${Kind}:${string}`;
type Fact = [string, string];
export interface Entity {
  key: Key;
  kind: Kind;
  id: string;
  title: string;
  status: string;
  subtitle: string;
  facts: Fact[];
  risk: string;
  source: string;
  invoice?: Invoice;
}
export interface Edge {
  from: Key;
  to: Key;
  field: string;
}
export interface Graph {
  nodes: Map<Key, Entity>;
  edges: Edge[];
  adjacent: Map<Key, Entity[]>;
  skipped: boolean;
}
export const uuid = (s: unknown): s is string =>
  typeof s === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(s);
const text = (s: unknown) => (typeof s === 'string' ? s.trim() : '');
const amount = (n: number) => (Number.isFinite(n) ? money(n) : '—');
const when = (s: string | null) => date(text(s));
export function validDetail(workspace: string, base: Invoice, detail: InvoiceDetailData) {
  const r = detail?.invoice;
  // A changed invoice invalidates the list snapshot. Never attach detail to stale totals or links.
  return (
    uuid(workspace) &&
    r?.workspace_id === workspace &&
    base.workspace_id === workspace &&
    uuid(base.id) &&
    (
      [
        'id',
        'invoice_number',
        'customer_id',
        'project_id',
        'opportunity_id',
        'status',
        'total_amount',
        'paid_amount',
        'balance_due',
        'due_date',
        'updated_at',
      ] as const
    ).every((k) => r[k] === base[k]) &&
    Array.isArray(detail.payments) &&
    detail.payments.every(
      (p) =>
        p?.workspace_id === workspace &&
        uuid(p.id) &&
        p.invoice_id === r.id &&
        Number.isFinite(p.amount)
    )
  );
}
export function graphFor(
  workspace: string,
  rows: Rows,
  allowed: readonly Source[],
  payments: InvoicePayment[] = []
): Graph {
  const nodes = new Map<Key, Entity>();
  const adjacent = new Map<Key, Entity[]>();
  const edges: Edge[] = [];
  const pending: Edge[] = [];
  let skipped = false;
  function add(
    kind: Kind,
    r: { id: string; workspace_id: string },
    title: string,
    status: string,
    subtitle: string,
    facts: Fact[],
    risk = '',
    invoice?: Invoice,
    parent?: string
  ) {
    const key: Key = `${kind}:${r.id}`;
    if (
      !uuid(workspace) ||
      !uuid(r.id) ||
      r.workspace_id !== workspace ||
      !text(title) ||
      nodes.has(key)
    ) {
      skipped = true;
      return;
    }
    const section = kind === 'customer' ? 'customers' : modules[kind];
    const source = '#' + section + '?record=' + (parent ?? r.id);
    nodes.set(key, {
      key,
      kind,
      id: r.id,
      title: text(title),
      status: text(status),
      subtitle: text(subtitle),
      risk,
      source,
      invoice,
      facts: facts.filter(([, v]) => text(v) && v !== '—'),
    });
    adjacent.set(key, []);
    return key;
  }
  function link(to: Key | undefined, kind: Kind, id: string | null, field: string) {
    if (to && uuid(id)) pending.push({ from: `${kind}:${id}`, to, field });
  }
  if (allowed.includes('customer'))
    for (const r of rows.customer) {
      if (!r) {
        skipped = true;
        continue;
      }
      add('customer', r, text(r.company_name) || r.full_name, r.status, r.customer_type, [
        ['Contact', r.full_name],
        ['Customer type', r.customer_type],
        ['Email', r.email],
        ['Phone', r.phone],
      ]);
    }
  if (allowed.includes('deal'))
    for (const r of rows.deal) {
      if (!r) {
        skipped = true;
        continue;
      }
      const k = add('deal', r, r.title, r.status, amount(r.estimated_value), [
        ['Estimated value', amount(r.estimated_value)],
        ['Contact', r.contact_name],
        ['Source', r.source],
        ['Expected close', when(r.expected_close_date)],
      ]);
      link(k, 'customer', r.customer_id, 'customer_id');
    }
  if (allowed.includes('project'))
    for (const r of rows.project) {
      if (!r) {
        skipped = true;
        continue;
      }
      const progress = Number.isFinite(r.progress_percentage) ? r.progress_percentage + '%' : '';
      const k = add(
        'project',
        r,
        r.name,
        r.status,
        progress,
        [
          ['Progress', progress],
          ['Priority', r.priority],
          ['Deadline', when(r.deadline)],
          ['Budget', r.budget == null ? '' : amount(r.budget)],
        ],
        r.is_delayed === true ? 'Delayed' : ''
      );
      link(k, 'customer', r.customer_id, 'customer_id');
      link(k, 'deal', r.opportunity_id, 'opportunity_id');
    }
  if (allowed.includes('task'))
    for (const r of rows.task) {
      if (!r) {
        skipped = true;
        continue;
      }
      const k = add(
        'task',
        r,
        r.title,
        r.status,
        r.priority,
        [
          ['Priority', r.priority],
          ['Start date', when(r.start_date)],
          ['Due date', when(r.due_date)],
        ],
        r.is_overdue === true ? 'Overdue' : ''
      );
      link(k, 'customer', r.customer_id, 'customer_id');
      link(k, 'project', r.project_id, 'project_id');
    }
  if (allowed.includes('invoice')) {
    for (const r of rows.invoice) {
      if (!r || ![r.total_amount, r.paid_amount, r.balance_due].every(Number.isFinite)) {
        skipped = true;
        continue;
      }
      const k = add(
        'invoice',
        r,
        r.invoice_number,
        r.status,
        amount(r.balance_due),
        [
          ['Status', r.status],
          ['Issued', when(r.issue_date)],
          ['Due date', when(r.due_date)],
        ],
        r.is_overdue === true || r.status === 'Overdue' ? 'Overdue' : '',
        r
      );
      link(k, 'customer', r.customer_id, 'customer_id');
      link(k, 'deal', r.opportunity_id, 'opportunity_id');
      link(k, 'project', r.project_id, 'project_id');
    }
    for (const r of payments) {
      if (
        !r ||
        !uuid(r.invoice_id) ||
        !nodes.has(`invoice:${r.invoice_id}`) ||
        !Number.isFinite(r.amount)
      ) {
        skipped = true;
        continue;
      }
      const k = add(
        'payment',
        r,
        amount(r.amount),
        r.payment_method,
        '',
        [
          ['Payment date', when(r.payment_date)],
          ['Reference', r.reference],
        ],
        '',
        undefined,
        r.invoice_id
      );
      link(k, 'invoice', r.invoice_id, 'invoice_id');
    }
  }
  for (const edge of pending) {
    const a = nodes.get(edge.from),
      b = nodes.get(edge.to);
    if (!a || !b) continue;
    edges.push(edge);
    adjacent.get(a.key)!.push(b);
    adjacent.get(b.key)!.push(a);
  }
  return { nodes, edges, adjacent, skipped };
}

export function matches(node: Entity, query: string) {
  return [
    node.title,
    node.kind,
    node.id,
    node.risk,
    node.status,
    node.invoice?.title,
    ...node.facts.map((f) => f[1]),
  ]
    .join(' ')
    .toLowerCase()
    .includes(query.trim().toLowerCase());
}
export function promptFor(n: Entity) {
  const name = n.title.replace(/[\r\n]/g, ' ').slice(0, 120);
  if (n.invoice) {
    const r = n.invoice;
    return (
      'Invoice ' +
      name +
      ' shows ' +
      amount(r.paid_amount) +
      ' paid and ' +
      amount(r.balance_due) +
      ' outstanding' +
      (r.due_date ? ' (due ' + when(r.due_date) + ')' : '') +
      '. What should I verify before following up?'
    );
  }
  return (
    'What should I check next for the ' +
    n.kind +
    ' “' +
    name +
    '”' +
    (n.status ? ' (' + n.status + ')' : '') +
    '? Use available workspace evidence and flag missing details.'
  );
}
export function neighbors(graph: Graph, root: Key, hidden: Kind[]) {
  return (graph.adjacent.get(root) ?? [])
    .filter((n) => !hidden.includes(n.kind))
    .sort(
      (a, b) =>
        Number(!!b.risk) - Number(!!a.risk) ||
        kinds.indexOf(a.kind) - kinds.indexOf(b.kind) ||
        a.title.localeCompare(b.title)
    );
}
export function defaultFocus(graph: Graph, hidden: Kind[]) {
  const visible = [...graph.nodes.values()].filter((n) => !hidden.includes(n.kind));
  const customers = visible.filter((n) => n.kind === 'customer');
  const degree = new Map(
    visible.map((n) => [
      n.key,
      graph.adjacent.get(n.key)!.filter((a) => !hidden.includes(a.kind)).length,
    ])
  );
  const size = (n: Entity) => degree.get(n.key)!;
  const connectedCustomers = customers.filter((n) => size(n));
  return (connectedCustomers.length ? connectedCustomers : visible).reduce<Entity | undefined>(
    (best, n) => (!best || size(n) > size(best) ? n : best),
    undefined
  );
}
