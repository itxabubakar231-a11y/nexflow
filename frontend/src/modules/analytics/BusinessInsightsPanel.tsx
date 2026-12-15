import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Info,
} from 'lucide-react';
import type { ActiveNavSection } from '../../layouts/DashboardLayout';
import type { AnalyticsInsight, InsightSeverity } from '../../types/api';

interface BusinessInsightsPanelProps {
  insights: AnalyticsInsight[];
  isLoading: boolean;
  onNavigate: (section: ActiveNavSection) => void;
}

const SEVERITY_CONFIG: Record<
  InsightSeverity,
  {
    badge: string;
    label: string;
    border: string;
    iconBg: string;
    Icon: typeof AlertTriangle;
  }
> = {
  high: {
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    label: 'High Priority',
    border: 'border-rose-200/80',
    iconBg: 'bg-rose-50 text-rose-600',
    Icon: AlertCircle,
  },
  medium: {
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    label: 'Needs Attention',
    border: 'border-amber-200/80',
    iconBg: 'bg-amber-50 text-amber-600',
    Icon: AlertTriangle,
  },
  positive: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    label: 'Positive Trend',
    border: 'border-emerald-200/80',
    iconBg: 'bg-emerald-50 text-emerald-600',
    Icon: CheckCircle2,
  },
  low: {
    badge: 'bg-nf-action/10 text-nf-action border-nf-action/20',
    label: 'Observation',
    border: 'border-nf-muted/15',
    iconBg: 'bg-nf-action/10 text-nf-action',
    Icon: Info,
  },
};

export function BusinessInsightsPanel({
  insights,
  isLoading,
  onNavigate,
}: BusinessInsightsPanelProps) {
  return (
    <section
      aria-label="Rule-Based Business Insights"
      className="rounded-lg border border-nf-muted/15 bg-white p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div>
            <h2 className="text-base font-semibold text-nf-ink">
              Business insights
            </h2>
            <p className="text-xs text-nf-muted">
              Calculated from workspace records for this period.
            </p>
          </div>
        </div>
        <span className="py-0.5 text-[11px] font-medium text-nf-teal">
          Rule-based
        </span>
      </div>

      {isLoading ? (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {[1, 2].map((idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-lg bg-nf-canvas"
            />
          ))}
        </div>
      ) : insights.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/60 px-6 py-8 text-center">
          <p className="text-sm font-semibold text-nf-ink">
            No triggered insights for this period
          </p>
          <p className="mx-auto mt-1 max-w-lg text-xs text-nf-muted">
            Insights appear only when real payment, expense, sales, customer, project, or task thresholds are supported by workspace data.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {insights.map((insight) => {
            const cfg = SEVERITY_CONFIG[insight.severity];
            const Icon = cfg.Icon;
            return (
              <article
                key={insight.id}
                className={`flex flex-col justify-between gap-3 rounded-lg border bg-nf-canvas/40 p-4 ${cfg.border}`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${cfg.iconBg}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cfg.badge}`}
                      >
                        {cfg.label}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-nf-ink tabular-nums">
                        {insight.supporting_metric}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-nf-ink">
                      {insight.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-nf-muted">
                      {insight.explanation}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-nf-muted/15 pt-2.5 text-[11px]">
                  <span className="font-medium text-nf-muted">
                    Source: {insight.module}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(insight.module_section)}
                    className="inline-flex items-center gap-1 font-medium text-nf-action hover:underline"
                  >
                    Open {insight.module}
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
