import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency } from '../modules/dashboard/formatters';
import type { MonthlyFinancialPoint } from '../types/api';

interface RevenueExpenseChartProps {
  data: MonthlyFinancialPoint[];
  currency: string;
  isLoading: boolean;
  databaseConfigured: boolean;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
  }>;
  label?: string;
  currency: string;
}

function CustomFinancialTooltip({
  active,
  payload,
  label,
  currency,
}: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-lg border border-nf-muted/25 bg-white px-3.5 py-2.5 shadow-md">
      <p className="text-xs font-semibold text-nf-ink">{label}</p>
      <div className="mt-1.5 space-y-1">
        {payload.map((entry) => (
          <div
            key={entry.name}
            className="flex items-center justify-between gap-4 text-xs"
          >
            <span className="flex items-center gap-1.5 text-nf-muted">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-medium text-nf-ink tabular-nums">
              {formatCurrency(entry.value ?? 0, currency)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RevenueExpenseChart({
  data,
  currency,
  isLoading,
  databaseConfigured,
}: RevenueExpenseChartProps) {
  return (
    <section className="min-w-0 rounded-lg border border-nf-muted/15 bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-nf-ink">
            Monthly Revenue &amp; Expenses
          </h2>
        </div>
        <span className="py-1 text-xs font-medium text-nf-muted">
          Last 6 Months
        </span>
      </div>

      {isLoading ? (
        <div className="mt-6 flex h-72 items-end gap-4 rounded-lg bg-nf-canvas/70 p-6">
          {[45, 70, 55, 80, 65, 90].map((height, idx) => (
            <div key={idx} className="flex flex-1 items-end gap-1.5">
              <div
                className="w-full animate-pulse rounded-t bg-nf-muted/20"
                style={{ height: `${height}%` }}
              />
              <div
                className="w-full animate-pulse rounded-t bg-nf-muted/15"
                style={{ height: `${Math.max(25, height - 22)}%` }}
              />
            </div>
          ))}
        </div>
      ) : data.length === 0 ? (
        <div className="mt-6 flex h-72 flex-col items-center justify-center rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/60 px-6 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-nf-action/10 text-nf-action">
            <BarChart3 className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-nf-ink">
            {databaseConfigured ? 'No financial history yet' : 'Financial history unavailable'}
          </h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-nf-muted">
            {databaseConfigured
              ? 'Record a payment or expense to start this chart.'
              : 'Check your database connection and retry.'}
          </p>
        </div>
      ) : (
        <div className="mt-6 h-72 min-w-0 w-full">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart
              data={data}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              barGap={6}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#E6EAF2"
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#55645d', fontSize: 12 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#55645d', fontSize: 12 }}
                width={68}
                tickFormatter={(value: number) =>
                  formatCurrency(value, currency)
                }
              />
              <Tooltip
                cursor={{ fill: '#f8f9f5' }}
                content={<CustomFinancialTooltip currency={currency} />}
              />
              <Legend
                wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }}
                iconType="circle"
              />
              <Bar
                dataKey="revenue"
                name="Revenue"
                fill="#095432"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                dataKey="expenses"
                name="Expenses"
                fill="#b98534"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
