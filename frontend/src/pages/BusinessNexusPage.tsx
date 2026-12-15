import { formatCurrency as moneyForPreview } from '../modules/dashboard/formatters';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, Loader2, Network, RefreshCw, RotateCcw } from 'lucide-react';
import { WorkspaceShell } from '../layouts/DashboardLayout';
import { useAccount, type Account, type Navigate } from '../layouts/workspace';
import type { InvoiceDetailData, InvoicePayment } from '../types/api';
import type { ReviewData } from '../modules/intelligence/links';
import { Dialog } from '../components/Dialog';
import { ApiHttpError, fetchInvoiceDetail } from '../services/api';
import { loadNexus } from '../services/nexus';
import { nexusScope } from '../modules/nexus/access';
import {
  defaultFocus,
  graphFor,
  kinds,
  labels,
  neighbors,
  promptFor,
  validDetail,
  uuid,
  type Rows,
  type Entity,
  type Key,
  type Source,
  type Kind,
} from '../modules/nexus/graph';
import { connections } from '../modules/nexus/layout';
import { Controls } from '../modules/nexus/Controls';
import { MapView } from '../modules/nexus/MapView';
import { Inspector, RecordFacts, RecordRow } from '../modules/nexus/Inspector';
import '../styles/nexus.css';

interface Props {
  onNavigate: Navigate;
  onAsk: (prompt: string) => void;
}
export interface NexusReview extends ReviewData {
  workspace: string;
  rows: Rows;
  detail: InvoiceDetailData;
}
interface WorkspaceProps extends Props {
  account: Account;
  review?: NexusReview;
}
export function BusinessNexusPage(props: Props) {
  const account = useAccount();
  return <NexusWorkspace {...props} account={account} />;
}
function State({
  title,
  children,
  retry,
}: {
  title: string;
  children: ReactNode;
  retry?: () => void;
}) {
  return (
    <div className="nx-empty" role="status">
      <Network />
      <strong>{title}</strong>
      <p>{children}</p>
      {retry && (
        <button className="nf-button" onClick={retry}>
          <RefreshCw /> Retry
        </button>
      )}
    </div>
  );
}
export function NexusWorkspace(props: WorkspaceProps) {
  const { account, onNavigate, review } = props;
  const scope = useMemo(
    () =>
      review && account.preview
        ? {
            workspace: review.workspace,
            sources: kinds.filter((k): k is Source => k !== 'payment'),
          }
        : nexusScope(account.auth),
    [review, account.preview, account.auth]
  );
  const [revision, refresh] = useState(0);
  const [reset, bump] = useState(0);
  return (
    <WorkspaceShell
      account={account}
      activeNav="nexus"
      onNavigate={onNavigate}
      health={review?.pulse.health}
    >
      <div className="nx-page">
        <header className="nx-head">
          <div>
            <h1 className="nf-module-title">Business Nexus</h1>
            <p>
              {review
                ? 'Sample data · Offline preview'
                : 'Explore connections across your workspace.'}
            </p>
          </div>
          {scope && !!scope.sources.length && (
            <div>
              {!review && (
                <button
                  className="nf-button nx-refresh"
                  aria-label="Refresh records"
                  title="Refresh records"
                  onClick={() => refresh((i) => i + 1)}
                >
                  <RefreshCw />
                </button>
              )}
              <button
                className="nf-button"
                aria-label="Reset view"
                onClick={() => bump((i) => i + 1)}
              >
                <RotateCcw />
                <span>Reset view</span>
              </button>
            </div>
          )}
        </header>
        {!scope ? (
          <State title="Verified workspace required">
            Connect Supabase and sign in to explore your workspace records.
          </State>
        ) : !scope.sources.length ? (
          <State title="No accessible records">
            Your role needs view access to at least one business module.
          </State>
        ) : (
          <Snapshot
            key={[scope.workspace, scope.sources.join(), revision].join('/')}
            {...props}
            {...scope}
            reset={reset}
            retry={() => refresh((i) => i + 1)}
          />
        )}
      </div>
    </WorkspaceShell>
  );
}
interface SnapshotProps extends WorkspaceProps {
  workspace: string;
  sources: Source[];
  retry: () => void;
  reset: number;
}
function Snapshot(props: SnapshotProps) {
  const { sources, review, retry } = props;
  const [snapshot, save] = useState<Awaited<ReturnType<typeof loadNexus>> | undefined>(
    review ? { rows: review.rows, failed: [], limited: [], denied: false } : undefined
  );
  const [blocked, block] = useState(false);
  useEffect(() => {
    if (review) return;
    const controller = new AbortController();
    void loadNexus(sources, controller.signal)
      .then((v) => {
        if (!controller.signal.aborted) save(v);
      })
      .catch(() => {
        if (!controller.signal.aborted) block(true);
      });
    return () => controller.abort();
  }, [sources, review]);
  if (snapshot?.denied || blocked)
    return (
      <State title="Workspace access unavailable" retry={retry}>
        Check your session and permissions, then try again.
      </State>
    );
  if (!snapshot)
    return (
      <div className="nx-empty" role="status">
        <Loader2 className="animate-spin" />
        Loading workspace records…
      </div>
    );
  if (snapshot.failed.length === sources.length)
    return (
      <State title="Records unavailable" retry={retry}>
        The workspace could not be loaded. Check your connection.
      </State>
    );
  const names = (keys: Source[]) => keys.map((k) => labels[k] + 's').join(', ');
  return (
    <>
      {!!(snapshot.failed.length + snapshot.limited.length) && (
        <div className="nx-warning" role="alert">
          <CircleAlert />
          <span>
            {snapshot.failed.length > 0 && <>Unavailable modules — {names(snapshot.failed)}. </>}
            {snapshot.limited.length > 0 && <>Partial results for {names(snapshot.limited)}. </>}
            Some connections may be missing.
          </span>
          <button onClick={retry}>Retry</button>
        </div>
      )}
      <Explorer {...props} rows={snapshot.rows} block={() => block(true)} />
    </>
  );
}
function initialTarget(): Key | undefined {
  const q = new URLSearchParams(location.hash.split('?')[1]);
  const id = q.get('invoice');
  if (uuid(id)) return `invoice:${id}`;
}
function Explorer({
  workspace,
  rows,
  sources,
  onAsk,
  account,
  review,
  reset,
  retry,
  block,
}: SnapshotProps & { rows: Rows; block: () => void }) {
  const [payments, savePayments] = useState<Record<string, InvoicePayment[]>>({});
  const graph = useMemo(
    () => graphFor(workspace, rows, sources, Object.values(payments).flat()),
    [rows, workspace, sources, payments]
  );
  const [hidden, hide] = useState<Kind[]>([]);
  const visible = useMemo(
    () => [...graph.nodes.values()].filter((n) => !hidden.includes(n.kind)),
    [graph, hidden]
  );
  const [target, request] = useState(initialTarget);
  const [center, focus] = useState<Key | undefined>(target);
  const [chosen, select] = useState<Key | undefined>(target);
  const [page, turn] = useState(0);
  const [stack, history] = useState<{ key: Key; chosen?: Key; page: number }[]>([]);
  const [list, setList] = useState(false);
  const [inspecting, inspect] = useState(true);
  const [reading, read] = useState<Entity>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const board = useRef<HTMLElement>(null);
  const pending = useRef<AbortController | null>(null);
  const previous = useRef(reset);
  const root = useMemo(
    () => visible.find((n) => n.key === center) ?? defaultFocus(graph, hidden),
    [graph, center, hidden, visible]
  );
  const all = root ? neighbors(graph, root.key, hidden) : [];
  const pages = Math.max(1, Math.ceil(all.length / 6));
  const current = Math.min(page, pages - 1);
  const subset = all.slice(current * 6, current * 6 + 6);
  const group = root ? [root, ...subset] : [];
  const edges = connections(graph.edges, group);
  const selected = (list ? visible : group).find((n) => n.key === chosen) ?? root;
  function cancel() {
    pending.current?.abort();
    pending.current = null;
    wait(false);
    fail('');
  }
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (previous.current === reset) return;
    previous.current = reset;
    cancel();
    hide([]);
    focus(undefined);
    select(undefined);
    turn(0);
    history([]);
    inspect(true);
    setList(false);
    request(undefined);
    savePayments({});
    if (location.hash.startsWith('#nexus?')) window.history.replaceState(null, '', '#nexus');
  }, [reset]);
  function choose(n: Entity) {
    cancel();
    select(n.key);
    inspect(true);
    if (!group.some((item) => item.key === n.key) || list) pivot(n);
  }
  function pivot(n: Entity) {
    if (board.current && board.current.clientWidth <= 790)
      board.current.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    if (root && root.key !== n.key)
      history((old) => [
        ...old.slice(-24),
        { key: root.key, chosen: selected?.key, page: current },
      ]);
    focus(n.key);
    select(n.key);
    turn(0);
    setList(false);
    inspect(true);
    request(undefined);
  }
  async function expand(n: Entity) {
    cancel();
    if (!n.invoice || payments[n.id]) {
      pivot(n);
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    wait(true);
    try {
      const detail = review ? review.detail : await fetchInvoiceDetail(n.id, controller.signal);
      if (controller.signal.aborted) return;
      if (!validDetail(workspace, n.invoice, detail)) {
        fail('Invoice details could not be verified. Refresh records before continuing.');
        return;
      }
      savePayments((old) => ({ ...old, [n.id]: detail.payments }));
      hide((old) => old.filter((k) => k !== 'payment'));
      pivot(n);
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof ApiHttpError && [401, 403].includes(e.status)) block();
      else fail('Payment history unavailable.');
    } finally {
      if (pending.current === controller) {
        wait(false);
        pending.current = null;
      }
    }
  }
  function back() {
    const last = stack.at(-1);
    if (!last) return;
    cancel();
    focus(last.key);
    select(last.chosen);
    turn(last.page);
    history(stack.slice(0, -1));
    setList(false);
    inspect(true);
  }
  const rights = account.auth?.authMe?.permissions;
  const ask = review || (rights?.copilot?.can_view && rights.copilot.can_create);
  const showPulse = !!(review || rights?.pulse?.can_view);
  const available = kinds.filter((k) => sources.includes(k === 'payment' ? 'invoice' : k));
  const inspector = selected && inspecting;
  return (
    <>
      {graph.skipped && (
        <div className="nx-warning" role="alert">
          Some records could not be verified and were omitted.{' '}
          <button onClick={retry}>Retry</button>
        </div>
      )}
      {target && !graph.nodes.has(target) && (
        <div className="nx-warning" role="alert">
          The requested invoice is unavailable. Showing accessible records.
        </div>
      )}
      <section ref={board} className="nx-board" aria-label="Business relationships">
        <Controls
          key={reset}
          available={available}
          records={visible}
          hidden={hidden}
          toggle={(k) => {
            cancel();
            hide((old) => (!k ? [] : old.includes(k) ? old.filter((i) => i !== k) : [...old, k]));
            history([]);
            turn(0);
          }}
          pick={choose}
          list={list}
          setList={(v) => {
            cancel();
            setList(v);
          }}
          inspect={!!inspector}
          show={() => {
            cancel();
            inspect(!inspecting);
          }}
          back={stack.length ? back : undefined}
        />
        <div className="nx-work" data-inspect={!!inspector}>
          <div className="nx-stage">
            {!root ? (
              <State
                title={graph.nodes.size ? 'No records match the filters' : 'No records to explore'}
              >
                {graph.nodes.size ? (
                  <button className="nf-button" onClick={() => hide([])}>
                    Clear filters
                  </button>
                ) : (
                  'No verified records were returned by the accessible modules.'
                )}
              </State>
            ) : list ? (
              <div className="nx-list">
                <h3>All visible records · {visible.length}</h3>
                {visible.map((n) => (
                  <RecordRow key={n.key} node={n} choose={() => choose(n)} />
                ))}
              </div>
            ) : (
              <MapView
                {...{ root, edges, reset, pages }}
                page={current}
                turn={(p) => {
                  cancel();
                  turn(p);
                  select(root.key);
                }}
                showDetails={() => {
                  inspect(true);
                  requestAnimationFrame(() => {
                    const side = board.current?.querySelector<HTMLElement>('.nx-inspector');
                    side?.focus({ preventScroll: true });
                    side?.scrollIntoView({
                      block: 'start',
                      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                        ? 'instant'
                        : 'smooth',
                    });
                  });
                }}
                others={subset}
                selected={selected!.key}
                pick={choose}
              />
            )}
          </div>
          <div className="nx-side" inert={!inspector}>
            {selected && (
              <Inspector
                node={selected}
                root={root?.key === selected.key}
                links={neighbors(graph, selected.key, hidden)}
                select={choose}
                close={() => {
                  cancel();
                  inspect(false);
                  document.querySelector<HTMLButtonElement>('.nx-show')?.focus();
                }}
                expand={() => void expand(selected)}
                pulse={showPulse}
                paymentsLoaded={!!payments[selected.id]}
                busy={busy}
                error={error}
                ask={ask ? (n) => onAsk(promptFor(n)) : undefined}
                open={(n) => {
                  if (review) read(n);
                  else location.hash = n.source;
                }}
              />
            )}
          </div>
        </div>
      </section>
      {review && reading && (
        <Dialog
          title={reading.kind === 'payment' ? 'Parent invoice' : labels[reading.kind] + ' record'}
          onClose={() => read(undefined)}
        >
          <div className="nx-source">
            <p className="nf-note">Sample data · Read-only source preview</p>
            <h3>{reading.kind === 'payment' ? review.invoice.invoice_number : reading.title}</h3>
            <RecordFacts
              node={
                reading.kind === 'payment'
                  ? graph.nodes.get(`invoice:${review.invoice.id}`)!
                  : reading
              }
            />
            {(reading.invoice || reading.kind === 'payment') && (
              <>
                <h4>Payment history</h4>
                {review.detail.payments.map((p) => (
                  <p key={p.id}>
                    {p.payment_method} · {p.payment_date} · {moneyForPreview(p.amount)}
                  </p>
                ))}
              </>
            )}
            <p className="nf-note">
              Open the signed-in application for the full source workflow. Changes are disabled
              here.
            </p>
          </div>
        </Dialog>
      )}
    </>
  );
}
