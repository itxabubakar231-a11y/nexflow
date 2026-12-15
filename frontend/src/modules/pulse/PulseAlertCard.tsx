import { useState } from 'react';
import { ChevronDown, MessageSquareText, X } from 'lucide-react';
import type { Account } from '../../layouts/workspace';
import type { PulseAlertStatus } from '../../types/api';
import { Dialog } from '../../components/Dialog';
import { formatShortDate } from '../dashboard/formatters';
import { sourceFor, uuidPattern, type Insight, type ReviewData } from '../intelligence/links';
import { OpenSource, InvoiceDisclosure } from '../intelligence/SourceRecord';

function detectedAt(time: string) {
  const date = new Date(time);
  return Number.isNaN(date.getTime())
    ? time
    : date.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

interface Props {
  insight: Insight;
  account: Account;
  review?: ReviewData;
  ask: () => void;
  close?: () => void;
  update?: (status: PulseAlertStatus) => Promise<void>;
  busy: boolean;
}
export function PulseAlertCard({ insight, account, review, ask, close, update, busy }: Props) {
  const [confirm, setConfirm] = useState<PulseAlertStatus>();
  const { alert: a } = insight;
  const notification =
    a.rule_code === 'AUTOMATION_NOTIFICATION' &&
    a.record_type === 'workflow' &&
    a.module_section === 'pulse';
  const workflowId =
    notification &&
    !review &&
    account.auth?.workspaceSyncStatus === 'synced' &&
    a.workspace_id === account.auth.activeWorkspaceId &&
    a.workspace_id === account.auth.authMe?.workspace_id &&
    account.auth.authMe?.permissions.automation?.can_view === true &&
    account.canView('automation') &&
    a.record_id &&
    uuidPattern.test(a.record_id)
      ? a.record_id
      : null;
  const history = a.status === 'Resolved' || a.status === 'Dismissed';
  const options: [PulseAlertStatus, string][] = history
    ? [['Active', 'Reopen']]
    : [
        a.status === 'Active' ? ['Acknowledged', 'Acknowledge'] : ['Active', 'Return to active'],
        ['Resolved', 'Resolve'],
        ['Dismissed', 'Dismiss'],
      ];
  return (
    <article className="ix-detail" aria-label="Alert details">
      <div className="ix-split">
        <div className="ix-level" data-level={a.severity}>
          <i />
          {a.severity}
          <span>{a.status}</span>
        </div>
        {close && (
          <button aria-label="Close alert" className="ix-icon" onClick={close}>
            <X />
          </button>
        )}
      </div>
      <h2>{a.title}</h2>
      <p>{a.description}</p>
      <InvoiceDisclosure {...{ insight, account, review }} />
      <details className="ix-why">
        <summary>
          Why it matters <ChevronDown />
        </summary>
        <p>{a.why_it_matters}</p>
        <dl>
          <div>
            <dt>Record</dt>
            <dd>{a.record_label || a.module}</dd>
          </div>
          {a.metric_value && (
            <div>
              <dt>Metric</dt>
              <dd>{a.metric_value}</dd>
            </div>
          )}
          {a.due_date && (
            <div>
              <dt>Due</dt>
              <dd>{formatShortDate(a.due_date)}</dd>
            </div>
          )}
          <div>
            <dt>First detected</dt>
            <dd>{detectedAt(a.first_detected_at)}</dd>
          </div>
          <div>
            <dt>Last detected</dt>
            <dd>{detectedAt(a.last_detected_at)}</dd>
          </div>
          {a.acknowledged_at && (
            <div>
              <dt>Acknowledged</dt>
              <dd>{detectedAt(a.acknowledged_at)}</dd>
            </div>
          )}
          {a.resolved_at && (
            <div>
              <dt>Resolved</dt>
              <dd>{detectedAt(a.resolved_at)}</dd>
            </div>
          )}
          {a.resolved_by && (
            <div>
              <dt>Resolved by</dt>
              <dd>{a.resolved_by}</dd>
            </div>
          )}
        </dl>
      </details>
      <div className="ix-recommend">
        <h3>Recommended action</h3>
        <p>{a.recommended_action}</p>
      </div>
      <div className="ix-actions">
        {sourceFor(a, account) && account.canView('copilot') && (
          <button className="ix-btn solid" onClick={ask}>
            <MessageSquareText />
            Ask Copilot
          </button>
        )}
        {notification ? (
          workflowId ? (
            <button
              className="ix-btn"
              onClick={() => {
                location.hash = '#automation?workflow=' + workflowId;
              }}
            >
              Open workflow
            </button>
          ) : (
            <p className="ix-note">Workflow access unavailable.</p>
          )
        ) : (
          <OpenSource {...{ insight, account, review }} />
        )}
        {a.record_type === 'invoice' &&
          account.canView('nexus') &&
          (account.preview || account.auth?.authMe?.permissions.finance?.can_view) &&
          sourceFor(a, account)?.recordId && (
            <button
              className="ix-btn"
              onClick={() => {
                location.hash = '#nexus?invoice=' + a.record_id;
              }}
            >
              View in Nexus
            </button>
          )}
      </div>
      {update && (
        <div className="ix-status-actions">
          {options.map(([status, label]) => (
            <button key={status} disabled={busy} onClick={() => setConfirm(status)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {confirm && update && (
        <Dialog title={'Change status to ' + confirm + '?'} onClose={() => setConfirm(undefined)}>
          <p>{a.title}</p>
          <p className="nf-note">
            This updates the Pulse alert only. The source record stays unchanged.
          </p>
          <div className="ix-actions">
            <button className="nf-button" data-initial onClick={() => setConfirm(undefined)}>
              Cancel
            </button>
            <button
              className="nf-button primary"
              onClick={() => {
                setConfirm(undefined);
                void update(confirm);
              }}
            >
              Confirm status
            </button>
          </div>
        </Dialog>
      )}
    </article>
  );
}
