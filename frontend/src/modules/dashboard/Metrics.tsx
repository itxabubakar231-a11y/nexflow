import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Database,
  Handshake,
  Info,
  Layers,
  SquareCheck,
} from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import { formatCurrency, formatInteger } from './formatters';
import type { DashboardOverviewResponse } from '../../types/api';
import type { Account, Navigate, Section } from '../../layouts/workspace';

export function Metrics({
  data,
  loading,
  navigate,
  account,
}: {
  data?: DashboardOverviewResponse;
  loading: boolean;
  navigate: Navigate;
  account: Account;
}) {
  const [details, setDetails] = useState(false);
  const money = (v?: number | null) => formatCurrency(v, data?.data_status.currency);
  const count = formatInteger;
  const {
    sales_summary: s,
    projects_summary: p,
    tasks_summary: t,
    finance_summary: f,
    comparisons: c,
  } = data ?? {};
  const delta = c?.monthly_revenue_change_pct;
  const cards = [
    {
      label: 'Revenue (MTD)',
      icon: Database,
      value: money(data?.monthly_revenue),
      badge: delta != null ? (delta > 0 ? '+' : '') + delta + '%' : '',
      note: delta == null ? 'Month to date' : 'vs last month',
      bad: (delta ?? 0) < 0,
    },
    {
      label: 'Active Deals',
      icon: Handshake,
      value: count(s?.active_opportunities),
      badge: s?.active_pipeline_value != null ? money(s.active_pipeline_value) : '',
      note: 'in pipeline',
    },
    {
      label: 'Open Projects',
      icon: Layers,
      value: count(data?.active_projects),
      badge: p?.active_projects != null ? count(p.active_projects) : '',
      note: 'in progress',
    },
    {
      label: 'Pending Tasks',
      icon: SquareCheck,
      value: count(data?.pending_tasks),
      badge: t?.overdue_tasks != null ? count(t.overdue_tasks) : '',
      note: 'overdue',
      bad: (t?.overdue_tasks ?? 0) > 0,
    },
  ];
  const groups: [Section, string, Record<string, string>][] = [
    [
      'finance',
      'Finance',
      {
        'Revenue this month': money(data?.monthly_revenue),
        'Expenses this month': money(data?.monthly_expenses),
        'Expense change':
          c?.monthly_expenses_change_pct != null ? c.monthly_expenses_change_pct + '%' : '—',
        'Unpaid balance': money(data?.unpaid_invoice_amount),
        'Total revenue': money(f?.total_revenue),
        'Total expenses': money(f?.total_expenses),
        'Net profit': money(f?.net_profit),
        'Paid invoices': count(f?.paid_invoices_count),
        'Unpaid invoices': count(f?.unpaid_invoices_count),
        'Overdue invoices': count(f?.overdue_invoices_count),
        'Draft invoices': count(f?.draft_invoices_count),
      },
    ],
    [
      'sales',
      'Sales',
      {
        'Active pipeline': money(s?.active_pipeline_value),
        'Open deals': count(s?.active_opportunities),
        'Won deals': count(s?.won_opportunities),
        'Won value': money(s?.won_deal_value),
      },
    ],
    ['customers', 'Customers', { 'Total customers': count(data?.total_customers) }],
    [
      'projects',
      'Projects',
      {
        Total: count(p?.total_projects),
        'In progress': count(p?.active_projects),
        Planning: count(p?.planning_projects),
        'On hold': count(p?.on_hold_projects),
        Completed: count(p?.completed_projects),
        Delayed: count(p?.delayed_projects),
      },
    ],
    [
      'tasks',
      'Tasks',
      {
        Total: count(t?.total_tasks),
        Pending: count(t?.pending_tasks),
        'To do': count(t?.todo_tasks),
        'In progress': count(t?.in_progress_tasks),
        'In review': count(t?.in_review_tasks),
        Completed: count(t?.completed_tasks),
        Overdue: count(t?.overdue_tasks),
      },
    ],
  ];
  return (
    <section aria-label="Key metrics" className="nf-metrics" aria-busy={loading}>
      {cards.map(({ label, icon: Icon, value, badge, note, bad }, i) => (
        <button
          key={label}
          className="nf-card nf-metric"
          disabled={!data}
          onClick={() => setDetails(true)}
          title={data ? 'View all metrics' : undefined}
        >
          <span className="nf-metric-title">
            <Icon />
            {label}
            {i === 0 && <Info />}
          </span>
          {loading ? (
            <span className="nf-skeleton" />
          ) : (
            <>
              <strong className={value.length > 10 ? 'long-value' : ''}>{value}</strong>
              <span className={'nf-compare' + (bad ? ' negative' : '')}>
                {data && badge && (
                  <b>
                    {i === 0 && !!delta && (delta < 0 ? <ArrowDown /> : <ArrowUp />)}
                    {badge}
                  </b>
                )}
                {value === '—' ? 'Unavailable' : !badge && i > 0 ? 'Current total' : note}
              </span>
            </>
          )}
        </button>
      ))}
      {details && (
        <Dialog
          title="All workspace metrics"
          onClose={() => setDetails(false)}
          variant="metrics-dialog"
        >
          <p className="nf-note">
            Month to date uses recorded payments. Changes compare this month with last month. A dash
            means a value is unavailable.
          </p>
          {groups.map(([id, label, metrics]) => (
            <section key={id}>
              {account.canView(id) ? (
                <button className="nf-option" onClick={() => navigate(id)}>
                  {label}
                  <ChevronRight />
                </button>
              ) : (
                <h3>{label}</h3>
              )}
              <dl>
                {Object.entries(metrics).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </Dialog>
      )}
    </section>
  );
}
