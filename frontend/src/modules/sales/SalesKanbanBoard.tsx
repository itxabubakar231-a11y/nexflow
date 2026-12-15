import { useState, type DragEvent } from 'react';
import {
  Building2,
  Calendar,
  GripVertical,
  User,
  UserCheck,
} from 'lucide-react';
import { LEAD_STATUSES, LEAD_STATUS_BADGE } from '../crm/crmConstants';
import { formatCurrency, formatShortDate } from '../dashboard/formatters';
import type { Lead, LeadStatus, SalesStageBucket } from '../../types/api';

const STAGE_TOP_ACCENT: Record<LeadStatus, string> = {
  New: 'border-t-nf-action',
  Contacted: 'border-t-nf-teal',
  Interested: 'border-t-nf-teal',
  Negotiation: 'border-t-amber-500',
  Won: 'border-t-emerald-500',
  Lost: 'border-t-slate-400',
};

interface SalesKanbanBoardProps {
  stages: SalesStageBucket[];
  currency: string;
  isLoading: boolean;
  updatingLeadId: string | null;
  onSelectLead: (lead: Lead) => void;
  onMoveStage: (lead: Lead, nextStatus: LeadStatus) => Promise<void>;
}

export function SalesKanbanBoard({
  stages,
  currency,
  isLoading,
  updatingLeadId,
  onSelectLead,
  onMoveStage,
}: SalesKanbanBoardProps) {
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStatus | null>(null);

  const allLeadsMap = new Map<string, Lead>();
  stages.forEach((bucket) => {
    bucket.items.forEach((item) => allLeadsMap.set(item.id, item));
  });

  const handleDragStart = (e: DragEvent<HTMLDivElement>, lead: Lead) => {
    setDraggingLeadId(lead.id);
    e.dataTransfer.setData('text/plain', lead.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: DragEvent<HTMLElement>, stage: LeadStatus) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverStage !== stage) {
      setDragOverStage(stage);
    }
  };

  const handleDrop = async (e: DragEvent<HTMLElement>, targetStage: LeadStatus) => {
    e.preventDefault();
    const leadId = e.dataTransfer.getData('text/plain') || draggingLeadId;
    setDraggingLeadId(null);
    setDragOverStage(null);

    if (!leadId) return;
    const lead = allLeadsMap.get(leadId);
    if (!lead || lead.status === targetStage) return;
    await onMoveStage(lead, targetStage);
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6">
        {LEAD_STATUSES.map((stage) => (
          <div
            key={stage}
            className="h-96 animate-pulse rounded-lg border border-nf-muted/15 bg-white p-3"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto pb-2">
      <div className="grid min-w-[1140px] grid-cols-6 gap-3.5">
        {stages.map((column) => {
          const isDropTarget = dragOverStage === column.status;
          return (
            <section
              key={column.status}
              aria-label={`${column.status} stage`}
              onDragOver={(e) => handleDragOver(e, column.status)}
              onDragLeave={() => {
                if (dragOverStage === column.status) {
                  setDragOverStage(null);
                }
              }}
              onDrop={(e) => handleDrop(e, column.status)}
              className={`flex min-h-[460px] flex-col rounded-lg border border-t-4 bg-nf-canvas/80 transition-colors ${
                STAGE_TOP_ACCENT[column.status]
              } ${
                isDropTarget
                  ? 'border-nf-action bg-nf-action/5 ring-2 ring-nf-action/20'
                  : 'border-nf-muted/15'
              }`}
            >
              {/* Column Header */}
              <div className="border-b border-nf-muted/15 bg-white/90 px-3.5 py-3 rounded-t-lg">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${LEAD_STATUS_BADGE[column.status]}`}
                  >
                    {column.status}
                  </span>
                  <span className="rounded-full bg-nf-canvas px-2 py-0.5 text-[11px] font-semibold text-nf-ink tabular-nums">
                    {column.count}
                  </span>
                </div>
                <p className="mt-2 text-xs font-semibold text-nf-ink tabular-nums">
                  {formatCurrency(column.total_value, currency)}
                </p>
              </div>

              {/* Cards */}
              <div className="flex-1 space-y-2.5 p-2.5">
                {column.items.length === 0 ? (
                  <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-nf-muted/25 bg-white/50 px-3 text-center text-[11px] text-nf-muted">
                    Drop deal here or create a lead in {column.status}
                  </div>
                ) : (
                  column.items.map((lead) => {
                    const isUpdating = updatingLeadId === lead.id;
                    const isDragging = draggingLeadId === lead.id;

                    return (
                      <div
                        key={lead.id}
                        draggable={!isUpdating}
                        onDragStart={(e) => handleDragStart(e, lead)}
                        onDragEnd={() => {
                          setDraggingLeadId(null);
                          setDragOverStage(null);
                        }}
                        onClick={() => onSelectLead(lead)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectLead(lead);
                          }
                        }}
                        className={`group cursor-pointer rounded-lg border border-nf-muted/15 bg-white p-3.5 transition-all hover:border-nf-action/40 hover:shadow-sm ${
                          isDragging ? 'opacity-50' : ''
                        } ${isUpdating ? 'pointer-events-none opacity-60' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <h4 className="line-clamp-2 text-xs font-semibold leading-snug text-nf-ink group-hover:text-nf-action">
                            {lead.title}
                          </h4>
                          <GripVertical
                            className="h-3.5 w-3.5 shrink-0 text-nf-muted/60 group-hover:text-nf-muted"
                            aria-hidden="true"
                          />
                        </div>

                        <div className="mt-2 space-y-1 text-[11px] text-nf-muted">
                          <div className="flex items-center gap-1.5 text-nf-ink">
                            <User className="h-3 w-3 shrink-0 text-nf-muted" />
                            <span className="truncate font-medium">
                              {lead.contact_name}
                            </span>
                          </div>
                          {lead.company_name && (
                            <div className="flex items-center gap-1.5">
                              <Building2 className="h-3 w-3 shrink-0" />
                              <span className="truncate">
                                {lead.company_name}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-nf-muted/12 pt-2.5">
                          <span className="text-xs font-semibold text-nf-ink tabular-nums">
                            {formatCurrency(lead.estimated_value, currency)}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-nf-muted">
                            <Calendar className="h-3 w-3" />
                            {formatShortDate(lead.expected_close_date)}
                          </span>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${LEAD_STATUS_BADGE[lead.status]}`}
                          >
                            {lead.status}
                          </span>
                          {lead.assigned_to && (
                            <span className="inline-flex items-center gap-1 truncate text-[10px] text-nf-muted">
                              <UserCheck className="h-3 w-3 shrink-0" />
                              <span className="truncate">{lead.assigned_to}</span>
                            </span>
                          )}
                        </div>

                        {/* Accessible stage switcher for touch/keyboard */}
                        <div
                          className="mt-2.5 border-t border-nf-muted/10 pt-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            aria-label={`Move ${lead.title} to stage`}
                            value={lead.status}
                            disabled={isUpdating}
                            onChange={(e) =>
                              onMoveStage(lead, e.target.value as LeadStatus)
                            }
                            className="w-full rounded-md border border-nf-muted/15 bg-nf-canvas px-2 py-1 text-[11px] font-medium text-nf-ink focus:border-nf-action focus:outline-none"
                          >
                            {LEAD_STATUSES.map((statusOption) => (
                              <option key={statusOption} value={statusOption}>
                                Stage: {statusOption}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
