import { useEffect, useState } from 'react';
import { Calendar, Mail, Phone, UserCheck, X } from 'lucide-react';
import { LEAD_STATUSES, LEAD_STATUS_BADGE } from './crmConstants';
import {
  formatActivityTimestamp,
  formatCurrency,
  formatShortDate,
} from '../dashboard/formatters';
import { fetchLeadDetail } from '../../services/api';
import type { Lead, LeadDetailData, LeadStatus } from '../../types/api';

interface LeadDetailModalProps {
  leadId: string | null;
  onClose: () => void;
  onEdit: (lead: Lead) => void;
  onStatusChange: (leadId: string, status: LeadStatus) => Promise<void>;
}

export function LeadDetailModal({
  leadId,
  onClose,
  onEdit,
  onStatusChange,
}: LeadDetailModalProps) {
  const [detail, setDetail] = useState<LeadDetailData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!leadId) {
      setDetail(null);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    fetchLeadDetail(leadId, controller.signal)
      .then((res) => setDetail(res))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setError(
          err instanceof Error ? err.message : 'Unable to load lead details.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [leadId]);

  if (!leadId) {
    return null;
  }

  const lead = detail?.lead;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-nf-ink/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lead-detail-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-nf-muted/15 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-nf-muted/15 pb-4">
          <div>
            <h2
              id="lead-detail-title"
              className="text-base font-semibold text-nf-ink"
            >
              {lead?.title ?? 'Lead Details'}
            </h2>
            {lead && (
              <p className="mt-0.5 text-xs text-nf-muted">
                {lead.contact_name}
                {lead.company_name ? ` • ${lead.company_name}` : ''}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {lead && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(lead);
                }}
                className="rounded-lg border border-nf-muted/30 px-3 py-1.5 text-xs font-medium text-nf-ink hover:bg-nf-canvas"
              >
                Edit Lead
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close lead details"
              className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="mt-5 space-y-3">
            <div className="h-20 animate-pulse rounded-lg bg-nf-canvas" />
            <div className="h-24 animate-pulse rounded-lg bg-nf-canvas" />
          </div>
        ) : error ? (
          <div className="mt-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
            {error}
          </div>
        ) : lead ? (
          <div className="mt-5 space-y-5">
            <div className="grid grid-cols-1 gap-4 rounded-lg bg-nf-canvas p-4 sm:grid-cols-3">
              <div>
                <p className="text-[11px] font-medium text-nf-muted">
                  Estimated Deal Value
                </p>
                <p className="mt-1 text-lg font-semibold text-nf-ink tabular-nums">
                  {formatCurrency(lead.estimated_value)}
                </p>
              </div>

              <div>
                <p className="text-[11px] font-medium text-nf-muted">
                  Stage / Status
                </p>
                <div className="mt-1">
                  <select
                    value={lead.status}
                    onChange={async (e) => {
                      const next = e.target.value as LeadStatus;
                      await onStatusChange(lead.id, next);
                      setDetail((prev) =>
                        prev
                          ? { ...prev, lead: { ...prev.lead, status: next } }
                          : prev
                      );
                    }}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium focus:outline-none ${LEAD_STATUS_BADGE[lead.status]}`}
                  >
                    {LEAD_STATUSES.map((statusOption) => (
                      <option key={statusOption} value={statusOption}>
                        {statusOption}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium text-nf-muted">Source</p>
                <p className="mt-1 text-sm font-medium text-nf-ink">
                  {lead.source}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="flex items-center gap-2 text-nf-ink">
                <Mail className="h-4 w-4 text-nf-muted" aria-hidden="true" />
                <span>{lead.email || 'No email provided'}</span>
              </div>
              <div className="flex items-center gap-2 text-nf-ink">
                <Phone className="h-4 w-4 text-nf-muted" aria-hidden="true" />
                <span>{lead.phone || 'No phone provided'}</span>
              </div>
              <div className="flex items-center gap-2 text-nf-ink">
                <Calendar
                  className="h-4 w-4 text-nf-muted"
                  aria-hidden="true"
                />
                <span>
                  Expected Close: {formatShortDate(lead.expected_close_date)}
                </span>
              </div>
              <div className="flex items-center gap-2 text-nf-ink">
                <Calendar
                  className="h-4 w-4 text-nf-action"
                  aria-hidden="true"
                />
                <span>Follow-up: {formatShortDate(lead.follow_up_date)}</span>
              </div>
              <div className="flex items-center gap-2 text-nf-ink sm:col-span-2">
                <UserCheck
                  className="h-4 w-4 text-nf-muted"
                  aria-hidden="true"
                />
                <span>Assigned to: {lead.assigned_to || 'Unassigned'}</span>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-nf-ink">
                Notes
              </h3>
              <p className="mt-1.5 rounded-lg border border-nf-muted/15 bg-nf-canvas/50 p-3 text-xs leading-relaxed text-nf-ink">
                {lead.notes || 'No notes recorded for this lead yet.'}
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-nf-ink">
                Linked Follow-ups ({detail?.follow_ups.length ?? 0})
              </h3>
              {detail && detail.follow_ups.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {detail.follow_ups.map((fu) => (
                    <li
                      key={fu.id}
                      className="flex items-center justify-between rounded-lg border border-nf-muted/15 px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-nf-ink">
                        {fu.title}
                      </span>
                      <span className="text-nf-muted">
                        {formatShortDate(fu.due_date)} • {fu.status}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xs text-nf-muted">
                  No follow-ups linked to this lead.
                </p>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold text-nf-ink">
                Linked Interactions ({detail?.interactions.length ?? 0})
              </h3>
              {detail && detail.interactions.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {detail.interactions.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-lg border border-nf-muted/15 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-nf-ink">
                          [{item.interaction_type}] {item.summary}
                        </span>
                        <span className="text-nf-muted">
                          {formatActivityTimestamp(item.occurred_at)}
                        </span>
                      </div>
                      {item.notes && (
                        <p className="mt-1 text-nf-muted">{item.notes}</p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xs text-nf-muted">
                  No interactions linked to this lead.
                </p>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
