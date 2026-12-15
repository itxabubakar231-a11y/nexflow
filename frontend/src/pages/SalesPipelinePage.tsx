import { useRecordLink } from '../hooks/useRecordLink';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Plus,
  RefreshCw,
  Search,
  TrendingUp,
} from 'lucide-react';
import {
  DashboardLayout,
  type ActiveNavSection,
} from '../layouts/DashboardLayout';
import { LEAD_STATUSES } from '../modules/crm/crmConstants';
import { LeadFormModal } from '../modules/crm/LeadFormModal';
import { OpportunityDetailModal } from '../modules/sales/OpportunityDetailModal';
import { PipelineAnalyticsBar } from '../modules/sales/PipelineAnalyticsBar';
import { SalesKanbanBoard } from '../modules/sales/SalesKanbanBoard';
import { WonDealWorkflowModal } from '../modules/sales/WonDealWorkflowModal';
import {
  createLead,
  fetchCustomers,
  fetchSalesPipeline,
  updateOpportunity,
  updateOpportunityStage,
} from '../services/api';
import type {
  Customer,
  Lead,
  LeadInput,
  LeadStatus,
  SalesPipelineResponse,
} from '../types/api';

type SortOption =
  | 'updated_at:desc'
  | 'estimated_value:desc'
  | 'estimated_value:asc'
  | 'expected_close_date:asc'
  | 'expected_close_date:desc';

interface SalesPipelinePageProps {
  onNavigate: (section: ActiveNavSection) => void;
}

export function SalesPipelinePage({ onNavigate }: SalesPipelinePageProps) {
  const [pipeline, setPipeline] = useState<SalesPipelineResponse | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [closingWindow, setClosingWindow] = useState('');
  const [sortOption, setSortOption] = useState<SortOption>('updated_at:desc');

  // Interactive modals/state
  const [updatingLeadId, setUpdatingLeadId] = useState<string | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  useRecordLink('sales', setSelectedLeadId);
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [wonWorkflowLead, setWonWorkflowLead] = useState<Lead | null>(null);
  const [wonExistingProjectId, setWonExistingProjectId] = useState<string | null>(
    null
  );
  const [wonExistingInvoiceId, setWonExistingInvoiceId] = useState<string | null>(
    null
  );

  const loadPipeline = useCallback(
    (signal?: AbortSignal) => {
      const [sort_by, sort_dir] = sortOption.split(':');
      setIsLoading(true);
      setError(null);

      Promise.all([
        fetchSalesPipeline(
          {
            search,
            status: statusFilter,
            closing_window: closingWindow,
            sort_by,
            sort_dir,
          },
          signal
        ),
        fetchCustomers({}, signal),
      ])
        .then(([pipelineRes, custRes]) => {
          setPipeline(pipelineRes);
          setCustomers(custRes);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load sales pipeline.'
          );
        })
        .finally(() => {
          if (!signal?.aborted) setIsLoading(false);
        });
    },
    [search, statusFilter, closingWindow, sortOption]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadPipeline(controller.signal);
    return () => controller.abort();
  }, [loadPipeline]);

  const handleMoveStage = async (lead: Lead, nextStatus: LeadStatus) => {
    if (lead.status === nextStatus) return;
    setActionError(null);
    setUpdatingLeadId(lead.id);

    try {
      const result = await updateOpportunityStage(lead.id, nextStatus);
      loadPipeline();
      if (result.transitioned_to_won) {
        setWonExistingProjectId(result.existing_project_id ?? null);
        setWonExistingInvoiceId(result.existing_invoice_id ?? null);
        setWonWorkflowLead(result.opportunity);
      }
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to update opportunity stage.'
      );
    } finally {
      setUpdatingLeadId(null);
    }
  };

  const handleSaveLead = async (input: LeadInput) => {
    if (editingLead) {
      const prevStatus = editingLead.status;
      const updated = await updateOpportunity(editingLead.id, input);
      loadPipeline();
      if (updated.status === 'Won' && prevStatus !== 'Won') {
        setWonWorkflowLead(updated);
      }
    } else {
      const created = await createLead(input);
      loadPipeline();
      if (created.status === 'Won') {
        setWonWorkflowLead(created);
      }
    }
  };

  const currency = pipeline?.analytics.currency ?? 'USD';
  const totalOpportunities = pipeline?.meta.total_all ?? 0;
  const visibleOpportunities = pipeline?.meta.total ?? 0;

  return (
    <DashboardLayout activeNav="sales" onNavigate={onNavigate}>
      <div className="space-y-6">
        {/* Header */}
        <section className="flex flex-col justify-between gap-4 nf-section-head md:flex-row md:items-center">
          <div>
            <h1 className="nf-module-title">Sales Pipeline</h1>
            <p className="mt-1 text-sm text-nf-muted">Drag a deal to change its stage.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadPipeline()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-xs font-medium text-nf-ink hover:bg-nf-canvas disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingLead(null);
                setLeadModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-3.5 py-2 text-xs font-medium text-white hover:bg-nf-active"
            >
              <Plus className="h-3.5 w-3.5" />
              New Opportunity
            </button>
          </div>
        </section>

        {/* Error Banner */}
        {(error || actionError) && (
          <section
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-900 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <h3 className="text-sm font-semibold">Sales Pipeline notice</h3>
                <p className="mt-0.5 text-xs text-rose-700">
                  {error ?? actionError}
                </p>
              </div>
            </div>
            {error && (
              <button
                type="button"
                onClick={() => loadPipeline()}
                className="shrink-0 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100"
              >
                Retry
              </button>
            )}
          </section>
        )}

        {/* Pipeline Analytics */}
        <PipelineAnalyticsBar
          analytics={pipeline?.analytics ?? null}
          isLoading={isLoading}
        />

        {/* Toolbar */}
        <section className="rounded-lg border border-nf-muted/15 bg-white p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-nf-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search opportunities by deal, customer, or company..."
                className="w-full rounded-lg border border-nf-muted/25 bg-nf-canvas py-2 pl-9 pr-3 text-xs text-nf-ink placeholder:text-nf-muted focus:border-nf-action focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter by stage"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
              >
                <option value="">All Stages</option>
                {LEAD_STATUSES.map((statusOption) => (
                  <option key={statusOption} value={statusOption}>
                    {statusOption}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by expected closing date"
                value={closingWindow}
                onChange={(e) => setClosingWindow(e.target.value)}
                className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
              >
                <option value="">All Closing Dates</option>
                <option value="overdue">Overdue Close Date</option>
                <option value="this_month">Closing This Month</option>
                <option value="next_30_days">Next 30 Days</option>
                <option value="no_date">No Closing Date</option>
              </select>

              <div className="flex items-center gap-1.5 rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5">
                <ArrowUpDown className="h-3.5 w-3.5 text-nf-muted" />
                <select
                  aria-label="Sort opportunities"
                  value={sortOption}
                  onChange={(e) => setSortOption(e.target.value as SortOption)}
                  className="bg-transparent text-xs text-nf-ink focus:outline-none"
                >
                  <option value="updated_at:desc">Recently Updated</option>
                  <option value="estimated_value:desc">
                    Deal Value: High to Low
                  </option>
                  <option value="estimated_value:asc">
                    Deal Value: Low to High
                  </option>
                  <option value="expected_close_date:asc">
                    Closing Date: Soonest
                  </option>
                  <option value="expected_close_date:desc">
                    Closing Date: Latest
                  </option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Empty State or Kanban Board */}
        {!isLoading && error && !pipeline ? <p className="nf-unavailable" role="status">Opportunities unavailable</p> : !isLoading && !error && totalOpportunities === 0 ? (
          <section className="flex flex-col items-center justify-center rounded-lg border border-dashed border-nf-muted/30 bg-white px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-md bg-nf-action/10 text-nf-action">
              <TrendingUp className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-nf-ink">
              No opportunities yet
            </h3>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-nf-muted">
              Create an opportunity here or add a lead in Customers.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingLead(null);
                setLeadModalOpen(true);
              }}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white hover:bg-nf-active"
            >
              <Plus className="h-3.5 w-3.5" />
              Create First Opportunity
            </button>
          </section>
        ) : (
          <>
            {!isLoading && visibleOpportunities === 0 && totalOpportunities > 0 && (
              <div className="rounded-lg border border-nf-muted/15 bg-white px-4 py-3 text-xs text-nf-muted">
                No opportunities match the active filters. Clear search or
                filter selections to view all {totalOpportunities} deals.
              </div>
            )}

            <SalesKanbanBoard
              stages={pipeline?.stages ?? []}
              currency={currency}
              isLoading={isLoading}
              updatingLeadId={updatingLeadId}
              onSelectLead={(lead) => setSelectedLeadId(lead.id)}
              onMoveStage={handleMoveStage}
            />
          </>
        )}
      </div>

      {/* Deal Details Drawer */}
      <OpportunityDetailModal
        leadId={selectedLeadId}
        onClose={() => setSelectedLeadId(null)}
        onEdit={(lead) => {
          setEditingLead(lead);
          setLeadModalOpen(true);
        }}
        onMoveStage={handleMoveStage}
        onDataChanged={() => loadPipeline()}
      />

      {/* Create / Edit Lead Form (reused from CRM) */}
      <LeadFormModal
        isOpen={leadModalOpen}
        initialLead={editingLead}
        customers={customers}
        onSubmit={handleSaveLead}
        onClose={() => {
          setLeadModalOpen(false);
          setEditingLead(null);
        }}
      />

      {/* Won Deal Next-Step Workflow Modal */}
      <WonDealWorkflowModal
        lead={wonWorkflowLead}
        existingProjectId={wonExistingProjectId}
        existingInvoiceId={wonExistingInvoiceId}
        customers={customers}
        currency={currency}
        onClose={() => {
          setWonWorkflowLead(null);
          setWonExistingProjectId(null);
          setWonExistingInvoiceId(null);
        }}
        onCompleted={() => loadPipeline()}
        onOpenProjects={() => onNavigate('projects')}
        onOpenFinance={() => onNavigate('finance')}
      />
    </DashboardLayout>
  );
}
