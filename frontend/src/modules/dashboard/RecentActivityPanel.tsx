import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  CreditCard,
  FileText,
  Layers,
  SquareCheck,
  Users,
} from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import type { RecentActivityItem } from '../../types/api';
import { sourceSection } from '../../layouts/workspace';
import { formatActivityTimestamp } from './formatters';
import type { FeedProps } from './AttentionAlertsPanel';

function relative(time: string) {
  const minutes = Math.floor((Date.now() - Date.parse(time)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 0 || minutes >= 1440)
    return formatActivityTimestamp(time);
  return minutes < 1
    ? 'Just now'
    : minutes < 60
      ? minutes + 'm ago'
      : Math.floor(minutes / 60) + 'h ago';
}

export function RecentActivityPanel({
  activities,
  loading,
  unavailable,
  navigate,
  account,
}: FeedProps & { activities: RecentActivityItem[] }) {
  const [selected, setSelected] = useState<RecentActivityItem | 'all' | null>(null);
  const rows = selected === 'all' ? activities : selected ? [selected] : [];
  return (
    <section className="nf-card nf-activity" aria-busy={loading}>
      <div className="nf-between">
        <h2>Recent Activity</h2>
        {!!activities.length && (
          <button className="nf-link" onClick={() => setSelected('all')}>
            View All
            <ArrowRight />
          </button>
        )}
      </div>
      {loading ? (
        <div className="nf-skeleton" />
      ) : !activities.length ? (
        <div className="nf-blank">
          <Activity />
          {unavailable ? 'Activity unavailable.' : 'No recent workspace activity.'}
        </div>
      ) : (
        <ol>
          {activities.slice(0, 4).map((a) => {
            const Icon = /payment/i.test(a.type)
              ? CreditCard
              : ((
                  {
                    finance: FileText,
                    projects: Layers,
                    customers: Users,
                    sales: Users,
                    tasks: SquareCheck,
                  } as Record<string, typeof Activity>
                )[sourceSection(a.module) ?? ''] ?? Activity);
            return (
              <li key={a.id}>
                <button onClick={() => setSelected(a)}>
                  <i>
                    <Icon />
                  </i>
                  <span>
                    <span>{a.title}</span>
                    <time dateTime={a.timestamp} title={formatActivityTimestamp(a.timestamp)}>
                      {relative(a.timestamp)}
                    </time>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {selected && (
        <Dialog title="Recent activity" onClose={() => setSelected(null)}>
          {rows.map((a) => {
            const id = sourceSection(a.module);
            return (
              <article className="nf-alert-row" key={a.id}>
                <b>{a.title}</b>
                <p>{a.description}</p>
                <time dateTime={a.timestamp}>{formatActivityTimestamp(a.timestamp)}</time>
                {id && account.canView(id) && (
                  <button
                    className="nf-option"
                    onClick={() => {
                      setSelected(null);
                      navigate(id);
                    }}
                  >
                    Open {a.module}
                    <ArrowRight />
                  </button>
                )}
              </article>
            );
          })}
        </Dialog>
      )}
    </section>
  );
}
