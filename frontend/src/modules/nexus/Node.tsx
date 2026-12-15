import {
  Building2,
  Handshake,
  Layers,
  SquareCheckBig,
  ReceiptText,
  CreditCard,
  TriangleAlert,
} from 'lucide-react';
import { labels, type Entity, type Kind } from './graph';
const icons = {
  customer: Building2,
  deal: Handshake,
  project: Layers,
  task: SquareCheckBig,
  invoice: ReceiptText,
  payment: CreditCard,
};
export function KindIcon({ kind }: { kind: Kind }) {
  const Icon = icons[kind];
  return (
    <span className="nx-icon" data-kind={kind}>
      <Icon aria-hidden="true" />
    </span>
  );
}
export function TypeLabel({ node: n }: { node: Entity }) {
  return (
    <span className="nx-type" data-kind={n.kind}>
      <KindIcon kind={n.kind} />
      {labels[n.kind]}
    </span>
  );
}
export function Node({
  node: n,
  root,
  selected,
  related,
  onSelect,
}: {
  node: Entity;
  root: boolean;
  selected: boolean;
  related: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      data-root={root}
      data-related={related}
      data-risk={!!n.risk}
      className="nx-node"
      aria-pressed={selected}
      aria-label={`Inspect ${n.kind} ${n.title}${n.risk ? ', ' + n.risk : ''}`}
      onClick={onSelect}
      title={[n.title, n.status, n.subtitle].filter(Boolean).join(' · ')}
    >
      <TypeLabel node={n} />
      <strong>{n.title}</strong>
      <span className="nx-meta">
        {n.risk ? (
          <b>
            <TriangleAlert />
            {n.risk}
          </b>
        ) : (
          n.status
        )}
        {n.subtitle && <span>{n.subtitle}</span>}
      </span>
    </button>
  );
}
