import { destinations, type Account } from '../../layouts/workspace';
import type { Invoice, PulseAlert, PulseOverviewResponse } from '../../types/api';

export type Insight = { alert: PulseAlert; currency: string; scanned: string };
export type InvoiceSummary = Pick<
  Invoice,
  | 'id'
  | 'workspace_id'
  | 'invoice_number'
  | 'company_name'
  | 'customer_name'
  | 'status'
  | 'total_amount'
  | 'paid_amount'
  | 'balance_due'
  | 'due_date'
  | 'is_overdue'
>;
export interface ReviewData {
  pulse: PulseOverviewResponse;
  invoice: InvoiceSummary;
  questions: string[];
}
export const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Only Pulse supplies typed record IDs. Copilot evidence is module-level.
export function sourceFor(alert: PulseAlert, account: Account) {
  const section = alert.module_section;
  if (!Object.hasOwn(destinations, section) || !account.canView(section)) return null;
  if (account.auth?.activeWorkspaceId && account.auth.activeWorkspaceId !== alert.workspace_id)
    return null;
  const record = alert.record_id;
  const valid = record && uuidPattern.test(record);
  const kinds: Record<string, string> = {
    finance: 'invoice',
    projects: 'project',
    tasks: 'task',
    sales: 'lead',
    customers: 'follow_up',
  };
  const kind = kinds[section];
  const direct = valid && !!kind && kind === alert.record_type;
  const query = direct
    ? '?' + (kind === 'follow_up' ? 'followUp' : 'record') + '=' + encodeURIComponent(record)
    : '';
  const label = direct
    ? ({ lead: 'deal', follow_up: 'follow-up' }[kind] ?? kind)
    : destinations[section][0];
  return { section, label, hash: '#' + section + query, recordId: direct ? record : null };
}
export function alertQuestions(a: PulseAlert) {
  const label = (a.record_label || a.title).replace(/[\r\n]/g, ' ').slice(0, 140);
  const record =
    a.record_type === 'workspace'
      ? 'monthly spending'
      : (a.record_type === 'follow_up' ? 'the follow-up' : (a.record_type ?? 'record')) +
        ' ' +
        label;
  const focus =
    a.record_type === 'invoice'
      ? 'How much has been paid on invoice ' + label + ', and what is still due?'
      : 'What do the ' + destinations[a.module_section][0] + ' records show about ' + record + '?';
  return [
    focus,
    'What should I check before following up on ' + record + '?',
    'How does ' + record + ' affect current priorities?',
  ];
}
export const severityOrder = ['Critical', 'High', 'Medium', 'Low'] as const;
