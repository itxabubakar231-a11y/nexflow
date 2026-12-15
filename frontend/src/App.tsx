import { useCopilot } from './hooks/useCopilot';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from './contexts/AuthContext';
import { DashboardLayout, type ActiveNavSection } from './layouts/DashboardLayout';
import type { AuthViewMode } from './pages/AuthPage';
import { Brand } from './components/Brand';
import { DashboardPage } from './pages/DashboardPage';

const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const BusinessAnalyticsPage = lazy(() =>
  import('./pages/BusinessAnalyticsPage').then((m) => ({ default: m.BusinessAnalyticsPage }))
);
const BusinessPulsePage = lazy(() =>
  import('./pages/BusinessPulsePage').then((m) => ({ default: m.BusinessPulsePage }))
);
const BusinessNexusPage = lazy(() =>
  import('./pages/BusinessNexusPage').then((m) => ({ default: m.BusinessNexusPage }))
);
const CopilotPage = lazy(() =>
  import('./pages/CopilotPage').then((m) => ({ default: m.CopilotPage }))
);
const CrmPage = lazy(() => import('./pages/CrmPage').then((m) => ({ default: m.CrmPage })));
const FinancePage = lazy(() =>
  import('./pages/FinancePage').then((m) => ({ default: m.FinancePage }))
);
const ProjectsPage = lazy(() =>
  import('./pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage }))
);
const SalesPipelinePage = lazy(() =>
  import('./pages/SalesPipelinePage').then((m) => ({ default: m.SalesPipelinePage }))
);
const TasksPage = lazy(() => import('./pages/TasksPage').then((m) => ({ default: m.TasksPage })));
const TeamManagementPage = lazy(() =>
  import('./pages/TeamManagementPage').then((m) => ({ default: m.TeamManagementPage }))
);
const WorkflowAutomationPage = lazy(() =>
  import('./pages/WorkflowAutomationPage').then((m) => ({ default: m.WorkflowAutomationPage }))
);

function getSectionFromHash(): ActiveNavSection {
  const baseHash = window.location.hash.split('?')[0];
  if (baseHash === '#customers') return 'customers';
  if (baseHash === '#sales') return 'sales';
  if (baseHash === '#projects') return 'projects';
  if (baseHash === '#tasks') return 'tasks';
  if (baseHash === '#finance') return 'finance';
  if (baseHash === '#analytics') return 'analytics';
  if (baseHash === '#nexus') return 'nexus';
  if (baseHash === '#pulse') return 'pulse';
  if (baseHash === '#copilot') return 'copilot';
  if (baseHash === '#automation') return 'automation';
  if (baseHash === '#team') return 'team';
  return 'dashboard';
}

function getAuthModeFromHash(): AuthViewMode | null {
  const hash = window.location.hash;
  const baseHash = hash.split('?')[0];
  if (baseHash === '#login') return 'login';
  if (baseHash === '#signup') return 'signup';
  if (baseHash === '#forgot-password') return 'forgot-password';
  if (baseHash === '#reset-password' || hash.includes('type=recovery')) {
    return 'reset-password';
  }
  return null;
}

function getInviteTokenFromUrl(): string {
  try {
    const searchToken = new URLSearchParams(window.location.search).get('invite');
    if (searchToken) return searchToken.trim();
    const hashQuery = window.location.hash.split('?')[1] ?? '';
    return new URLSearchParams(hashQuery).get('invite')?.trim() ?? '';
  } catch {
    return '';
  }
}

export function App() {
  const { user, activeWorkspaceId } = useAuth();
  return (
    <Suspense
      fallback={
        <div className="grid min-h-screen place-items-center" role="status">
          Loading workspace…
        </div>
      }
    >
      <WorkspaceApp key={(user?.id ?? 'anonymous') + '/' + (activeWorkspaceId ?? '')} />
    </Suspense>
  );
}

function WorkspaceApp() {
  const {
    isAuthConfigured,
    isInitializing,
    isRecoveryMode,
    user,
    canViewModule,
    authMe,
    workspaceSyncStatus,
    workspaceSyncError,
    refreshWorkspaceProfile,
    setActiveWorkspaceId,
    activeWorkspaceId,
    signOut,
  } = useAuth();
  const [logoutError, setLogoutError] = useState('');
  const waitingForProfile = isAuthConfigured && !!user && !authMe;
  const [activeSection, setActiveSection] = useState<ActiveNavSection>(getSectionFromHash);
  const [authRouteMode, setAuthRouteMode] = useState<AuthViewMode | null>(getAuthModeFromHash);
  const [inviteToken, setInviteToken] = useState<string>(getInviteTokenFromUrl);
  const [openAddCustomer, setOpenAddCustomer] = useState(false);
  const [openCreateProject, setOpenCreateProject] = useState(false);
  const [openCreateTask, setOpenCreateTask] = useState(false);
  const [openCreateInvoice, setOpenCreateInvoice] = useState(false);

  useEffect(() => {
    const onHashChange = () => {
      setActiveSection(getSectionFromHash());
      setAuthRouteMode(getAuthModeFromHash());
      const nextInvite = getInviteTokenFromUrl();
      if (nextInvite) {
        setInviteToken(nextInvite);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (user && !isRecoveryMode && authRouteMode && authRouteMode !== 'reset-password') {
      setAuthRouteMode(null);
      window.location.hash = '#dashboard';
    }
  }, [authRouteMode, isRecoveryMode, user]);

  const handleNavigate = useCallback((section: ActiveNavSection) => {
    setAuthRouteMode(null);
    setActiveSection(section);
    window.location.hash = `#${section}`;
  }, []);

  const handleAuthModeChange = useCallback((mode: AuthViewMode) => {
    setAuthRouteMode(mode);
    window.location.hash = `#${mode}`;
  }, []);

  const handleQuickAddCustomer = useCallback(() => {
    setOpenAddCustomer(true);
    handleNavigate('customers');
  }, [handleNavigate]);

  const handleQuickCreateProject = useCallback(() => {
    setOpenCreateProject(true);
    handleNavigate('projects');
  }, [handleNavigate]);

  const handleQuickCreateTask = useCallback(() => {
    setOpenCreateTask(true);
    handleNavigate('tasks');
  }, [handleNavigate]);

  const handleQuickCreateInvoice = useCallback(() => {
    setOpenCreateInvoice(true);
    handleNavigate('finance');
  }, [handleNavigate]);

  const chat = useCopilot(
    !isInitializing &&
      !waitingForProfile &&
      !isRecoveryMode &&
      !authRouteMode &&
      (!isAuthConfigured || !!user) &&
      (activeSection === 'copilot' ||
        (activeSection === 'dashboard' && canViewModule('dashboard'))) &&
      canViewModule('copilot'),
    authMe?.permissions.copilot?.can_create ?? true
  );

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeSection]);

  if (isAuthConfigured && isInitializing) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--canvas)] text-[var(--forest)]">
        <Brand />
        <div role="status" className="mt-4 flex items-center gap-2 text-sm font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--emerald)]" aria-hidden="true" />
          Restoring your NexFlow session…
        </div>
      </div>
    );
  }

  if (isRecoveryMode || (isAuthConfigured && user && authRouteMode === 'reset-password')) {
    return (
      <AuthPage
        initialMode="reset-password"
        initialInviteToken={inviteToken}
        onModeChange={handleAuthModeChange}
      />
    );
  }

  if (isAuthConfigured && !user) {
    return (
      <AuthPage
        initialMode={authRouteMode ?? (inviteToken ? 'signup' : 'login')}
        initialInviteToken={inviteToken}
        onModeChange={handleAuthModeChange}
      />
    );
  }

  if (!isAuthConfigured && authRouteMode !== null) {
    return (
      <AuthPage
        initialMode={authRouteMode}
        initialInviteToken={inviteToken}
        onModeChange={handleAuthModeChange}
        onContinueToWorkspace={() => handleNavigate('dashboard')}
      />
    );
  }

  if (waitingForProfile) {
    const loading = workspaceSyncStatus === 'syncing' || workspaceSyncStatus === 'idle';
    return (
      <main className="grid min-h-svh place-items-center bg-[var(--canvas)] p-6 text-[var(--forest)]">
        <div className="max-w-md space-y-5">
          <Brand />
          {loading ? (
            <p role="status" className="flex items-center gap-2">
              <Loader2 className="animate-spin" size={18} /> Checking workspace access…
            </p>
          ) : (
            <>
              <h1 className="text-2xl font-medium">Workspace unavailable</h1>
              <p role="alert">
                {logoutError ||
                  workspaceSyncError ||
                  'The workspace authentication endpoint is unavailable. Check the backend version and API URL.'}
              </p>
              <div className="flex flex-wrap items-center gap-5 text-sm">
                <button
                  className="nf-button primary"
                  onClick={() => void refreshWorkspaceProfile()}
                >
                  Retry
                </button>
                {activeWorkspaceId && (
                  <button onClick={() => setActiveWorkspaceId('')}>
                    Clear workspace selection
                  </button>
                )}
                <button
                  onClick={() =>
                    void signOut().catch(() =>
                      setLogoutError('Could not sign out. Check your connection and try again.')
                    )
                  }
                >
                  Sign out
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    );
  }

  if (activeSection === 'nexus') {
    return <BusinessNexusPage onNavigate={handleNavigate} onAsk={(prompt) => {
      chat.attachInsight(null);
      chat.setInputValue(prompt);
      handleNavigate('copilot');
    }} />;
  }

  const rbacKey = activeSection === 'customers' ? 'crm' : activeSection;
  if (!canViewModule(rbacKey)) {
    return (
      <DashboardLayout activeNav="dashboard" onNavigate={handleNavigate}>
        <div className="mx-auto mt-12 max-w-lg rounded-lg border border-nf-muted/15 bg-white p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-nf-ink">
            Access restricted by workspace permissions
          </h2>
          <p className="mt-2 text-sm text-nf-muted">
            Your current role does not have view access to this module. Contact a workspace Owner or
            Admin if you need access.
          </p>
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-nf-action px-4 py-2 text-xs font-semibold text-white hover:bg-nf-active"
          >
            Return to Dashboard
          </button>
        </div>
      </DashboardLayout>
    );
  }

  const effectiveSection = activeSection;

  if (effectiveSection === 'customers') {
    return (
      <CrmPage
        onNavigate={handleNavigate}
        openAddCustomerOnMount={openAddCustomer}
        onHandledInitialAction={() => setOpenAddCustomer(false)}
      />
    );
  }

  if (effectiveSection === 'sales') {
    return <SalesPipelinePage onNavigate={handleNavigate} />;
  }

  if (effectiveSection === 'projects') {
    return (
      <ProjectsPage
        onNavigate={handleNavigate}
        openCreateOnMount={openCreateProject}
        onHandledInitialAction={() => setOpenCreateProject(false)}
      />
    );
  }

  if (effectiveSection === 'tasks') {
    return (
      <TasksPage
        onNavigate={handleNavigate}
        openCreateOnMount={openCreateTask}
        onHandledInitialAction={() => setOpenCreateTask(false)}
      />
    );
  }

  if (effectiveSection === 'finance') {
    return (
      <FinancePage
        onNavigate={handleNavigate}
        openCreateInvoiceOnMount={openCreateInvoice}
        onHandledInitialAction={() => setOpenCreateInvoice(false)}
      />
    );
  }

  if (effectiveSection === 'analytics') {
    return <BusinessAnalyticsPage onNavigate={handleNavigate} />;
  }

  if (effectiveSection === 'pulse') {
    return (
      <BusinessPulsePage
        onNavigate={handleNavigate}
        onInspect={chat.attachInsight}
        initialAlert={chat.linked?.alert.id}
      />
    );
  }

  if (effectiveSection === 'copilot') {
    return <CopilotPage chat={chat} onNavigate={handleNavigate} />;
  }

  if (effectiveSection === 'automation') {
    return <WorkflowAutomationPage onNavigate={handleNavigate} onAsk={(prompt) => {
      chat.attachInsight(null);
      chat.setInputValue(prompt);
      handleNavigate('copilot');
    }} />;
  }

  if (effectiveSection === 'team') {
    return <TeamManagementPage onNavigate={handleNavigate} />;
  }

  return (
    <DashboardPage
      chat={chat}
      onNavigate={handleNavigate}
      onQuickAddCustomer={handleQuickAddCustomer}
      onQuickCreateProject={handleQuickCreateProject}
      onQuickCreateTask={handleQuickCreateTask}
      onQuickCreateInvoice={handleQuickCreateInvoice}
    />
  );
}

export default App;
