import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { validateInvoiceFields } from './invoiceValidation';
import { MANUAL_INVOICE_STATUSES } from './financeConstants';
import { formatCurrency } from '../dashboard/formatters';
import type {
  Customer,
  Invoice,
  InvoiceInput,
  InvoiceItem,
  InvoiceItemInput,
  InvoiceStatus,
  Project,
} from '../../types/api';

interface InvoiceFormModalProps {
  isOpen: boolean;
  initialInvoice: Invoice | null;
  initialItems?: InvoiceItem[];
  customers: Customer[];
  projects: Project[];
  currency?: string;
  onSubmit: (data: InvoiceInput) => Promise<void>;
  onClose: () => void;
}

const EMPTY_ITEMS: InvoiceItem[] = [];

function getLocalToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function InvoiceFormModal({
  isOpen,
  initialInvoice,
  initialItems = EMPTY_ITEMS,
  customers,
  projects,
  currency = 'USD',
  onSubmit,
  onClose,
}: InvoiceFormModalProps) {
  const [customerId, setCustomerId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [title, setTitle] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<InvoiceStatus>('Draft');
  const [taxRate, setTaxRate] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<InvoiceItemInput[]>([
    { description: '', quantity: '1', unit_price: '0' },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const todayIso = getLocalToday();
    setCustomerId(initialInvoice?.customer_id ?? customers[0]?.id ?? '');
    setProjectId(initialInvoice?.project_id ?? '');
    setInvoiceNumber(initialInvoice?.invoice_number ?? '');
    setTitle(initialInvoice?.title ?? '');
    setIssueDate(initialInvoice?.issue_date ?? todayIso);
    setDueDate(initialInvoice?.due_date ?? addDays(todayIso, 30));
    setStatus(initialInvoice?.status ?? 'Draft');
    setTaxRate(
      initialInvoice?.tax_rate !== undefined ? String(initialInvoice.tax_rate) : '0'
    );
    setNotes(initialInvoice?.notes ?? '');
    if (initialItems.length > 0) {
      setItems(
        initialItems.map((it) => ({
          description: it.description,
          quantity: String(it.quantity),
          unit_price: String(it.unit_price),
        }))
      );
    } else {
      setItems([{ description: '', quantity: '1', unit_price: '0' }]);
    }
    setError(null);
  }, [isOpen, initialInvoice, initialItems, customers]);

  if (!isOpen) {
    return null;
  }

  const handleProjectChange = (nextProjectId: string) => {
    setProjectId(nextProjectId);
    if (nextProjectId) {
      const matched = projects.find((p) => p.id === nextProjectId);
      if (matched?.customer_id) {
        setCustomerId(matched.customer_id);
      }
    }
  };

  const handleItemChange = (
    idx: number,
    field: keyof InvoiceItemInput,
    value: string
  ) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleAddRow = () => {
    setItems((prev) => [
      ...prev,
      { description: '', quantity: '1', unit_price: '0' },
    ]);
  };

  const handleRemoveRow = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  // Preview calculation only; authoritative Decimal totals are computed in Flask.
  const previewSubtotal = items.reduce((acc, item) => {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.unit_price) || 0;
    return acc + Math.max(0, qty) * Math.max(0, price);
  }, 0);
  const previewTaxRate = Math.min(100, Math.max(0, Number(taxRate) || 0));
  const previewTax = (previewSubtotal * previewTaxRate) / 100;
  const previewTotal = previewSubtotal + previewTax;

  const hasRecordedPayments = (initialInvoice?.paid_amount ?? 0) > 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSaving) return;
    const validation = validateInvoiceFields(customerId, issueDate, dueDate, taxRate, items);
    if (validation) {
      setError(validation);
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit({
        customer_id: customerId,
        project_id: projectId || null,
        invoice_number: invoiceNumber.trim() || undefined,
        title: title.trim(),
        issue_date: issueDate,
        due_date: dueDate,
        status: hasRecordedPayments ? undefined : status,
        tax_rate: taxRate.trim() || '0',
        notes: notes.trim(),
        items: items.map((it) => ({
          description: it.description.trim(),
          quantity: String(it.quantity).trim(),
          unit_price: String(it.unit_price).trim(),
        })),
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save invoice.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-nf-ink/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-nf-muted/15 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-nf-muted/15 pb-4">
          <div>
            <h2
              id="invoice-modal-title"
              className="text-base font-semibold text-nf-ink"
            >
              {initialInvoice ? 'Edit Invoice' : 'Create Invoice'}
            </h2>
            <p className="mt-0.5 text-xs text-nf-muted">
              {initialInvoice
                ? `Updating ${initialInvoice.invoice_number}`
                : 'Bill a customer with itemized charges; payment is tracked separately when received'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Customer <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                    {c.company_name ? ` — ${c.company_name}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Project (Optional)
              </label>
              <select
                value={projectId}
                onChange={(e) => handleProjectChange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                <option value="">No linked project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Invoice Number
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Auto-generated (e.g. INV-0001)"
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Invoice Title / Summary
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Q1 Retainer & Onboarding"
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-nf-ink">
                  Issue Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-2.5 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-nf-ink">
                  Due Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-2.5 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-nf-ink">
                  Status
                </label>
                <select
                  value={status}
                  disabled={hasRecordedPayments}
                  onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
                  className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-2.5 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none disabled:bg-nf-canvas disabled:text-nf-muted"
                >
                  {hasRecordedPayments ? (
                    <option value={status}>{status} (payment-driven)</option>
                  ) : (
                    MANUAL_INVOICE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-nf-ink">
                  Tax Rate (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-2.5 py-2 text-sm text-nf-ink tabular-nums focus:border-nf-action focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Line Items */}
          <div className="rounded-lg border border-nf-muted/15 bg-nf-canvas/50 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-nf-ink">
                Line Items <span className="text-rose-500">*</span>
              </h3>
              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex items-center gap-1 rounded-lg border border-nf-action/30 bg-white px-2.5 py-1 text-xs font-medium text-nf-action hover:bg-nf-action/5"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Line Item
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              {items.map((item, idx) => {
                const rowTotal =
                  Math.max(0, Number(item.quantity) || 0) *
                  Math.max(0, Number(item.unit_price) || 0);

                return (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-nf-muted/15 bg-white p-2.5 sm:grid-cols-12 sm:items-center"
                  >
                    <div className="sm:col-span-6">
                      <input
                        type="text"
                        required
                        maxLength={300}
                        value={item.description}
                        onChange={(e) =>
                          handleItemChange(idx, 'description', e.target.value)
                        }
                        placeholder="Service or deliverable description"
                        className="w-full rounded-md border border-nf-muted/25 px-2.5 py-1.5 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min="0.01"
                        max="999999.99"
                        step="0.01"
                        required
                        aria-label={`Quantity for line ${idx + 1}`}
                        value={item.quantity}
                        onChange={(e) =>
                          handleItemChange(idx, 'quantity', e.target.value)
                        }
                        placeholder="Qty"
                        className="w-full rounded-md border border-nf-muted/25 px-2.5 py-1.5 text-xs text-nf-ink tabular-nums focus:border-nf-action focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min="0"
                        max="99999999.99"
                        step="0.01"
                        required
                        aria-label={`Unit price for line ${idx + 1}`}
                        value={item.unit_price}
                        onChange={(e) =>
                          handleItemChange(idx, 'unit_price', e.target.value)
                        }
                        placeholder="Price"
                        className="w-full rounded-md border border-nf-muted/25 px-2.5 py-1.5 text-xs text-nf-ink tabular-nums focus:border-nf-action focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 sm:col-span-2 sm:justify-end">
                      <span className="text-xs font-semibold text-nf-ink tabular-nums">
                        {formatCurrency(rowTotal, currency)}
                      </span>
                      <button
                        type="button"
                        disabled={items.length <= 1}
                        onClick={() => handleRemoveRow(idx)}
                        aria-label={`Remove line item ${idx + 1}`}
                        className="rounded p-1 text-nf-muted hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-col items-end gap-1 border-t border-nf-muted/15 pt-3 text-xs">
              <div className="flex w-48 justify-between text-nf-muted">
                <span>Subtotal</span>
                <span className="font-medium text-nf-ink tabular-nums">
                  {formatCurrency(previewSubtotal, currency)}
                </span>
              </div>
              <div className="flex w-48 justify-between text-nf-muted">
                <span>Tax ({previewTaxRate.toFixed(2)}%)</span>
                <span className="font-medium text-nf-ink tabular-nums">
                  {formatCurrency(previewTax, currency)}
                </span>
              </div>
              <div className="flex w-48 justify-between border-t border-nf-muted/15 pt-1 text-sm font-semibold text-nf-ink">
                <span>Total</span>
                <span className="tabular-nums">
                  {formatCurrency(previewTotal, currency)}
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-nf-ink">
              Notes / Payment Terms
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Payment instructions, milestone details, or billing notes..."
              className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-nf-muted/15 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg border border-nf-muted/30 px-4 py-2 text-xs font-medium text-nf-ink hover:bg-nf-canvas"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-nf-active disabled:opacity-60"
            >
              {isSaving
                ? 'Saving...'
                : initialInvoice
                  ? 'Save Changes'
                  : 'Create Invoice'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
