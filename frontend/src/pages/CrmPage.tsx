import { useRecordLink } from '../hooks/useRecordLink';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Circle,
  Eye,
  Handshake,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  UserRoundPlus,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { KpiCard } from '../components/KpiCard';
import {
  DashboardLayout,
  type ActiveNavSection,
} from '../layouts/DashboardLayout';
import { ConfirmDeleteModal } from '../modules/crm/ConfirmDeleteModal';
import {
  CUSTOMER_STATUSES,
  CUSTOMER_STATUS_BADGE,
  CUSTOMER_TYPES,
  LEAD_STATUSES,
  LEAD_STATUS_BADGE,
} from '../modules/crm/crmConstants';
import { CustomerFormModal } from '../modules/crm/CustomerFormModal';
import { CustomerProfileDrawer } from '../modules/crm/CustomerProfileDrawer';
import { LeadDetailModal } from '../modules/crm/LeadDetailModal';
import { LeadFormModal } from '../modules/crm/LeadFormModal';
import {
  formatActivityTimestamp,
  formatCurrency,
  formatInteger,
  formatShortDate,
} from '../modules/dashboard/formatters';
import {
  createCustomer,
  createFollowUp,
  createLead,
  deleteCustomer,
  deleteFollowUp,
  deleteLead,
  fetchAllInteractions,
  fetchCrmOverview,
  fetchCustomers,
  fetchFollowUps,
  fetchLeads,
  updateCustomer,
  updateFollowUp,
  updateLead,
} from '../services/api';
import type {
  CrmOverview,
  Customer,
  CustomerInput,
  CustomerInteraction,
  FollowUp,
  Lead,
  LeadInput,
  LeadStatus,
} from '../types/api';

type CrmTab = 'customers' | 'leads' | 'follow-ups';
const PAGE_SIZE = 10;

interface CrmPageProps {
  onNavigate: (section: ActiveNavSection) => void;
  openAddCustomerOnMount?: boolean;
  onHandledInitialAction?: () => void;
}

export function CrmPage({
  onNavigate,
  openAddCustomerOnMount = false,
  onHandledInitialAction,
}: CrmPageProps) {
  const [activeTab, setActiveTab] = useState<CrmTab>('customers');

  const [overview, setOverview] = useState<CrmOverview | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [interactions, setInteractions] = useState<CustomerInteraction[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & search
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerTypeFilter, setCustomerTypeFilter] = useState('');
  const [customerStatusFilter, setCustomerStatusFilter] = useState('');
  const [customerPage, setCustomerPage] = useState(1);

  const [leadSearch, setLeadSearch] = useState('');
  const [leadStatusFilter, setLeadStatusFilter] = useState('');
  const [leadPage, setLeadPage] = useState(1);

  const [linkedFollowUp, setLinkedFollowUp]=useState('');
  const [followUpFilter, setFollowUpFilter] = useState<'Pending' | 'Completed' | ''>('Pending');

  // Modals & Drawers
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [viewingCustomerId, setViewingCustomerId] = useState<string | null>(null);
  useRecordLink('customers', setViewingCustomerId);

  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [defaultLeadCustomerId, setDefaultLeadCustomerId] = useState<string | null>(null);
  const [viewingLeadId, setViewingLeadId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'customer' | 'lead' | 'follow-up';
    id: string;
    label: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Quick follow-up scheduler inside Follow-ups tab
  const [newFollowUpCustomerId, setNewFollowUpCustomerId] = useState('');
  const [newFollowUpTitle, setNewFollowUpTitle] = useState('');
  const [newFollowUpDate, setNewFollowUpDate] = useState('');
  const [newFollowUpNotes, setNewFollowUpNotes] = useState('');
  const [isSavingFollowUp, setIsSavingFollowUp] = useState(false);
  const [tabActionError, setTabActionError] = useState<string | null>(null);

  const loadAll = useCallback((signal?: AbortSignal) => {
    setIsLoading(true);
    setError(null);

    Promise.all([
      fetchCrmOverview(signal),
      fetchCustomers({}, signal),
      fetchLeads({}, signal),
      fetchFollowUps({}, signal),
      fetchAllInteractions({}, signal),
    ])
      .then(([ov, custRows, leadRows, fuRows, intRows]) => {
        setOverview(ov);
        setCustomers(custRows);
        setLeads(leadRows);
        setFollowUps(fuRows);
        setInteractions(intRows);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load CRM workspace data.'
        );
      })
      .finally(() => {
        if (!signal?.aborted) setIsLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll]);

  useEffect(() => {
    if (openAddCustomerOnMount) {
      setEditingCustomer(null);
      setCustomerModalOpen(true);
      onHandledInitialAction?.();
    }
  }, [openAddCustomerOnMount, onHandledInitialAction]);

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    customers.forEach((c) => map.set(c.id, c));
    return map;
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (customerTypeFilter && c.customer_type !== customerTypeFilter) {
        return false;
      }
      if (customerStatusFilter && c.status !== customerStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.company_name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [customers, customerSearch, customerTypeFilter, customerStatusFilter]);

  const customerTotalPages = Math.max(
    1,
    Math.ceil(filteredCustomers.length / PAGE_SIZE)
  );
  const paginatedCustomers = filteredCustomers.slice(
    (customerPage - 1) * PAGE_SIZE,
    customerPage * PAGE_SIZE
  );

  useEffect(() => {
    setCustomerPage(1);
  }, [customerSearch, customerTypeFilter, customerStatusFilter]);

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return leads.filter((l) => {
      if (leadStatusFilter && l.status !== leadStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        l.contact_name.toLowerCase().includes(q) ||
        l.company_name.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        l.source.toLowerCase().includes(q)
      );
    });
  }, [leads, leadSearch, leadStatusFilter]);

  const leadTotalPages = Math.max(1, Math.ceil(filteredLeads.length / PAGE_SIZE));
  const paginatedLeads = filteredLeads.slice(
    (leadPage - 1) * PAGE_SIZE,
    leadPage * PAGE_SIZE
  );

  useEffect(() => {
    setLeadPage(1);
  }, [leadSearch, leadStatusFilter]);

  const revealFollowUp = useCallback((id: string) => {
    setActiveTab('follow-ups');
    setFollowUpFilter('');
    setLinkedFollowUp(id);
  }, []);
  useRecordLink('customers', revealFollowUp, 'followUp');
  useEffect(() => {
    if (linkedFollowUp && activeTab === 'follow-ups' && !isLoading) {
      document.getElementById('followup-' + linkedFollowUp)?.focus();
    }
  }, [linkedFollowUp, activeTab, isLoading, followUps]);

  const filteredFollowUps = useMemo(() => {
    if (!followUpFilter) return followUps;
    return followUps.filter((f) => f.status === followUpFilter);
  }, [followUps, followUpFilter]);

  // Handlers
  const handleSaveCustomer = async (input: CustomerInput) => {
    if (editingCustomer) {
      await updateCustomer(editingCustomer.id, input);
    } else {
      await createCustomer(input);
    }
    loadAll();
  };

  const handleSaveLead = async (input: LeadInput) => {
    if (editingLead) {
      await updateLead(editingLead.id, input);
    } else {
      await createLead(input);
    }
    loadAll();
  };

  const handleInlineLeadStatus = async (leadId: string, status: LeadStatus) => {
    setTabActionError(null);
    try {
      await updateLead(leadId, { status });
      loadAll();
    } catch (err: unknown) {
      setTabActionError(
        err instanceof Error ? err.message : 'Unable to update lead status.'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    setTabActionError(null);
    try {
      if (deleteTarget.kind === 'customer') {
        await deleteCustomer(deleteTarget.id);
        if (viewingCustomerId === deleteTarget.id) {
          setViewingCustomerId(null);
        }
      } else if (deleteTarget.kind === 'lead') {
        await deleteLead(deleteTarget.id);
        if (viewingLeadId === deleteTarget.id) {
          setViewingLeadId(null);
        }
      } else {
        await deleteFollowUp(deleteTarget.id);
      }
      setDeleteTarget(null);
      loadAll();
    } catch (err: unknown) {
      setTabActionError(
        err instanceof Error ? err.message : 'Unable to delete record.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCreateFollowUpFromTab = async (e: FormEvent) => {
    e.preventDefault();
    if (!newFollowUpCustomerId || !newFollowUpTitle.trim() || !newFollowUpDate) {
      return;
    }
    setTabActionError(null);
    setIsSavingFollowUp(true);
    try {
      await createFollowUp({
        customer_id: newFollowUpCustomerId,
        title: newFollowUpTitle.trim(),
        due_date: newFollowUpDate,
        notes: newFollowUpNotes.trim(),
      });
      setNewFollowUpTitle('');
      setNewFollowUpDate('');
      setNewFollowUpNotes('');
      loadAll();
    } catch (err: unknown) {
      setTabActionError(
        err instanceof Error ? err.message : 'Unable to schedule follow-up.'
      );
    } finally {
      setIsSavingFollowUp(false);
    }
  };

  const handleToggleFollowUp = async (item: FollowUp) => {
    setTabActionError(null);
    try {
      await updateFollowUp(item.id, {
        status: item.status === 'Completed' ? 'Pending' : 'Completed',
      });
      loadAll();
    } catch (err: unknown) {
      setTabActionError(
        err instanceof Error ? err.message : 'Unable to update follow-up.'
      );
    }
  };

  return (
    <DashboardLayout activeNav="customers" onNavigate={onNavigate}>
      <div className="space-y-6">
        {/* Header Bar */}
        <section className="flex flex-col justify-between gap-4 nf-section-head md:flex-row md:items-center">
          <div>
            <h1 className="nf-module-title">Customers</h1>
            <p className="mt-1 text-sm text-nf-muted">Accounts, leads and follow-ups</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadAll()}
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
                setDefaultLeadCustomerId(null);
                setLeadModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-nf-action/30 bg-nf-action/5 px-3.5 py-2 text-xs font-medium text-nf-action hover:bg-nf-action/10"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Lead
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingCustomer(null);
                setCustomerModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-3.5 py-2 text-xs font-medium text-white hover:bg-nf-active"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Customer
            </button>
          </div>
        </section>

        {/* Error Banner */}
        {(error || tabActionError) && (
          <section
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-900 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <h3 className="text-sm font-semibold">CRM notice</h3>
                <p className="mt-0.5 text-xs text-rose-700">
                  {error ?? tabActionError}
                </p>
              </div>
            </div>
            {error && (
              <button
                type="button"
                onClick={() => loadAll()}
                className="shrink-0 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100"
              >
                Retry
              </button>
            )}
          </section>
        )}

        {/* A. CRM Overview KPI Cards */}
        <section aria-label="CRM Overview Metrics">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <KpiCard
              unavailable={!!error}
              title="Total Customers"
              formattedValue={formatInteger(overview?.total_customers)}
              hasValue={overview !== null}
              description="Customer profiles saved in your workspace"
              icon={Users}
              isLoading={isLoading}
            />
            <KpiCard
              unavailable={!!error}
              title="Total Leads"
              formattedValue={formatInteger(overview?.total_leads)}
              hasValue={overview !== null}
              description="All tracked opportunities across stages"
              icon={Briefcase}
              isLoading={isLoading}
            />
            <KpiCard
              unavailable={!!error}
              title="New Leads"
              formattedValue={formatInteger(overview?.new_leads)}
              hasValue={overview !== null}
              description="Fresh leads awaiting initial outreach"
              icon={UserRoundPlus}
              isLoading={isLoading}
            />
            <KpiCard
              unavailable={!!error}
              title="Leads in Negotiation"
              formattedValue={formatInteger(overview?.negotiation_leads)}
              hasValue={overview !== null}
              description="Active deals currently being negotiated"
              icon={Handshake}
              isLoading={isLoading}
            />
            <KpiCard
              unavailable={!!error}
              title="Won Opportunities"
              formattedValue={formatInteger(overview?.won_opportunities)}
              hasValue={overview !== null}
              description="Deals successfully closed and won"
              icon={Trophy}
              isLoading={isLoading}
            />
            <KpiCard
              unavailable={!!error}
              title="Total Estimated Pipeline Value"
              formattedValue={formatCurrency(
                overview?.total_pipeline_value,
                overview?.currency ?? 'USD'
              )}
              hasValue={overview !== null}
              description="Combined value of open active opportunities"
              icon={TrendingUp}
              isLoading={isLoading}
            />
          </div>
        </section>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-nf-muted/15 pb-3">
          {(
            [
              { id: 'customers', label: `Customers (${customers.length})` },
              { id: 'leads', label: `Leads (${leads.length})` },
              {
                id: 'follow-ups',
                label: `Follow-ups & Activity (${overview?.pending_follow_ups ?? 0} pending)`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'bg-nf-ink text-white'
                  : 'bg-white text-nf-muted hover:bg-white/80 hover:text-nf-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* B. Customer Directory */}
        {activeTab === 'customers' && (
          <section className="rounded-lg border border-nf-muted/15 bg-white p-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-nf-muted" />
                <input
                  type="search"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search by name, company, email, or phone..."
                  className="w-full rounded-lg border border-nf-muted/25 bg-nf-canvas py-2 pl-9 pr-3 text-xs text-nf-ink placeholder:text-nf-muted focus:border-nf-action focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filter by customer type"
                  value={customerTypeFilter}
                  onChange={(e) => setCustomerTypeFilter(e.target.value)}
                  className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                >
                  <option value="">All Types</option>
                  {CUSTOMER_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by customer status"
                  value={customerStatusFilter}
                  onChange={(e) => setCustomerStatusFilter(e.target.value)}
                  className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                >
                  <option value="">All Statuses</option>
                  {CUSTOMER_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {isLoading ? (
              <div className="mt-5 space-y-3">
                {[1, 2, 3, 4].map((row) => (
                  <div
                    key={row}
                    className="h-12 animate-pulse rounded-lg bg-nf-canvas"
                  />
                ))}
              </div>
            ) : error && filteredCustomers.length === 0 ? <p className="nf-unavailable">Records unavailable</p> : filteredCustomers.length === 0 ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/50 px-6 py-12 text-center">
                <Users className="h-8 w-8 text-nf-action" />
                <h3 className="mt-3 text-sm font-semibold text-nf-ink">
                  {customers.length === 0
                    ? 'No customers yet'
                    : 'No matching customers found'}
                </h3>
                <p className="mt-1 max-w-sm text-xs text-nf-muted">
                  {customers.length === 0
                    ? 'Add your first customer to start tracking relationships, deals, and follow-ups.'
                    : 'Try adjusting your search or filter criteria.'}
                </p>
                {customers.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomer(null);
                      setCustomerModalOpen(true);
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white hover:bg-nf-active"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Customer
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[780px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-nf-muted/15 text-nf-muted">
                        <th className="pb-3 font-medium">Customer</th>
                        <th className="pb-3 font-medium">Company</th>
                        <th className="pb-3 font-medium">Email</th>
                        <th className="pb-3 font-medium">Phone</th>
                        <th className="pb-3 font-medium">Type</th>
                        <th className="pb-3 font-medium">Status</th>
                        <th className="pb-3 font-medium">Created</th>
                        <th className="pb-3 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nf-muted/10">
                      {paginatedCustomers.map((customer) => (
                        <tr
                          key={customer.id}
                          className="transition-colors hover:bg-nf-canvas/70"
                        >
                          <td className="py-3 pr-3 font-medium text-nf-ink">
                            <button
                              type="button"
                              onClick={() => setViewingCustomerId(customer.id)}
                              className="text-left hover:text-nf-action hover:underline"
                            >
                              {customer.full_name}
                            </button>
                          </td>
                          <td className="py-3 pr-3 text-nf-ink">
                            {customer.company_name || '—'}
                          </td>
                          <td className="py-3 pr-3 text-nf-muted">
                            {customer.email || '—'}
                          </td>
                          <td className="py-3 pr-3 text-nf-muted">
                            {customer.phone || '—'}
                          </td>
                          <td className="py-3 pr-3 text-nf-ink">
                            {customer.customer_type}
                          </td>
                          <td className="py-3 pr-3">
                            <span
                              className={`inline-block rounded-md border px-2.5 py-0.5 text-[11px] font-medium ${CUSTOMER_STATUS_BADGE[customer.status]}`}
                            >
                              {customer.status}
                            </span>
                          </td>
                          <td className="py-3 pr-3 text-nf-muted">
                            {formatShortDate(customer.created_at)}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingCustomerId(customer.id)}
                                title="View customer profile"
                                aria-label={`View ${customer.full_name}`}
                                className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-action/10 hover:text-nf-action"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCustomer(customer);
                                  setCustomerModalOpen(true);
                                }}
                                title="Edit customer"
                                aria-label={`Edit ${customer.full_name}`}
                                className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => { setTabActionError(null); setDeleteTarget({
                                    kind: 'customer',
                                    id: customer.id,
                                    label: customer.full_name,
                                  }); }}
                                title="Delete customer"
                                aria-label={`Delete ${customer.full_name}`}
                                className="rounded-lg p-1.5 text-nf-muted hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {customerTotalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between border-t border-nf-muted/15 pt-3 text-xs text-nf-muted">
                    <span>
                      Page {customerPage} of {customerTotalPages} (
                      {filteredCustomers.length} customers)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={customerPage <= 1}
                        onClick={() => setCustomerPage((p) => p - 1)}
                        className="rounded-lg border border-nf-muted/25 px-3 py-1 text-nf-ink disabled:opacity-50"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={customerPage >= customerTotalPages}
                        onClick={() => setCustomerPage((p) => p + 1)}
                        className="rounded-lg border border-nf-muted/25 px-3 py-1 text-nf-ink disabled:opacity-50"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* D. Lead Management */}
        {activeTab === 'leads' && (
          <section className="rounded-lg border border-nf-muted/15 bg-white p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-nf-muted" />
                <input
                  type="search"
                  value={leadSearch}
                  onChange={(e) => setLeadSearch(e.target.value)}
                  placeholder="Search leads by title, contact, company, or source..."
                  className="w-full rounded-lg border border-nf-muted/25 bg-nf-canvas py-2 pl-9 pr-3 text-xs text-nf-ink placeholder:text-nf-muted focus:border-nf-action focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLeadStatusFilter('')}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    leadStatusFilter === ''
                      ? 'bg-nf-ink text-white'
                      : 'bg-nf-canvas text-nf-muted hover:text-nf-ink'
                  }`}
                >
                  All
                </button>
                {LEAD_STATUSES.map((statusOption) => (
                  <button
                    key={statusOption}
                    type="button"
                    onClick={() => setLeadStatusFilter(statusOption)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      leadStatusFilter === statusOption
                        ? 'bg-nf-action text-white'
                        : 'bg-nf-canvas text-nf-muted hover:text-nf-ink'
                    }`}
                  >
                    {statusOption}
                  </button>
                ))}
              </div>
            </div>

            {isLoading ? (
              <div className="mt-5 space-y-3">
                {[1, 2, 3, 4].map((row) => (
                  <div
                    key={row}
                    className="h-12 animate-pulse rounded-lg bg-nf-canvas"
                  />
                ))}
              </div>
            ) : error && filteredLeads.length === 0 ? <p className="nf-unavailable">Records unavailable</p> : filteredLeads.length === 0 ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/50 px-6 py-12 text-center">
                <Briefcase className="h-8 w-8 text-nf-action" />
                <h3 className="mt-3 text-sm font-semibold text-nf-ink">
                  {leads.length === 0
                    ? 'No leads tracked yet'
                    : 'No matching leads found'}
                </h3>
                <p className="mt-1 max-w-sm text-xs text-nf-muted">
                  {leads.length === 0
                    ? 'Create your first lead to start tracking deal value, stage progress, and follow-up dates.'
                    : 'Try clearing your search or selecting another lead status.'}
                </p>
                {leads.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLead(null);
                      setDefaultLeadCustomerId(null);
                      setLeadModalOpen(true);
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white hover:bg-nf-active"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Lead
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[880px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-nf-muted/15 text-nf-muted">
                        <th className="pb-3 font-medium">Lead Title</th>
                        <th className="pb-3 font-medium">Contact / Company</th>
                        <th className="pb-3 font-medium">Source</th>
                        <th className="pb-3 font-medium">Est. Value</th>
                        <th className="pb-3 font-medium">Status</th>
                        <th className="pb-3 font-medium">Follow-up</th>
                        <th className="pb-3 font-medium">Expected Close</th>
                        <th className="pb-3 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nf-muted/10">
                      {paginatedLeads.map((lead) => (
                        <tr
                          key={lead.id}
                          className="transition-colors hover:bg-nf-canvas/70"
                        >
                          <td className="py-3 pr-3 font-medium text-nf-ink">
                            <button
                              type="button"
                              onClick={() => setViewingLeadId(lead.id)}
                              className="text-left hover:text-nf-action hover:underline"
                            >
                              {lead.title}
                            </button>
                            {lead.assigned_to && (
                              <p className="text-[11px] font-normal text-nf-muted">
                                Owner: {lead.assigned_to}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-3">
                            <p className="font-medium text-nf-ink">
                              {lead.contact_name}
                            </p>
                            <p className="text-[11px] text-nf-muted">
                              {lead.company_name || '—'}
                            </p>
                          </td>
                          <td className="py-3 pr-3 text-nf-ink">
                            {lead.source}
                          </td>
                          <td className="py-3 pr-3 font-semibold text-nf-ink tabular-nums">
                            {formatCurrency(lead.estimated_value)}
                          </td>
                          <td className="py-3 pr-3">
                            <select
                              aria-label={`Change status for ${lead.title}`}
                              value={lead.status}
                              onChange={(e) =>
                                handleInlineLeadStatus(
                                  lead.id,
                                  e.target.value as LeadStatus
                                )
                              }
                              className={`rounded-md border px-2.5 py-0.5 text-[11px] font-medium focus:outline-none ${LEAD_STATUS_BADGE[lead.status]}`}
                            >
                              {LEAD_STATUSES.map((statusOption) => (
                                <option key={statusOption} value={statusOption}>
                                  {statusOption}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 pr-3 text-nf-muted">
                            {formatShortDate(lead.follow_up_date)}
                          </td>
                          <td className="py-3 pr-3 text-nf-muted">
                            {formatShortDate(lead.expected_close_date)}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingLeadId(lead.id)}
                                title="View lead details"
                                aria-label={`View ${lead.title}`}
                                className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-action/10 hover:text-nf-action"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingLead(lead);
                                  setDefaultLeadCustomerId(null);
                                  setLeadModalOpen(true);
                                }}
                                title="Edit lead"
                                aria-label={`Edit ${lead.title}`}
                                className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => { setTabActionError(null); setDeleteTarget({
                                    kind: 'lead',
                                    id: lead.id,
                                    label: lead.title,
                                  }); }}
                                title="Delete lead"
                                aria-label={`Delete ${lead.title}`}
                                className="rounded-lg p-1.5 text-nf-muted hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {leadTotalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between border-t border-nf-muted/15 pt-3 text-xs text-nf-muted">
                    <span>
                      Page {leadPage} of {leadTotalPages} ({filteredLeads.length}{' '}
                      leads)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={leadPage <= 1}
                        onClick={() => setLeadPage((p) => p - 1)}
                        className="rounded-lg border border-nf-muted/25 px-3 py-1 text-nf-ink disabled:opacity-50"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={leadPage >= leadTotalPages}
                        onClick={() => setLeadPage((p) => p + 1)}
                        className="rounded-lg border border-nf-muted/25 px-3 py-1 text-nf-ink disabled:opacity-50"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* E. Follow-ups & Activity History */}
        {activeTab === 'follow-ups' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Follow-ups Panel */}
            <section className="rounded-lg border border-nf-muted/15 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-nf-action" />
                  <h3 className="text-sm font-semibold text-nf-ink">
                    Follow-ups
                  </h3>
                </div>
                <div className="flex gap-1">
                  {(
                    [
                      { value: 'Pending', label: 'Pending' },
                      { value: 'Completed', label: 'Completed' },
                      { value: '', label: 'All' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setFollowUpFilter(opt.value)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        followUpFilter === opt.value
                          ? 'bg-nf-ink text-white'
                          : 'bg-nf-canvas text-nf-muted hover:text-nf-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {customers.length > 0 && (
                <form
                  onSubmit={handleCreateFollowUpFromTab}
                  className="mt-4 space-y-2 rounded-lg border border-nf-muted/15 bg-nf-canvas/60 p-3"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      required
                      value={newFollowUpCustomerId}
                      onChange={(e) => setNewFollowUpCustomerId(e.target.value)}
                      className="rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                    >
                      <option value="">Select customer...</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      required
                      value={newFollowUpDate}
                      onChange={(e) => setNewFollowUpDate(e.target.value)}
                      className="rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      required
                      value={newFollowUpTitle}
                      onChange={(e) => setNewFollowUpTitle(e.target.value)}
                      placeholder="Follow-up action..."
                      className="flex-1 rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newFollowUpNotes}
                      onChange={(e) => setNewFollowUpNotes(e.target.value)}
                      placeholder="Notes (optional)"
                      className="flex-1 rounded-lg border border-nf-muted/25 bg-white px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isSavingFollowUp}
                      className="rounded-lg bg-nf-action px-3 py-1.5 text-xs font-medium text-white hover:bg-nf-active disabled:opacity-60"
                    >
                      {isSavingFollowUp ? 'Adding...' : 'Schedule'}
                    </button>
                  </div>
                </form>
              )}

              {linkedFollowUp && !isLoading && !error && !filteredFollowUps.some(f=>f.id===linkedFollowUp) && <p role="status">The linked follow-up is unavailable in this view.</p>}
              {error && filteredFollowUps.length === 0 ? <p className="nf-unavailable">Records unavailable</p> : filteredFollowUps.length === 0 ? (
                <p className="mt-5 rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/50 p-6 text-center text-xs text-nf-muted">
                  No follow-ups in this view.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {filteredFollowUps.map((item) => {
                    const isDone = item.status === 'Completed';
                    const linkedCustomer = item.customer_id
                      ? customerMap.get(item.customer_id)
                      : null;
                    return (
                      <li
                        key={item.id}
                        id={'followup-' + item.id}
                        tabIndex={-1}
                        className="scroll-mt-28 focus:bg-emerald-50 flex items-start justify-between gap-3 rounded-lg border border-nf-muted/15 p-3 text-xs"
                      >
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleToggleFollowUp(item)}
                            aria-label={
                              isDone ? 'Reopen follow-up' : 'Complete follow-up'
                            }
                            className="mt-0.5"
                          >
                            {isDone ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <Circle className="h-4 w-4 text-nf-muted hover:text-nf-action" />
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
                              {linkedCustomer
                                ? `${linkedCustomer.full_name} • `
                                : ''}
                              Due {formatShortDate(item.due_date)}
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
                          onClick={() => { setTabActionError(null); setDeleteTarget({
                              kind: 'follow-up',
                              id: item.id,
                              label: item.title,
                            }); }}
                          aria-label={`Delete ${item.title}`}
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

            {/* Chronological Activity History */}
            <section className="rounded-lg border border-nf-muted/15 bg-white p-5">
              <h3 className="text-sm font-semibold text-nf-ink">
                Customer Activity History
              </h3>
              <p className="mt-0.5 text-xs text-nf-muted">
                Chronological interactions logged across customer profiles
              </p>

              {error && interactions.length === 0 ? <p className="nf-unavailable">Records unavailable</p> : interactions.length === 0 ? (
                <p className="mt-5 rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/50 p-6 text-center text-xs text-nf-muted">
                  No interactions logged yet. Open any customer profile to
                  record calls, emails, meetings, demos, or notes.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {interactions.map((item) => {
                    const customer = customerMap.get(item.customer_id);
                    return (
                      <li
                        key={item.id}
                        className="rounded-lg border border-nf-muted/15 p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-nf-teal/12 px-2 py-0.5 text-[11px] font-medium text-nf-teal">
                              {item.interaction_type}
                            </span>
                            <span className="font-medium text-nf-ink">
                              {item.summary}
                            </span>
                          </div>
                          <span className="shrink-0 text-[11px] text-nf-muted">
                            {formatActivityTimestamp(item.occurred_at)}
                          </span>
                        </div>
                        {customer && (
                          <button
                            type="button"
                            onClick={() => setViewingCustomerId(customer.id)}
                            className="mt-1 text-[11px] font-medium text-nf-action hover:underline"
                          >
                            {customer.full_name}
                            {customer.company_name
                              ? ` (${customer.company_name})`
                              : ''}
                          </button>
                        )}
                        {item.notes && (
                          <p className="mt-1 text-nf-muted">{item.notes}</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Modals & Drawers */}
      <CustomerFormModal
        isOpen={customerModalOpen}
        initialCustomer={editingCustomer}
        onSubmit={handleSaveCustomer}
        onClose={() => {
          setCustomerModalOpen(false);
          setEditingCustomer(null);
        }}
      />

      <LeadFormModal
        isOpen={leadModalOpen}
        initialLead={editingLead}
        defaultCustomerId={defaultLeadCustomerId}
        customers={customers}
        onSubmit={handleSaveLead}
        onClose={() => {
          setLeadModalOpen(false);
          setEditingLead(null);
          setDefaultLeadCustomerId(null);
        }}
      />

      <CustomerProfileDrawer
        customerId={viewingCustomerId}
        onClose={() => setViewingCustomerId(null)}
        onEditCustomer={(customer) => {
          setViewingCustomerId(null);
          setEditingCustomer(customer);
          setCustomerModalOpen(true);
        }}
        onAddLeadForCustomer={(custId) => {
          setEditingLead(null);
          setDefaultLeadCustomerId(custId);
          setLeadModalOpen(true);
        }}
        onDataChanged={() => loadAll()}
      />

      <LeadDetailModal
        leadId={viewingLeadId}
        onClose={() => setViewingLeadId(null)}
        onEdit={(lead) => {
          setEditingLead(lead);
          setDefaultLeadCustomerId(null);
          setLeadModalOpen(true);
        }}
        onStatusChange={handleInlineLeadStatus}
      />

      <ConfirmDeleteModal
        isOpen={deleteTarget !== null}
        title={
          deleteTarget?.kind === 'customer'
            ? 'Delete Customer'
            : deleteTarget?.kind === 'lead'
              ? 'Delete Lead'
              : 'Delete Follow-up'
        }
        description={
          deleteTarget?.kind === 'customer'
            ? `Are you sure you want to delete "${deleteTarget.label}"? Associated interactions and follow-ups for this customer will also be removed.`
            : `Are you sure you want to delete "${deleteTarget?.label}"? This action cannot be undone.`
        }
        isDeleting={isDeleting}
        error={tabActionError}
        onConfirm={handleConfirmDelete}
        onCancel={() => { setDeleteTarget(null); setTabActionError(null); }}
      />
    </DashboardLayout>
  );
}
