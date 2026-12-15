import { useCallback, useEffect, useState, useLayoutEffect, useRef } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  FilePenLine,
  GitBranch,
  LayoutTemplate,
  Loader2,
  Play,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Workflow as WorkflowIcon,
  CalendarClock,
} from 'lucide-react';
import { Dialog } from '../components/Dialog';
import { WorkspaceShell } from '../layouts/DashboardLayout';
import { useAccount, type Navigate, type Account } from '../layouts/workspace';
import {
  ApiHttpError,
  fetchAutomationTemplates,
  fetchAutomationOverview,
  fetchWorkflows,
  createWorkflow,
  updateWorkflow,
  duplicateWorkflow,
  deleteWorkflow,
  updateWorkflowStatus,
  checkDueFollowUps,
  confirmAutomationExecution,
  retryAutomationExecution,
  runWorkflowManually,
} from '../services/api';
import type { AutomationWorkflowInput as Input } from '../types/api';
import {
  scopeOf,
  validRun,
  validWorkflow,
  permissions,
  requireScope,
  titleFor,
  safeInputs,
  question,
  type Workflow,
  type Catalog,
  type Data,
  type Sample,
  type Run,
  type Link,
} from '../modules/automation/studio';
import { RuleMap, ConditionTest } from '../modules/automation/RuleMap';
import { History, RunReport } from '../modules/automation/History';
import { WorkflowBuilderModal } from '../modules/automation/WorkflowBuilderModal';
import { ManualRunModal, type Command } from '../modules/automation/ManualRunModal';
import '../styles/studio.css';

interface Props {
  onNavigate: Navigate;
  onAsk: (prompt: string) => void;
}
interface StudioProps extends Props {
  account: Account;
  sample?: Sample;
  previewLink?: (link: Link) => void;
}
export function WorkflowAutomationPage(props: Props) {
  const account = useAccount();
  return <Studio {...props} account={account} />;
}
export function Studio(props: StudioProps) {
  const { account, sample, onNavigate } = props;
  const ws = account.preview && sample ? sample.workspace : scopeOf(account.auth);
  const key = [account.auth?.user?.id, ws, JSON.stringify(account.auth?.authMe?.permissions)].join(
    '/'
  );
  return (
    <WorkspaceShell account={account} activeNav="automation" onNavigate={onNavigate}>
      <div className="ws-page">
        {ws ? (
          <Workspace key={key} {...props} ws={ws} />
        ) : (
          <>
            <h1 className="nf-module-title">Workflow Studio</h1>
            <div className="ws-message">
              <ShieldCheck />
              <h2>Verified workspace required</h2>
              <p>Sign in with Automation access to view workflows and run history.</p>
            </div>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
function RulePicker({
  data,
  current,
  close,
  select,
}: {
  data: Data;
  current?: Workflow;
  close: () => void;
  select: (w: Workflow) => void;
}) {
  const [term, search] = useState(''),
    [status, set] = useState(''),
    [event, filter] = useState('');
  const counts = data.overview.summary;
  const result = data.workflows.filter(
    (w) =>
      (!status || status === w.status) &&
      (!event || event === w.trigger_event) &&
      (w.name + ' ' + w.description).toLowerCase().includes(term.trim().toLowerCase())
  );
  return (
    <Dialog title="Choose workflow" onClose={close} variant="ws-dialog">
      <p>
        {counts.active_workflows} active · {counts.inactive_workflows} inactive ·{' '}
        {counts.draft_workflows} drafts
      </p>
      <p>
        {counts.total_executions} executions · {counts.successful_executions} successful ·{' '}
        {counts.failed_executions} failed · {counts.pending_confirmations} pending
      </p>
      <div className="ws-form">
        <label className="ws-row">
          <Search />
          <input
            data-initial
            type="search"
            aria-label="Find workflow"
            placeholder="Find a workflow…"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div className="ws-fields">
          <select aria-label="Workflow status" value={status} onChange={(e) => set(e.target.value)}>
            <option value="">All statuses</option>
            {['Active', 'Inactive', 'Draft'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Workflow event"
            value={event}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All events</option>
            {data.catalog.triggers.map((t) => (
              <option value={t.id} key={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {result.map((w) => (
        <button key={w.id} className="ws-option" onClick={() => select(w)}>
          <span className="ws-dot" data-state={w.status} />
          <span>
            <strong>{w.name}</strong>
            <small>
              {w.status} · {titleFor[w.trigger_event]}
            </small>
          </span>
          {current?.id === w.id ? <Check /> : <ChevronRight />}
        </button>
      ))}
      {!result.length && <p>No workflows match these filters.</p>}
    </Dialog>
  );
}
function Templates({
  catalog,
  close,
  start,
}: {
  catalog: Catalog;
  close: () => void;
  start?: (t: Input) => void;
}) {
  return (
    <Dialog title="Workflow templates" onClose={close} variant="ws-dialog">
      <p>Provided by the Automation service. Each template starts as a draft.</p>
      {catalog.templates.map(({ key, ...t }) => {
        const item = (
          <span>
            <strong>{t.name}</strong>
            <small>{t.description}</small>
          </span>
        );
        return start ? (
          <button
            className="ws-option"
            key={key}
            onClick={() => start({ ...t, template_key: key, status: 'Draft' })}
          >
            {item}
            <ArrowRight />
          </button>
        ) : (
          <div className="ws-option" key={key}>
            {item}
          </div>
        );
      })}
      {!catalog.templates.length && <p>No templates are available.</p>}
    </Dialog>
  );
}
function reason(e: unknown) {
  if (e instanceof ApiHttpError) {
    if (
      e.status === 400 &&
      e.message.length < 280 &&
      !/password|secret|bearer|token|https?:/i.test(e.message)
    )
      return e.message;
    if (e.status === 401 || e.status === 403)
      return 'Access denied. Check your session and workspace permissions.';
    if (e.status === 409)
      return 'This request conflicts with the current record. Refresh before trying again.';
    if (e.status === 404)
      return 'This record is no longer available. Refresh to see current workflows.';
  }
  return 'The service could not verify the result. Refresh and check execution history before repeating a request.';
}
type Panel =
  'picker' | 'settings' | 'templates' | 'edit' | 'create' | 'test' | 'report' | 'command' | 'batch';
function Workspace({ account, ws, sample, onAsk, previewLink }: StudioProps & { ws: string }) {
  const live = useRef(false);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const [data, store] = useState<Data | undefined>(sample);
  const [problem, fail] = useState(''),
    [revision, refresh] = useState(0),
    [notice, say] = useState('');
  const [panel, show] = useState<Panel>();
  const [draft, prepare] = useState<Input>();
  const [run, setRun] = useState<Run>();
  const [batch, setBatch] = useState<Run[]>([]);
  const [cmd, request] = useState<Command>();
  const [chosen, choose] = useState(
    () => new URLSearchParams(location.hash.split('?')[1]).get('workflow') ?? ''
  );
  const close = () => show(undefined);
  const deny = useCallback(() => {
    store(undefined);
    setRun(undefined);
    setBatch([]);
    say('');
    show(undefined);
    fail('Workspace access unavailable. Check your permissions and sign in again if needed.');
  }, []);
  const reload = () => {
    close();
    store(undefined);
    fail('');
    refresh((v) => v + 1);
  };
  useEffect(() => {
    if (sample) return;
    const abort = new AbortController();
    Promise.all([
      fetchAutomationOverview(abort.signal),
      fetchAutomationTemplates(abort.signal),
      fetchWorkflows({}, abort.signal),
    ])
      .then(([overview, catalog, items]) => {
        if (abort.signal.aborted) return;
        if (!overview.persistence_ready || !items.meta.persistence_ready) {
          fail(
            'Workflow storage is unavailable. Ask the workspace owner to verify the automation tables.'
          );
          return;
        }
        requireScope(
          items.data.every((w) => validWorkflow(w, ws)) &&
            overview.recent_executions.every((r) => validRun(r, ws)) &&
            catalog.triggers.length &&
            catalog.actions.length &&
            catalog.operators.length &&
            items.data.every(
              (w) =>
                catalog.triggers.some((t) => t.id === w.trigger_event) &&
                w.conditions.rules.every((r) => catalog.operators.some((o) => o.id === r.operator))
            )
        );
        store({ overview, catalog, workflows: items.data });
      })
      .catch((e) => {
        if (!abort.signal.aborted)
          fail(
            e instanceof ApiHttpError
              ? reason(e)
              : 'The workspace data could not be verified. Check your connection and try again.'
          );
      });
    return () => abort.abort();
  }, [sample, ws, revision]);
  const w = data?.workflows.find((x) => x.id === chosen) ?? data?.workflows[0];
  const rights = data && permissions(account, data.overview, !!sample);
  function select(next: Workflow) {
    choose(next.id);
    close();
    say('');
    if (location.hash.startsWith('#automation?'))
      window.history.replaceState(null, '', '#automation');
  }
  function command(kind: Command, e?: Run) {
    setRun(e);
    request(kind);
    show('command');
  }
  function inspect(e: Run) {
    setRun(e);
    show('report');
  }
  function create(t?: Input) {
    prepare(t);
    show('create');
  }
  function result(message: string, next?: Workflow) {
    if (next) {
      choose(next.id);
      if (location.hash.startsWith('#automation?') && next.id !== chosen)
        window.history.replaceState(null, '', '#automation');
    }
    say(message);
    reload();
  }
  function rejected(e: unknown): never {
    if (e instanceof ApiHttpError && [401, 403].includes(e.status)) deny();
    throw new Error(reason(e));
  }
  async function save(input: Input) {
    if (sample || !(panel === 'edit' ? rights?.edit : rights?.create))
      throw Error('Saving is unavailable.');
    try {
      const updated =
        panel === 'edit' && w ? await updateWorkflow(w.id, input) : await createWorkflow(input);
      requireScope(
        validWorkflow(updated, ws) &&
          updated.status === input.status &&
          (panel !== 'edit' || updated.id === w?.id)
      );
      result('Saved ' + updated.name + ' · ' + updated.status, updated);
    } catch (e) {
      rejected(e);
    }
  }
  const target = run ? data?.workflows.find((x) => x.id === run.workflow_id) : w;
  async function perform(payload: Record<string, unknown>) {
    if (
      sample ||
      !cmd ||
      !rights ||
      !(cmd === 'delete'
        ? rights.remove
        : ['enable', 'disable'].includes(cmd)
          ? rights.edit
          : rights.create)
    )
      throw Error('Operation unavailable.');
    try {
      if (cmd === 'due') {
        const res = await checkDueFollowUps();
        requireScope(
          Number.isInteger(res.due_follow_ups_checked) &&
            res.executions.length === res.executions_created &&
            res.executions.every((r) => validRun(r, ws) && r.trigger_event === 'follow_up.due')
        );
        setBatch(res.executions);
        result(
          'Due follow-ups checked · ' +
            res.due_follow_ups_checked +
            '   /   Executions recorded · ' +
            res.executions_created
        );
        if (res.executions.length) show('batch');
        return;
      }
      if (!target || ((cmd === 'approve' || cmd === 'retry') && !run))
        throw Error('Missing target');
      const id = target.id;
      if (cmd === 'delete') {
        await deleteWorkflow(id);
        choose('');
        if (location.hash.startsWith('#automation?'))
          window.history.replaceState(null, '', '#automation');
        result('Workflow and execution history deleted.');
        return;
      }
      if (cmd === 'duplicate' || cmd === 'enable' || cmd === 'disable') {
        const next =
          cmd === 'duplicate'
            ? await duplicateWorkflow(id)
            : await updateWorkflowStatus(id, cmd === 'enable' ? 'Active' : 'Inactive');
        requireScope(
          validWorkflow(next, ws) &&
            (cmd === 'duplicate'
              ? next.id !== id && next.status === 'Draft'
              : next.id === id && next.status === (cmd === 'enable' ? 'Active' : 'Inactive'))
        );
        result(next.name + ' · ' + next.status, next);
        return;
      }
      // Approvals and retries use today's configuration, regardless of the original rule.
      const fresh = (await fetchWorkflows()).data.find((x) => x.id === id);
      if (!live.current) return;
      if (
        !fresh ||
        !validWorkflow(fresh, ws) ||
        fresh.updated_at !== target.updated_at ||
        fresh.trigger_event !== target.trigger_event ||
        fresh.status !== target.status ||
        JSON.stringify([
          fresh.actions,
          fresh.else_actions,
          fresh.conditions,
          fresh.requires_confirmation,
        ]) !==
          JSON.stringify([
            target.actions,
            target.else_actions,
            target.conditions,
            target.requires_confirmation,
          ])
      )
        throw new Error('changed');
      const execution =
        cmd === 'approve' && run
          ? await confirmAutomationExecution(run.id)
          : cmd === 'retry' && run
            ? await retryAutomationExecution(run.id)
            : await runWorkflowManually(id, { payload, confirmed: false });
      requireScope(
        validRun(execution, ws, id) &&
          (cmd !== 'approve' || execution.id === run?.id) &&
          (cmd !== 'retry' || execution.parent_execution_id === run?.id)
      );
      result('', target);
      inspect(execution);
    } catch (e) {
      if (e instanceof Error && e.message === 'changed')
        throw Error('The rule has changed. Close this dialog and refresh before continuing.');
      rejected(e);
    }
  }
  const recent = data?.overview.recent_executions.find((e) => e.workflow_id === w?.id);
  const previous = data?.overview.recent_executions.find(
    (e) => e.workflow_id === w?.id && !e.is_manual && e.trigger_event === w?.trigger_event
  );
  const commandAvailable = !!(rights?.create || rights?.edit || rights?.remove);
  const ask = rights?.ask && w ? () => onAsk(question(w)) : undefined;
  return (
    <>
      <header className="ws-between ws-heading">
        <div>
          <h1 className="nf-module-title">Workflow Studio</h1>
          <p>
            {sample
              ? 'Sample data · Offline preview'
              : data
                ? data.overview.summary.active_workflows +
                  ' active · ' +
                  data.overview.summary.total_workflows +
                  ' workflows · ' +
                  data.overview.summary.pending_confirmations +
                  ' awaiting approval' +
                  (!commandAvailable ? ' · Read only' : '')
                : 'Workflow automation'}
          </p>
        </div>
        {data && (
          <div className="ws-row">
            {!sample && (
              <button
                className="nf-button"
                aria-label="Refresh workflows"
                title="Refresh workflows"
                onClick={() => {
                  say('');
                  reload();
                }}
              >
                <RefreshCw />
              </button>
            )}
            <button className="nf-button" onClick={() => show('templates')}>
              <LayoutTemplate />
              Templates
            </button>
            {(rights?.create || sample) && (
              <button className="nf-button primary" onClick={() => create()}>
                <Plus />
                New workflow
              </button>
            )}
          </div>
        )}
      </header>
      {problem ? (
        <div className="ws-message" role="alert">
          <ShieldCheck />
          <h2>Workflows unavailable</h2>
          <p>{problem}</p>
          <button className="nf-button" onClick={reload}>
            <RefreshCw />
            Retry
          </button>
        </div>
      ) : !data || !rights ? (
        <div role="status" className="ws-message">
          <Loader2 className="animate-spin" />
          Loading workflows…
        </div>
      ) : (
        <>
          {notice && (
            <div className="ws-notice" role="status">
              {notice}
              <button onClick={() => say('')}>Dismiss</button>
            </div>
          )}
          {chosen && chosen !== w?.id && (
            <p role="alert">Requested workflow unavailable. Showing accessible workflows.</p>
          )}
          {w ? (
            <section className="ws-board" aria-label="Workflow studio">
              <div className="ws-bar ws-between">
                <div className="ws-choice">
                  <button
                    className="ws-picker"
                    onClick={() => show('picker')}
                    aria-label={'Choose workflow · ' + w.name}
                  >
                    <GitBranch />
                    <strong>{w.name}</strong>
                    <ChevronDown />
                  </button>
                  <span className="ws-state" key={w.status}>
                    <i className="ws-dot" data-state={w.status} />
                    {w.status}
                  </span>
                </div>
                <div className="ws-row">
                  {(rights.edit || sample) && (
                    <button className="nf-button" onClick={() => show('edit')}>
                      <FilePenLine />
                      {sample ? 'Explore settings' : 'Edit rule'}
                    </button>
                  )}
                  {rights.create && (
                    <button className="nf-button primary" onClick={() => command('run')}>
                      <Play />
                      Run manually
                    </button>
                  )}
                  {commandAvailable && (
                    <button
                      className="nf-button"
                      aria-label="Workflow actions"
                      onClick={() => show('settings')}
                    >
                      <Ellipsis />
                    </button>
                  )}
                </div>
              </div>
              <RuleMap
                key={w.id}
                w={w}
                meta={data.catalog}
                ask={ask}
                test={() => show('test')}
                recent={recent}
                viewRun={inspect}
                values={safeInputs(w, previous, account)}
              />
              <div className="ws-foot ws-between">
                <span>
                  <ShieldCheck />
                  {w.requires_confirmation
                    ? 'Approval required before actions'
                    : 'Actions can run without approval'}
                </span>
                <span>
                  {w.execution_count} completed {w.execution_count === 1 ? 'run' : 'runs'} ·{' '}
                  {w.success_count} successful · {w.failure_count} failed
                </span>
              </div>
            </section>
          ) : (
            <div className="ws-message">
              <WorkflowIcon />
              <h2>No workflows yet</h2>
              <p>
                {rights.create
                  ? 'Start with a template or create a workflow from scratch.'
                  : 'No workflows have been saved in this workspace.'}
              </p>
              <button className="nf-button" onClick={() => show('templates')}>
                Browse templates
              </button>
            </div>
          )}
          <History
            key={w?.id}
            ws={ws}
            sample={sample?.runs}
            w={w}
            account={account}
            meta={data.catalog}
            inspect={inspect}
            deny={deny}
          />
          {panel === 'picker' && (
            <RulePicker data={data} current={w} close={close} select={select} />
          )}
          {panel === 'templates' && (
            <Templates
              catalog={data.catalog}
              close={close}
              start={rights.create || sample ? create : undefined}
            />
          )}
          {panel === 'settings' && w && (
            <Dialog title="Workflow actions" variant="ws-dialog" onClose={close}>
              <h3>{w.name}</h3>
              <p>{w.description}</p>
              {rights.edit && (
                <button
                  className="ws-option"
                  onClick={() => command(w.status === 'Active' ? 'disable' : 'enable')}
                >
                  <Power />
                  {w.status === 'Active' ? 'Deactivate' : 'Activate'}
                </button>
              )}
              {rights.create && (
                <button className="ws-option" onClick={() => command('duplicate')}>
                  <Copy />
                  Duplicate as draft
                </button>
              )}
              {rights.create && canCheckDue(account, data) && (
                <button className="ws-option" onClick={() => command('due')}>
                  <CalendarClock />
                  Check due follow-ups
                </button>
              )}
              {rights.remove && (
                <button className="ws-option ws-danger" onClick={() => command('delete')}>
                  <Trash2 />
                  Delete workflow
                </button>
              )}
            </Dialog>
          )}
          {(panel === 'edit' || panel === 'create') && (
            <WorkflowBuilderModal
              initial={panel === 'edit' ? w : draft}
              metadata={data.catalog}
              editing={panel === 'edit'}
              onClose={close}
              onSubmit={save}
              preview={!!sample}
            />
          )}
          {panel === 'test' && w && (
            <ConditionTest
              w={w}
              values={safeInputs(w, previous, account)}
              close={close}
              meta={data.catalog}
            />
          )}
          {panel === 'command' && cmd && (
            <ManualRunModal
              ws={ws}
              command={cmd}
              run={run}
              w={target}
              all={data.workflows}
              onClose={close}
              perform={perform}
            />
          )}
          {panel === 'batch' && (
            <Dialog title="Due follow-up executions" onClose={close} variant="ws-dialog">
              {batch.map((e) => (
                <button key={e.id} className="ws-option" onClick={() => inspect(e)}>
                  {e.workflow_name} · {e.status}
                  <ChevronRight />
                </button>
              ))}
            </Dialog>
          )}
          {panel === 'report' && run && (
            <RunReport
              e={run}
              account={account}
              close={close}
              operate={rights.create && target ? (kind) => command(kind, run) : undefined}
              ask={rights.ask && target ? () => onAsk(question(target, run)) : undefined}
              open={(l) => {
                if (sample) previewLink?.(l);
                else location.hash = l.hash;
              }}
            />
          )}
        </>
      )}
    </>
  );
}
function canCheckDue(account: Account, data: Data) {
  return (
    account.auth?.authMe?.permissions.crm?.can_view === true &&
    data.workflows.some((w) => w.trigger_event === 'follow_up.due' && w.status === 'Active')
  );
}
export default WorkflowAutomationPage;
