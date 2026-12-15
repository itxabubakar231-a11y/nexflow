import type { InvoiceItemInput } from '../../types/api';

/** Client feedback only; Flask remains the authority for Decimal calculation and validation. */
export function validateInvoiceFields(
  customerId: string, issueDate: string, dueDate: string, taxRate: string, items: InvoiceItemInput[],
): string | null {
  if (!customerId) return 'Please select a customer for this invoice.';
  if (!issueDate || !dueDate) return 'Please select the issue and due dates.';
  if (dueDate < issueDate) return 'Due date cannot be earlier than the issue date.';
  const rate = Number(taxRate.trim() || '0');
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return 'Tax rate must be between 0 and 100.';
  if (!items.length) return 'Please add at least one line item with a description.';
  for (const [index, item] of items.entries()) {
    const row = `Line item ${index + 1}`;
    const description = item.description.trim();
    if (!description || description.length > 300) return `${row}: enter a description of 1–300 characters.`;
    const quantity = Number(item.quantity);
    const price = Number(item.unit_price);
    if (!String(item.quantity).trim() || !Number.isFinite(quantity) || quantity < 0.01 || quantity > 999999.99) {
      return `${row}: quantity must be between 0.01 and 999999.99.`;
    }
    if (!String(item.unit_price).trim() || !Number.isFinite(price) || price < 0 || price > 99999999.99) {
      return `${row}: unit price must be between 0 and 99999999.99.`;
    }
  }
  return null;
}
