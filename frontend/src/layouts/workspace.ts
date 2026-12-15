import {
  Activity,
  Network,
  ChartNoAxesColumn,
  CreditCard,
  House,
  Layers,
  Layers2,
  MessageSquareText,
  SquareCheckBig,
  TrendingUp,
  Users,
  UsersRound,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export const destinations = {
  dashboard: ['Dashboard', House],
  customers: ['Customers', Users],
  sales: ['Sales Pipeline', TrendingUp],
  projects: ['Projects', Layers],
  tasks: ['Tasks', SquareCheckBig],
  finance: ['Finance', CreditCard],
  analytics: ['Analytics', ChartNoAxesColumn],
  pulse: ['Business Pulse', Activity],
  nexus: ['Business Nexus', Network],
  copilot: ['AI Copilot', MessageSquareText],
  automation: ['Automation', Layers2],
  team: ['Team', UsersRound],
} as const;

export type Section = keyof typeof destinations;
export type Navigate = (section: Section) => void;
export const sections = Object.keys(destinations) as Section[];
export const groups: [string, Section[]][] = [
  ['Overview', sections.slice(0, 5)],
  ['Operations', ['finance', 'analytics']],
  ['Intelligence', ['pulse', 'nexus', 'copilot', 'automation']],
  ['Team & Assets', ['team']],
];

export function sourceSection(name: string): Section | undefined {
  const key = name.toLowerCase();
  return (
    sections.find((section) => [section, destinations[section][0].toLowerCase()].includes(key)) ??
    (
      {
        'financial management': 'finance',
        financial: 'finance',
        crm: 'customers',
        'sales & crm': 'sales',
      } as Record<string, Section>
    )[key]
  );
}

export interface Account {
  name: string;
  role: string;
  workspace: string;
  canView: (section: Section) => boolean;
  canCreate: (section: Section) => boolean;
  auth?: ReturnType<typeof useAuth>;
  preview?: boolean;
}

export function useAccount(): Account {
  const auth = useAuth();
  const { authMe, user, canViewModule } = auth;
  const metadata = user?.user_metadata;
  const moduleKey = (key: Section) => (key === 'customers' ? 'crm' : key);
  return {
    auth,
    name:
      authMe?.full_name ||
      (typeof metadata?.full_name === 'string' && metadata.full_name.trim()) ||
      '',
    role: authMe?.role || (user ? 'Signed in' : 'Not signed in'),
    workspace:
      authMe?.workspace_name ||
      (typeof metadata?.workspace_name === 'string' && metadata.workspace_name.trim()) ||
      'NexFlow',
    canView: (key) =>
      key === 'nexus'
        ? !!authMe?.authenticated &&
          ['finance', 'crm', 'sales', 'projects', 'tasks'].some(
            (k) => authMe.permissions[k]?.can_view === true
          )
        : canViewModule(moduleKey(key)),
    canCreate: (key) =>
      canViewModule(moduleKey(key)) && (authMe?.permissions[moduleKey(key)]?.can_create ?? true),
  };
}
