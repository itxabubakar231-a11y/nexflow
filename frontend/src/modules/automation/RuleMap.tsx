import { useState, useLayoutEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronRight,
  CircleStop,
  CodeXml,
  Filter,
  Folder,
  GitBranch,
  MessageSquareText,
  ReceiptText,
  SquareCheckBig,
  UserRound,
  Bell,
  CalendarClock,
  UserRoundCheck,
  FilePenLine,
  Timer,
  FlaskConical,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { AutomationAction, WorkflowActionType } from '../../types/api';
import { Dialog } from '../../components/Dialog';
import {
  describe,
  actionHint,
  evaluate,
  nameFor,
  titleFor,
  fieldLabel,
  when,
  type Catalog,
  type Workflow,
  type Run,
} from './studio';

const icons: Record<WorkflowActionType, LucideIcon> = {
  create_task: SquareCheckBig,
  assign_task: UserRoundCheck,
  create_follow_up: CalendarClock,
  update_record: FilePenLine,
  send_notification: Bell,
};
const triggers: Record<string, LucideIcon> = {
  invoice: ReceiptText,
  task: SquareCheckBig,
  project: Folder,
  customer: UserRound,
  lead: UserRound,
  manual: CodeXml,
  follow_up: CalendarClock,
};
export function ActionIcon({ action }: { action: AutomationAction }) {
  const Icon = icons[action.type];
  return <Icon />;
}
type Side = 'then' | 'else';
type Choice = 'trigger' | 'condition' | { side: Side; index: number };
function details(a: AutomationAction) {
  return [
    ['Title', a.title],
    ['Description', a.description],
    ['Notes', a.notes],
    ['Priority', a.priority],
    ['Severity', a.severity],
    [
      'Due',
      a.due_in_days == null
        ? undefined
        : a.due_in_days === 0
          ? 'Day of execution'
          : a.due_in_days + (a.due_in_days === 1 ? ' day' : ' days') + ' after execution',
    ],
    ['Assignee ID', a.assigned_to],
    ['Task ID', a.task_id],
    ['Record', a.record_type],
    ['Record ID', a.record_id],
    ...Object.entries(a.fields ?? {}).map(([k, v]) => [fieldLabel(k), String(v)]),
  ].filter(([, v]) => v);
}
export function Steps({ list }: { list: AutomationAction[] }) {
  return (
    <ol className="ws-steps">
      {list.map((a, i) => (
        <li key={i}>
          <ActionIcon action={a} />
          <div>
            <strong>{nameFor[a.type]}</strong>
            <span>{a.title || actionHint(a)}</span>
            {(a.assigned_to || a.record_id || a.task_id || a.fields) && (
              <small>
                {[a.assigned_to, a.record_id, a.task_id, a.fields && JSON.stringify(a.fields)]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
export function ConditionTest({
  w,
  meta,
  values,
  close,
}: {
  w: Workflow;
  meta: Catalog;
  values: Map<string, string>;
  close: () => void;
}) {
  const [inputs, set] = useState(values);
  const result = evaluate(w, inputs);
  return (
    <Dialog title="Test conditions" variant="ws-dialog ws-test" onClose={close}>
      <p className="ws-sub">
        Local check only. No records change and no run is logged. Trigger filters and action
        validation are separate.
      </p>
      <div className="ws-form">
        {[...inputs].map(([k, v]) => (
          <label key={k}>
            {k}
            <input
              maxLength={500}
              value={v}
              onChange={(event) => set(new Map(inputs).set(k, event.target.value))}
            />
          </label>
        ))}
      </div>
      {!!values.size && (
        <div className="ws-between">
          <small>
            {[...values.values()].some(Boolean)
              ? 'Starting values from a recorded event'
              : 'Empty inputs count as blank'}
          </small>
          <button className="ws-link" onClick={() => set(values)}>
            Reset inputs
          </button>
        </div>
      )}
      <div className="ws-checks">
        {w.conditions.rules.map((r, i) => (
          <div key={i}>
            {result.checks[i] ? <Check aria-label="Match" /> : <X aria-label="No match" />}
            {describe(r, meta)}
          </div>
        ))}
      </div>
      <section role="status" className="ws-outcome" key={result.branch}>
        <strong>
          {result.matched ? 'Conditions match' : 'Conditions do not match'} ·{' '}
          {result.branch === 'NONE' ? 'Skip' : result.branch}
        </strong>
        <p>
          {result.actions.length
            ? w.requires_confirmation
              ? 'Would wait for approval.'
              : 'Would attempt the following steps.'
            : 'No actions on this path.'}
        </p>
        <Steps list={result.actions} />
      </section>
      <footer>
        <button className="nf-button primary" onClick={close}>
          Done
        </button>
      </footer>
    </Dialog>
  );
}

// Anchor the branch arrow at the first action, including wrapped labels.
function Connector({ side }: { side: Side }) {
  const edge = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = edge.current!,
      group = el.nextElementSibling as HTMLElement;
    const first = group.querySelector<HTMLElement>('.ws-step,.ws-stop')!;
    function align() {
      el.style.setProperty('--lift', (group.offsetHeight - first.offsetHeight) / 2 + 'px');
    }
    const resize = new ResizeObserver(align);
    align();
    resize.observe(group);
    resize.observe(first);
    return () => resize.disconnect();
  }, []);
  return (
    <div ref={edge} className="ws-elbow" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <path
          d={
            side === 'then'
              ? 'M0 100 H13 Q34 100 34 78 V22 Q34 0 55 0 H100'
              : 'M0 0 H13 Q34 0 34 22 V78 Q34 100 55 100 H100'
          }
        />
      </svg>
      <i />
    </div>
  );
}
interface Props {
  values: Map<string, string>;
  w: Workflow;
  meta: Catalog;
  ask?: () => void;
  test: () => void;
  recent?: Run;
  viewRun: (r: Run) => void;
}
export function RuleMap({ w, meta, ask, test, recent, viewRun, values }: Props) {
  const [choice, setChoice] = useState<Choice>('condition');
  const inspector = useRef<HTMLElement>(null);
  function choose(n: Choice) {
    setChoice(n);
    if (inspector.current && inspector.current.getBoundingClientRect().top > innerHeight - 110) {
      inspector.current.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    }
  }
  const trigger = meta.triggers.find((t) => t.id === w.trigger_event)!;
  const Icon = triggers[w.trigger_event.split('.')[0]] ?? Timer;
  const rules = w.conditions.rules;
  const conditionTitle = !rules.length
    ? 'Always match'
    : rules.length === 1
      ? 'One condition'
      : w.conditions.logic === 'AND'
        ? 'Match all rules'
        : 'Match any rule';
  const action =
    typeof choice === 'object'
      ? (choice.side === 'then' ? w.actions : w.else_actions)[choice.index]
      : undefined;
  const key = typeof choice === 'object' ? choice.side + choice.index : choice;
  const lane = (side: Side, list: AutomationAction[]) => {
    const active = choice === 'condition' || (typeof choice === 'object' && choice.side === side);
    return (
      <div className={'ws-lane ' + side} data-active={active}>
        <Connector side={side} />
        <div className="ws-path">
          <div className="ws-caption">{side === 'then' ? 'Then' : 'Else'}</div>
          {list.map((a, i) => (
            <div key={i} className="ws-step">
              {i > 0 && <ArrowDown className="ws-next" />}
              <button
                className="ws-node ws-action"
                aria-pressed={key === side + i}
                onClick={() => choose({ side, index: i })}
              >
                <span className="ws-kind" data-type={a.type}>
                  <ActionIcon action={a} />
                </span>
                <span>
                  <strong>{nameFor[a.type]}</strong>
                  <small>{actionHint(a)}</small>
                </span>
              </button>
            </div>
          ))}
          {!list.length && (
            <div className="ws-stop">
              <CircleStop />
              Skip execution
            </div>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="ws-canvas">
      <section className="ws-grid" aria-label="Workflow diagram">
        <div className="ws-graph" data-focus={typeof choice === 'object' ? choice.side : choice}>
          <button
            aria-pressed={choice === 'trigger'}
            className="ws-node ws-trigger"
            onClick={() => choose('trigger')}
          >
            <span className="ws-label">
              <Icon />
              Trigger
            </span>
            <strong>{titleFor[w.trigger_event]}</strong>
            <small>{trigger.module}</small>
          </button>
          <div className="ws-straight" aria-hidden="true">
            <i />
          </div>
          <button
            aria-pressed={choice === 'condition'}
            className="ws-node ws-if"
            onClick={() => choose('condition')}
          >
            <span className="ws-label">
              <GitBranch />
              Condition
            </span>
            <strong>{conditionTitle}</strong>
            <small>
              {rules.length
                ? rules.length +
                  ' ' +
                  (rules.length === 1 ? 'rule' : 'rules') +
                  ' · ' +
                  w.conditions.logic
                : 'No rules'}
            </small>
          </button>
          <div className="ws-lanes">
            {lane('then', w.actions)}
            {lane('else', w.else_actions)}
          </div>
        </div>
      </section>
      <aside ref={inspector} className="ws-inspector" aria-label="Step inspector">
        <div className="ws-between">
          <h3>Step inspector</h3>
          {ask && (
            <button className="ws-link" onClick={ask}>
              <MessageSquareText />
              Ask Copilot
            </button>
          )}
        </div>
        <div className="ws-selected" key={key} aria-live="polite">
          {choice === 'trigger' ? (
            <>
              <h4>
                <Icon />
                {titleFor[w.trigger_event]}
              </h4>
              <p>
                {w.trigger_event === 'follow_up.due'
                  ? 'Check due follow-ups looks for pending CRM reminders due today or earlier. Run this check explicitly.'
                  : w.trigger_event === 'invoice.payment_status_changed'
                    ? 'Finance sends an event on a status edit or recorded payment. Passing a due date alone does not start this rule.'
                    : trigger.description}
              </p>
              {w.trigger_config.to_status && (
                <p>Domain events only · Status must be {w.trigger_config.to_status}.</p>
              )}
              <dl>
                <dt>Event</dt>
                <dd>{trigger.id}</dd>
                <dt>Suggested fields</dt>
                <dd>{trigger.sample_fields.join(', ')}</dd>
              </dl>
            </>
          ) : choice === 'condition' ? (
            <>
              <h4>
                <Filter />
                {conditionTitle}
              </h4>
              {rules.length ? (
                <ol className="ws-rules">
                  {rules.map((r, i) => (
                    <li key={i}>
                      <span className="ws-index">{i + 1}</span>
                      <div>
                        <strong>{fieldLabel(r.field)}</strong>
                        <span>{describe(r, meta).slice(fieldLabel(r.field).length + 1)}</span>
                        <small>{r.field}</small>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>With no conditions, the engine always selects Then. Else actions cannot run.</p>
              )}
              {Array.from(values.values()).some(Boolean) && (
                <div className="ws-observed">
                  <small>Recorded event values</small>
                  <div>
                    {Array.from(values)
                      .filter(([, v]) => v)
                      .map(([k, v]) => (
                        <strong key={k} title={k}>
                          {k === 'invoice.balance_due' && Number.isFinite(Number(v))
                            ? new Intl.NumberFormat('en-US', {
                                style: 'currency',
                                currency: 'USD',
                                maximumFractionDigits: 2,
                                minimumFractionDigits: 0,
                              }).format(Number(v))
                            : v}
                        </strong>
                      ))}
                  </div>
                </div>
              )}
              <button className="nf-button ws-testbtn" onClick={test}>
                <FlaskConical />
                Test conditions
                <ArrowRight />
              </button>
            </>
          ) : (
            action && (
              <>
                <h4>
                  <ActionIcon action={action} />
                  {nameFor[action.type]}
                </h4>
                <p>
                  {action.type === 'send_notification'
                    ? 'Attempts a workspace alert in Pulse. Delivery depends on storage availability.'
                    : meta.actions.find((a) => a.id === action.type)?.description}
                </p>
                <dl>
                  {details(action).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )
          )}
        </div>
        {recent && (
          <button className="ws-recent" onClick={() => viewRun(recent)}>
            <span>
              <small>Latest run · {when(recent.started_at)}</small>
              <strong>
                <span className="ws-dot" data-state={recent.status} />
                {recent.status} ·{' '}
                {recent.branch_taken === 'NONE' ? 'No actions' : recent.branch_taken}
              </strong>
            </span>
            <ChevronRight />
          </button>
        )}
      </aside>
    </div>
  );
}
