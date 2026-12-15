import {
  ArrowUpRight,
  ChevronRight,
  Scan,
  MessageSquareText,
  TriangleAlert,
  X,
  Activity,
  Loader2,
} from 'lucide-react';
import { labels, type Entity } from './graph';
import { KindIcon, TypeLabel } from './Node';
import { formatCurrency as money } from '../dashboard/formatters';

export function RecordFacts({ node: n }: { node: Entity }) {
  const invoice = n.invoice;
  return (
    <>
      {invoice && (
        <div className="nx-balance">
          <div>Outstanding balance</div>
          <strong>{money(invoice.balance_due)}</strong>
          <div className="nx-progress" aria-hidden="true">
            <i
              style={{
                width:
                  (invoice.total_amount > 0
                    ? Math.min(100, Math.max(0, (invoice.paid_amount / invoice.total_amount) * 100))
                    : 0) + '%',
              }}
            />
          </div>
          <div className="nx-between">
            <span>{money(invoice.paid_amount)} paid</span>
            <span>{money(invoice.total_amount)} total</span>
          </div>
        </div>
      )}
      <dl className="nx-facts">
        {n.facts.map(([field, value]) => (
          <div key={field}>
            <dt>{field}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
export function RecordRow({ node: n, choose }: { node: Entity; choose: () => void }) {
  return (
    <button className="nx-row" onClick={choose}>
      <KindIcon kind={n.kind} />
      <span>
        <strong>{n.title}</strong>
        <small>
          {labels[n.kind]}
          {n.status ? ' · ' + n.status : ''}
        </small>
      </span>
      {n.risk && <span className="nx-danger">{n.risk}</span>}
      <ChevronRight />
    </button>
  );
}
interface Props {
  node: Entity;
  root: boolean;
  links: Entity[];
  select: (n: Entity) => void;
  close: () => void;
  expand: () => void;
  ask?: (n: Entity) => void;
  open: (n: Entity) => void;
  pulse: boolean;
  busy: boolean;
  paymentsLoaded: boolean;
  error: string;
}
const destinations = {
  customer: 'Customers',
  deal: 'Sales',
  project: 'Projects',
  task: 'Tasks',
  invoice: 'Finance',
  payment: 'Finance',
};
export function Inspector({
  node: n,
  root,
  links,
  select,
  close,
  expand,
  ask,
  open,
  pulse,
  busy,
  paymentsLoaded,
  error,
}: Props) {
  const invoice = n.invoice;
  const flagged = links.filter((l) => l.risk);
  const canExpand = !!(invoice && !paymentsLoaded) || (!root && links.length > 0);
  return (
    <aside className="nx-inspector" tabIndex={-1} aria-label="Record inspector">
      <div className="nx-between nx-inspector-title">
        <h2>Record inspector</h2>
        <button className="nf-icon" aria-label="Close inspector" onClick={close}>
          <X />
        </button>
      </div>
      <div className="nx-details" key={n.key}>
        <div className="nx-between">
          <TypeLabel node={n} />
          {(n.risk || n.status) && (
            <span className={n.risk ? 'nx-danger' : 'nx-state'}>{n.risk || n.status}</span>
          )}
        </div>
        <h3 aria-live="polite">{n.title}</h3>
        {typeof invoice?.title === 'string' && <p>{invoice.title}</p>}
        <RecordFacts node={n} />
        {n.risk && (
          <div className="nx-attention">
            <TriangleAlert />
            <div>
              <strong>
                {invoice
                  ? 'Payment overdue'
                  : n.kind === 'project'
                    ? 'Project delayed'
                    : 'Task overdue'}
              </strong>
              <p>
                {invoice
                  ? 'Verify payments before follow-up.'
                  : 'Review the deadline and next steps with your team.'}
              </p>
              {pulse && invoice && (
                <button
                  onClick={() => {
                    location.hash = '#pulse?invoice=' + n.id;
                  }}
                >
                  <Activity /> Review in Pulse <ArrowUpRight />
                </button>
              )}
            </div>
          </div>
        )}
        {!n.risk && flagged.length > 0 && (
          <button className="nx-attention" onClick={() => select(flagged[0])}>
            <TriangleAlert />
            <span>
              <strong>
                {flagged.length} linked {flagged.length === 1 ? 'issue' : 'issues'}
              </strong>
              <span>
                {flagged[0].title} · {flagged[0].risk}
              </span>
            </span>
            <ChevronRight />
          </button>
        )}
        <div className="nx-between nx-connections">
          <h4>
            Connections <span>{links.length}</span>
          </h4>
          {canExpand && (
            <button
              onClick={expand}
              disabled={busy}
              title={
                invoice
                  ? 'Show payments and linked records'
                  : 'Center this record and reveal its connections'
              }
            >
              {busy ? <Loader2 className="animate-spin" /> : <Scan />}
              {busy ? 'Loading…' : invoice && !paymentsLoaded ? 'Show payments' : 'Expand'}
            </button>
          )}
        </div>
        {invoice && paymentsLoaded && !links.some((l) => l.kind === 'payment') && (
          <p className="nx-hint">No payments visible for this invoice.</p>
        )}
        {error && (
          <p className="nx-error" role="alert">
            {error} <button onClick={expand}>Retry</button>
          </p>
        )}
        {!links.length && !invoice && (
          <p className="nx-hint">No matching connections in this view.</p>
        )}
        {links.map((l) => (
          <RecordRow key={l.key} node={l} choose={() => select(l)} />
        ))}
      </div>
      <div className="nx-actions">
        <button className="nf-button primary" onClick={() => open(n)}>
          {n.kind === 'payment' ? 'Open parent invoice' : 'Open in ' + destinations[n.kind]}{' '}
          <ArrowUpRight />
        </button>
        {ask && (
          <button className="nf-button" onClick={() => ask(n)}>
            <MessageSquareText /> Ask Copilot
          </button>
        )}
      </div>
    </aside>
  );
}
