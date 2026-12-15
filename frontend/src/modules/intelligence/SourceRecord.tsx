import { useEffect, useState } from 'react';
import { ArrowUpRight, ChevronRight, FileText } from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import { fetchInvoiceDetail } from '../../services/api';
import type { Account } from '../../layouts/workspace';
import { formatCurrency, formatShortDate } from '../dashboard/formatters';
import { sourceFor, type Insight, type InvoiceSummary, type ReviewData } from './links';

interface Props {
  insight: Insight;
  account: Account;
  review?: ReviewData;
}
function InvoiceFacts({ row, currency }: { row: InvoiceSummary; currency: string }) {
  const money = (n: number) => formatCurrency(n, currency);
  return (
    <div className="ix-invoice">
      <div className="ix-split">
        <strong>{row.company_name || row.customer_name || row.invoice_number}</strong>
        <span>{row.status}</span>
      </div>
      <small>Outstanding balance</small>
      <p>{money(row.balance_due)}</p>
      {row.total_amount > 0 && (
        <div className="ix-payline" aria-hidden="true">
          <i
            style={{
              width: Math.max(0, Math.min(100, (100 * row.paid_amount) / row.total_amount)) + '%',
            }}
          />
        </div>
      )}
      <dl>
        <div>
          <dt>Invoice total</dt>
          <dd>{money(row.total_amount)}</dd>
        </div>
        <div>
          <dt>Paid</dt>
          <dd>{money(row.paid_amount)}</dd>
        </div>
        <div>
          <dt>Due date</dt>
          <dd>{formatShortDate(row.due_date)}</dd>
        </div>
      </dl>
    </div>
  );
}
export function LinkedInvoice({ insight, account, review }: Props) {
  const { alert, currency } = insight;
  const key = sourceFor(alert, account)?.recordId;
  const [row, setRow] = useState<InvoiceSummary>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const id = alert.record_type === 'invoice' ? key : null;
  useEffect(() => {
    setRow(undefined);
    setError('');
    if (!id || review) return;
    const c = new AbortController();
    fetchInvoiceDetail(id, c.signal)
      .then(({ invoice }) => {
        if (invoice.id !== id || invoice.workspace_id !== alert.workspace_id)
          throw new Error('The invoice does not match this alert.');
        if (!c.signal.aborted) setRow(invoice);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'Invoice unavailable.');
      });
    return () => c.abort();
  }, [id, attempt, review, alert.workspace_id]);
  if (!id) return null;
  const data = review?.invoice ?? row;
  if (error)
    return (
      <p className="ix-error" role="alert">
        {error} <button onClick={() => setAttempt((v) => v + 1)}>Retry</button>
      </p>
    );
  if (data?.id !== id || data.workspace_id !== alert.workspace_id)
    return review ? (
      <p>Record unavailable in this sample.</p>
    ) : (
      <p role="status">Loading invoice…</p>
    );
  return <InvoiceFacts row={data} currency={currency} />;
}
export function OpenSource({ account, insight, review }: Props) {
  const [show, setShow] = useState(false);
  const src = sourceFor(insight.alert, account);
  if (!src) return <p className="ix-note">Source access unavailable.</p>;
  return (
    <>
      <button
        className="ix-btn"
        onClick={() => {
          if (review) setShow(true);
          else window.location.hash = src.hash;
        }}
      >
        Open {src.label}
        <ArrowUpRight />
      </button>
      {show && review && (
        <Dialog
          title={src.recordId ? insight.alert.record_label : insight.alert.module}
          onClose={() => setShow(false)}
        >
          <div className="ix-preview-record">
            <p className="ix-note">Read-only preview · Sample data</p>
            {src.recordId === review.invoice.id ? (
              <LinkedInvoice {...{ account, insight, review }} />
            ) : (
              <p>{insight.alert.description}</p>
            )}
            <p className="ix-note">
              In the application, this opens{' '}
              {src.recordId ? 'the linked ' + src.label : 'the source module'}. Changes are
              unavailable in this preview.
            </p>
          </div>
        </Dialog>
      )}
    </>
  );
}
export function InvoiceDisclosure(props: Props) {
  const [open, setOpen] = useState(false);
  if (
    props.insight.alert.record_type !== 'invoice' ||
    !sourceFor(props.insight.alert, props.account)?.recordId
  )
    return null;
  return (
    <div className="ix-disclosure">
      <button className="ix-split" aria-expanded={open} onClick={() => setOpen(!open)}>
        <FileText />
        Inspect invoice <ChevronRight />
      </button>
      {open && <LinkedInvoice {...props} />}
    </div>
  );
}
