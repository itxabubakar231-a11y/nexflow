import { useRecordLink } from '../hooks/useRecordLink';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  CreditCard,
  DollarSign,
  Eye,
  FileText,
  FolderKanban,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { KpiCard } from '../components/KpiCard';
import { RevenueExpenseChart } from '../components/RevenueExpenseChart';
import {
  DashboardLayout,
  type ActiveNavSection,
} from '../layouts/DashboardLayout';
import { ConfirmDeleteModal } from '../modules/crm/ConfirmDeleteModal';
import {
  formatCurrency,
  formatInteger,
  formatShortDate,
} from '../modules/dashboard/formatters';
import { ExpenseFormModal } from '../modules/finance/ExpenseFormModal';
import {
  EXPENSE_CATEGORIES,
  INVOICE_STATUSES,
  INVOICE_STATUS_BADGE,
  PAYMENT_METHODS,
} from '../modules/finance/financeConstants';
import { InvoiceDetailDrawer } from '../modules/finance/InvoiceDetailDrawer';
import { InvoiceFormModal } from '../modules/finance/InvoiceFormModal';
import { RecordPaymentModal } from '../modules/finance/RecordPaymentModal';
import {
  createExpense,
  createInvoice,
  deleteExpense,
  deleteInvoice,
  fetchCustomers,
  fetchExpenses,
  fetchFinanceOverview,
  fetchInvoices,
  fetchProjects,
  recordInvoicePayment,
  updateExpense,
  updateInvoice,
} from '../services/api';
import type {
  Customer,
  Expense,
  ExpenseInput,
  FinanceOverview,
  Invoice,
  InvoiceInput,
  InvoiceItem,
  PaymentInput,
  Project,
} from '../types/api';

type FinanceTab = 'invoices' | 'expenses';
type InvoiceSortOption =
  | 'created_at:desc'
  | 'due_date:asc'
  | 'due_date:desc'
  | 'total_amount:desc'
  | 'total_amount:asc';
type ExpenseSortOption =
  | 'expense_date:desc'
  | 'expense_date:asc'
  | 'amount:desc'
  | 'amount:asc';

const PAGE_SIZE = 10;

interface FinancePageProps {
  onNavigate: (section: ActiveNavSection) => void;
  openCreateInvoiceOnMount?: boolean;
  onHandledInitialAction?: () => void;
}

export function FinancePage({
  onNavigate,
  openCreateInvoiceOnMount = false,
  onHandledInitialAction,
}: FinancePageProps) {
  const [activeTab, setActiveTab] = useState<FinanceTab>('invoices');
  const [overview, setOverview] = useState<FinanceOverview | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [totalInvoices, setTotalInvoices] = useState(0);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [totalExpensesCount, setTotalExpensesCount] = useState(0);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Invoice filters
  const [invSearch, setInvSearch] = useState('');
  const [invStatus, setInvStatus] = useState('');
  const [invCustomer, setInvCustomer] = useState('');
  const [invOverdueOnly, setInvOverdueOnly] = useState(false);
  const [invSort, setInvSort] = useState<InvoiceSortOption>('created_at:desc');
  const [invPage, setInvPage] = useState(1);

  // Expense filters
  const [expSearch, setExpSearch] = useState('');
  const [expCategory, setExpCategory] = useState('');
  const [expMethod, setExpMethod] = useState('');
  const [expDateFrom, setExpDateFrom] = useState('');
  const [expDateTo, setExpDateTo] = useState('');
  const [expSort, setExpSort] = useState<ExpenseSortOption>('expense_date:desc');
  const [expPage, setExpPage] = useState(1);

  // Modals & Drawers
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [editingInvoiceItems, setEditingInvoiceItems] = useState<InvoiceItem[]>(
    []
  );
  const [viewingInvoiceId, setViewingInvoiceId] = useState<string | null>(null);
  useRecordLink('finance', setViewingInvoiceId);
  const [paymentTarget, setPaymentTarget] = useState<Invoice | null>(null);
  const [deleteInvoiceTarget, setDeleteInvoiceTarget] =
    useState<Invoice | null>(null);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [deleteExpenseTarget, setDeleteExpenseTarget] =
    useState<Expense | null>(null);

  const [isDeleting, setIsDeleting] = useState(false);

  const loadAll = useCallback(
    (signal?: AbortSignal) => {
      const [invSortBy, invSortDir] = invSort.split(':');
      const [expSortBy, expSortDir] = expSort.split(':');

      setIsLoading(true);
      setError(null);

      Promise.all([
        fetchFinanceOverview(signal),
        fetchInvoices(
          {
            search: invSearch,
            status: invStatus,
            customer_id: invCustomer,
            overdue_only: invOverdueOnly,
            sort_by: invSortBy,
            sort_dir: invSortDir,
            page: invPage,
            per_page: PAGE_SIZE,
          },
          signal
        ),
        fetchExpenses(
          {
            search: expSearch,
            category: expCategory,
            payment_method: expMethod,
            date_from: expDateFrom,
            date_to: expDateTo,
            sort_by: expSortBy,
            sort_dir: expSortDir,
            page: expPage,
            per_page: PAGE_SIZE,
          },
          signal
        ),
        fetchCustomers({}, signal),
        fetchProjects({ per_page: 100 }, signal),
      ])
        .then(([ov, invRes, expRes, custRes, projRes]) => {
          setOverview(ov);
          setInvoices(invRes.data);
          setTotalInvoices(invRes.meta.total);
          setExpenses(expRes.data);
          setTotalExpensesCount(expRes.meta.total);
          setCustomers(custRes);
          setProjects(projRes.data);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load financial workspace.'
          );
        })
        .finally(() => {
          if (!signal?.aborted) setIsLoading(false);
        });
    },
    [
      invSearch,
      invStatus,
      invCustomer,
      invOverdueOnly,
      invSort,
      invPage,
      expSearch,
      expCategory,
      expMethod,
      expDateFrom,
      expDateTo,
      expSort,
      expPage,
    ]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll]);

  useEffect(() => {
    setInvPage(1);
  }, [invSearch, invStatus, invCustomer, invOverdueOnly, invSort]);

  useEffect(() => {
    setExpPage(1);
  }, [expSearch, expCategory, expMethod, expDateFrom, expDateTo, expSort]);

  useEffect(() => {
    if (openCreateInvoiceOnMount) {
      setActiveTab('invoices');
      setEditingInvoice(null);
      setEditingInvoiceItems([]);
      setInvoiceModalOpen(true);
      onHandledInitialAction?.();
    }
  }, [openCreateInvoiceOnMount, onHandledInitialAction]);

  const handleSaveInvoice = async (input: InvoiceInput) => {
    if (editingInvoice) {
      await updateInvoice(editingInvoice.id, input);
    } else {
      await createInvoice(input);
    }
    loadAll();
  };

  const handleRecordPayment = async (
    invoiceId: string,
    input: PaymentInput
  ) => {
    await recordInvoicePayment(invoiceId, input);
    loadAll();
  };

  const handleConfirmDeleteInvoice = async () => {
    if (!deleteInvoiceTarget || isDeleting) return;
    setIsDeleting(true);
    setActionError(null);
    try {
      await deleteInvoice(deleteInvoiceTarget.id);
      if (viewingInvoiceId === deleteInvoiceTarget.id) {
        setViewingInvoiceId(null);
      }
      setDeleteInvoiceTarget(null);
      loadAll();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to delete invoice.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveExpense = async (input: ExpenseInput) => {
    if (editingExpense) {
      await updateExpense(editingExpense.id, input);
    } else {
      await createExpense(input);
    }
    loadAll();
  };

  const handleConfirmDeleteExpense = async () => {
    if (!deleteExpenseTarget || isDeleting) return;
    setIsDeleting(true);
    setActionError(null);
    try {
      await deleteExpense(deleteExpenseTarget.id);
      setDeleteExpenseTarget(null);
      loadAll();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to delete expense.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const currency = overview?.currency ?? 'USD';
  const hasTrendActivity = Boolean(
    overview?.monthly_trends.some((m) => m.revenue > 0 || m.expenses > 0)
  );
  const invTotalPages = Math.max(1, Math.ceil(totalInvoices / PAGE_SIZE));
  const expTotalPages = Math.max(1, Math.ceil(totalExpensesCount / PAGE_SIZE));

  return (
    <DashboardLayout activeNav="finance" onNavigate={onNavigate}>
      <div className="space-y-6">
        {/* Header */}
        <section className="flex flex-col justify-between gap-4 nf-section-head md:flex-row md:items-center">
          <div>
            <h1 className="nf-module-title">Finance</h1>
            <p className="mt-1 text-sm text-nf-muted">Invoices, payments and expenses</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadAll()}
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-lg border border-nf-muted/30 bg-white px-3.5 py-2 text-xs font-medium text-nf-ink hover:bg-nf-canvas disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingExpense(null);
                setExpenseModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-nf-action/30 bg-nf-action/5 px-3.5 py-2 text-xs font-medium text-nf-action hover:bg-nf-action/10"
            >
              <Receipt className="h-3.5 w-3.5" />
              Record Expense
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingInvoice(null);
                setEditingInvoiceItems([]);
                setInvoiceModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-nf-active"
            >
              <Plus className="h-4 w-4" />
              Create Invoice
            </button>
          </div>
        </section>

        {/* Financial KPIs */}
        <section
          aria-label="Financial Overview Metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <KpiCard
            unavailable={!!error}
            title="Total Revenue"
            formattedValue={formatCurrency(overview?.total_revenue, currency)}
            hasValue={overview !== null}
            description="Cash actually collected from invoice payments"
            icon={TrendingUp}
            isLoading={isLoading}
            emptyLabel="No payments recorded yet"
          />
          <KpiCard
            unavailable={!!error}
            title="Total Expenses"
            formattedValue={formatCurrency(overview?.total_expenses, currency)}
            hasValue={overview !== null}
            description="Recorded business operating expenses"
            icon={CreditCard}
            isLoading={isLoading}
            emptyLabel="No expenses recorded yet"
          />
          <KpiCard
            unavailable={!!error}
            title="Net Profit"
            formattedValue={formatCurrency(overview?.net_profit, currency)}
            hasValue={overview !== null}
            description="Total revenue minus total expenses"
            icon={DollarSign}
            isLoading={isLoading}
            emptyLabel="No activity recorded yet"
          />
          <KpiCard
            unavailable={!!error}
            title="Outstanding Invoices"
            formattedValue={formatCurrency(
              overview?.outstanding_invoice_amount,
              currency
            )}
            hasValue={overview !== null}
            description={`${formatInteger(
              overview?.unpaid_invoices_count
            )} unpaid • ${formatInteger(overview?.paid_invoices_count)} paid`}
            icon={FileText}
            isLoading={isLoading}
            emptyLabel="No outstanding invoices"
          />
        </section>

        {/* Error Banner */}
        {(error || actionError) && (
          <div
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 sm:flex-row sm:items-center"
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{error || actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                loadAll();
              }}
              className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-medium text-rose-800 hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* Monthly Revenue & Expense Trend Chart */}
        <RevenueExpenseChart
          data={hasTrendActivity ? overview?.monthly_trends ?? [] : []}
          currency={currency}
          isLoading={isLoading}
          databaseConfigured={!!overview}
        />

        {/* Workspace Tabs */}
        <section className="rounded-lg border border-nf-muted/15 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-nf-muted/15 px-5 py-3.5">
            <div
              role="tablist"
              aria-label="Financial records"
              className="inline-flex rounded-lg border border-nf-muted/25 bg-nf-canvas p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'invoices'}
                onClick={() => setActiveTab('invoices')}
                className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'invoices'
                    ? 'bg-white text-nf-ink'
                    : 'text-nf-muted hover:text-nf-ink'
                }`}
              >
                Invoices ({totalInvoices})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'expenses'}
                onClick={() => setActiveTab('expenses')}
                className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'expenses'
                    ? 'bg-white text-nf-ink'
                    : 'text-nf-muted hover:text-nf-ink'
                }`}
              >
                Expenses ({totalExpensesCount})
              </button>
            </div>

            {overview && activeTab === 'invoices' && (
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-nf-muted">
                <span>Drafts: {overview.draft_invoices_count}</span>
                <span>Unpaid: {overview.unpaid_invoices_count}</span>
                <span>Paid: {overview.paid_invoices_count}</span>
                {overview.overdue_invoices_count > 0 && (
                  <span className="font-semibold text-rose-600">
                    Overdue: {overview.overdue_invoices_count}
                  </span>
                )}
              </div>
            )}
          </div>

          {activeTab === 'invoices' ? (
            <div className="p-5 space-y-4">
              {/* Invoice Filters */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
                <div className="relative xl:col-span-2">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-nf-muted" />
                  <input
                    type="search"
                    value={invSearch}
                    onChange={(e) => setInvSearch(e.target.value)}
                    placeholder="Search invoice #, title, customer, or project..."
                    className="w-full rounded-lg border border-nf-muted/25 bg-nf-canvas/50 py-2 pr-3 pl-9 text-xs text-nf-ink placeholder:text-nf-muted focus:border-nf-action focus:bg-white focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Filter invoices by status"
                  value={invStatus}
                  onChange={(e) => setInvStatus(e.target.value)}
                  className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                >
                  <option value="">All Statuses</option>
                  {INVOICE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter invoices by customer"
                  value={invCustomer}
                  onChange={(e) => setInvCustomer(e.target.value)}
                  className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                >
                  <option value="">All Customers</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-nf-muted/25 px-2.5 py-2 text-xs text-nf-ink">
                    <input
                      type="checkbox"
                      checked={invOverdueOnly}
                      onChange={(e) => setInvOverdueOnly(e.target.checked)}
                      className="h-3.5 w-3.5 rounded text-nf-action"
                    />
                    <span>Overdue</span>
                  </label>
                  <div className="relative flex-1">
                    <ArrowUpDown className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-nf-muted" />
                    <select
                      aria-label="Sort invoices"
                      value={invSort}
                      onChange={(e) =>
                        setInvSort(e.target.value as InvoiceSortOption)
                      }
                      className="w-full rounded-lg border border-nf-muted/25 bg-white py-2 pr-2.5 pl-8 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                    >
                      <option value="created_at:desc">Newest</option>
                      <option value="due_date:asc">Due Soonest</option>
                      <option value="due_date:desc">Due Latest</option>
                      <option value="total_amount:desc">Highest Amount</option>
                      <option value="total_amount:asc">Lowest Amount</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Invoices Table */}
              {isLoading ? (
                <div className="space-y-3 py-4">
                  {[1, 2, 3].map((r) => (
                    <div
                      key={r}
                      className="h-12 animate-pulse rounded-lg bg-nf-canvas"
                    />
                  ))}
                </div>
              ) : error && invoices.length === 0 ? <p className="nf-unavailable">Records unavailable</p> : invoices.length === 0 ? (
                <div className="rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/40 px-6 py-12 text-center">
                  <FileText className="mx-auto h-8 w-8 text-nf-action" />
                  <h3 className="mt-3 text-sm font-semibold text-nf-ink">
                    No invoices found
                  </h3>
                  <p className="mx-auto mt-1 max-w-md text-xs text-nf-muted">
                    Create your first customer invoice or generate a draft invoice from a Won sales deal.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingInvoice(null);
                      setEditingInvoiceItems([]);
                      setInvoiceModalOpen(true);
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white hover:bg-nf-active"
                  >
                    <Plus className="h-4 w-4" />
                    Create Invoice
                  </button>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-nf-muted/15 bg-nf-canvas/80 text-[11px] font-semibold uppercase tracking-wide text-nf-muted">
                          <th className="px-3.5 py-3">Invoice</th>
                          <th className="px-3.5 py-3">Customer / Project</th>
                          <th className="px-3.5 py-3">Due Date</th>
                          <th className="px-3.5 py-3">Status</th>
                          <th className="px-3.5 py-3 text-right">Total</th>
                          <th className="px-3.5 py-3 text-right">Paid</th>
                          <th className="px-3.5 py-3 text-right">Balance</th>
                          <th className="px-3.5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-nf-muted/15">
                        {invoices.map((inv) => {
                          const canPay =
                            inv.status !== 'Cancelled' &&
                            inv.status !== 'Paid' &&
                            inv.balance_due > 0;
                          return (
                            <tr
                              key={inv.id}
                              className="transition-colors hover:bg-nf-canvas/60"
                            >
                              <td className="px-3.5 py-3">
                                <button
                                  type="button"
                                  onClick={() => setViewingInvoiceId(inv.id)}
                                  className="font-semibold text-nf-ink hover:text-nf-action"
                                >
                                  {inv.invoice_number}
                                </button>
                                {inv.title && (
                                  <p className="mt-0.5 text-[11px] text-nf-muted">
                                    {inv.title}
                                  </p>
                                )}
                              </td>
                              <td className="px-3.5 py-3">
                                <p className="font-medium text-nf-ink">
                                  {inv.customer_name || '—'}
                                </p>
                                {inv.project_name && (
                                  <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-nf-action">
                                    <FolderKanban className="h-3 w-3" />
                                    {inv.project_name}
                                  </p>
                                )}
                              </td>
                              <td className="px-3.5 py-3">
                                <span
                                  className={`inline-flex items-center gap-1 font-medium ${
                                    inv.is_overdue
                                      ? 'text-rose-600'
                                      : 'text-nf-ink'
                                  }`}
                                >
                                  {inv.is_overdue && (
                                    <AlertCircle className="h-3.5 w-3.5" />
                                  )}
                                  {formatShortDate(inv.due_date)}
                                </span>
                              </td>
                              <td className="px-3.5 py-3">
                                <span
                                  className={`inline-block rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${INVOICE_STATUS_BADGE[inv.status]}`}
                                >
                                  {inv.status}
                                </span>
                              </td>
                              <td className="px-3.5 py-3 text-right font-semibold tabular-nums text-nf-ink">
                                {formatCurrency(inv.total_amount, currency)}
                              </td>
                              <td className="px-3.5 py-3 text-right tabular-nums text-emerald-700">
                                {formatCurrency(inv.paid_amount, currency)}
                              </td>
                              <td className="px-3.5 py-3 text-right font-semibold tabular-nums text-nf-action">
                                {formatCurrency(inv.balance_due, currency)}
                              </td>
                              <td className="px-3.5 py-3 text-right">
                                <div className="inline-flex items-center gap-1">
                                  {canPay && (
                                    <button
                                      type="button"
                                      onClick={() => setPaymentTarget(inv)}
                                      className="rounded-lg border border-nf-action/25 bg-nf-action/5 px-2 py-1 text-[11px] font-medium text-nf-action hover:bg-nf-action/10"
                                    >
                                      Pay
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setViewingInvoiceId(inv.id)}
                                    aria-label={`View ${inv.invoice_number}`}
                                    className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
                                  >
                                    <Eye className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => { setActionError(null); setDeleteInvoiceTarget(inv); }}
                                    aria-label={`Delete ${inv.invoice_number}`}
                                    className="rounded-lg p-1.5 text-nf-muted hover:bg-rose-50 hover:text-rose-600"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {invTotalPages > 1 && (
                    <div className="flex items-center justify-between border-t border-nf-muted/15 pt-3 text-xs text-nf-muted">
                      <span>
                        Page {invPage} of {invTotalPages} ({totalInvoices} invoices)
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={invPage <= 1}
                          onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                          className="rounded-lg border border-nf-muted/30 px-3 py-1 font-medium text-nf-ink disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={invPage >= invTotalPages}
                          onClick={() =>
                            setInvPage((p) => Math.min(invTotalPages, p + 1))
                          }
                          className="rounded-lg border border-nf-muted/30 px-3 py-1 font-medium text-nf-ink disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            /* Expenses Tab */
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
                <div className="relative xl:col-span-2">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-nf-muted" />
                  <input
                    type="search"
                    value={expSearch}
                    onChange={(e) => setExpSearch(e.target.value)}
                    placeholder="Search expenses, notes, or projects..."
                    className="w-full rounded-lg border border-nf-muted/25 bg-nf-canvas/50 py-2 pr-3 pl-9 text-xs text-nf-ink placeholder:text-nf-muted focus:border-nf-action focus:bg-white focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Filter expenses by category"
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                >
                  <option value="">All Categories</option>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter expenses by payment method"
                  value={expMethod}
                  onChange={(e) => setExpMethod(e.target.value)}
                  className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                >
                  <option value="">All Methods</option>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>

                <div className="flex gap-2">
                  <input
                    type="date"
                    aria-label="Expenses from date"
                    value={expDateFrom}
                    onChange={(e) => setExpDateFrom(e.target.value)}
                    className="w-full rounded-lg border border-nf-muted/25 px-2 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                  />
                  <input
                    type="date"
                    aria-label="Expenses to date"
                    value={expDateTo}
                    onChange={(e) => setExpDateTo(e.target.value)}
                    className="w-full rounded-lg border border-nf-muted/25 px-2 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Sort expenses"
                  value={expSort}
                  onChange={(e) =>
                    setExpSort(e.target.value as ExpenseSortOption)
                  }
                  className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                >
                  <option value="expense_date:desc">Newest Date</option>
                  <option value="expense_date:asc">Oldest Date</option>
                  <option value="amount:desc">Highest Amount</option>
                  <option value="amount:asc">Lowest Amount</option>
                </select>
              </div>

              {isLoading ? (
                <div className="space-y-3 py-4">
                  {[1, 2, 3].map((r) => (
                    <div
                      key={r}
                      className="h-12 animate-pulse rounded-lg bg-nf-canvas"
                    />
                  ))}
                </div>
              ) : error && expenses.length === 0 ? <p className="nf-unavailable">Records unavailable</p> : expenses.length === 0 ? (
                <div className="rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/40 px-6 py-12 text-center">
                  <Receipt className="mx-auto h-8 w-8 text-nf-action" />
                  <h3 className="mt-3 text-sm font-semibold text-nf-ink">
                    No expenses recorded
                  </h3>
                  <p className="mx-auto mt-1 max-w-md text-xs text-nf-muted">
                    Record software subscriptions, contractor payments, or operating costs to track monthly cash burn and net profit.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingExpense(null);
                      setExpenseModalOpen(true);
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white hover:bg-nf-active"
                  >
                    <Plus className="h-4 w-4" />
                    Record Expense
                  </button>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-nf-muted/15 bg-nf-canvas/80 text-[11px] font-semibold uppercase tracking-wide text-nf-muted">
                          <th className="px-3.5 py-3">Date</th>
                          <th className="px-3.5 py-3">Description</th>
                          <th className="px-3.5 py-3">Category</th>
                          <th className="px-3.5 py-3">Method</th>
                          <th className="px-3.5 py-3">Project / Customer</th>
                          <th className="px-3.5 py-3 text-right">Amount</th>
                          <th className="px-3.5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-nf-muted/15">
                        {expenses.map((exp) => (
                          <tr
                            key={exp.id}
                            className="transition-colors hover:bg-nf-canvas/60"
                          >
                            <td className="px-3.5 py-3 text-nf-ink">
                              {formatShortDate(exp.expense_date)}
                            </td>
                            <td className="px-3.5 py-3">
                              <p className="font-semibold text-nf-ink">
                                {exp.description}
                              </p>
                              {exp.notes && (
                                <p className="mt-0.5 text-[11px] text-nf-muted">
                                  {exp.notes}
                                </p>
                              )}
                            </td>
                            <td className="px-3.5 py-3">
                              <span className="rounded-md border border-nf-muted/25 bg-nf-canvas px-2.5 py-0.5 text-[11px] font-medium text-nf-ink">
                                {exp.category}
                              </span>
                            </td>
                            <td className="px-3.5 py-3 text-nf-muted">
                              {exp.payment_method}
                            </td>
                            <td className="px-3.5 py-3 text-nf-ink">
                              {exp.project_name || exp.customer_name || '—'}
                            </td>
                            <td className="px-3.5 py-3 text-right font-semibold tabular-nums text-nf-ink">
                              {formatCurrency(exp.amount, currency)}
                            </td>
                            <td className="px-3.5 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingExpense(exp);
                                    setExpenseModalOpen(true);
                                  }}
                                  aria-label={`Edit ${exp.description}`}
                                  className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-action"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setActionError(null); setDeleteExpenseTarget(exp); }}
                                  aria-label={`Delete ${exp.description}`}
                                  className="rounded-lg p-1.5 text-nf-muted hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {expTotalPages > 1 && (
                    <div className="flex items-center justify-between border-t border-nf-muted/15 pt-3 text-xs text-nf-muted">
                      <span>
                        Page {expPage} of {expTotalPages} ({totalExpensesCount}{' '}
                        expenses)
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={expPage <= 1}
                          onClick={() => setExpPage((p) => Math.max(1, p - 1))}
                          className="rounded-lg border border-nf-muted/30 px-3 py-1 font-medium text-nf-ink disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={expPage >= expTotalPages}
                          onClick={() =>
                            setExpPage((p) => Math.min(expTotalPages, p + 1))
                          }
                          className="rounded-lg border border-nf-muted/30 px-3 py-1 font-medium text-nf-ink disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Create / Edit Invoice */}
      <InvoiceFormModal
        isOpen={invoiceModalOpen}
        initialInvoice={editingInvoice}
        initialItems={editingInvoiceItems}
        customers={customers}
        projects={projects}
        currency={currency}
        onSubmit={handleSaveInvoice}
        onClose={() => {
          setInvoiceModalOpen(false);
          setEditingInvoice(null);
          setEditingInvoiceItems([]);
        }}
      />

      {/* Invoice Detail Drawer */}
      <InvoiceDetailDrawer
        invoiceId={viewingInvoiceId}
        currency={currency}
        onClose={() => setViewingInvoiceId(null)}
        onEdit={(invoice, items) => {
          setEditingInvoice(invoice);
          setEditingInvoiceItems(items);
          setInvoiceModalOpen(true);
        }}
        onRecordPayment={(invoice) => setPaymentTarget(invoice)}
        onDelete={(invoice) => { setActionError(null); setDeleteInvoiceTarget(invoice); }}
        onDataChanged={() => loadAll()}
      />

      {/* Record Payment Modal */}
      <RecordPaymentModal
        invoice={paymentTarget}
        currency={currency}
        onSubmit={handleRecordPayment}
        onClose={() => setPaymentTarget(null)}
      />

      {/* Create / Edit Expense */}
      <ExpenseFormModal
        isOpen={expenseModalOpen}
        initialExpense={editingExpense}
        projects={projects}
        customers={customers}
        onSubmit={handleSaveExpense}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpense(null);
        }}
      />

      {/* Confirm Delete Invoice */}
      <ConfirmDeleteModal
        isOpen={Boolean(deleteInvoiceTarget)}
        title="Delete Invoice"
        description={
          deleteInvoiceTarget
            ? `Are you sure you want to delete invoice "${deleteInvoiceTarget.invoice_number}" and its recorded payments? Linked customers and projects will remain intact.`
            : ''
        }
        isDeleting={isDeleting}
        error={actionError}
        onConfirm={handleConfirmDeleteInvoice}
        onCancel={() => { setDeleteInvoiceTarget(null); setActionError(null); }}
      />

      {/* Confirm Delete Expense */}
      <ConfirmDeleteModal
        isOpen={Boolean(deleteExpenseTarget)}
        title="Delete Expense"
        description={
          deleteExpenseTarget
            ? `Are you sure you want to delete "${deleteExpenseTarget.description}" (${formatCurrency(
                deleteExpenseTarget.amount,
                currency
              )})?`
            : ''
        }
        isDeleting={isDeleting}
        error={actionError}
        onConfirm={handleConfirmDeleteExpense}
        onCancel={() => { setDeleteExpenseTarget(null); setActionError(null); }}
      />
    </DashboardLayout>
  );
}
