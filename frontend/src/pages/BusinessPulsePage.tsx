import { useEffect, useState } from 'react';
import { Activity, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { WorkspaceShell } from '../layouts/DashboardLayout';
import { useAccount, destinations, type Account, type Navigate } from '../layouts/workspace';
import { Dialog } from '../components/Dialog';
import { HealthScoreCard } from '../modules/pulse/HealthScoreCard';
import { PulseAlertCard } from '../modules/pulse/PulseAlertCard';
import {
  severityOrder,
  type Insight,
  type ReviewData,
  uuidPattern,
} from '../modules/intelligence/links';
import { fetchPulseOverview, triggerPulseScan, updatePulseAlertStatus } from '../services/api';
import type { PulseAlertStatus, PulseOverviewResponse } from '../types/api';
import { formatActivityTimestamp } from '../modules/dashboard/formatters';
import '../styles/intelligence.css';

interface Props {
  onNavigate: Navigate;
  onInspect: (ref: Insight) => void;
  initialAlert?: string;
}
const groups = {
  financial: 'Finance',
  projects: 'Projects',
  tasks: 'Tasks',
  sales: 'Sales Pipeline',
  crm: 'Customers & CRM',
};
export function BusinessPulsePage(props: Props) {
  const account = useAccount();
  return <PulseWorkspace {...props} account={account} />;
}
export function PulseWorkspace({
  account,
  onNavigate,
  onInspect,
  review,
  initialAlert,
}: Props & { account: Account; review?: ReviewData }) {
  const [data, setData] = useState<PulseOverviewResponse | undefined>(review?.pulse);
  const [busy, setBusy] = useState(review ? '' : 'Loading Business Pulse…');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [history, setHistory] = useState(false);
  const [severity, setSeverity] = useState('All');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  // A Nexus link carries an invoice UUID, never a Pulse alert UUID.
  const [invoiceTarget, setInvoiceTarget] = useState(() => {
    const id = new URLSearchParams(location.hash.split('?')[1]).get('invoice');
    return id && uuidPattern.test(id) && account.canView('nexus') && account.canView('finance')
      ? id
      : null;
  });
  const [chosen, chooseAlert] = useState(initialAlert);
  function select(id?: string) {
    if (invoiceTarget) {
      setInvoiceTarget(null);
      window.history.replaceState(null, '', '#pulse');
    }
    chooseAlert(id);
  }
  const [small, setSmall] = useState(() => matchMedia('(max-width: 940px)').matches);
  const [expanded, expand] = useState(!!invoiceTarget);
  useEffect(() => {
    const media = matchMedia('(max-width: 940px)');
    function update() {
      setSmall(media.matches);
      expand(false);
    }
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (review) return;
    const controller = new AbortController();
    setBusy('Loading Business Pulse…');
    setError('');
    fetchPulseOverview(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setData(res);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message || 'Pulse unavailable.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy('');
      });
    return () => controller.abort();
  }, [review, reload]);
  const permissions = account.auth?.authMe?.permissions.pulse;
  const edit =
    !review &&
    (!permissions || permissions.can_edit || permissions.can_manage || permissions.can_create);
  const list = (history ? data?.history : data?.alerts) ?? [];
  const results = list.filter(
    (a) =>
      (severity === 'All' || severity === a.severity) &&
      (category === 'All' || category === a.category) &&
      [
        a.title,
        a.description,
        a.why_it_matters,
        a.recommended_action,
        a.module,
        a.record_label,
        a.metric_value,
        a.status,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  );
  const current = invoiceTarget
    ? results.find(
        (a) =>
          a.record_type === 'invoice' &&
          a.module_section === 'finance' &&
          a.record_id === invoiceTarget &&
          a.workspace_id === (review?.invoice.workspace_id ?? account.auth?.activeWorkspaceId)
      )
    : (results.find((a) => a.id === chosen) ?? results[0]);
  const selected =
    data && current
      ? { alert: current, currency: data.currency, scanned: data.last_scanned_at }
      : null;
  async function action(status?: PulseAlertStatus) {
    if (busy || !edit) return;
    setBusy(status ? 'Updating alert…' : 'Scanning workspace…');
    setError('');
    let saved = false;
    try {
      if (status && current) {
        await updatePulseAlertStatus(current.id, status);
        saved = true;
        expand(false);
        setData(await fetchPulseOverview());
      } else if (!status) setData(await triggerPulseScan());
    } catch (e) {
      expand(false);
      setError(
        (saved ? 'Alert updated. Refresh failed. ' : '') +
          (e instanceof Error ? e.message : 'Pulse request failed.')
      );
    } finally {
      setBusy('');
    }
  }
  const detail = selected && (
    <PulseAlertCard
      key={selected.alert.id}
      {...{ account, review }}
      insight={selected}
      close={small ? undefined : () => select('closed')}
      busy={!!busy}
      ask={() => {
        onInspect(selected);
        onNavigate('copilot');
      }}
      update={
        edit && data?.alerts_persistence_ready && uuidPattern.test(selected.alert.id)
          ? action
          : undefined
      }
    />
  );
  return (
    <WorkspaceShell {...{ account, onNavigate }} activeNav="pulse" health={data?.health}>
      <div className="ix-page">
        <header className="ix-head">
          <div>
            <h1 className="nf-module-title">Business Pulse</h1>
            <p>
              {review && 'Sample data · Read-only preview · '}
              {data
                ? 'Last scan ' + formatActivityTimestamp(data.last_scanned_at)
                : 'Operational health and risk alerts'}
            </p>
          </div>
          {edit ? (
            <button className="ix-btn solid" disabled={!!busy} onClick={() => void action()}>
              <Activity />
              Run Pulse Scan
            </button>
          ) : (
            <button
              className="ix-btn"
              onClick={() => {
                setHistory(false);
                setSeverity('All');
                setCategory('All');
                setQuery('');
                select(undefined);
                expand(false);
                if (!review) setReload((v) => v + 1);
              }}
            >
              <RefreshCw />
              {review ? 'Reset view' : 'Refresh'}
            </button>
          )}
        </header>
        {error && (
          <div className="ix-error" role="alert">
            {error}{' '}
            <button disabled={!!busy} onClick={() => setReload((v) => v + 1)}>
              Retry
            </button>
            {data && <button onClick={() => setError('')}>Dismiss error</button>}
          </div>
        )}
        {busy && (
          <div className="ix-wait" role="status">
            <RefreshCw />
            {busy}
          </div>
        )}
        {data && (
          <>
            {invoiceTarget && (
              <div className="ix-actions">
                <button
                  className="ix-btn"
                  onClick={() => {
                    location.hash = '#nexus?invoice=' + invoiceTarget;
                  }}
                >
                  Back to Nexus
                </button>
                <span role="status">
                  {current
                    ? 'Linked invoice alert · ' + current.record_label
                    : 'No matching open invoice alert in this view.'}
                </span>
              </div>
            )}
            {!data.alerts_persistence_ready && (
              <p className="ix-error" role="status">
                Alert history and status changes require the Pulse database migration (0006).
                Current alerts are read-only.
              </p>
            )}
            <HealthScoreCard
              data={data}
              severity={history ? '' : severity}
              onSeverity={(s) => {
                setHistory(false);
                setSeverity(s);
                select(undefined);
              }}
            />
            <div className={'ix-inbox' + (!detail || chosen === 'closed' ? ' ix-wide' : '')}>
              <section className="ix-card ix-queue" aria-label="Alert queue">
                <div className="ix-tabs">
                  <button
                    aria-pressed={!history}
                    onClick={() => {
                      setHistory(false);
                      select(undefined);
                    }}
                  >
                    Open alerts <span>{data.alerts.length}</span>
                  </button>
                  <button
                    aria-pressed={history}
                    onClick={() => {
                      setHistory(true);
                      select(undefined);
                    }}
                  >
                    History <span>{data.history.length}</span>
                  </button>
                </div>
                <div className="ix-filters">
                  <label>
                    <Search />
                    <input
                      type="search"
                      placeholder="Search alerts"
                      aria-label="Search alerts"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="Filter by severity"
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value)}
                  >
                    <option value="All">All severities</option>
                    {severityOrder.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter by module"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="All">All modules</option>
                    {Object.entries(groups).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ix-list">
                  {results.map((a) => (
                    <button
                      key={a.id}
                      aria-pressed={
                        current?.id === a.id && chosen !== 'closed' && (!small || expanded)
                      }
                      onClick={() => {
                        select(a.id);
                        expand(true);
                      }}
                    >
                      <span className="ix-level" data-level={a.severity}>
                        <i />
                        {a.severity}
                      </span>
                      <span className="ix-rowtext">
                        <strong>{a.title}</strong>
                        <small>
                          {destinations[a.module_section]?.[0] ?? a.module}
                          {a.status !== 'Active' ? ' · ' + a.status : ''}
                          {a.due_date
                            ? ' · Due ' +
                              new Date(a.due_date + 'T00:00:00').toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                              })
                            : ''}
                        </small>
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
                </div>
                {!results.length && (
                  <div className="ix-empty">
                    <p>
                      {list.length
                        ? 'No alerts match these filters.'
                        : history
                          ? 'No resolved or dismissed alerts.'
                          : 'No open alerts.'}
                    </p>
                    {!!list.length && (
                      <button
                        className="ix-btn"
                        onClick={() => {
                          setQuery('');
                          setCategory('All');
                          setSeverity('All');
                        }}
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                )}
              </section>
              {!small && detail && chosen !== 'closed' && (
                <div className="ix-card ix-inspector">{detail}</div>
              )}
              {small && expanded && detail && (
                <Dialog title="Alert details" variant="ix-sheet" onClose={() => expand(false)}>
                  {detail}
                </Dialog>
              )}
            </div>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
