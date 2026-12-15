import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  Clock3,
  MessageSquareText,
  CheckCircle2,
  AlertCircle,
  History as HistoryIcon,
  MinusCircle,
} from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import type { Account } from '../../layouts/workspace';
import { ApiHttpError, fetchAutomationExecutions } from '../../services/api';
import {
  when,
  validRun,
  requireScope,
  statuses,
  titleFor,
  nameFor,
  sourceLinks,
  resultLink,
  object,
  canSee,
  sourceModule,
  type Workflow,
  type Run,
  type Catalog,
  type Link,
} from './studio';
import type { WorkflowTriggerEvent, WorkflowActionType } from '../../types/api';

export function Status({ e }: { e: Run }) {
  const Icon =
    e.status === 'Success'
      ? CheckCircle2
      : e.status === 'Failed'
        ? AlertCircle
        : e.status === 'Skipped'
          ? MinusCircle
          : Clock3;
  return (
    <span className="ws-status" data-state={e.status}>
      <Icon />
      {e.status}
    </span>
  );
}
function reference(e: Run, a: Account) {
  if (e.is_manual) return e.retry_count ? 'Manual retry' : 'Manual run';
  const data = e.trigger_payload.invoice;
  if (
    e.trigger_event.startsWith('invoice.') &&
    object(data) &&
    typeof data.invoice_number === 'string' &&
    sourceLinks(e, a).length
  )
    return data.invoice_number;
  return titleFor[e.trigger_event as WorkflowTriggerEvent];
}
export function History({
  ws,
  meta,
  sample,
  w,
  account,
  inspect,
  deny,
}: {
  ws: string;
  meta: Catalog;
  sample?: Run[];
  w?: Workflow;
  account: Account;
  inspect: (r: Run) => void;
  deny: () => void;
}) {
  const [all, scope] = useState(!w),
    [state, filter] = useState(''),
    [trigger, event] = useState(''),
    [page, go] = useState(1),
    [retry, refresh] = useState(0);
  const wid = all ? '' : w?.id;
  const [result, set] = useState<{ rows: Run[]; total: number }>(),
    [error, fail] = useState('');
  const size = 8;
  useEffect(() => {
    const abort = new AbortController();
    fail('');
    set(undefined);
    async function read() {
      if (sample) {
        const list = sample.filter(
          (e) =>
            (!wid || e.workflow_id === wid) &&
            (!trigger || e.trigger_event === trigger) &&
            (!state || e.status === state)
        );
        return {
          data: list.slice((page - 1) * size, page * size),
          meta: { total: list.length, page, persistence_ready: true },
        };
      }
      return fetchAutomationExecutions(
        { workflow_id: wid, status: state, trigger_event: trigger, page, per_page: size },
        abort.signal
      );
    }
    void read()
      .then(({ data, meta }) => {
        if (abort.signal.aborted) return;
        requireScope(
          meta.persistence_ready &&
            meta.page === page &&
            Number.isInteger(meta.total) &&
            data.every(
              (e) =>
                validRun(e, ws, wid) &&
                (!state || e.status === state) &&
                (!trigger || e.trigger_event === trigger)
            )
        );
        set({ rows: data, total: meta.total });
      })
      .catch((e) => {
        if (abort.signal.aborted) return;
        if (e instanceof ApiHttpError && [401, 403].includes(e.status)) deny();
        else fail('Could not load verified history for this view.');
      });
    return () => abort.abort();
  }, [ws, wid, state, trigger, page, retry, sample, deny]);
  return (
    <section className="ws-history" aria-label="Execution history">
      <div className="ws-between ws-hhead">
        <h2>
          <HistoryIcon />
          Execution history
        </h2>
        <div className="ws-row">
          {w && (
            <select
              aria-label="History scope"
              value={all ? 'all' : 'one'}
              onChange={(e) => {
                go(1);
                scope(e.target.value === 'all');
              }}
            >
              <option value="one">This workflow</option>
              <option value="all">All workflows</option>
            </select>
          )}
          <select
            aria-label="History event"
            value={trigger}
            onChange={(e) => {
              go(1);
              event(e.target.value);
            }}
          >
            <option value="">All events</option>
            {meta.triggers.map((t) => (
              <option value={t.id} key={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <select
            aria-label="History status"
            value={state}
            onChange={(e) => {
              go(1);
              filter(e.target.value);
            }}
          >
            <option value="">All statuses</option>
            {statuses.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
      </div>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button className="ws-link" onClick={() => refresh(retry + 1)}>
            Retry
          </button>
        </p>
      ) : !result ? (
        <p role="status">Reading history…</p>
      ) : (
        <>
          <div className="ws-run ws-headings">
            <span>{all ? 'Workflow' : 'Event'}</span>
            <span>Started</span>
            <span>Branch</span>
            <span>Completed steps</span>
            <span>Outcome</span>
            <span />
          </div>
          {result.rows.map((e) => (
            <button key={e.id} className="ws-run" onClick={() => inspect(e)}>
              <strong>{all ? e.workflow_name : reference(e, account)}</strong>
              <time>{when(e.started_at)}</time>
              <span className="ws-branch">
                {e.branch_taken === 'NONE' ? 'None' : e.branch_taken}
              </span>
              <span>
                {e.status === 'Failed'
                  ? 'Unknown'
                  : e.action_results.filter((x) => x.status === 'completed').length}
              </span>
              <Status e={e} />
              <ChevronRight />
            </button>
          ))}
          {!result.rows.length && (
            <p className="ws-empty">
              {state || trigger
                ? 'No executions match these filters.'
                : 'No executions recorded for this view.'}
            </p>
          )}
          {(page > 1 || result.total > size) && (
            <div className="ws-row ws-pagination">
              <button
                className="nf-icon"
                disabled={page === 1}
                aria-label="Previous page"
                onClick={() => go(page - 1)}
              >
                <ChevronLeft />
              </button>
              Page {page} of {Math.max(1, Math.ceil(result.total / size))}
              <button
                className="nf-icon"
                disabled={page * size >= result.total}
                aria-label="Next page"
                onClick={() => go(page + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
export function RunReport({
  e,
  account,
  close,
  operate,
  ask,
  open,
}: {
  e: Run;
  account: Account;
  close: () => void;
  operate?: (kind: 'approve' | 'retry') => void;
  ask?: () => void;
  open: (l: Link) => void;
}) {
  const links = sourceLinks(e, account);
  const sensitive = !canSee(account, sourceModule(e.trigger_event));
  const failure = e.error_message || '';
  const safeError =
    !sensitive &&
    typeof failure === 'string' &&
    failure.length <= 350 &&
    !/bearer|token|secret|password|api.key|https?:|traceback/i.test(failure);
  const link = (l: Link) => (
    <button key={l.hash} className="ws-link" onClick={() => open(l)}>
      {l.label}
      <ArrowUpRight />
    </button>
  );
  return (
    <Dialog title="Execution details" variant="ws-dialog ws-report" onClose={close}>
      <div className="ws-between">
        <h3>{e.workflow_name}</h3>
        <Status e={e} />
      </div>
      <p>
        {titleFor[e.trigger_event as WorkflowTriggerEvent]} · {e.is_manual ? 'Manual' : 'Event'}
        {e.retry_count ? ' · Retry ' + e.retry_count : ''}
      </p>
      <dl className="ws-stats">
        <div>
          <dt>Conditions</dt>
          <dd>{e.condition_matched ? 'Matched' : 'Did not match'}</dd>
        </div>
        <div>
          <dt>Branch</dt>
          <dd>{e.branch_taken}</dd>
        </div>
        <div>
          <dt>Started</dt>
          <dd>{when(e.started_at)}</dd>
        </div>
        <div>
          <dt>Finished</dt>
          <dd>{when(e.completed_at)}</dd>
        </div>
      </dl>
      {e.status === 'Failed' && (
        <p className="ws-warning">
          {safeError && failure
            ? failure
            : 'The engine reported a failure. Review the rule and its required fields.'}{' '}
          Check for partial changes before retrying.
        </p>
      )}
      {e.status === 'Pending Confirmation' && (
        <p className="ws-warning">Waiting for approval. The listed actions have not run yet.</p>
      )}
      {e.status === 'Skipped' && <p>No action was selected for this event.</p>}
      {links.length > 0 && (
        <section>
          <h4>Source · {reference(e, account)}</h4>
          <div className="ws-row">{links.map(link)}</div>
        </section>
      )}
      {e.action_results.length > 0 && (
        <section>
          <h4>Action results</h4>
          {e.action_results.map((r, i) => {
            const dest = resultLink(r, account);
            return (
              <div className="ws-result" key={i}>
                <div>
                  <strong>
                    {i + 1}. {nameFor[r.type as WorkflowActionType] ?? 'Action'}
                  </strong>
                  <small>
                    {r.status === 'awaiting_confirmation'
                      ? 'Awaiting confirmation'
                      : r.type === 'send_notification'
                        ? r.persisted_to_pulse
                          ? 'Saved in Pulse'
                          : 'Pulse storage not confirmed'
                        : r.status === 'completed'
                          ? 'Completed'
                          : r.status}
                  </small>
                </div>
                {dest && link(dest)}
              </div>
            );
          })}
        </section>
      )}
      <details>
        <summary>Execution identifiers</summary>
        <p>{e.id}</p>
        {e.parent_execution_id && <p>Parent run · {e.parent_execution_id}</p>}
      </details>
      {account.preview && <small>Recorded sample · Actions and approvals are disabled.</small>}
      <footer>
        {ask && (
          <button className="ws-link" onClick={ask}>
            <MessageSquareText />
            Ask Copilot
          </button>
        )}
        {operate && e.status === 'Pending Confirmation' && (
          <button className="nf-button primary" onClick={() => operate('approve')}>
            Review approval
          </button>
        )}
        {operate && e.status === 'Failed' && (
          <button className="nf-button primary" onClick={() => operate('retry')}>
            Review retry
          </button>
        )}
        <button className="nf-button" onClick={close}>
          Close
        </button>
      </footer>
    </Dialog>
  );
}
