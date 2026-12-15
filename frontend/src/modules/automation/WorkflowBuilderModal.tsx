import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import type {
  AutomationWorkflowInput as Input,
  AutomationAction as Action,
  AutomationConditionRule as Rule,
  WorkflowStatus,
} from '../../types/api';
import { nameFor, titleFor, validateInput, type Catalog } from './studio';
import { Steps } from './RuleMap';

interface Props {
  metadata: Catalog;
  initial?: Input;
  editing: boolean;
  preview: boolean;
  onClose: () => void;
  onSubmit: (data: Input) => Promise<void>;
}
function blank(type: Action['type'] = 'create_task'): Action {
  switch (type) {
    case 'create_task':
      return { type, title: '', priority: 'Medium', due_in_days: 2 };
    case 'create_follow_up':
      return { type, title: '', due_in_days: 2 };
    case 'assign_task':
      return { type, assigned_to: '' };
    case 'send_notification':
      return { type, title: '', severity: 'Medium' };
    case 'update_record':
      return { type, record_type: 'customer', fields: { status: '' } };
  }
}
export function WorkflowBuilderModal({
  metadata: m,
  initial,
  editing,
  preview,
  onClose,
  onSubmit,
}: Props) {
  const [w, set] = useState<Input>(
    initial ?? {
      name: '',
      trigger_event: m.triggers[0].id,
      status: 'Draft',
      actions: [blank()],
      requires_confirmation: true,
    }
  );
  const [confirm, review] = useState(false),
    [error, fail] = useState(''),
    [saving, busy] = useState(false);
  const {
    conditions: c = { rules: [], logic: 'AND' },
    trigger_event: event,
    actions,
    else_actions: other = [],
  } = w;
  const trigger = m.triggers.find((t) => t.id === event)!;
  const forced = [...actions, ...other].some((a) =>
    m.actions.some((x) => x.id === a.type && x.consequential)
  );
  // Send only the service's writable fields. Never echo IDs, counters or timestamps.
  const payload: Input = {
    name: w.name.trim(),
    description: w.description ?? '',
    trigger_event: event,
    status: w.status,
    trigger_config: w.trigger_config ?? {},
    conditions: c,
    actions,
    else_actions: other,
    ...(!editing && w.template_key ? { template_key: w.template_key } : {}),
    requires_confirmation: forced || !!w.requires_confirmation,
  };
  function change(p: Partial<Input>) {
    set({ ...w, ...p });
    fail('');
  }
  function rules(list: Rule[]) {
    change({ conditions: { ...c, rules: list } });
  }
  function render(side: 'actions' | 'else_actions', title: string, list: Action[]) {
    const update = (next: Action[]) => change({ [side]: next });
    const move = (i: number, j: number) => {
      const next = list.slice();
      [next[i], next[j]] = [list[j], list[i]];
      update(next);
    };
    return (
      <section>
        <div className="ws-between">
          <h3>{title}</h3>
          <button className="ws-link" onClick={() => update([...list, blank()])}>
            <Plus />
            Add {side === 'actions' ? 'Then' : 'Else'} action
          </button>
        </div>
        {list.map((a, i) => {
          const patch = (edit: Partial<Action>, replace = false) =>
            update(
              list.map((v, k) => (k !== i ? v : replace ? (edit as Action) : { ...v, ...edit }))
            );
          const field = (
            label: string,
            k: 'title' | 'description' | 'assigned_to' | 'task_id' | 'notes' | 'record_id'
          ) => (
            <label>
              {label}
              <input
                value={a[k] ?? ''}
                maxLength={k === 'title' ? (a.type === 'create_follow_up' ? 250 : 200) : 2000}
                onChange={(e) => patch({ [k]: e.target.value })}
              />
            </label>
          );
          const option = (
            label: string,
            k: 'priority' | 'record_type' | 'severity',
            opts: string[]
          ) => (
            <label>
              {label}
              <select value={a[k]} onChange={(e) => patch({ [k]: e.target.value })}>
                {opts.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          );
          return (
            <div className="ws-editor-step" key={i}>
              <div className="ws-row">
                <span>{i + 1}</span>
                <select
                  aria-label={title + ' step ' + (i + 1)}
                  value={a.type}
                  onChange={(e) => patch(blank(e.target.value as Action['type']), true)}
                >
                  {m.actions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {nameFor[t.id]}
                    </option>
                  ))}
                </select>
                {list.length > 1 && (
                  <>
                    <button
                      className="nf-icon"
                      disabled={!i}
                      aria-label="Move up"
                      onClick={() => move(i, i - 1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      className="nf-icon"
                      disabled={i === list.length - 1}
                      aria-label="Move down"
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown />
                    </button>
                  </>
                )}
                <button
                  className="nf-icon"
                  aria-label="Remove action"
                  onClick={() => update(list.filter((_, j) => i !== j))}
                >
                  <Trash2 />
                </button>
              </div>
              {['create_task', 'create_follow_up', 'send_notification'].includes(a.type) && (
                <>
                  {field('Title', 'title')}
                  {a.type === 'create_follow_up'
                    ? field('Notes', 'notes')
                    : field('Description', 'description')}
                </>
              )}
              <div className="ws-fields">
                {a.type === 'create_task' &&
                  option('Priority', 'priority', ['Low', 'Medium', 'High', 'Urgent'])}
                {a.type === 'send_notification' &&
                  option('Pulse severity', 'severity', ['Critical', 'High', 'Medium', 'Low'])}
                {a.type.startsWith('create_') && (
                  <label>
                    Days until due
                    <input
                      type="number"
                      min="0"
                      max="365"
                      value={Number.isNaN(a.due_in_days) ? '' : (a.due_in_days ?? 2)}
                      onChange={(e) => patch({ due_in_days: e.target.valueAsNumber })}
                    />
                  </label>
                )}
                {['create_task', 'assign_task'].includes(a.type) &&
                  field(
                    'Assignee UUID' + (a.type === 'assign_task' ? '' : ' (optional)'),
                    'assigned_to'
                  )}
                {a.type === 'assign_task' && field('Task UUID (optional)', 'task_id')}
                {a.type === 'update_record' && (
                  <>
                    {option('Record type', 'record_type', ['customer', 'lead', 'project', 'task'])}
                    {field('Record UUID (optional)', 'record_id')}
                  </>
                )}
              </div>
              {a.type === 'update_record' && (
                <>
                  <p>
                    Use fields supported by the target module. Without a record ID the event must
                    supply one.
                  </p>
                  {Object.entries(a.fields ?? {}).map(([k, v], idx, entries) => (
                    <div className="ws-row" key={idx}>
                      <input
                        aria-label="Field name"
                        value={k}
                        onChange={(e) => {
                          if (!Object.hasOwn(a.fields ?? {}, e.target.value))
                            patch({
                              fields: Object.fromEntries(
                                entries.map((p, j) => (j === idx ? [e.target.value, v] : p))
                              ),
                            });
                        }}
                      />
                      <input
                        aria-label="New value"
                        value={v}
                        onChange={(e) => patch({ fields: { ...a.fields, [k]: e.target.value } })}
                      />
                      <button
                        className="nf-icon"
                        aria-label="Remove field"
                        onClick={() =>
                          patch({ fields: Object.fromEntries(entries.filter((_, j) => idx !== j)) })
                        }
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                  <button
                    className="ws-link"
                    onClick={() => patch({ fields: { ...a.fields, '': '' } })}
                  >
                    Add field
                  </button>
                </>
              )}
              {a.type === 'assign_task' && (
                <p>
                  Without a task ID the engine uses the event task, then a task created earlier in
                  the branch.
                </p>
              )}
            </div>
          );
        })}
        {!list.length && <p>No actions. The engine skips this path.</p>}
      </section>
    );
  }
  async function save() {
    if (saving || preview) return;
    busy(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      fail(
        err instanceof Error
          ? err.message
          : 'Could not save this workflow. Check the current version before resubmitting.'
      );
    } finally {
      busy(false);
    }
  }
  const close = () => {
    if (!saving) onClose();
  };
  return (
    <Dialog
      title={confirm ? 'Review workflow' : editing ? 'Edit workflow' : 'New workflow'}
      onClose={close}
      variant="ws-dialog ws-builder"
    >
      {preview && (
        <p className="ws-warning">
          Offline preview · Explore the configuration here. Changes cannot be saved.
        </p>
      )}
      {!confirm ? (
        <div className="ws-form">
          <div className="ws-fields">
            <label>
              Workflow name
              <input
                data-initial
                maxLength={200}
                value={w.name}
                onChange={(e) => change({ name: e.target.value })}
              />
            </label>
            <label>
              Status
              <select
                value={w.status}
                onChange={(e) => change({ status: e.target.value as WorkflowStatus })}
              >
                {['Draft', 'Active', 'Inactive'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Description
            <input
              maxLength={2000}
              value={w.description ?? ''}
              onChange={(e) => change({ description: e.target.value })}
            />
          </label>
          <section>
            <h3>Trigger</h3>
            <div className="ws-fields">
              <label>
                Business event
                <select
                  value={event}
                  onChange={(e) =>
                    change({
                      trigger_event: e.target.value as Input['trigger_event'],
                      trigger_config: {},
                    })
                  }
                >
                  {m.triggers.map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              {([
                'lead.status_changed',
                'project.status_changed',
                'invoice.payment_status_changed',
              ].includes(event) ||
                w.trigger_config?.to_status) && (
                <label>
                  Only on new status (optional)
                  <input
                    value={w.trigger_config?.to_status ?? ''}
                    onChange={(e) =>
                      change({ trigger_config: { ...w.trigger_config, to_status: e.target.value } })
                    }
                  />
                </label>
              )}
            </div>
            <p>
              {event === 'follow_up.due'
                ? 'Use Check due follow-ups to dispatch this event.'
                : event === 'invoice.payment_status_changed'
                  ? 'Runs on a Finance status edit or payment event.'
                  : trigger.description}
            </p>
            <p>Suggested paths · {trigger.sample_fields.join(', ')}</p>
          </section>
          <section>
            <div className="ws-between">
              <h3>Conditions</h3>
              <button
                className="ws-link"
                onClick={() =>
                  rules([
                    ...c.rules,
                    { field: trigger.sample_fields[0] ?? '', operator: 'equals', value: '' },
                  ])
                }
              >
                <Plus />
                Add condition
              </button>
            </div>
            {!c.rules.length ? (
              <p>Always selects Then.</p>
            ) : (
              <label>
                Match
                <select
                  value={c.logic}
                  onChange={(e) =>
                    change({ conditions: { ...c, logic: e.target.value as 'AND' | 'OR' } })
                  }
                >
                  <option value="AND">All rules (AND)</option>
                  <option value="OR">Any rule (OR)</option>
                </select>
              </label>
            )}
            <datalist id="ws-paths">
              {trigger.sample_fields.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            {c.rules.map((r, i) => {
              const patch = (v: Partial<Rule>) =>
                rules(c.rules.map((x, j) => (j === i ? { ...x, ...v } : x)));
              return (
                <div className="ws-rule-edit" key={i}>
                  <input
                    aria-label="Field path"
                    maxLength={120}
                    value={r.field}
                    list="ws-paths"
                    onChange={(e) => patch({ field: e.target.value })}
                  />
                  <select
                    aria-label="Operator"
                    value={r.operator}
                    onChange={(e) => patch({ operator: e.target.value as Rule['operator'] })}
                  >
                    {m.operators.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  {!r.operator.startsWith('is_') ? (
                    <input
                      aria-label="Comparison value"
                      value={r.value}
                      maxLength={500}
                      placeholder="Value"
                      onChange={(e) => patch({ value: e.target.value })}
                    />
                  ) : (
                    <span />
                  )}
                  <button
                    className="nf-icon"
                    aria-label="Remove condition"
                    onClick={() => rules(c.rules.filter((_, j) => i !== j))}
                  >
                    <Trash2 />
                  </button>
                </div>
              );
            })}
          </section>
          <p>
            Use <code>{'{{field.path}}'}</code> in titles and notes. Missing values become blank.
          </p>
          {render('actions', 'Then', actions)}
          {render('else_actions', 'Else', other)}
          <label className="ws-approval">
            <input
              type="checkbox"
              checked={payload.requires_confirmation}
              disabled={forced}
              onChange={(e) => change({ requires_confirmation: e.target.checked })}
            />{' '}
            Require approval before actions{forced ? ' (required for record updates)' : ''}
          </label>
        </div>
      ) : (
        <div className="ws-form">
          <h3>
            {w.name} · {w.status}
          </h3>
          <p>
            {titleFor[event]}
            {w.trigger_config?.to_status ? ' · ' + w.trigger_config.to_status : ''}
          </p>
          <p>
            {c.rules.length
              ? c.rules
                  .map((r) => [r.field, r.operator, r.value].join(' '))
                  .join(' ' + c.logic + ' ')
              : 'Always selects Then'}
          </p>
          <strong>Then</strong>
          <Steps list={actions} />
          {!!other.length && (
            <>
              <strong>Else</strong>
              <Steps list={other} />
            </>
          )}
          <p className="ws-warning">
            {w.status === 'Active'
              ? payload.requires_confirmation
                ? 'Matching events will wait for approval.'
                : 'Matching events may immediately change workspace records.'
              : 'This rule will be excluded from event dispatch.'}{' '}
            {editing && 'Pending approvals use the latest saved actions.'}
          </p>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button
          disabled={saving}
          className="nf-button"
          onClick={() => {
            if (confirm) {
              review(false);
              fail('');
            } else close();
          }}
        >
          {confirm ? 'Back' : 'Cancel'}
        </button>
        {!confirm ? (
          <button
            className="nf-button primary"
            onClick={() => {
              const msg = validateInput(payload, m);
              if (msg) fail(msg);
              else {
                review(true);
                document.querySelector('.ws-builder')?.scrollTo(0, 0);
              }
            }}
          >
            Review changes
          </button>
        ) : preview ? (
          <button className="nf-button primary" onClick={close}>
            Close preview
          </button>
        ) : (
          <button className="nf-button primary" disabled={saving} onClick={save}>
            {saving ? 'Saving…' : w.status === 'Active' ? 'Save active workflow' : 'Save workflow'}
          </button>
        )}
      </footer>
    </Dialog>
  );
}
