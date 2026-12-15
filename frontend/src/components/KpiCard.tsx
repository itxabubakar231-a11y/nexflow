import type { LucideIcon } from 'lucide-react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

interface KpiCardProps {
  title: string;
  formattedValue: string;
  hasValue: boolean;
  description: string;
  icon: LucideIcon;
  changePct?: number | null;
  changeLabel?: string;
  positiveIsGood?: boolean;
  isLoading?: boolean;
  unavailable?: boolean;
  emptyLabel?: string;
}

export function KpiCard({
  title,
  formattedValue,
  hasValue,
  description,
  icon: Icon,
  changePct = null,
  changeLabel = 'vs last month',
  positiveIsGood = true,
  isLoading = false,
  unavailable = false,
  emptyLabel = 'No data available',
}: KpiCardProps) {
  if (isLoading) {
    return (
      <article className="rounded-lg border border-nf-muted/15 bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="h-4 w-2/3 animate-pulse rounded bg-nf-canvas" />
          <div className="h-10 w-10 animate-pulse rounded-lg bg-nf-canvas" />
        </div>
        <div className="mt-4 h-8 w-1/2 animate-pulse rounded bg-nf-canvas" />
        <div className="mt-3 h-3.5 w-full animate-pulse rounded bg-nf-canvas" />
      </article>
    );
  }

  const showTrend =
    hasValue && changePct !== null && changePct !== undefined && !Number.isNaN(changePct);
  const isUp = (changePct ?? 0) >= 0;
  const isFavorable = positiveIsGood ? isUp : !isUp;

  return (
    <article className="rounded-lg border border-nf-muted/15 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-nf-muted">{title}</h3>
          <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
            <span className="text-2xl font-semibold tracking-tight text-nf-ink tabular-nums">
              {hasValue ? formattedValue : '—'}
            </span>
            {showTrend && (
              <span
                className={`inline-flex items-center gap-0.5  text-xs font-medium tabular-nums ${
                  isFavorable ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {isUp ? (
                  <ArrowUpRight className="h-3.5 w-3.5" />
                ) : (
                  <ArrowDownRight className="h-3.5 w-3.5" />
                )}
                {Math.abs(changePct!).toFixed(1)}% {changeLabel}
              </span>
            )}
          </div>
        </div>

        <Icon className="h-5 w-5 shrink-0 text-nf-action" strokeWidth={1.7} aria-hidden="true" />
      </div>

      <p className="mt-3 text-xs leading-relaxed text-nf-muted">
        {hasValue ? description : unavailable ? 'Unavailable' : emptyLabel}
      </p>
    </article>
  );
}
