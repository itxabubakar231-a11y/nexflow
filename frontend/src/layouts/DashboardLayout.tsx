import { useEffect, useState, type ReactNode } from 'react';
import {
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  LogIn,
  LogOut,
  Menu,
  PanelLeftOpen,
  Search,
  User,
  X,
  Zap,
} from 'lucide-react';
import { Brand } from '../components/Brand';
import { Dialog } from '../components/Dialog';
import { HealthRing } from '../modules/dashboard/HealthRing';
import { useDashboardOverview } from '../hooks/useDashboardOverview';
import type { AttentionAlertItem, PulseHealthScore } from '../types/api';
import { WorkspaceSearch } from './WorkspaceSearch';
import {
  destinations,
  groups,
  useAccount,
  type Account,
  type Section,
  type Navigate,
} from './workspace';

export type ActiveNavSection = Section;

interface LayoutProps {
  children: ReactNode;
  activeNav: Section;
  onNavigate: Navigate;
}

export function DashboardLayout(props: LayoutProps) {
  const account = useAccount();
  return <WorkspaceShell {...props} account={account} />;
}

type Panel = 'menu' | 'notifications' | 'workspace' | 'profile' | 'search' | 'shortcuts';

export function WorkspaceShell({
  children,
  activeNav,
  onNavigate,
  account,
  health,
  alerts,
  alertStatus,
}: LayoutProps & {
  account: Account;
  health?: PulseHealthScore | null;
  alerts?: AttentionAlertItem[];
  alertStatus?: string;
}) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('nf.nav.compact') === '1';
    } catch {
      return false;
    }
  });
  const [panel, setPanel] = useState<Panel | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { auth, workspace, name, role, canView, preview } = account;
  const isHome = activeNav === 'dashboard';
  const userLabel = name || auth?.user?.email || 'Account';
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  const extra = useDashboardOverview(!preview && !isHome && panel === 'notifications' && canView('dashboard'));
  const notices = alerts ?? extra.data?.attention_alerts ?? [];
  const state = isHome
    ? alertStatus
    : !canView('dashboard')
      ? 'Dashboard access required.'
      : extra.isLoading
        ? 'Loading notifications…'
        : extra.error ||
          (!extra.data?.data_status.database_connected ? 'Notifications unavailable.' : '');
  const close = () => setPanel(null);
  const go: Navigate = (id) => {
    close();
    onNavigate(id);
  };
  function toggleSidebar() {
    try {
      localStorage.setItem('nf.nav.compact', collapsed ? '0' : '1');
    } catch {
      /* Session-only */
    }
    setCollapsed(!collapsed);
  }
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open],[aria-modal=true]')
      ) {
        e.preventDefault();
        setPanel('search');
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  async function signOut() {
    if (!auth) return;
    setBusy(true);
    setError('');
    try {
      await auth.signOut();
      close();
      window.location.hash = '#login';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign out failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function sidebar(mobile = false) {
    const compact = collapsed && !mobile;
    return (
      <div className={'nf-menu' + (compact ? ' compact' : '')}>
        <button
          className="nf-logo-button"
          onClick={mobile ? close : toggleSidebar}
          aria-label={mobile ? 'Close navigation' : compact ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {compact ? (
            <PanelLeftOpen />
          ) : (
            <>
              <Brand />
              {mobile ? <X /> : <ChevronDown />}
            </>
          )}
        </button>
        <button
          className="nf-tenant"
          onClick={() => setPanel('workspace')}
          title={workspace}
          aria-label="Workspace settings"
        >
          <Building2 />
          {!compact && (
            <>
              <span>
                {workspace}
                <small>{preview ? 'Sample workspace' : 'Workspace'}</small>
              </span>
              <ChevronDown />
            </>
          )}
        </button>
        <nav aria-label="Primary navigation">
          {groups.map(([heading, items]) => {
            const visible = items.filter(canView);
            if (!visible.length && heading !== 'Team & Assets') return null;
            return (
              <div className="nf-group" key={heading}>
                {!compact && <div className="nf-group-title">{heading}</div>}
                {visible.map((id) => {
                  const [label, Icon] = destinations[id];
                  return (
                    <button
                      key={id}
                      aria-current={id === activeNav ? 'page' : undefined}
                      title={label}
                      aria-label={label}
                      onClick={() => go(id)}
                    >
                      <Icon />
                      {!compact && label}
                    </button>
                  );
                })}
                {heading === 'Team & Assets' && (
                  <button disabled title="Documents coming soon" aria-label="Documents coming soon">
                    <FileText />
                    {!compact && (
                      <>
                        Documents<small>Soon</small>
                      </>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </nav>
        {canView('pulse') && (
          <button
            className="nf-foot"
            onClick={() => go('pulse')}
            aria-label="View workspace health"
          >
            <HealthRing health={health} mini />
            {!compact && (
              <>
                <span>
                  Workspace Health
                  <small>
                    {health?.score != null
                      ? health.band
                      : isHome
                        ? 'Score unavailable'
                        : 'Open Business Pulse'}
                  </small>
                </span>
                <ChevronDown />
              </>
            )}
          </button>
        )}
      </div>
    );
  }
  const shortcuts: Section[] = ['copilot', 'pulse', 'automation', 'analytics'];
  const syncIssue =
    auth?.workspaceSyncStatus === 'backend_pending'
      ? 'Workspace sync pending'
      : auth?.workspaceSyncStatus === 'error'
        ? 'Workspace sync failed'
        : '';
  return (
    <div className={'nf-shell' + (collapsed ? ' nf-collapsed' : '') + (isHome ? ' nf-home' : '')}>
      <a
        className="nf-skip"
        href="#content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('content')?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="nf-sidebar">{sidebar()}</aside>
      <header className="nf-top">
        <button
          className="nf-icon nav-trigger"
          aria-label="Open navigation"
          onClick={() => setPanel('menu')}
        >
          <Menu />
        </button>
        <button
          className="nf-workspace"
          onClick={() => setPanel('workspace')}
          aria-label="Select workspace"
        >
          <span>Workspace</span>
          <strong>{workspace}</strong>
          <ChevronDown />
        </button>
        <button
          className="nf-search"
          onClick={() => setPanel('search')}
          aria-label="Search workspace"
          aria-keyshortcuts="Control+k Meta+k"
        >
          <Search />
          <span>Search customers, projects, invoices, tasks…</span>
          <kbd>⌘</kbd>
          <kbd>K</kbd>
        </button>
        <div className="nf-tools">
          {shortcuts.some(canView) && (
            <button
              className="nf-icon"
              aria-label="Shortcuts"
              onClick={() => setPanel('shortcuts')}
            >
              <Zap />
            </button>
          )}
          {canView('dashboard') && (
            <button
              className="nf-icon"
              aria-label="Notifications"
              onClick={() => setPanel('notifications')}
            >
              <Bell />
              {!state && notices.length > 0 && <i />}
            </button>
          )}
          <button
            className="nf-profile"
            onClick={() => setPanel('profile')}
            aria-label="Profile and account"
          >
            <b>{initials || <User />}</b>
            <span>
              {userLabel}
              <small>{syncIssue || role}</small>
            </span>
            <ChevronDown />
          </button>
        </div>
      </header>
      <main id="content" tabIndex={-1} className={isHome ? 'nf-main' : 'nf-module'}>
        {children}
      </main>
      {panel === 'menu' && (
        <Dialog title="Navigation" onClose={close} variant="nav-dialog" heading={false}>
          {sidebar(true)}
        </Dialog>
      )}
      {panel === 'search' && (
        <Dialog title="Search workspace" onClose={close}>
          <WorkspaceSearch account={account} navigate={go} close={close} />
        </Dialog>
      )}
      {panel === 'notifications' && (
        <Dialog title="Notifications" onClose={close}>
          {state ? (
            <p className="nf-note">{state}</p>
          ) : !notices.length ? (
            <p>No priority alerts.</p>
          ) : (
            notices.map((item) => (
              <article className="nf-alert-row" key={item.id}>
                <strong>{item.title}</strong>
                <p>{item.description}</p>
              </article>
            ))
          )}
          {canView('pulse') && (
            <button className="nf-option" onClick={() => go('pulse')}>
              Open Business Pulse
              <ChevronRight />
            </button>
          )}
        </Dialog>
      )}
      {panel === 'shortcuts' && (
        <Dialog title="Shortcuts" onClose={close}>
          {shortcuts.filter(canView).map((id) => {
            const [label, Icon] = destinations[id];
            return (
              <button key={id} className="nf-option" onClick={() => go(id)}>
                <Icon />
                {label}
                <ChevronRight />
              </button>
            );
          })}
        </Dialog>
      )}
      {(panel === 'workspace' || panel === 'profile') && (
        <Dialog title={panel === 'profile' ? userLabel : 'Workspace'} onClose={close}>
          {auth?.user && (
            <p className="nf-note">
              {auth.user.email} · {role}
            </p>
          )}
          {preview && <p className="nf-note">Design preview · Sample workspace only</p>}
          {auth?.authMe?.workspaces.length ? (
            auth.authMe.workspaces.map((ws) => {
              const selected = ws.id === (auth.activeWorkspaceId ?? auth.authMe?.workspace_id);
              return (
                <button
                  className="nf-option"
                  key={ws.id}
                  aria-pressed={selected}
                  disabled={selected}
                  onClick={() => {
                    auth.setActiveWorkspaceId(ws.id);
                    close();
                  }}
                >
                  <Building2 />
                  {ws.name} · {ws.role}
                  {selected && <Check />}
                </button>
              );
            })
          ) : (
            <p className="nf-option">
              <Building2 />
              {workspace}
            </p>
          )}
          {canView('team') && (
            <button className="nf-option" onClick={() => go('team')}>
              Team management
              <ChevronRight />
            </button>
          )}
          {syncIssue && (
            <p role="alert">
              {syncIssue}. {auth?.workspaceSyncError}
            </p>
          )}
          {auth && !auth.isAuthConfigured && (
            <p className="nf-note">Supabase sign-in isn’t configured.</p>
          )}
          {auth &&
            (auth.user ? (
              <button className="nf-option" disabled={busy} onClick={signOut}>
                <LogOut />
                {busy ? 'Signing out…' : 'Sign out'}
              </button>
            ) : (
              <button
                className="nf-option"
                onClick={() => {
                  close();
                  location.hash = '#login';
                }}
              >
                <LogIn />
                Sign in / Account
              </button>
            ))}
          {error && <p role="alert">{error}</p>}
        </Dialog>
      )}
    </div>
  );
}
