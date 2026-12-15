import type { TaskPriority, TaskStatus } from '../../types/api';

export const TASK_STATUSES: TaskStatus[] = [
  'Todo',
  'In Progress',
  'In Review',
  'Completed',
];

export const TASK_PRIORITIES: TaskPriority[] = [
  'Low',
  'Medium',
  'High',
  'Urgent',
];

export const TASK_STATUS_BADGE: Record<TaskStatus, string> = {
  Todo: 'bg-slate-100 text-slate-700 border-slate-200',
  'In Progress': 'bg-[#2563EB]/10 text-[#2563EB] border-[#2563EB]/25',
  'In Review': 'bg-[#7C6CF2]/12 text-[#7C6CF2] border-[#7C6CF2]/25',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export const TASK_PRIORITY_BADGE: Record<TaskPriority, string> = {
  Low: 'bg-slate-100 text-slate-600 border-slate-200',
  Medium: 'bg-[#22C7D6]/12 text-[#0E7490] border-[#22C7D6]/30',
  High: 'bg-amber-50 text-amber-700 border-amber-200',
  Urgent: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const TASK_COLUMN_ACCENT: Record<TaskStatus, string> = {
  Todo: 'border-t-slate-400',
  'In Progress': 'border-t-[#2563EB]',
  'In Review': 'border-t-[#7C6CF2]',
  Completed: 'border-t-emerald-500',
};
