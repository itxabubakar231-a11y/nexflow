import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Activity, AlertTriangle, Play, RefreshCw, MessageSquareText } from 'lucide-react';
import { Dialog } from '../components/Dialog';
import { RevenueTrend } from '../modules/dashboard/RevenueTrend';
import type { useCopilot } from '../hooks/useCopilot';
import { useDashboardOverview } from '../hooks/useDashboardOverview';
import { usePulseHealth, type HealthState } from '../hooks/usePulseHealth';
import { WorkspaceShell } from '../layouts/DashboardLayout';
import { useAccount, type Account, type Navigate } from '../layouts/workspace';
import { CopilotRail } from '../modules/copilot/CopilotRail';
import { AttentionAlertsPanel } from '../modules/dashboard/AttentionAlertsPanel';
import { Metrics } from '../modules/dashboard/Metrics';
import { PulsePanel } from '../modules/dashboard/PulsePanel';
import { QuickActionsBar, type QuickActions } from '../modules/dashboard/QuickActionsBar';
import { RecentActivityPanel } from '../modules/dashboard/RecentActivityPanel';
import type { DashboardOverviewResponse } from '../types/api';

interface DashboardPageProps extends QuickActions {
  onNavigate: Navigate;
  chat: ReturnType<typeof useCopilot>;
}

export function DashboardPage(props: DashboardPageProps) {
  const account = useAccount();
  const { data, isLoading, error, refresh } = useDashboardOverview();
  const pulse = usePulseHealth(account.canView('pulse'));
  const connected = data?.data_status.database_connected && data.data_status.mode === 'live';
  return (
    <CommandCenter
      {...props}
      account={account}
      pulse={pulse}
      loading={isLoading}
      data={connected && !error ? data : undefined}
      problem={
        error || (!connected && data ? data.data_status.message || 'Workspace unavailable.' : '')
      }
      refresh={() => {
        refresh();
        pulse.refresh();
      }}
    />
  );
}

interface CenterProps extends DashboardPageProps {
  account: Account;
  data?: DashboardOverviewResponse;
  pulse: HealthState;
  loading?: boolean;
  problem?: string;
  refresh: () => void;
  previewQuestions?: string[];
}

const desktopQuery = '(min-width: 1200px)';

export function CommandCenter({
  account,
  onNavigate: navigate,
  data,
  chat,
  pulse,
  loading = false,
  problem,
  refresh,
  previewQuestions,
  ...actions
}: CenterProps) {
  const [desktop, setDesktop] = useState(() => matchMedia(desktopQuery).matches);
  const [open, setOpen] = useState(desktop);
  const reduced = useReducedMotion();
  const hour = new Date().getHours();
  const greeting =
    account.preview || hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = account.name.split(/\s+/)[0];
  const { canView } = account;
  const showRail = open && canView('copilot');
  const feed = { loading, unavailable: !data, navigate, account };
  const flags = account.auth;
  const status = !flags
    ? ''
    : !flags.isAuthConfigured
      ? 'Supabase sign-in is not configured.'
      : flags.workspaceSyncStatus === 'backend_pending'
        ? 'Workspace permission sync is pending.'
        : flags.workspaceSyncStatus === 'error'
          ? 'Workspace permission sync failed.'
          : '';
  useEffect(() => {
    const mq = matchMedia(desktopQuery);
    function adjust() {
      setDesktop(mq.matches);
      setOpen(mq.matches);
    }
    mq.addEventListener('change', adjust);
    return () => mq.removeEventListener('change', adjust);
  }, []);

  function ask() {
    setOpen(true);
    requestAnimationFrame(() => {
      const input = chat.textareaRef.current;
      if (input && !input.disabled) input.focus();
      else document.querySelector<HTMLElement>('[aria-label="Open full Copilot"]')?.focus();
    });
  }

  const rail = (
    <CopilotRail
      {...{ account, navigate, data, chat, previewQuestions }}
      health={pulse.health}
      close={() => {
        setOpen(false);
        document.getElementById('nf-ask')?.focus();
      }}
    />
  );

  return (
    <WorkspaceShell
      activeNav="dashboard"
      onNavigate={navigate}
      account={account}
      health={pulse.health}
      alerts={data?.attention_alerts}
      alertStatus={loading ? 'Loading notifications…' : problem}
    >
      <div className={'nf-dashboard' + (showRail && desktop ? ' with-rail' : '')}>
        <div className="nf-center">
          <header className="nf-welcome">
            <div>
              <div className="nf-eyebrow">Founder Command Center</div>
              <h1>
                {greeting}
                {firstName && (
                  <>
                    , <em>{firstName}</em>
                  </>
                )}
                .
              </h1>
              <p>
                {account.preview
                  ? 'Design preview · Sample data'
                  : new Intl.DateTimeFormat('en-US', {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    }).format(new Date())}
              </p>
            </div>
            <div className="nf-controls">
              {canView('copilot') && (
                <button
                  className="nf-button primary"
                  id="nf-ask"
                  onClick={ask}
                  aria-expanded={showRail}
                >
                  <MessageSquareText />
                  Ask AI Copilot
                </button>
              )}
              {canView('pulse') && (
                <button className="nf-button" onClick={() => navigate('pulse')}>
                  <Activity />
                  View Pulse
                </button>
              )}
              {canView('automation') && (
                <button className="nf-button" onClick={() => navigate('automation')}>
                  <Play />
                  Automate
                </button>
              )}
            </div>
          </header>
          {(problem || status) && (
            <div className="nf-warning" role="alert">
              <AlertTriangle />
              <div>
                {problem && (
                  <>
                    <strong>Dashboard unavailable</strong>
                    <p>{problem}</p>
                  </>
                )}
                {status && <p>{status}</p>}
              </div>
              {problem && (
                <button className="nf-button" onClick={refresh}>
                  <RefreshCw />
                  Retry
                </button>
              )}
            </div>
          )}
          <Metrics {...{ data, loading, navigate, account }} />
          <div className="nf-insights">
            <RevenueTrend data={data} loading={loading} />
            {canView('pulse') && (
              <PulsePanel pulse={pulse} refresh={refresh} open={() => navigate('pulse')} />
            )}
          </div>
          <div className="nf-lower">
            <QuickActionsBar actions={actions} account={account} navigate={navigate} />
            <AttentionAlertsPanel alerts={data?.attention_alerts ?? []} {...feed} />
            <RecentActivityPanel activities={data?.recent_activities ?? []} {...feed} />
          </div>
          {data && !account.preview && (
            <footer className="nf-update">
              <span>
                Updated{' '}
                {new Date(data.data_status.last_updated).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </span>
              <button className="nf-link" onClick={refresh}>
                <RefreshCw />
                Refresh
              </button>
            </footer>
          )}
        </div>
        <AnimatePresence initial={false}>
          {desktop && showRail && (
            <motion.div
              className="nf-rail-frame"
              key="rail"
              initial={{ opacity: 0, x: reduced ? 0 : 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: reduced ? 0 : 12 }}
              transition={{ duration: reduced ? 0 : 0.2, ease: 'easeOut' }}
            >
              {rail}
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {!desktop && showRail && (
            <Dialog
              title="AI Copilot"
              variant="rail-dialog"
              heading={false}
              onClose={() => setOpen(false)}
            >
              {rail}
            </Dialog>
          )}
        </AnimatePresence>
      </div>
    </WorkspaceShell>
  );
}
