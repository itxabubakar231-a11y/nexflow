import type { Account, Section } from '../../layouts/workspace';
import type {
  AutomationWorkflow as Workflow,
  AutomationWorkflowInput,
  AutomationAction,
  AutomationExecution as Run,
  AutomationConditionRule as Rule,
  AutomationOverviewResponse,
  AutomationTemplatesResponse,
  WorkflowTriggerEvent,
  AutomationActionResult,
} from '../../types/api';
export type { Workflow, Run, Rule };
export type Catalog = AutomationTemplatesResponse;
export interface Data {
  workflows: Workflow[];
  overview: AutomationOverviewResponse;
  catalog: Catalog;
}
export interface Sample extends Data {
  workspace: string;
  runs: Run[];
}
export const idOK = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(v);
export const statuses = ['Success', 'Failed', 'Pending Confirmation', 'Skipped'] as const;
export const nameFor: Record<AutomationAction['type'], string> = {
  create_task: 'Create task',
  assign_task: 'Assign task',
  create_follow_up: 'Create follow-up',
  update_record: 'Update record',
  send_notification: 'Post Pulse alert',
};
export const titleFor: Record<WorkflowTriggerEvent, string> = {
  'invoice.payment_status_changed': 'Invoice payment status changed',
  'invoice.created': 'Invoice created',
  'task.created': 'Task created',
  'task.completed': 'Task completed',
  'lead.created': 'New lead',
  'lead.status_changed': 'Lead status changed',
  'project.created': 'Project created',
  'project.status_changed': 'Project status changed',
  'manual.triggered': 'Manual trigger',
  'customer.created': 'New customer',
  'follow_up.due': 'Follow-up due',
};
const sections: Record<string, Section> = {
  invoice: 'finance',
  customer: 'customers',
  follow_up: 'customers',
  project: 'projects',
  task: 'tasks',
  lead: 'sales',
  manual: 'automation',
};
export function sourceModule(event: string) {
  return sections[event.split('.')[0]];
}
export function scopeOf(auth: Account['auth']) {
  const me = auth?.authMe;
  if (
    !auth?.isAuthConfigured ||
    !auth.session?.access_token ||
    auth.workspaceSyncStatus !== 'synced' ||
    !me?.authenticated ||
    !auth.user?.id ||
    auth.user.id !== me.auth_user_id ||
    !idOK(me.workspace_id) ||
    me.workspace_id !== auth.activeWorkspaceId ||
    me.permissions.automation?.can_view !== true
  )
    return null;
  return me.workspace_id;
}
export function permissions(
  account: Account,
  overview: AutomationOverviewResponse,
  offline: boolean
) {
  const auth = account.auth?.authMe;
  const p = auth?.permissions.automation;
  const modify =
    !offline &&
    overview.can_edit === true &&
    !!auth &&
    ['Owner', 'Admin', 'Manager', 'Member'].includes(auth.role);
  return {
    create: modify && p?.can_create === true,
    edit: modify && p?.can_edit === true,
    remove: modify && p?.can_delete === true,
    ask: offline || !!(auth?.permissions.copilot?.can_view && auth.permissions.copilot.can_create),
  };
}
export function canSee(a: Account, k: Section) {
  return (
    !!k &&
    (a.preview === true ||
      (a.canView(k) &&
        (k === 'nexus' ||
          a.auth?.authMe?.permissions[k === 'customers' ? 'crm' : k]?.can_view === true)))
  );
}
export const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
export function validWorkflow(w: Workflow, workspace: string) {
  return (
    idOK(workspace) &&
    w?.workspace_id === workspace &&
    payloadScoped(w, workspace) &&
    idOK(w.id) &&
    typeof w.name === 'string' &&
    Object.hasOwn(titleFor, w.trigger_event) &&
    ['Active', 'Inactive', 'Draft'].includes(w.status) &&
    object(w.trigger_config) &&
    typeof w.requires_confirmation === 'boolean' &&
    (!w.trigger_config.to_status || typeof w.trigger_config.to_status === 'string') &&
    Array.isArray(w.conditions?.rules) &&
    ['AND', 'OR'].includes(w.conditions.logic) &&
    w.conditions.rules.every(
      (r) =>
        typeof r?.field === 'string' &&
        typeof r?.operator === 'string' &&
        typeof r?.value === 'string'
    ) &&
    [w.actions, w.else_actions].every(
      (list) =>
        Array.isArray(list) &&
        list.every(
          (a) =>
            a &&
            Object.hasOwn(nameFor, a.type) &&
            [
              a.description,
              a.title,
              a.severity,
              a.priority,
              a.notes,
              a.assigned_to,
              a.task_id,
              a.record_id,
              a.record_type,
            ].every((x) => x == null || typeof x === 'string') &&
            (a.due_in_days == null || Number.isInteger(a.due_in_days)) &&
            (!a.fields || object(a.fields))
        )
    )
  );
}
export function payloadScoped(v: unknown, ws: string, depth = 0): boolean {
  if (depth > 20) return false;
  if (Array.isArray(v)) return v.every((x) => payloadScoped(x, ws, depth + 1));
  if (!object(v)) return true;
  return (
    (!Object.hasOwn(v, 'workspace_id') || v.workspace_id === ws) &&
    Object.values(v).every((x) => payloadScoped(x, ws, depth + 1))
  );
}
export function validRun(e: Run, ws: string, wid?: string) {
  return (
    idOK(ws) &&
    e?.workspace_id === ws &&
    idOK(e.id) &&
    idOK(e.workflow_id) &&
    (!wid || e.workflow_id === wid) &&
    statuses.includes(e.status) &&
    typeof e.is_manual === 'boolean' &&
    typeof e.workflow_name === 'string' &&
    Object.hasOwn(titleFor, e.trigger_event) &&
    ['THEN', 'ELSE', 'NONE'].includes(e.branch_taken) &&
    typeof e.condition_matched === 'boolean' &&
    (e.error_message == null || typeof e.error_message === 'string') &&
    object(e.trigger_payload) &&
    payloadScoped(e.trigger_payload, ws) &&
    Array.isArray(e.action_results) &&
    e.action_results.every(
      (a) =>
        typeof a?.type === 'string' &&
        typeof a?.status === 'string' &&
        (!a.record_id || idOK(a.record_id))
    ) &&
    payloadScoped(e.action_results, ws)
  );
}
export function requireScope(ok: unknown): asserts ok {
  if (!ok)
    throw new Error(
      'The returned records could not be verified for this workspace. Refresh before continuing.'
    );
}
export function when(s: string | null) {
  if (!s || Number.isNaN(Date.parse(s))) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(s));
}
export function fieldLabel(s: string) {
  return s
    .split('.')
    .at(-1)!
    .replaceAll('_', ' ')
    .replace(/^./, (v) => v.toUpperCase());
}
export function describe(r: Rule, meta: Catalog) {
  const op = meta.operators.find((o) => o.id === r.operator)?.label.toLowerCase() ?? r.operator;
  return [
    fieldLabel(r.field),
    r.operator === 'in' ? 'in' : op,
    r.operator.startsWith('is_') ? '' : r.value,
  ]
    .join(' ')
    .trim();
}
export function actionHint(a: AutomationAction) {
  if (a.type === 'create_task' || a.type === 'create_follow_up') {
    const d = a.due_in_days ?? 2;
    return [
      a.type === 'create_task' ? a.priority : 'CRM',
      d === 0 ? 'Due today' : 'Due in ' + d + (d === 1 ? ' day' : ' days'),
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (a.type === 'send_notification') return (a.severity || 'Medium') + ' severity';
  if (a.type === 'assign_task') return 'Tasks';
  return fieldLabel(a.record_type || 'record');
}
export function validateInput(w: AutomationWorkflowInput, meta: Catalog) {
  if (!w.name.trim() || w.name.length > 200) return 'Provide a workflow name up to 200 characters.';
  if (!meta.triggers.some((t) => t.id === w.trigger_event)) return 'Choose an available trigger.';
  if (w.status === 'Active' && !w.actions.length) return 'Add a Then action before activation.';
  for (const r of w.conditions?.rules ?? []) {
    if (!r.field.trim() || r.field.length > 120 || !meta.operators.some((o) => o.id === r.operator))
      return 'Check the condition field and operator.';
    if (!r.operator.startsWith('is_') && !r.value.trim())
      return 'Enter a comparison value for each condition.';
  }
  for (const a of [...w.actions, ...(w.else_actions ?? [])]) {
    if (!meta.actions.some((b) => b.id === a.type)) return 'Choose a supported action.';
    if (
      ['create_task', 'create_follow_up', 'send_notification'].includes(a.type) &&
      !a.title?.trim()
    )
      return 'Add a title to each task, reminder or alert.';
    if (
      a.due_in_days != null &&
      (!Number.isInteger(a.due_in_days) || a.due_in_days < 0 || a.due_in_days > 365)
    )
      return 'Days until due must be a whole number from 0 to 365.';
    if (
      (a.type === 'assign_task' && !a.assigned_to) ||
      [a.assigned_to, a.task_id, a.record_id].some((v) => v && !idOK(v))
    )
      return 'Check the assignee and record UUIDs.';
    if (
      a.type === 'update_record' &&
      (!a.record_type ||
        !a.fields ||
        !Object.keys(a.fields).length ||
        Object.keys(a.fields).some((k) => !k.trim()))
    )
      return 'Provide fields for the record update.';
  }
  return '';
}
// Compare finite decimal strings without rounding money through Number.
// The local check takes scalar text only. Execution is always server-owned.
function decimal(text: string) {
  const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i.exec(text);
  if (!match) return null;
  const [, sign, whole = '', part = '', fraction = '', exponent = '0'] = match;
  const digits = (whole + part + fraction).replace(/^0+/, '');
  if (!digits) return { sign: 0, len: 0n, digits: '0' };
  const len = BigInt(digits.length - part.length - fraction.length) + BigInt(exponent);
  return { sign: sign === '-' ? -1 : 1, len, digits: digits.replace(/0+$/, '') };
}
function compare(left: string, right: string) {
  const a = decimal(left),
    b = decimal(right);
  if (!a || !b) return null;
  if (a.sign !== b.sign) return a.sign - b.sign;
  return (
    a.sign *
    (a.len !== b.len
      ? a.len > b.len
        ? 1
        : -1
      : a.digits === b.digits
        ? 0
        : a.digits > b.digits
          ? 1
          : -1)
  );
}
export function checkRule(r: Rule, input: string) {
  const a = input.trim().toLowerCase(),
    b = r.value.trim().toLowerCase();
  const order = compare(a, b);
  switch (r.operator) {
    case 'is_empty':
      return !a;
    case 'is_not_empty':
      return !!a;
    case 'equals':
      return order === null ? a === b : order === 0;
    case 'not_equals':
      return order === null ? a !== b : order !== 0;
    case 'contains':
      return a.includes(b);
    case 'not_contains':
      return !a.includes(b);
    case 'in':
      return b.split(',').some((x) => !!x.trim() && x.trim() === a);
    case 'greater_than':
      return order !== null && order > 0;
    case 'greater_or_equal':
      return order !== null && order >= 0;
    case 'less_than':
      return order !== null && order < 0;
    case 'less_or_equal':
      return order !== null && order <= 0;
    default:
      throw Error('Unsupported comparison');
  }
}
export function evaluate(w: Workflow, values: Map<string, string>) {
  const checks = w.conditions.rules.map((r) => checkRule(r, values.get(r.field) ?? ''));
  const matched =
    !checks.length || (w.conditions.logic === 'OR' ? checks.some(Boolean) : checks.every(Boolean));
  const actions = matched ? w.actions : w.else_actions;
  return { checks, matched, actions, branch: !actions.length ? 'NONE' : matched ? 'THEN' : 'ELSE' };
}
export function safeInputs(w: Workflow, e: Run | undefined, a: Account) {
  const fields = [...new Set(w.conditions.rules.map((r) => r.field))];
  const root = w.trigger_event.split('.')[0];
  // Never lift arbitrary manual payloads, private fields or linked module labels.
  return new Map(
    fields.map((field) => {
      const [k, f, ...more] = field.split('.');
      const group = e?.trigger_payload[k];
      if (
        !e ||
        e.is_manual ||
        e.trigger_event !== w.trigger_event ||
        e.workflow_id !== w.id ||
        k !== root ||
        more.length ||
        !canSee(a, sourceModule(w.trigger_event)) ||
        !object(group) ||
        group.workspace_id !== w.workspace_id ||
        ![
          'status',
          'priority',
          'balance_due',
          'total_amount',
          'estimated_value',
          'due_date',
          'progress_percentage',
          'customer_type',
        ].includes(f)
      )
        return [field, ''];
      const v = group[f];
      return [field, typeof v === 'number' || typeof v === 'string' ? String(v) : ''];
    })
  );
}
export interface Link {
  label: string;
  hash: string;
}
export function sourceLinks(e: Run, a: Account): Link[] {
  if (e.is_manual || !validRun(e, e.workspace_id)) return [];
  const kind = e.trigger_event.split('.')[0],
    section = sourceModule(e.trigger_event);
  const record = e.trigger_payload[kind];
  if (
    !canSee(a, section) ||
    !object(record) ||
    !idOK(record.id) ||
    // The scoped due-check query selects follow_up.id but omits workspace_id.
    (record.workspace_id !== e.workspace_id &&
      !(e.trigger_event === 'follow_up.due' && !Object.hasOwn(record, 'workspace_id'))) ||
    (e.trigger_payload[kind + '_id'] != null && e.trigger_payload[kind + '_id'] !== record.id)
  )
    return [];
  const label: Record<string, string> = {
    invoice: 'Open invoice',
    follow_up: 'Open CRM reminder',
    project: 'Open project',
    customer: 'Open customer',
    lead: 'Open deal',
    task: 'Open task',
  };
  const links = [
    {
      label: label[kind],
      hash: '#' + section + '?' + (kind === 'follow_up' ? 'followUp' : 'record') + '=' + record.id,
    },
  ];
  if (kind === 'invoice') {
    if (canSee(a, 'nexus'))
      links.push({ label: 'Business Nexus', hash: '#nexus?invoice=' + record.id });
    if (canSee(a, 'pulse'))
      links.push({ label: 'Business Pulse', hash: '#pulse?invoice=' + record.id });
  }
  return links;
}
export function resultLink(r: AutomationActionResult, a: Account): Link | undefined {
  if (r.status !== 'completed' || !idOK(r.record_id)) return;
  if (['create_task', 'assign_task'].includes(r.type) && canSee(a, 'tasks'))
    return { label: 'Open task', hash: '#tasks?record=' + r.record_id };
  if (r.type === 'create_follow_up' && canSee(a, 'customers'))
    return { label: 'Open follow-up', hash: '#customers?followUp=' + r.record_id };
  if (r.type === 'send_notification' && r.persisted_to_pulse && canSee(a, 'pulse'))
    return { label: 'Business Pulse', hash: '#pulse' };
  // update_record does not return a target type. Do not infer one from mutable configuration.
}
export function question(w: Workflow, e?: Run) {
  const name = w.name.replace(/[\r\n]/g, ' ').slice(0, 160);
  const state = e
    ? ' The recorded outcome was ' + e.status + ' on branch ' + e.branch_taken + '.'
    : '';
  return (
    'The workflow “' +
    name +
    '” uses ' +
    titleFor[w.trigger_event].toLowerCase() +
    '.' +
    state +
    ' What should I check in the available business records before following up? Flag anything you cannot verify.'
  );
}
