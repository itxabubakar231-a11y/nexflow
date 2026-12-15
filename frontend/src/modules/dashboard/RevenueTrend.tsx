import { useId, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChartSpline } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useReducedMotion } from 'motion/react';
import { formatCurrency } from './formatters';
import type { DashboardOverviewResponse } from '../../types/api';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const series = [
  { id: 'revenue', name: 'Revenue', color: '#89eda6' },
  { id: 'expenses', name: 'Expenses', color: '#ffcc80' },
] as const;
type Mode = 'Revenue' | 'Expenses' | 'Compare';

export function RevenueTrend({
  data,
  loading,
}: {
  data?: DashboardOverviewResponse;
  loading: boolean;
}) {
  const [mode, setMode] = useState<Mode>('Revenue');
  const uid = useId();
  const reduced = useReducedMotion();
  const history = data?.monthly_financial_summary ?? [];
  const currency = data?.data_status.currency;
  const expenses = mode === 'Expenses';
  const delta = expenses
    ? data?.comparisons.monthly_expenses_change_pct
    : data?.comparisons.monthly_revenue_change_pct;
  const latest = expenses ? data?.monthly_expenses : data?.monthly_revenue;
  const plotted = series.filter((s) => mode === 'Compare' || s.name === mode);
  const title = mode === 'Compare' ? 'Revenue & Expenses' : mode + ' Trend';
  const max = Math.max(0, ...history.flatMap((point) => plotted.map((s) => point[s.id])));
  const magnitude = 10 ** Math.floor(Math.log10((max || 5) / 5));
  const step = Math.max(0.01, Math.ceil((1.1 * max) / 5 / magnitude) * magnitude);
  const ticks = Array.from({ length: 6 }, (_, i) => i * (max ? step : 1));

  return (
    <section className="nf-card nf-chart" aria-label={title} aria-busy={loading}>
      <div className="nf-between">
        <div>
          <h2>{title}</h2>
          <p>
            {history.length
              ? 'Last ' + history.length + (history.length === 1 ? ' month' : ' months')
              : 'Monthly cash flow'}
          </p>
        </div>
        <label>
          <select
            aria-label="Chart series"
            value={mode}
            onChange={(e) => setMode(e.target.value as Mode)}
          >
            <option>Revenue</option>
            <option>Expenses</option>
            <option>Compare</option>
          </select>
          <ChevronDown />
        </label>
      </div>
      {loading ? (
        <div className="nf-skeleton" />
      ) : !history.length ? (
        <div className="nf-blank">
          <ChartSpline />
          <p>{data ? 'No payments or expenses recorded.' : 'Financial history unavailable.'}</p>
        </div>
      ) : (
        <>
          <div className="nf-last">
            {mode === 'Compare' ? (
              series.map((s) => (
                <span key={s.id} style={{ color: s.color }}>
                  {s.name}
                </span>
              ))
            ) : (
              <>
                <strong>{formatCurrency(latest, currency)}</strong>
                {delta != null && (
                  <span className={(expenses ? delta > 0 : delta < 0) ? 'negative' : ''}>
                    {delta > 0 ? <ArrowUp /> : delta < 0 ? <ArrowDown /> : null}
                    {delta > 0 && '+'}
                    {delta}%
                  </span>
                )}
              </>
            )}
          </div>
          <div className="nf-plot">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={history} margin={{ top: 12, right: 18, left: 0, bottom: 0 }}>
                <defs>
                  {series.map((s) => (
                    <linearGradient key={s.id} id={uid + s.id} x1="0" y1="0" x2="0" y2="1">
                      <stop
                        stopColor={s.id === 'revenue' ? '#54dc87' : s.color}
                        stopOpacity=".68"
                      />
                      <stop
                        offset=".5"
                        stopColor={s.id === 'revenue' ? '#48d571' : s.color}
                        stopOpacity=".30"
                      />
                      <stop offset="1" stopColor={s.color} stopOpacity=".025" />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid stroke="#d3ffe527" vertical={false} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  tickMargin={9}
                  height={30}
                  axisLine={{ stroke: '#ffffff38' }}
                  padding={{ left: 18, right: 8 }}
                  tickFormatter={(s) => String(s).slice(0, 3)}
                  tick={{ fill: '#f2fff8' }}
                  minTickGap={6}
                />
                <YAxis
                  width={42}
                  tickMargin={8}
                  tickFormatter={(v) => compact.format(v)}
                  tickLine={false}
                  axisLine={false}
                  domain={[0, ticks[5]]}
                  ticks={ticks}
                  interval={0}
                  tick={{ fill: '#f2fff8' }}
                />
                <Tooltip
                  cursor={{ stroke: '#baf9d0', strokeDasharray: '4 3' }}
                  isAnimationActive={false}
                  content={({ active, label, payload }) =>
                    active && payload?.length ? (
                      <div className="nf-tip">
                        <b>{label}</b>
                        {payload.map((p) => (
                          <div key={p.name}>
                            {p.name} <strong>{formatCurrency(Number(p.value), currency)}</strong>
                          </div>
                        ))}
                      </div>
                    ) : null
                  }
                />
                {plotted.map((s) => (
                  <Area
                    key={s.id}
                    dataKey={s.id}
                    name={s.name}
                    type="monotone"
                    stroke={s.color}
                    strokeWidth={2.1}
                    fillOpacity={mode === 'Compare' ? 0.5 : 0.96}
                    fill={'url(#' + uid + s.id + ')'}
                    animationDuration={280}
                    animationBegin={0}
                    isAnimationActive={!reduced}
                    dot={({ cx, cy, index }) => {
                      const last = index === history.length - 1;
                      return (
                        <g key={index}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r={last ? 5 : 3.4}
                            stroke={s.color}
                            strokeWidth={2}
                            fill={last ? 'white' : '#0a3926'}
                          />
                        </g>
                      );
                    }}
                    activeDot={{ r: 5, stroke: s.color, fill: 'white' }}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <table className="sr-only">
            <caption>{title}</caption>
            <tbody>
              {history.map((p) => (
                <tr key={p.month}>
                  <th>{p.label}</th>
                  {plotted.map((s) => (
                    <td key={s.id}>
                      {s.name} {formatCurrency(p[s.id], currency)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
