import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Building2,
  CalendarPlus,
  CheckCircle2,
  Circle,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Phone,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAccount } from '../../layouts/workspace';
import { validCustomerProfile } from './profile';
import {
  CUSTOMER_STATUS_BADGE,
  INTERACTION_TYPES,
  LEAD_STATUS_BADGE,
} from './crmConstants';
import {
  formatActivityTimestamp,
  formatCurrency,
  formatShortDate,
} from '../dashboard/formatters';
import {
  createCustomerInteraction,
  createFollowUp,
  deleteFollowUp,
  fetchCustomerProfile,
  updateFollowUp,
} from '../../services/api';
import type {
  Customer,
  CustomerProfileData,
  FollowUp,
  InteractionType,
} from '../../types/api';

interface CustomerProfileDrawerProps {
  customerId: string | null;
  onClose: () => void;
  onEditCustomer: (customer: Customer) => void;
  onAddLeadForCustomer: (customerId: string) => void;
  onDataChanged: () => void;
}

export function CustomerProfileDrawer({
  customerId,
  onClose,
  onEditCustomer,
  onAddLeadForCustomer,
  onDataChanged,
}: CustomerProfileDrawerProps) {
  const { auth } = useAccount();
  const workspace = auth?.activeWorkspaceId;
  const [loadedProfile, setProfile] = useState<CustomerProfileData | null>(null);
  const request = useRef<AbortController | null>(null);
  const profile = loadedProfile && customerId && validCustomerProfile(loadedProfile, customerId, workspace) ? loadedProfile : null;
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline interaction form
  const [interactionType, setInteractionType] = useState<InteractionType>('Note');
  const [interactionSummary, setInteractionSummary] = useState('');
  const [interactionNotes, setInteractionNotes] = useState('');
  const [isAddingInteraction, setIsAddingInteraction] = useState(false);

  // Inline follow-up form
  const [followUpTitle, setFollowUpTitle] = useState('');
  const [followUpDueDate, setFollowUpDueDate] = useState('');
  const [followUpNotes, setFollowUpNotes] = useState('');
  const [isAddingFollowUp, setIsAddingFollowUp] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadProfile = useCallback(() => {
    if (!customerId) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const signal = controller.signal;
    setIsLoading(true);
    setError(null);
    fetchCustomerProfile(customerId, signal)
      .then((data) => {
        if (signal.aborted) return;
        if (!validCustomerProfile(data, customerId, workspace)) {
          throw new Error('The customer profile does not match this record or workspace.');
        }
        setProfile(data);
      })
      .catch((err: unknown) => {
        if (signal.aborted) return;
        setProfile(null);
        setError(err instanceof Error ? err.message : 'Unable to load customer profile.');
      })
      .finally(() => {
        if (!signal.aborted) setIsLoading(false);
      });
  }, [customerId, workspace]);

  useEffect(() => {
    setProfile(null);
    setError(null);
    setActionError(null);
    if (customerId) loadProfile();
    return () => request.current?.abort();
  }, [customerId, loadProfile]);

  if (!customerId) {
    return null;
  }

  const handleAddInteraction = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerId || !interactionSummary.trim()) return;
    setActionError(null);
    setIsAddingInteraction(true);
    try {
      await createCustomerInteraction(customerId, {
        interaction_type: interactionType,
        summary: interactionSummary.trim(),
        notes: interactionNotes.trim(),
      });
      setInteractionSummary('');
      setInteractionNotes('');
      loadProfile();
      onDataChanged();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to record interaction.'
      );
    } finally {
      setIsAddingInteraction(false);
    }
  };

  const handleAddFollowUp = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerId || !followUpTitle.trim() || !followUpDueDate) return;
    setActionError(null);
    setIsAddingFollowUp(true);
    try {
      await createFollowUp({
        customer_id: customerId,
        title: followUpTitle.trim(),
        due_date: followUpDueDate,
        notes: followUpNotes.trim(),
      });
      setFollowUpTitle('');
      setFollowUpDueDate('');
      setFollowUpNotes('');
      loadProfile();
      onDataChanged();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to schedule follow-up.'
      );
    } finally {
      setIsAddingFollowUp(false);
    }
  };

  const handleToggleFollowUp = async (item: FollowUp) => {
    setActionError(null);
    const nextStatus = item.status === 'Completed' ? 'Pending' : 'Completed';
    try {
      await updateFollowUp(item.id, { status: nextStatus });
      loadProfile();
      onDataChanged();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update follow-up.'
      );
    }
  };

  const handleDeleteFollowUp = async (followUpId: string) => {
    setActionError(null);
    try {
      await deleteFollowUp(followUpId);
      loadProfile();
      onDataChanged();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to delete follow-up.'
      );
    }
  };

  const customer = !isLoading && !error ? profile?.customer : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-nf-ink/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-profile-title"
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Drawer Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-nf-muted/15 px-4 py-4 sm:px-6">
          <div className="min-w-0 break-words">
            <h2
              id="customer-profile-title"
              className="text-lg font-semibold text-nf-ink"
            >
              {customer?.full_name ?? 'Customer Profile'}
            </h2>
            {customer && (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-nf-muted">
                {customer.company_name && (
                  <span className="inline-flex items-center gap-1 font-medium text-nf-ink">
                    <Building2 className="h-3.5 w-3.5 text-nf-muted" />
                    {customer.company_name}
                  </span>
                )}
                <span>•</span>
                <span>{customer.customer_type}</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${CUSTOMER_STATUS_BADGE[customer.status]}`}
                >
                  {customer.status}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {customer && (
              <button
                type="button"
                onClick={() => onEditCustomer(customer)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-nf-muted/30 px-3 py-1.5 text-xs font-medium text-nf-ink hover:bg-nf-canvas"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close customer profile"
              className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="min-w-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
            >
              {actionError}
            </div>
          )}

          {isLoading ? (
            <div className="space-y-4">
              <div className="h-28 animate-pulse rounded-lg bg-nf-canvas" />
              <div className="h-32 animate-pulse rounded-lg bg-nf-canvas" />
              <div className="h-40 animate-pulse rounded-lg bg-nf-canvas" />
            </div>
          ) : error ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
              {error}
              <button type="button" onClick={loadProfile} className="ml-3 font-semibold underline">Retry</button>
            </div>
          ) : customer && profile ? (
            <>
              {/* Contact Details Card */}
              <section className="rounded-lg border border-nf-muted/15 bg-nf-canvas/60 p-4">
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div className="flex items-center gap-2 text-nf-ink">
                    <Mail className="h-4 w-4 shrink-0 text-nf-muted" />
                    <span className="truncate">
                      {customer.email || 'No email added'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-nf-ink">
                    <Phone className="h-4 w-4 shrink-0 text-nf-muted" />
                    <span>{customer.phone || 'No phone added'}</span>
                  </div>
                  <div className="flex items-center gap-2 text-nf-ink">
                    <Globe className="h-4 w-4 shrink-0 text-nf-muted" />
                    {customer.website ? (
                      <a
                        href={customer.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 truncate text-nf-action hover:underline"
                      >
                        {customer.website}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-nf-muted">No website added</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-nf-ink">
                    <MapPin className="h-4 w-4 shrink-0 text-nf-muted" />
                    <span className="truncate">
                      {customer.address || 'No address added'}
                    </span>
                  </div>
                </div>

                {customer.notes && (
                  <p className="mt-3 border-t border-nf-muted/15 pt-3 text-xs leading-relaxed text-nf-ink">
                    {customer.notes}
                  </p>
                )}

                <p className="mt-3 text-[11px] text-nf-muted">
                  Customer since {formatShortDate(customer.created_at)}
                </p>
              </section>

              {/* Associated Leads & Opportunities */}
              <section>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-nf-ink">
                    Associated Leads &amp; Opportunities ({profile.leads.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => onAddLeadForCustomer(customer.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-nf-action/10 px-2.5 py-1.5 text-xs font-medium text-nf-action hover:bg-nf-action/15"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Lead
                  </button>
                </div>

                {profile.leads.length === 0 ? (
                  <p className="mt-2 rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/50 p-4 text-xs text-nf-muted">
                    No leads or opportunities linked to this customer yet.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {profile.leads.map((lead) => (
                      <li
                        key={lead.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-nf-muted/15 bg-white p-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-nf-ink">
                            {lead.title}
                          </p>
                          <p className="mt-0.5 text-xs text-nf-muted">
                            {lead.source} • Close:{' '}
                            {formatShortDate(lead.expected_close_date)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="text-xs font-semibold text-nf-ink tabular-nums">
                            {formatCurrency(lead.estimated_value)}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${LEAD_STATUS_BADGE[lead.status]}`}
                          >
                            {lead.status}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Follow-ups */}
              <section>
                <div className="flex items-center gap-2">
                  <CalendarPlus className="h-4 w-4 text-nf-action" />
                  <h3 className="text-sm font-semibold text-nf-ink">
                    Follow-ups ({profile.follow_ups.length})
                  </h3>
                </div>

                <form
                  onSubmit={handleAddFollowUp}
                  className="mt-2.5 grid grid-cols-1 gap-2 rounded-lg border border-nf-muted/15 bg-nf-canvas/60 p-3 sm:grid-cols-3"
                >
                  <input
                    type="text"
                    required
                    value={followUpTitle}
                    onChange={(e) => setFollowUpTitle(e.target.value)}
                    placeholder="Follow-up task..."
                    className="rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none sm:col-span-2"
                  />
                  <input
                    type="date"
                    required
                    value={followUpDueDate}
                    onChange={(e) => setFollowUpDueDate(e.target.value)}
                    className="rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                  />
                  <input
                    type="text"
                    value={followUpNotes}
                    onChange={(e) => setFollowUpNotes(e.target.value)}
                    placeholder="Optional notes..."
                    className="rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none sm:col-span-2"
                  />
                  <button
                    type="submit"
                    disabled={isAddingFollowUp}
                    className="rounded-lg bg-nf-action px-3 py-1.5 text-xs font-medium text-white hover:bg-nf-active disabled:opacity-60"
                  >
                    {isAddingFollowUp ? 'Saving...' : 'Schedule'}
                  </button>
                </form>

                {profile.follow_ups.length === 0 ? (
                  <p className="mt-2 text-xs text-nf-muted">
                    No follow-ups scheduled for this customer.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {profile.follow_ups.map((item) => {
                      const isDone = item.status === 'Completed';
                      return (
                        <li
                          key={item.id}
                          className="flex items-start justify-between gap-3 rounded-lg border border-nf-muted/15 p-3 text-xs"
                        >
                          <div className="flex items-start gap-2.5">
                            <button
                              type="button"
                              onClick={() => handleToggleFollowUp(item)}
                              aria-label={
                                isDone
                                  ? 'Mark follow-up as pending'
                                  : 'Mark follow-up as completed'
                              }
                              className="mt-0.5 text-nf-action hover:text-nf-active"
                            >
                              {isDone ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                              ) : (
                                <Circle className="h-4 w-4 text-nf-muted" />
                              )}
                            </button>
                            <div>
                              <p
                                className={`font-medium ${
                                  isDone
                                    ? 'text-nf-muted line-through'
                                    : 'text-nf-ink'
                                }`}
                              >
                                {item.title}
                              </p>
                              <p className="mt-0.5 text-[11px] text-nf-muted">
                                Due {formatShortDate(item.due_date)} •{' '}
                                {item.status}
                              </p>
                              {item.notes && (
                                <p className="mt-1 text-nf-muted">
                                  {item.notes}
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteFollowUp(item.id)}
                            aria-label="Delete follow-up"
                            className="rounded p-1 text-nf-muted hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Interaction History */}
              <section>
                <div className="flex items-center gap-2">
                  <MessageSquarePlus className="h-4 w-4 text-nf-teal" />
                  <h3 className="text-sm font-semibold text-nf-ink">
                    Interaction History ({profile.interactions.length})
                  </h3>
                </div>

                <form
                  onSubmit={handleAddInteraction}
                  className="mt-2.5 space-y-2 rounded-lg border border-nf-muted/15 bg-nf-canvas/60 p-3"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <select
                      value={interactionType}
                      onChange={(e) =>
                        setInteractionType(e.target.value as InteractionType)
                      }
                      className="rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                    >
                      {INTERACTION_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={interactionSummary}
                      onChange={(e) => setInteractionSummary(e.target.value)}
                      placeholder="Summary of interaction..."
                      className="rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none sm:col-span-2"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={interactionNotes}
                      onChange={(e) => setInteractionNotes(e.target.value)}
                      placeholder="Detailed notes (optional)..."
                      className="flex-1 rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isAddingInteraction}
                      className="rounded-lg bg-nf-ink px-3 py-1.5 text-xs font-medium text-white hover:bg-nf-ink/90 disabled:opacity-60"
                    >
                      {isAddingInteraction ? 'Logging...' : 'Log Interaction'}
                    </button>
                  </div>
                </form>

                {profile.interactions.length === 0 ? (
                  <p className="mt-2 text-xs text-nf-muted">
                    No interactions recorded yet.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-2.5">
                    {profile.interactions.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-lg border border-nf-muted/15 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 font-medium text-nf-ink">
                            <span className="rounded bg-nf-teal/12 px-2 py-0.5 text-[11px] font-medium text-nf-teal">
                              {item.interaction_type}
                            </span>
                            {item.summary}
                          </span>
                          <span className="shrink-0 text-[11px] text-nf-muted">
                            {formatActivityTimestamp(item.occurred_at)}
                          </span>
                        </div>
                        {item.notes && (
                          <p className="mt-1.5 text-nf-muted">{item.notes}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
