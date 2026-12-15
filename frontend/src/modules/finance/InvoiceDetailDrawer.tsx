import './invoice-drawer.css';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CreditCard,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDeleteModal } from '../crm/ConfirmDeleteModal';
import { useAccount } from '../../layouts/workspace';
import { INVOICE_STATUS_BADGE } from './financeConstants';
import { formatCurrency, formatShortDate } from '../dashboard/formatters';
import { deleteInvoicePayment, fetchInvoiceDetail } from '../../services/api';
import type { Invoice, InvoiceDetailData, InvoiceItem } from '../../types/api';

interface InvoiceDetailDrawerProps {
  invoiceId: string | null;
  currency?: string;
  onClose: () => void;
  onEdit: (invoice: Invoice, items: InvoiceItem[]) => void;
  onRecordPayment: (invoice: Invoice) => void;
  onDelete: (invoice: Invoice) => void;
  onDataChanged: () => void;
}

export function InvoiceDetailDrawer({
  invoiceId,
  currency = 'USD',
  onClose,
  onEdit,
  onRecordPayment,
  onDelete,
  onDataChanged,
}: InvoiceDetailDrawerProps) {
  const { auth, canCreate } = useAccount();
  const permissions = auth?.authMe?.permissions.finance;
  const workspace = auth?.activeWorkspaceId;
  const drawer = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = drawer.current;
    if (!invoiceId || !el) return;
    el.showModal();
    return () => el.close();
  }, [invoiceId]);
  const [detail, setDetail] = useState<InvoiceDetailData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentToDelete, setPaymentToDelete] = useState<string | null>(null);
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const loadDetail = useCallback(
    (signal?: AbortSignal) => {
      if (!invoiceId) return;
      setIsLoading(true);
      setError(null);
      fetchInvoiceDetail(invoiceId, signal)
        .then((res) => {
          if (signal?.aborted) return;
          if (res.invoice.id !== invoiceId || (workspace && workspace !== res.invoice.workspace_id))
            throw new Error('The invoice does not match this workspace or record.');
          setDetail(res);
        })
        .catch((err: unknown) => {
          if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
          setError(err instanceof Error ? err.message : 'Unable to load invoice details.');
        })
        .finally(() => {
          if (!signal?.aborted) setIsLoading(false);
        });
    },
    [invoiceId, workspace]
  );

  useEffect(() => {
    setPaymentToDelete(null);
    setPaymentError(null);
    if (!invoiceId) {
      setDetail(null);
      return;
    }
    const controller = new AbortController();
    loadDetail(controller.signal);
    return () => controller.abort();
  }, [invoiceId, loadDetail]);

  if (!invoiceId) {
    return null;
  }

  const invoice = detail?.invoice.id === invoiceId ? detail.invoice : undefined;
  const canRecordPayment =
    canCreate('finance') &&
    Boolean(invoice) &&
    invoice!.status !== 'Cancelled' &&
    invoice!.status !== 'Paid' &&
    invoice!.balance_due > 0;

  const handleDeletePayment = async (paymentId: string) => {
    if (deletingPaymentId || !detail?.payments.some((payment) => payment.id === paymentId && payment.invoice_id === invoiceId)) return;
    setDeletingPaymentId(paymentId);
    setPaymentError(null);
    try {
      await deleteInvoicePayment(paymentId);
      setPaymentToDelete(null);
      loadDetail();
      onDataChanged();
    } catch (err: unknown) {
      setPaymentError(err instanceof Error ? err.message : 'Unable to delete payment.');
    } finally {
      setDeletingPaymentId(null);
    }
  };

  return (
    <dialog
      ref={drawer}
      className="nf-invoice-drawer"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      aria-modal="true"
      aria-labelledby="invoice-detail-title"
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-nf-muted/15 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="invoice-detail-title" className="text-lg font-semibold text-nf-ink">
                {invoice?.invoice_number ?? 'Invoice Details'}
              </h2>
              {invoice && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${INVOICE_STATUS_BADGE[invoice.status]}`}
                >
                  {invoice.status}
                </span>
              )}
              {invoice?.is_overdue && invoice.status !== 'Overdue' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                  <AlertCircle className="h-3 w-3" />
                  Overdue
                </span>
              )}
            </div>
            {invoice?.title && <p className="mt-0.5 text-xs text-nf-muted">{invoice.title}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canRecordPayment && invoice && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRecordPayment(invoice);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-3 py-1.5 text-xs font-medium text-white hover:bg-nf-active"
              >
                <Plus className="h-3.5 w-3.5" />
                Record Payment
              </button>
            )}
            {invoice && detail && (
              <>
                {permissions?.can_edit !== false && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEdit(invoice, detail.items);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-nf-muted/30 px-3 py-1.5 text-xs font-medium text-nf-ink hover:bg-nf-canvas"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                )}
                {permissions?.can_delete !== false && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onDelete(invoice);
                    }}
                    aria-label="Delete invoice"
                    className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice details"
              className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {isLoading ? (
            <div className="space-y-4">
              <div className="h-24 animate-pulse rounded-lg bg-nf-canvas" />
              <div className="h-40 animate-pulse rounded-lg bg-nf-canvas" />
              <div className="h-32 animate-pulse rounded-lg bg-nf-canvas" />
            </div>
          ) : error ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
              {error}
            </div>
          ) : invoice && detail ? (
            <>
              {/* Financial Summary Strip */}
              <div className="grid grid-cols-1 gap-4 rounded-lg bg-nf-canvas p-4 sm:grid-cols-3">
                <div>
                  <p className="text-[11px] font-medium text-nf-muted">Total Amount</p>
                  <p className="mt-1 text-base font-semibold text-nf-ink tabular-nums">
                    {formatCurrency(invoice.total_amount, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-nf-muted">Paid to Date</p>
                  <p className="mt-1 text-base font-semibold text-emerald-700 tabular-nums">
                    {formatCurrency(invoice.paid_amount, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-nf-muted">Balance Remaining</p>
                  <p className="mt-1 text-base font-semibold text-nf-action tabular-nums">
                    {formatCurrency(invoice.balance_due, currency)}
                  </p>
                </div>
              </div>

              {/* Customer, Project & Dates */}
              <section className="grid grid-cols-1 gap-4 rounded-lg border border-nf-muted/15 p-4 sm:grid-cols-2 text-xs">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-nf-muted">
                    Billed To
                  </p>
                  {detail.customer ? (
                    <>
                      <p className="text-sm font-semibold text-nf-ink">
                        {detail.customer.full_name}
                      </p>
                      {detail.customer.company_name && (
                        <p className="flex items-center gap-1.5 text-nf-muted">
                          <Building2 className="h-3.5 w-3.5" />
                          {detail.customer.company_name}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-nf-muted">Customer not linked</p>
                  )}
                  {detail.project && (
                    <p className="flex items-center gap-1.5 pt-1 font-medium text-nf-action">
                      <FolderKanban className="h-3.5 w-3.5" />
                      {detail.project.name}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-nf-muted">
                    Billing Dates
                  </p>
                  <div className="flex items-center gap-2 text-nf-ink">
                    <Calendar className="h-4 w-4 text-nf-muted" />
                    <span>Issue Date: {formatShortDate(invoice.issue_date)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-nf-ink">
                    <Calendar
                      className={`h-4 w-4 ${
                        invoice.is_overdue ? 'text-rose-600' : 'text-nf-action'
                      }`}
                    />
                    <span className={invoice.is_overdue ? 'font-semibold text-rose-700' : ''}>
                      Due Date: {formatShortDate(invoice.due_date)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Line Items */}
              <section className="overflow-x-auto rounded-lg border border-nf-muted/15">
                <div className="border-b border-nf-muted/15 bg-nf-canvas/80 px-4 py-2.5 text-xs font-semibold text-nf-ink">
                  Line Items ({detail.items.length})
                </div>
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-nf-muted/15 text-[11px] font-medium text-nf-muted">
                      <th className="px-4 py-2">Description</th>
                      <th className="px-4 py-2 text-right">Qty</th>
                      <th className="px-4 py-2 text-right">Unit Price</th>
                      <th className="px-4 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nf-muted/15">
                    {detail.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-2.5 font-medium text-nf-ink">{item.description}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-nf-muted">
                          {item.quantity}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-nf-muted">
                          {formatCurrency(item.unit_price, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-nf-ink">
                          {formatCurrency(item.line_total, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="space-y-1 border-t border-nf-muted/15 bg-nf-canvas/50 px-4 py-3 text-xs">
                  <div className="flex justify-between text-nf-muted">
                    <span>Subtotal</span>
                    <span className="tabular-nums text-nf-ink">
                      {formatCurrency(invoice.subtotal, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-nf-muted">
                    <span>Tax ({invoice.tax_rate.toFixed(2)}%)</span>
                    <span className="tabular-nums text-nf-ink">
                      {formatCurrency(invoice.tax_amount, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-nf-muted/15 pt-1 text-sm font-semibold text-nf-ink">
                    <span>Invoice Total</span>
                    <span className="tabular-nums">
                      {formatCurrency(invoice.total_amount, currency)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Payments */}
              <section>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-nf-action" />
                    <h3 className="text-sm font-semibold text-nf-ink">
                      Payments Recorded ({detail.payments.length})
                    </h3>
                  </div>
                  {canRecordPayment && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRecordPayment(invoice);
                      }}
                      className="text-xs font-medium text-nf-action hover:underline"
                    >
                      + Record Payment
                    </button>
                  )}
                </div>

                {detail.payments.length === 0 ? (
                  <div className="mt-2.5 rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/50 p-4 text-xs text-nf-muted">
                    No payments have been recorded against this invoice yet.
                  </div>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {detail.payments.map((payment) => (
                      <li
                        key={payment.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-nf-muted/15 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-emerald-700 tabular-nums">
                            +{formatCurrency(payment.amount, currency)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-nf-muted">
                            {formatShortDate(payment.payment_date)} • {payment.payment_method}
                            {payment.reference ? ` • Ref: ${payment.reference}` : ''}
                          </p>
                        </div>
                        {permissions?.can_delete !== false && (
                          <button
                            type="button"
                            disabled={Boolean(deletingPaymentId)}
                            onClick={() => { setPaymentError(null); setPaymentToDelete(payment.id); }}
                            aria-label="Remove payment"
                            className="rounded-lg p-1.5 text-nf-muted hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Notes */}
              {invoice.notes && (
                <section>
                  <h3 className="text-xs font-semibold text-nf-ink">Notes</h3>
                  <p className="mt-1 rounded-lg border border-nf-muted/15 bg-nf-canvas/50 p-3 text-xs leading-relaxed text-nf-ink">
                    {invoice.notes}
                  </p>
                </section>
              )}
            </>
          ) : null}
        </div>
      </div>
      <ConfirmDeleteModal
        isOpen={Boolean(paymentToDelete)}
        title="Remove payment"
        description="Remove this recorded payment and update the invoice's outstanding balance?"
        confirmLabel="Remove payment"
        isDeleting={Boolean(deletingPaymentId)}
        error={paymentError}
        onConfirm={() => { if (paymentToDelete) void handleDeletePayment(paymentToDelete); }}
        onCancel={() => { setPaymentToDelete(null); setPaymentError(null); }}
      />
    </dialog>
  );
}
