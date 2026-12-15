// Isolated design entry. No session, network, API interception or production fallback.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Dialog } from './components/Dialog';
import { useCopilot } from './hooks/useCopilot';
import { destinations, type Account, type Section } from './layouts/workspace';
import { CommandCenter } from './pages/DashboardPage';
import type { DashboardOverviewResponse, PulseHealthScore } from './types/api';
import './styles/index.css';

const sample: Account = {
  name: 'Amina Shah',
  role: 'Founder',
  workspace: 'Startup Co.',
  preview: true,
  canView: (section) => section !== 'nexus',
  canCreate: () => true,
};
const now = Date.now();
const minutesAgo = (n: number) => new Date(now - n * 60000).toISOString();
const metrics: DashboardOverviewResponse = {
  total_customers: 36,
  active_projects: 7,
  monthly_revenue: 24850,
  monthly_expenses: 12400,
  unpaid_invoice_amount: 4200,
  pending_tasks: 12,
  comparisons: { monthly_revenue_change_pct: 12.4, monthly_expenses_change_pct: 2.5 },
  monthly_financial_summary: [6100, 11850, 13400, 16250, 22109, 24850].map((revenue, i) => ({
    revenue,
    expenses: [4200, 7400, 7100, 9320, 12100, 12400][i],
    month: '2026-' + String(i + 7).padStart(2, '0'),
    label: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][i] + ' 2026',
  })),
  sales_summary: {
    active_opportunities: 18,
    active_pipeline_value: 42600,
    won_opportunities: 12,
    won_deal_value: 32600,
  },
  projects_summary: {
    total_projects: 19,
    active_projects: 5,
    planning_projects: 1,
    on_hold_projects: 1,
    completed_projects: 12,
    delayed_projects: 2,
  },
  tasks_summary: {
    total_tasks: 56,
    pending_tasks: 12,
    todo_tasks: 7,
    in_progress_tasks: 3,
    in_review_tasks: 2,
    completed_tasks: 44,
    overdue_tasks: 4,
  },
  finance_summary: {
    total_revenue: 94559,
    total_expenses: 52520,
    net_profit: 42039,
    outstanding_invoice_amount: 4200,
    paid_invoices_count: 19,
    unpaid_invoices_count: 3,
    draft_invoices_count: 1,
    overdue_invoices_count: 3,
  },
  data_status: {
    database_configured: false,
    database_connected: false,
    mode: 'unconfigured',
    message: 'Design preview only',
    currency: 'USD',
    last_updated: minutesAgo(0),
  },
  attention_alerts: [
    {
      id: '1',
      module: 'Finance',
      category: 'financial',
      severity: 'high',
      title: 'Follow up on 3 overdue invoices',
      description: 'Review the outstanding balances before contacting customers.',
      due_date: null,
    },
    {
      id: '2',
      module: 'Projects',
      category: 'projects',
      severity: 'medium',
      title: 'Review mobile app delivery',
      description: 'Confirm the next delivery date with the project owner.',
      due_date: null,
    },
    {
      id: '3',
      module: 'Tasks',
      category: 'tasks',
      severity: 'low',
      title: 'Prepare cash flow report',
      description: 'Check the latest payments and expenses.',
      due_date: null,
    },
    {
      id: '4',
      module: 'Customers',
      category: 'crm',
      severity: 'low',
      title: 'Review new website leads',
      description: 'Review priority leads before the sales meeting.',
      due_date: null,
    },
  ],
  recent_activities: [
    {
      id: '1',
      type: 'invoice',
      title: 'Invoice INV-2048 sent to Techspiral Ltd.',
      module: 'Finance',
      description: 'Invoice issued for the website project.',
      timestamp: minutesAgo(2),
    },
    {
      id: '2',
      type: 'lead',
      title: 'New lead added · Horizon Labs',
      module: 'Customers',
      description: 'Website inquiry recorded.',
      timestamp: minutesAgo(18),
    },
    {
      id: '3',
      type: 'project',
      title: 'Website Redesign moved to In Progress',
      module: 'Projects',
      description: 'Project status changed from Planning.',
      timestamp: minutesAgo(42),
    },
    {
      id: '4',
      type: 'payment',
      title: 'Payment of $4,200 from Vertex Co.',
      module: 'Finance',
      description: 'Payment recorded on an existing invoice.',
      timestamp: minutesAgo(60),
    },
  ],
};
const health: PulseHealthScore = {
  score: 82,
  max_score: 100,
  band: 'Healthy',
  summary: 'Revenue is up 12.4% this month. Follow up on three overdue invoices.',
  pillars: [
    {
      key: 'financial',
      label: 'Financial Health',
      score: 19,
      max_score: 25,
      status: 'Attention Needed',
      factors: ['Three invoices are overdue.'],
    },
    {
      key: 'projects',
      label: 'Project Delivery',
      score: 20,
      max_score: 25,
      status: 'Healthy',
      factors: ['Two projects are behind schedule.'],
    },
    {
      key: 'tasks',
      label: 'Task Execution',
      score: 20,
      max_score: 25,
      status: 'Healthy',
      factors: ['Four tasks are overdue.'],
    },
    {
      key: 'sales_crm',
      label: 'Pipeline & CRM',
      score: 23,
      max_score: 25,
      status: 'Healthy',
      factors: ['Eighteen active opportunities.'],
    },
  ],
};
const questions = [
  'Which invoices are overdue?',
  'Which projects need attention?',
  'Compare revenue and expenses.',
  'What tasks should I prioritize?',
];

function Preview() {
  const chat = useCopilot(false);
  const [target, setTarget] = useState<Section | null>(null);
  function visit(id: Section) {
    if (id === 'dashboard') window.scrollTo(0, 0);
    else setTarget(id);
  }
  return (
    <>
      <CommandCenter
        data={metrics}
        account={sample}
        pulse={{ health }}
        onNavigate={visit}
        chat={chat}
        previewQuestions={questions}
        refresh={() => location.reload()}
        onQuickAddCustomer={() => visit('customers')}
        onQuickCreateInvoice={() => visit('finance')}
        onQuickCreateProject={() => visit('projects')}
        onQuickCreateTask={() => visit('tasks')}
      />
      {target && (
        <Dialog title={destinations[target][0]} onClose={() => setTarget(null)}>
          <p className="nf-note">
            This design preview only includes the dashboard. Open the application to use this module
            with workspace data.
          </p>
          {import.meta.env.DEV && (
            <a className="nf-button primary" href={'/#' + target}>
              Open application
            </a>
          )}
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Preview />);
