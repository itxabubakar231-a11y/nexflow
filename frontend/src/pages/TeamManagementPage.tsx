import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Edit3,
  History,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { KpiCard } from '../components/KpiCard';
import {
  DashboardLayout,
  type ActiveNavSection,
} from '../layouts/DashboardLayout';
import { formatInteger } from '../modules/dashboard/formatters';
import {
  AddOrInviteMemberModal,
  EditMemberModal,
  MemberDetailDrawer,
} from '../modules/team/MemberModals';
import { readTeamDirectory, submitInvitationToken } from '../modules/team/directory';
import { TeamFormModal } from '../modules/team/TeamFormModal';
import {
  acceptAuthInvitation,
  acceptTeamInvitation,
  addTeamMember,
  createTeamDepartment,
  createTeamInvitation,
  deleteTeamDepartment,
  deleteTeamMember,
  fetchTeamActivityLogs,
  fetchTeamInvitations,
  fetchTeamMemberDetail,
  fetchTeamMembers,
  fetchTeamOverview,
  fetchTeamPermissions,
  fetchTeamsList,
  resendTeamInvitation,
  revokeTeamInvitation,
  updateTeamDepartment,
  updateTeamMember,
  updateTeamPermissions,
} from '../services/api';
import type {
  InvitationStatus,
  ModulePermissionFlags,
  TeamActivityLog,
  TeamDepartment,
  TeamInvitation,
  TeamMember,
  TeamMemberStatus,
  TeamOverviewResponse,
  TeamPermissionsResponse,
  WorkspaceRole,
} from '../types/api';

interface TeamManagementPageProps {
  onNavigate: (section: ActiveNavSection) => void;
}

type DirectorySource = 'overview' | 'members' | 'invitations' | 'teams' | 'permissions' | 'activity';

type TeamTab = 'members' | 'invitations' | 'teams' | 'permissions' | 'activity';

const ROLE_BADGES: Record<WorkspaceRole, string> = {
  Owner: 'border-violet-200 bg-violet-50 text-violet-800',
  Admin: 'border-blue-200 bg-blue-50 text-nf-action',
  Manager: 'border-cyan-200 bg-cyan-50 text-cyan-800',
  Member: 'border-slate-200 bg-slate-50 text-nf-ink',
  Viewer: 'border-slate-200 bg-white text-nf-muted',
};

const INVITE_BADGES: Record<InvitationStatus, string> = {
  Pending: 'border-amber-200 bg-amber-50 text-amber-800',
  Accepted: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  Expired: 'border-slate-200 bg-slate-100 text-slate-600',
  Revoked: 'border-rose-200 bg-rose-50 text-rose-700',
};

const PERMISSION_LABELS: Array<{ key: keyof ModulePermissionFlags; label: string }> = [
  { key: 'can_view', label: 'View' },
  { key: 'can_create', label: 'Create' },
  { key: 'can_edit', label: 'Edit' },
  { key: 'can_delete', label: 'Delete' },
  { key: 'can_manage', label: 'Manage' },
];

export function TeamManagementPage({ onNavigate }: TeamManagementPageProps) {
  const { session, isAuthConfigured, setActiveWorkspaceId } = useAuth();
  const [overview, setOverview] = useState<TeamOverviewResponse | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invitations, setInvitations] = useState<TeamInvitation[]>([]);
  const [teams, setTeams] = useState<TeamDepartment[]>([]);
  const [permissionsData, setPermissionsData] =
    useState<TeamPermissionsResponse | null>(null);
  const [activityLogs, setActivityLogs] = useState<TeamActivityLog[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [directoryErrors, setDirectoryErrors] = useState<Partial<Record<DirectorySource, string>>>({});
  const directoryVersion = useRef(0);
  const error = Object.entries(directoryErrors).map(([source, message]) => `${source}: ${message}`).join(' · ');
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TeamTab>('members');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [teamFilter, setTeamFilter] = useState('');
  const [sortBy, setSortBy] = useState('joined_at');
  const [inviteFilter, setInviteFilter] = useState('');
  const [activityTypeFilter, setActivityTypeFilter] = useState('');

  const [memberModalMode, setMemberModalMode] = useState<'invite' | 'add' | null>(null);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [detailMember, setDetailMember] = useState<TeamMember | null>(null);
  const [detailActivity, setDetailActivity] = useState<TeamActivityLog[]>([]);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);

  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<TeamDepartment | null>(null);
  const [deletingTeamId, setDeletingTeamId] = useState<string | null>(null);

  const [acceptToken, setAcceptToken] = useState('');
  const [accepting, setAccepting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [pendingMatrixEdits, setPendingMatrixEdits] = useState<
    Record<string, { role: WorkspaceRole; module_key: string } & ModulePermissionFlags>
  >({});
  const [savingPermissions, setSavingPermissions] = useState(false);

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    const version = ++directoryVersion.current;
    setIsLoading(true);
    const result = await readTeamDirectory({
      overview: () => fetchTeamOverview(signal),
      members: () => fetchTeamMembers({}, signal),
      invitations: () => fetchTeamInvitations('', signal),
      teams: () => fetchTeamsList(signal),
      permissions: () => fetchTeamPermissions(signal),
      activity: () => fetchTeamActivityLogs({ per_page: 50 }, signal),
    });
    if (signal?.aborted || version !== directoryVersion.current) return;
    const failures: Partial<Record<DirectorySource, string>> = {};
    for (const key of Object.keys(result) as DirectorySource[]) {
      const read = result[key];
      if (!read.ok) failures[key] = read.message;
    }
    setDirectoryErrors(failures);
    setOverview(result.overview.ok ? result.overview.value : null);
    setMembers(result.members.ok ? result.members.value.data : []);
    setInvitations(result.invitations.ok ? result.invitations.value.data : []);
    setTeams(result.teams.ok ? result.teams.value.data : []);
    setPermissionsData(result.permissions.ok ? result.permissions.value : null);
    setActivityLogs(result.activity.ok ? result.activity.value.data : []);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    return () => {
      controller.abort();
      ++directoryVersion.current;
    };
  }, [loadAll]);

  const handleInvite = async (input: {
    email: string;
    full_name?: string;
    role: WorkspaceRole;
    team_id?: string | null;
    expires_in_days?: number;
  }) => {
    setBannerError(null);
    const res = await createTeamInvitation(input);
    setBannerSuccess(
      `Invitation created for ${res.data.email}. ${res.delivery_message}`
    );
    setActiveTab('invitations');
    await loadAll();
  };

  const handleAddDirect = async (input: {
    full_name: string;
    email: string;
    role: WorkspaceRole;
    job_title?: string;
    phone?: string;
    team_id?: string | null;
  }) => {
    setBannerError(null);
    const created = await addTeamMember(input);
    setBannerSuccess(`Added ${created.full_name} (${created.role}) to workspace.`);
    await loadAll();
  };

  const handleUpdateMember = async (
    memberId: string,
    payload: {
      full_name: string;
      job_title: string;
      phone: string;
      role: WorkspaceRole;
      status: TeamMemberStatus;
      team_id: string | null;
    }
  ) => {
    setBannerError(null);
    const updated = await updateTeamMember(memberId, payload);
    setBannerSuccess(`Updated ${updated.full_name}.`);
    await loadAll();
  };

  const handleRemoveMember = async (member: TeamMember) => {
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await deleteTeamMember(member.id);
      setRemovingMemberId(null);
      setBannerSuccess(`Removed ${member.full_name} from workspace.`);
      await loadAll();
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to remove member.'
      );
    }
  };

  const handleOpenDetail = async (member: TeamMember) => {
    setDetailMember(member);
    setDetailActivity([]);
    try {
      const detail = await fetchTeamMemberDetail(member.id);
      setDetailMember(detail.member);
      setDetailActivity(detail.activity);
    } catch {
      // Fall back to already loaded member row
    }
  };

  const handleResendInvite = async (inv: TeamInvitation) => {
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await resendTeamInvitation(inv.id);
      setBannerSuccess(
        `Refreshed invitation for ${res.data.email}. ${res.delivery_message}`
      );
      await loadAll();
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to resend invitation.'
      );
    }
  };

  const handleRevokeInvite = async (inv: TeamInvitation) => {
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await revokeTeamInvitation(inv.id);
      setBannerSuccess(`Revoked invitation for ${inv.email}.`);
      await loadAll();
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to revoke invitation.'
      );
    }
  };

  const handleAcceptInviteToken = async () => {
    if (!acceptToken.trim() || accepting) return;
    setAccepting(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const result = await submitInvitationToken(
        acceptToken,
        session ? 'authenticated' : isAuthConfigured ? 'signed-out' : 'legacy',
        { acceptAuthInvitation, acceptTeamInvitation },
      );
      setAcceptToken('');
      if (result.kind === 'authenticated') {
        setActiveWorkspaceId(result.profile.workspace_id);
        onNavigate('dashboard');
        return;
      }
      setBannerSuccess(
        `Invitation accepted: ${result.member.full_name} joined as ${result.member.role}.`
      );
      await loadAll();
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to accept invitation.'
      );
    } finally {
      setAccepting(false);
    }
  };

  const handleSaveTeam = async (
    payload: {
      name: string;
      department: string;
      description: string;
      lead_member_id: string | null;
      member_ids: string[];
    },
    teamId?: string
  ) => {
    setBannerError(null);
    if (teamId) {
      const updated = await updateTeamDepartment(teamId, payload);
      setBannerSuccess(`Updated team '${updated.name}'.`);
    } else {
      const created = await createTeamDepartment(payload);
      setBannerSuccess(`Created team '${created.name}'.`);
    }
    await loadAll();
  };

  const handleDeleteTeam = async (team: TeamDepartment) => {
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await deleteTeamDepartment(team.id);
      setDeletingTeamId(null);
      setBannerSuccess(`Deleted team '${team.name}'.`);
      await loadAll();
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to delete team.'
      );
    }
  };

  const handleTogglePermission = (
    role: WorkspaceRole,
    moduleKey: string,
    flag: keyof ModulePermissionFlags
  ) => {
    if (role === 'Owner' || !permissionsData) return;
    const key = `${role}:${moduleKey}`;
    const base =
      pendingMatrixEdits[key] ??
      ({
        role,
        module_key: moduleKey,
        ...permissionsData.matrix[role][moduleKey],
      } as { role: WorkspaceRole; module_key: string } & ModulePermissionFlags);

    setPendingMatrixEdits((prev) => ({
      ...prev,
      [key]: {
        ...base,
        [flag]: !base[flag],
      },
    }));
  };

  const handleSavePermissions = async () => {
    const updates = Object.values(pendingMatrixEdits);
    if (updates.length === 0 || savingPermissions) return;
    setSavingPermissions(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const updated = await updateTeamPermissions(updates);
      setPermissionsData(updated);
      setPendingMatrixEdits({});
      setBannerSuccess(`Saved ${updates.length} role permission update(s).`);
      await loadAll();
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to update permissions.'
      );
    } finally {
      setSavingPermissions(false);
    }
  };

  const copyInviteToken = async (inv: TeamInvitation) => {
    try {
      await navigator.clipboard.writeText(inv.token);
      setCopiedId(inv.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setAcceptToken(inv.token);
    }
  };

  const filteredMembers = members
    .filter((m) => {
      if (roleFilter && m.role !== roleFilter) return false;
      if (statusFilter && m.status !== statusFilter) return false;
      if (teamFilter && (m.team_id ?? '') !== teamFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${m.full_name} ${m.email} ${m.job_title} ${m.team_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'full_name') return a.full_name.localeCompare(b.full_name);
      if (sortBy === 'role') return a.role.localeCompare(b.role);
      return b.joined_at.localeCompare(a.joined_at);
    });

  const filteredInvitations = invitations.filter((inv) =>
    inviteFilter ? inv.status === inviteFilter : true
  );

  const filteredLogs = activityLogs.filter((log) =>
    activityTypeFilter ? log.target_type === activityTypeFilter : true
  );

  return (
    <DashboardLayout activeNav="team" onNavigate={onNavigate}>
      <div className="space-y-6">
        {/* Header Bar */}
        <section className="flex flex-col justify-between gap-4 nf-section-head md:flex-row md:items-center">
          <div>
            <h1 className="nf-module-title">Team</h1>
            <p className="mt-1 text-sm text-nf-muted">Members, invitations and permissions</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isLoading || !overview?.persistence_ready}
              onClick={() => setMemberModalMode('add')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-nf-ink hover:bg-slate-50 disabled:opacity-50"
            >
              <Plus className="h-4 w-4 text-nf-action" />
              Add Member
            </button>
            <button
              type="button"
              disabled={isLoading || !overview?.persistence_ready}
              onClick={() => setMemberModalMode('invite')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-4 py-2.5 text-sm font-medium text-white hover:bg-nf-active disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              Invite Member
            </button>
          </div>
        </section>

        {/* Feedback Banners */}
        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span className="min-w-0 break-words">{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        {bannerSuccess && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{bannerSuccess}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerSuccess(null)}
              className="text-xs font-medium underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {bannerError && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{bannerError}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="text-xs font-medium underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {!isLoading && overview && !overview.persistence_ready && (
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
            <div className="flex items-start gap-3">
              <Database className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">
                  Team Management database tables not created yet
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-amber-800">
                  Run{' '}
                  <code className="rounded bg-amber-100 px-1.5 py-0.5">
                    supabase/migrations/0008_team_schema.sql
                  </code>{' '}
                  in your Supabase SQL Editor, then click Re-check.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-check
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            unavailable={!!directoryErrors.overview}
            title="Total Team Members"
            formattedValue={
              overview ? formatInteger(overview.summary.total_members) : '—'
            }
            hasValue={Boolean(overview)}
            description={`${overview?.summary.role_counts.Owner ?? 0} Owner · ${overview?.summary.role_counts.Admin ?? 0} Admin`}
            icon={Users}
            isLoading={isLoading}
          />
          <KpiCard
            unavailable={!!directoryErrors.overview}
            title="Active Members"
            formattedValue={
              overview ? formatInteger(overview.summary.active_members) : '—'
            }
            hasValue={Boolean(overview)}
            description={`${overview?.summary.inactive_members ?? 0} inactive accounts`}
            icon={UserCheck}
            isLoading={isLoading}
          />
          <KpiCard
            unavailable={!!directoryErrors.overview}
            title="Pending Invitations"
            formattedValue={
              overview
                ? formatInteger(overview.summary.pending_invitations)
                : '—'
            }
            hasValue={Boolean(overview)}
            description="Awaiting teammate acceptance"
            icon={Mail}
            isLoading={isLoading}
          />
          <KpiCard
            unavailable={!!directoryErrors.overview}
            title="Teams & Departments"
            formattedValue={
              overview ? formatInteger(overview.summary.teams_count) : '—'
            }
            hasValue={Boolean(overview)}
            description="Workspace functional groups"
            icon={Shield}
            isLoading={isLoading}
          />
        </section>

        {/* Tabs */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-nf-muted/15 bg-white p-3">
            <div className="flex flex-wrap gap-1 rounded-lg bg-nf-canvas p-1">
              {(
                [
                  { id: 'members', label: `Members (${isLoading || directoryErrors.members ? "—" : members.length})` },
                  {
                    id: 'invitations',
                    label: `Invitations (${isLoading || directoryErrors.invitations ? "—" : invitations.length})`,
                  },
                  { id: 'teams', label: `Teams (${isLoading || directoryErrors.teams ? "—" : teams.length})` },
                  { id: 'permissions', label: 'Roles & Permissions' },
                  {
                    id: 'activity',
                    label: `Activity Logs (${isLoading || directoryErrors.activity ? "—" : activityLogs.length})`,
                  },
                ] as Array<{ id: TeamTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    activeTab === tab.id
                      ? 'bg-white text-nf-ink shadow-2xs'
                      : 'text-nf-muted hover:text-nf-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* TAB 1: MEMBERS DIRECTORY + RECENT ACTIVITY PREVIEW */}
          {activeTab === 'members' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-nf-muted/15 bg-white p-4">
                <div className="relative flex-1 min-w-52">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-nf-muted" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search members by name, email, title, or team..."
                    className="w-full rounded-lg border border-slate-200 bg-nf-canvas/70 py-1.5 pl-8 pr-3 text-xs text-nf-ink focus:border-nf-action focus:bg-white focus:outline-none"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-nf-ink"
                >
                  <option value="">All Roles</option>
                  {(['Owner', 'Admin', 'Manager', 'Member', 'Viewer'] as WorkspaceRole[]).map(
                    (r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    )
                  )}
                </select>
                <select
                  value={teamFilter}
                  onChange={(e) => setTeamFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-nf-ink"
                >
                  <option value="">All Teams</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-nf-ink"
                >
                  <option value="">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-nf-ink"
                >
                  <option value="joined_at">Newest First</option>
                  <option value="full_name">Name (A-Z)</option>
                  <option value="role">Role</option>
                </select>
              </div>

              {isLoading ? <p className="nf-unavailable" role="status">Loading records…</p> : directoryErrors.members ? <p className="nf-unavailable" role="status">Records unavailable</p> : filteredMembers.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-nf-muted/30 bg-white px-6 py-12 text-center">
                  <Users className="h-8 w-8 text-nf-muted" />
                  <h3 className="mt-3 text-base font-semibold text-nf-ink">
                    No team members match your filters
                  </h3>
                  <p className="mt-1 max-w-md text-xs text-nf-muted">
                    Add your workspace owner/members directly or send an
                    invitation token to onboard teammates.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-nf-muted/15 bg-white">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-nf-canvas text-[11px] font-semibold uppercase tracking-wider text-nf-muted">
                      <tr>
                        <th className="px-4 py-3">Member</th>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">Team</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Joined</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMembers.map((member) => (
                        <tr key={member.id} className="hover:bg-nf-canvas/50">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => void handleOpenDetail(member)}
                              className="text-left"
                            >
                              <p className="font-semibold text-nf-ink hover:text-nf-action">
                                {member.full_name}
                              </p>
                              <p className="text-[11px] text-nf-muted">
                                {member.email}
                                {member.job_title ? ` · ${member.job_title}` : ''}
                              </p>
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${ROLE_BADGES[member.role]}`}
                            >
                              {member.role}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-nf-ink">
                            {member.team_name ?? '—'}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                                member.status === 'Active'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-slate-200 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {member.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-nf-muted">
                            {new Date(member.joined_at).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingMember(member)}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-nf-ink hover:bg-slate-50"
                              >
                                Edit
                              </button>
                              {removingMemberId === member.id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveMember(member)}
                                    className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRemovingMemberId(null)}
                                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px]"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setRemovingMemberId(member.id)}
                                  className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Recent Team Activity Snapshot */}
              <div className="rounded-lg border border-nf-muted/15 bg-white p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-nf-ink">
                    Recent Team Activity
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('activity')}
                    className="text-xs font-semibold text-nf-action hover:underline"
                  >
                    View all logs
                  </button>
                </div>
                {isLoading ? <p className="nf-unavailable" role="status">Loading records…</p> : directoryErrors.activity ? <p className="nf-unavailable" role="status">Records unavailable</p> : activityLogs.length === 0 ? (
                  <p className="mt-2 text-xs text-nf-muted">
                    Team membership, invitation, team, and permission changes will
                    appear here.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {activityLogs.slice(0, 5).map((log) => (
                      <li
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-nf-canvas px-3.5 py-2 text-xs"
                      >
                        <span>
                          <strong className="text-nf-ink">{log.actor_name}</strong>{' '}
                          <span className="text-nf-muted">({log.action})</span> —{' '}
                          <span className="font-medium text-nf-ink">
                            {log.target_label}
                          </span>
                        </span>
                        <span className="text-[11px] text-nf-muted">
                          {new Date(log.created_at).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: INVITATIONS */}
          {activeTab === 'invitations' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-lg border border-nf-muted/15 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={inviteFilter}
                    onChange={(e) => setInviteFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-nf-ink"
                  >
                    <option value="">All Invitation States</option>
                    <option value="Pending">Pending</option>
                    <option value="Accepted">Accepted</option>
                    <option value="Expired">Expired</option>
                    <option value="Revoked">Revoked</option>
                  </select>
                  <button
                    type="button"
                    disabled={isLoading || !overview?.persistence_ready || !!directoryErrors.invitations}
                    onClick={() => setMemberModalMode('invite')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-nf-active"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Send Invite
                  </button>
                </div>

                {/* Token Acceptance Helper */}
                <div className="flex flex-wrap items-center gap-2">
                  <KeyRound className="h-4 w-4 text-nf-muted" />
                  <input
                    type="text"
                    value={acceptToken}
                    onChange={(e) => setAcceptToken(e.target.value)}
                    aria-label="Invitation token" placeholder="Paste invitation token"
                    className="w-60 max-w-full min-w-0 rounded-lg border border-slate-200 bg-nf-canvas px-3 py-1.5 text-xs text-nf-ink"
                  />
                  <button
                    type="button"
                    disabled={accepting || !acceptToken.trim()}
                    onClick={() => void handleAcceptInviteToken()}
                    className="rounded-lg border border-nf-action/30 bg-nf-action/10 px-3 py-1.5 text-xs font-semibold text-nf-action hover:bg-nf-action/20 disabled:opacity-50"
                  >
                    {accepting ? 'Accepting...' : 'Accept Token'}
                  </button>
                </div>
              </div>

              {isLoading ? <p className="nf-unavailable" role="status">Loading records…</p> : directoryErrors.invitations ? <p className="nf-unavailable" role="status">Records unavailable</p> : filteredInvitations.length === 0 ? (
                <div className="rounded-lg border border-dashed border-nf-muted/30 bg-white px-6 py-12 text-center text-xs text-nf-muted">
                  No invitations found. Create an invitation to onboard new
                  workspace members with role-scoped access.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredInvitations.map((inv) => (
                    <article
                      key={inv.id}
                      className="flex flex-col gap-3 rounded-lg border border-nf-muted/15 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${INVITE_BADGES[inv.status]}`}
                          >
                            {inv.status}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${ROLE_BADGES[inv.role]}`}
                          >
                            {inv.role}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                              inv.email_sent
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {inv.email_sent
                              ? 'Email sent'
                              : inv.email_delivery_status === 'not_configured'
                                ? 'Email delivery not configured (share token)'
                                : 'Email delivery failed (share token)'}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-nf-ink">
                          {inv.email}
                          {inv.full_name ? ` (${inv.full_name})` : ''}
                        </p>
                        <p className="text-[11px] text-nf-muted">
                          Invited by {inv.invited_by_name} · Expires{' '}
                          {new Date(inv.expires_at).toLocaleString()}
                          {inv.resend_count > 0
                            ? ` · Resent ${inv.resend_count}x`
                            : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {inv.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => void copyInviteToken(inv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-nf-ink hover:bg-slate-50"
                          >
                            {copiedId === inv.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                Copied Token
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy Token
                              </>
                            )}
                          </button>
                        )}
                        {(inv.status === 'Pending' || inv.status === 'Expired') && (
                          <button
                            type="button"
                            onClick={() => void handleResendInvite(inv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-nf-ink hover:bg-slate-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Resend
                          </button>
                        )}
                        {inv.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => void handleRevokeInvite(inv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Revoke
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: TEAMS & DEPARTMENTS */}
          {activeTab === 'teams' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-nf-muted/15 bg-white p-4">
                <p className="text-xs text-nf-muted">
                  Organize workspace members into functional departments and assign
                  team leads.
                </p>
                <button
                  type="button"
                  disabled={isLoading || !overview?.persistence_ready || !!directoryErrors.teams}
                  onClick={() => {
                    setEditingTeam(null);
                    setTeamModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-3.5 py-2 text-xs font-semibold text-white hover:bg-nf-active"
                >
                  <Plus className="h-4 w-4" />
                  New Team
                </button>
              </div>

              {isLoading ? <p className="nf-unavailable" role="status">Loading records…</p> : directoryErrors.teams ? <p className="nf-unavailable" role="status">Records unavailable</p> : teams.length === 0 ? (
                <div className="rounded-lg border border-dashed border-nf-muted/30 bg-white px-6 py-12 text-center text-xs text-nf-muted">
                  No teams created yet. Create a team to group members by
                  department.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {teams.map((team) => (
                    <article
                      key={team.id}
                      className="flex flex-col justify-between rounded-lg border border-nf-muted/15 bg-white p-5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-semibold text-nf-ink">
                              {team.name}
                            </h3>
                            <p className="text-xs text-nf-muted">
                              {team.department || 'General Department'} · Lead:{' '}
                              <strong className="text-nf-ink">
                                {team.lead_name ?? 'Unassigned'}
                              </strong>
                            </p>
                          </div>
                          <span className="rounded-md bg-nf-action/10 px-2.5 py-0.5 text-xs font-semibold text-nf-action">
                            {team.member_count} member(s)
                          </span>
                        </div>
                        {team.description && (
                          <p className="mt-2 text-xs text-nf-muted">
                            {team.description}
                          </p>
                        )}
                        {team.members.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {team.members.map((m) => (
                              <span
                                key={m.id}
                                className="rounded-lg bg-nf-canvas px-2 py-1 text-[11px] font-medium text-nf-ink"
                              >
                                {m.full_name} ({m.role})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          onClick={() => {
                            setTeamFilter(team.id);
                            setActiveTab('members');
                          }}
                          className="text-xs font-semibold text-nf-action hover:underline"
                        >
                          Filter members
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTeam(team);
                              setTeamModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-nf-ink"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          {deletingTeamId === team.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleDeleteTeam(team)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingTeamId(null)}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeletingTeamId(team.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: ROLES & PERMISSIONS MATRIX */}
          {activeTab === 'permissions' && (isLoading || !permissionsData) && (
            <p className="nf-unavailable" role="status">{isLoading ? 'Loading permissions…' : 'Permissions unavailable'}</p>
          )}
          {activeTab === 'permissions' && !isLoading && permissionsData && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-nf-muted/15 bg-white p-4">
                <div>
                  <h3 className="text-sm font-semibold text-nf-ink">
                    Workspace Role Permission Matrix
                  </h3>
                  <p className="text-xs text-nf-muted">
                    Enforced on backend APIs across all NexFlow modules. Owner
                    permissions stay locked for workspace safety.
                  </p>
                </div>
                {Object.keys(pendingMatrixEdits).length > 0 && (
                  <button
                    type="button"
                    disabled={savingPermissions}
                    onClick={() => void handleSavePermissions()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-4 py-2 text-xs font-semibold text-white hover:bg-nf-active disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingPermissions
                      ? 'Saving...'
                      : `Save ${Object.keys(pendingMatrixEdits).length} Change(s)`}
                  </button>
                )}
              </div>

              <div className="overflow-x-auto rounded-lg border border-nf-muted/15 bg-white">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-nf-canvas text-[11px] font-semibold uppercase tracking-wider text-nf-muted">
                    <tr>
                      <th className="px-4 py-3">Module</th>
                      {permissionsData.roles.map((role) => (
                        <th key={role} className="px-3 py-3">
                          {role}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {permissionsData.modules.map((mod) => (
                      <tr key={mod.key}>
                        <td className="px-4 py-3 font-semibold text-nf-ink">
                          {mod.label}
                        </td>
                        {permissionsData.roles.map((role) => {
                          const editKey = `${role}:${mod.key}`;
                          const flags =
                            pendingMatrixEdits[editKey] ??
                            permissionsData.matrix[role]?.[mod.key];
                          return (
                            <td key={editKey} className="px-3 py-3 align-top">
                              <div className="flex flex-wrap gap-1">
                                {PERMISSION_LABELS.map(({ key, label }) => {
                                  const active = Boolean(flags?.[key]);
                                  const locked =
                                    role === 'Owner' || !permissionsData.can_manage;
                                  return (
                                    <button
                                      key={key}
                                      type="button"
                                      disabled={locked}
                                      onClick={() =>
                                        handleTogglePermission(role, mod.key, key)
                                      }
                                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                                        active
                                          ? 'border-nf-action/30 bg-nf-action/10 text-nf-action'
                                          : 'border-slate-200 bg-slate-50 text-nf-muted'
                                      } ${locked ? 'cursor-default opacity-80' : 'hover:border-nf-action'}`}
                                    >
                                      {label}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: ACTIVITY LOGS */}
          {activeTab === 'activity' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-nf-muted/15 bg-white p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-nf-ink">
                  <History className="h-4 w-4 text-nf-action" />
                  <span>Workspace Audit Trail</span>
                </div>
                <select
                  value={activityTypeFilter}
                  onChange={(e) => setActivityTypeFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-nf-ink"
                >
                  <option value="">All Targets</option>
                  <option value="member">Members</option>
                  <option value="invitation">Invitations</option>
                  <option value="team">Teams</option>
                  <option value="permission">Permissions</option>
                </select>
              </div>

              {isLoading ? <p className="nf-unavailable" role="status">Loading records…</p> : directoryErrors.activity ? <p className="nf-unavailable" role="status">Records unavailable</p> : filteredLogs.length === 0 ? (
                <div className="rounded-lg border border-dashed border-nf-muted/30 bg-white px-6 py-12 text-center text-xs text-nf-muted">
                  No team audit log entries recorded yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredLogs.map((log) => (
                    <article
                      key={log.id}
                      className="flex flex-col gap-2 rounded-lg border border-nf-muted/15 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-nf-ink px-2 py-0.5 text-[11px] font-semibold text-white">
                            {log.action}
                          </span>
                          <span className="rounded bg-nf-canvas px-2 py-0.5 text-[11px] font-medium capitalize text-nf-muted">
                            {log.target_type}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-nf-ink">
                          <strong>{log.actor_name}</strong> ({log.actor_role}) →{' '}
                          <strong>{log.target_label}</strong>
                        </p>
                      </div>
                      <span className="text-[11px] text-nf-muted">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Add / Invite Modal */}
      {memberModalMode && (
        <AddOrInviteMemberModal
          mode={memberModalMode}
          teams={teams}
          onClose={() => setMemberModalMode(null)}
          onInvite={handleInvite}
          onAddDirect={handleAddDirect}
        />
      )}

      {/* Edit Member & Role Modal */}
      {editingMember && (
        <EditMemberModal
          member={editingMember}
          teams={teams}
          onClose={() => setEditingMember(null)}
          onSave={handleUpdateMember}
        />
      )}

      {/* Member Detail Drawer */}
      {detailMember && (
        <MemberDetailDrawer
          member={detailMember}
          activity={detailActivity}
          onClose={() => setDetailMember(null)}
          onEdit={(m) => setEditingMember(m)}
        />
      )}

      {/* Create / Edit Team Modal */}
      {teamModalOpen && (
        <TeamFormModal
          initialTeam={editingTeam}
          members={members}
          onClose={() => setTeamModalOpen(false)}
          onSave={handleSaveTeam}
        />
      )}
    </DashboardLayout>
  );
}

export default TeamManagementPage;
