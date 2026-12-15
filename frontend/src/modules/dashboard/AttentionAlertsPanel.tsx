import { useState } from 'react';
import { ArrowUpRight, CircleCheck, CircleDot } from 'lucide-react';
import type { AttentionAlertItem } from '../../types/api';
import { Dialog } from '../../components/Dialog';
import { sourceSection, type Account, type Navigate } from '../../layouts/workspace';
import { formatShortDate } from './formatters';

export interface FeedProps {
  loading: boolean;
  unavailable: boolean;
  account: Account;
  navigate: Navigate;
}
export function AttentionAlertsPanel({
  alerts,
  loading,
  unavailable,
  account,
  navigate,
}: FeedProps & { alerts: AttentionAlertItem[] }) {
  const [selected, setSelected] = useState<AttentionAlertItem | 'all' | null>(null);
  const list = selected === 'all' ? alerts : selected ? [selected] : [];
  return (
    <section className="nf-card nf-focus" aria-busy={loading}>
      <div className="nf-between">
        <h2>Today’s Focus</h2>
        {alerts.length > 4 && (
          <button className="nf-link" onClick={() => setSelected('all')}>
            View all ({alerts.length})
          </button>
        )}
      </div>
      {loading ? (
        <div className="nf-skeleton" />
      ) : !alerts.length ? (
        <div className="nf-blank">
          {!unavailable && <CircleCheck />}
          {unavailable ? 'Priority alerts unavailable.' : 'No priority alerts right now.'}
        </div>
      ) : (
        <div className="nf-focus-list">
          {alerts.slice(0, 4).map((a) => (
            <button key={a.id} onClick={() => setSelected(a)}>
              <CircleDot />
              <span>{a.title}</span>
              <small className={a.severity}>{a.severity}</small>
            </button>
          ))}
        </div>
      )}
      {selected && (
        <Dialog title="Today’s Focus" onClose={() => setSelected(null)}>
          {list.map((a) => {
            const id = sourceSection(a.module) ?? 'pulse';
            return (
              <article key={a.id} className="nf-alert-row">
                <b>{a.title}</b>
                <p>{a.description}</p>
                {a.due_date && <p>Due {formatShortDate(a.due_date)}</p>}
                {account.canView(id) && (
                  <button
                    className="nf-link"
                    onClick={() => {
                      setSelected(null);
                      navigate(id);
                    }}
                  >
                    Open {a.module}
                    <ArrowUpRight />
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
