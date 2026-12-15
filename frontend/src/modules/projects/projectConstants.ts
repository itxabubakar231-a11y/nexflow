import type { ProjectPriority, ProjectStatus } from '../../types/api';

export const PROJECT_STATUSES: ProjectStatus[] = [
  'Planning',
  'In Progress',
  'On Hold',
  'Completed',
];

export const PROJECT_PRIORITIES: ProjectPriority[] = [
  'Low',
  'Medium',
  'High',
  'Urgent',
];

export const PROJECT_STATUS_BADGE: Record<ProjectStatus, string> = {
  Planning: 'bg-[#7C6CF2]/12 text-[#7C6CF2] border-[#7C6CF2]/25',
  'In Progress': 'bg-[#2563EB]/10 text-[#2563EB] border-[#2563EB]/20',
  'On Hold': 'bg-amber-50 text-amber-700 border-amber-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export const PROJECT_PRIORITY_BADGE: Record<ProjectPriority, string> = {
  Low: 'bg-slate-100 text-slate-600 border-slate-200',
  Medium: 'bg-[#22C7D6]/12 text-[#0E9AA8] border-[#22C7D6]/30',
  High: 'bg-amber-50 text-amber-700 border-amber-200',
  Urgent: 'bg-rose-50 text-rose-700 border-rose-200',
};
