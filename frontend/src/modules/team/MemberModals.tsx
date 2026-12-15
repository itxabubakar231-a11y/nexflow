import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Calendar,
  Mail,
  Phone,
  Shield,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  TeamActivityLog,
  TeamDepartment,
  TeamMember,
  TeamMemberStatus,
  WorkspaceRole,
} from '../../types/api';

const ROLES: WorkspaceRole[] = ['Owner', 'Admin', 'Manager', 'Member', 'Viewer'];

interface AddOrInviteModalProps {
  mode: 'invite' | 'add';
  teams: TeamDepartment[];
  onClose: () => void;
  onInvite: (input: {
    email: string;
    full_name?: string;
    role: WorkspaceRole;
    team_id?: string | null;
    expires_in_days?: number;
  }) => Promise<void>;
  onAddDirect: (input: {
    full_name: string;
    email: string;
    role: WorkspaceRole;
    job_title?: string;
    phone?: string;
    team_id?: string | null;
  }) => Promise<void>;
}

export function AddOrInviteMemberModal({
  mode,
  teams,
  onClose,
  onInvite,
  onAddDirect,
}: AddOrInviteModalProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkspaceRole>('Member');
  const [teamId, setTeamId] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [expiresDays, setExpiresDays] = useState(7);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!email.trim()) {
      setError('Email address is required.');
      return;
    }
    if (mode === 'add' && !fullName.trim()) {
      setError('Full name is required when adding a member directly.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'invite') {
        await onInvite({
          email: email.trim(),
          full_name: fullName.trim() || undefined,
          role,
          team_id: teamId || null,
          expires_in_days: expiresDays,
        });
      } else {
        await onAddDirect({
          full_name: fullName.trim(),
          email: email.trim(),
          role,
          job_title: jobTitle.trim() || undefined,
          phone: phone.trim() || undefined,
          team_id: teamId || null,
        });
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save member request.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-nf-ink/55 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-nf-action/10 text-nf-action">
              <UserPlus className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-nf-ink">
                {mode === 'invite' ? 'Invite Team Member' : 'Add Team Member'}
              </h3>
              <p className="text-xs text-nf-muted">
                {mode === 'invite'
                  ? 'Generate a secure invitation token with role and expiry.'
                  : 'Create an active workspace member profile immediately.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-nf-muted hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-nf-ink">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-nf-ink">
              Full Name {mode === 'add' ? '*' : '(optional)'}
            </label>
            <input
              type="text"
              required={mode === 'add'}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full name"
              className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-nf-ink">
                Workspace Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as WorkspaceRole)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-nf-ink"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-nf-ink">
                Team / Department
              </label>
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-nf-ink"
              >
                <option value="">Unassigned</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {mode === 'add' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-nf-ink">
                  Job Title
                </label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g., Product Lead"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-nf-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-nf-ink">
                  Phone
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 ..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-nf-ink"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-semibold text-nf-ink">
                Invitation Expires In (days)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={expiresDays}
                onChange={(e) => setExpiresDays(Number(e.target.value || 7))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-nf-ink"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-nf-action px-4 py-2 text-xs font-semibold text-white hover:bg-nf-active disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : mode === 'invite'
                  ? 'Create Invitation'
                  : 'Add Member'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface EditMemberModalProps {
  member: TeamMember | null;
  teams: TeamDepartment[];
  onClose: () => void;
  onSave: (
    memberId: string,
    payload: {
      full_name: string;
      job_title: string;
      phone: string;
      role: WorkspaceRole;
      status: TeamMemberStatus;
      team_id: string | null;
    }
  ) => Promise<void>;
}

export function EditMemberModal({
  member,
  teams,
  onClose,
  onSave,
}: EditMemberModalProps) {
  const [fullName, setFullName] = useState(member?.full_name ?? '');
  const [jobTitle, setJobTitle] = useState(member?.job_title ?? '');
  const [phone, setPhone] = useState(member?.phone ?? '');
  const [role, setRole] = useState<WorkspaceRole>(member?.role ?? 'Member');
  const [status, setStatus] = useState<TeamMemberStatus>(member?.status ?? 'Active');
  const [teamId, setTeamId] = useState(member?.team_id ?? '');
  const [confirmRoleChange, setConfirmRoleChange] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!member) return null;

  const isConsequentialChange =
    role !== member.role || status !== member.status;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (isConsequentialChange && !confirmRoleChange) {
      setError(
        'Please check the confirmation box before applying role or account status changes.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await onSave(member.id, {
        full_name: fullName.trim(),
        job_title: jobTitle.trim(),
        phone: phone.trim(),
        role,
        status,
        team_id: teamId || null,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update team member.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-nf-ink/55 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-nf-ink">
              Edit Member &amp; Role
            </h3>
            <p className="text-xs text-nf-muted">{member.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-nf-muted hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-nf-ink">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-nf-ink"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-nf-ink">
                Job Title
              </label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-nf-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-nf-ink">
                Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-nf-ink"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-nf-ink">
                Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as WorkspaceRole)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-nf-ink"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-nf-ink">
                Account Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TeamMemberStatus)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-nf-ink"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-nf-ink">
                Team
              </label>
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-nf-ink"
              >
                <option value="">Unassigned</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isConsequentialChange && (
            <label className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <input
                type="checkbox"
                checked={confirmRoleChange}
                onChange={(e) => setConfirmRoleChange(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-amber-300 text-nf-action"
              />
              <span>
                Confirm updating {member.full_name}&apos;s role/status (logged to
                audit history; last-owner protection remains enforced).
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-nf-action px-4 py-2 text-xs font-semibold text-white hover:bg-nf-active disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface MemberDetailDrawerProps {
  member: TeamMember | null;
  activity: TeamActivityLog[];
  onClose: () => void;
  onEdit: (member: TeamMember) => void;
}

export function MemberDetailDrawer({
  member,
  activity,
  onClose,
  onEdit,
}: MemberDetailDrawerProps) {
  if (!member) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-nf-ink/45 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-nf-ink">
              {member.full_name}
            </h3>
            <p className="text-xs text-nf-muted">
              {member.job_title || member.role}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-nf-muted hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <div className="rounded-lg border border-slate-200 bg-nf-canvas p-4 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 text-nf-ink">
              <Mail className="h-3.5 w-3.5 text-nf-muted" />
              <span>{member.email}</span>
            </div>
            {member.phone && (
              <div className="flex items-center gap-2 text-nf-ink">
                <Phone className="h-3.5 w-3.5 text-nf-muted" />
                <span>{member.phone}</span>
              </div>
            )}
            <div className="flex items-center gap-2 text-nf-ink">
              <Shield className="h-3.5 w-3.5 text-nf-muted" />
              <span>
                Role: <strong>{member.role}</strong> · Status:{' '}
                <strong>{member.status}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2 text-nf-ink">
              <Users className="h-3.5 w-3.5 text-nf-muted" />
              <span>
                Team:{' '}
                <strong>
                  {member.team_name ?? 'Unassigned'}
                  {member.department ? ` (${member.department})` : ''}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-2 text-nf-ink">
              <Calendar className="h-3.5 w-3.5 text-nf-muted" />
              <span>
                Joined{' '}
                {new Date(member.joined_at).toLocaleDateString()}
              </span>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-nf-muted">
              Recent Member Activity
            </h4>
            {activity.length === 0 ? (
              <p className="mt-2 text-xs text-nf-muted">
                No recent audit events recorded for this member.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {activity.map((log) => (
                  <li
                    key={log.id}
                    className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                  >
                    <p className="font-semibold text-nf-ink">{log.action}</p>
                    <p className="mt-0.5 text-nf-muted">
                      By {log.actor_name} ({log.actor_role}) ·{' '}
                      {new Date(log.created_at).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-6 py-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(member);
            }}
            className="rounded-lg bg-nf-action px-4 py-2 text-xs font-semibold text-white hover:bg-nf-active"
          >
            Edit Member &amp; Role
          </button>
        </div>
      </div>
    </div>
  );
}
