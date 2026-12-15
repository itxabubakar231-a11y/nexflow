import type {
  ExpenseCategory,
  InvoiceStatus,
  PaymentMethod,
} from '../../types/api';

export const INVOICE_STATUSES: InvoiceStatus[] = [
  'Draft',
  'Sent',
  'Partially Paid',
  'Paid',
  'Overdue',
  'Cancelled',
];

export const MANUAL_INVOICE_STATUSES: InvoiceStatus[] = [
  'Draft',
  'Sent',
  'Overdue',
  'Cancelled',
];

export const INVOICE_STATUS_BADGE: Record<InvoiceStatus, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-200',
  Sent: 'bg-[#2563EB]/10 text-[#2563EB] border-[#2563EB]/25',
  'Partially Paid': 'bg-amber-50 text-amber-700 border-amber-200',
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Overdue: 'bg-rose-50 text-rose-700 border-rose-200',
  Cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
};

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Bank Transfer',
  'Card',
  'ACH',
  'Wire',
  'Cash',
  'Check',
  'Other',
];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Software & Tools',
  'Payroll & Contractors',
  'Marketing',
  'Office & Operations',
  'Travel',
  'Professional Services',
  'Taxes & Fees',
  'Operations',
  'Other',
];
