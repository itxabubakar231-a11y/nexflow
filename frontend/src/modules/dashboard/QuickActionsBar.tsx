import {
  ChartNoAxesColumn,
  FileText,
  Layers,
  SquareCheck,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { Account, Navigate, Section } from '../../layouts/workspace';

export interface QuickActions {
  onQuickAddCustomer: () => void;
  onQuickCreateProject: () => void;
  onQuickCreateTask: () => void;
  onQuickCreateInvoice: () => void;
}

export function QuickActionsBar({
  actions,
  navigate,
  account,
}: {
  actions: QuickActions;
  navigate: Navigate;
  account: Account;
}) {
  const items: [Section, string, LucideIcon, (() => void)?][] = [
    ['customers', 'Add Customer', Users, actions.onQuickAddCustomer],
    ['finance', 'Create Invoice', FileText, actions.onQuickCreateInvoice],
    ['projects', 'New Project', Layers, actions.onQuickCreateProject],
    ['tasks', 'Create Task', SquareCheck, actions.onQuickCreateTask],
    ['automation', 'Open Automation', Zap],
    ['analytics', 'View Analytics', ChartNoAxesColumn],
  ];
  const allowed = items.filter(([id, , , create]) =>
    create ? account.canCreate(id) : account.canView(id)
  );
  return (
    <section className="nf-card nf-actions">
      <h2>Quick Actions</h2>
      {!allowed.length && <p>No shortcuts for your role.</p>}
      <div>
        {allowed.map(([id, label, Icon, create]) => (
          <button key={id} onClick={create ?? (() => navigate(id))}>
            <Icon />
            <span>
              {label.split(' ')[0]}
              <br />
              {label.split(' ')[1]}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
