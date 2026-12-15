import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from './financeConstants';
import type {
  Customer,
  Expense,
  ExpenseCategory,
  ExpenseInput,
  PaymentMethod,
  Project,
} from '../../types/api';

interface ExpenseFormModalProps {
  isOpen: boolean;
  initialExpense: Expense | null;
  projects: Project[];
  customers: Customer[];
  onSubmit: (data: ExpenseInput) => Promise<void>;
  onClose: () => void;
}

function getLocalToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ExpenseFormModal({
  isOpen,
  initialExpense,
  projects,
  customers,
  onSubmit,
  onClose,
}: ExpenseFormModalProps) {
  const [category, setCategory] = useState<ExpenseCategory>('Operations');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Card');
  const [projectId, setProjectId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCategory(initialExpense?.category ?? 'Operations');
    setDescription(initialExpense?.description ?? '');
    setAmount(
      initialExpense?.amount !== undefined ? String(initialExpense.amount) : ''
    );
    setExpenseDate(initialExpense?.expense_date ?? getLocalToday());
    setPaymentMethod(initialExpense?.payment_method ?? 'Card');
    setProjectId(initialExpense?.project_id ?? '');
    setCustomerId(initialExpense?.customer_id ?? '');
    setNotes(initialExpense?.notes ?? '');
    setError(null);
  }, [isOpen, initialExpense]);

  if (!isOpen) {
    return null;
  }

  const handleProjectChange = (nextProjectId: string) => {
    setProjectId(nextProjectId);
    if (nextProjectId && !customerId) {
      const matched = projects.find((p) => p.id === nextProjectId);
      if (matched?.customer_id) {
        setCustomerId(matched.customer_id);
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!description.trim()) {
      setError('Expense description is required.');
      return;
    }
    const parsedAmount = Number(amount);
    if (!amount.trim() || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setError('Expense amount must be greater than zero.');
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit({
        category,
        description: description.trim(),
        amount: amount.trim(),
        expense_date: expenseDate || undefined,
        payment_method: paymentMethod,
        project_id: projectId || null,
        customer_id: customerId || null,
        notes: notes.trim(),
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-nf-ink/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-nf-muted/15 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-nf-muted/15 pb-4">
          <div>
            <h2
              id="expense-modal-title"
              className="text-base font-semibold text-nf-ink"
            >
              {initialExpense ? 'Edit Expense' : 'Record Expense'}
            </h2>
            <p className="mt-0.5 text-xs text-nf-muted">
              Track business spending and keep monthly net profit accurate
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-nf-ink">
                Description <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Cloud infrastructure hosting"
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Amount (USD) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink tabular-nums focus:border-nf-action focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Expense Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as PaymentMethod)
                }
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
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
                Customer (Optional)
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                <option value="">No linked customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                    {c.company_name ? ` — ${c.company_name}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-nf-ink">
                Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Vendor info, receipt reference, or context..."
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>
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
                : initialExpense
                  ? 'Save Changes'
                  : 'Record Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
