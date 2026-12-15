import { useState } from 'react';
import { ArrowRight, ChevronRight, Info } from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import { severityOrder } from '../intelligence/links';
import type { PulseHealthScore, PulseOverviewResponse, PulseSeverity } from '../../types/api';

function Gauge({ health }: { health: PulseHealthScore }) {
  const { score, max_score, band } = health;
  const value =
    score != null && max_score > 0 ? Math.min(100, Math.max(0, (100 * score) / max_score)) : null;
  return (
    <div className="ix-meter">
      <svg viewBox="0 0 220 178" aria-hidden="true">
        <g transform="rotate(140 110 110)" fill="none" strokeWidth="11">
          <circle
            cx="110"
            cy="110"
            r="91"
            pathLength={360}
            stroke="#31564b"
            strokeDasharray="260 360"
          />
          {value != null && (
            <circle
              className="ix-arc"
              cx="110"
              cy="110"
              r="91"
              pathLength={360}
              stroke="#95edb0"
              strokeDasharray={value * 2.6 + ' 360'}
            />
          )}
        </g>
        {Array.from({ length: 53 }, (_, i) => (
          <path
            key={i}
            d={'M110 5v' + (i % 4 === 0 ? 6 : 3)}
            stroke={i % 4 === 0 ? '#d8f2e4' : '#81a494'}
            transform={'rotate(' + (230 + i * 5) + ' 110 110)'}
          />
        ))}
      </svg>
      <div>
        <strong>{score ?? '—'}</strong>
        <small> / {max_score}</small>
        <span>{band}</span>
      </div>
    </div>
  );
}
interface Props {
  data: PulseOverviewResponse;
  severity: string;
  onSeverity: (severity: PulseSeverity | 'All') => void;
}
export function HealthScoreCard({ data, severity, onSeverity }: Props) {
  const [focus, setFocus] = useState<string | null>(null);
  const { health, summary } = data;
  const selected = health.pillars.find((p) => p.key === focus);
  const total = severityOrder.reduce((n, k) => n + summary.by_severity[k], 0);
  return (
    <section className="ix-health" aria-label="Health breakdown">
      <div className="ix-score">
        <div className="ix-split">
          <h2>Health score</h2>
          <button
            className="ix-icon"
            aria-label="Explain health score"
            onClick={() => setFocus('all')}
          >
            <Info />
          </button>
        </div>
        <Gauge health={health} />
      </div>
      <div className="ix-areas">
        <div className="ix-split">
          <h2>Score by area</h2>
          <span>Points</span>
        </div>
        {health.pillars.map((p) => (
          <button
            key={p.key}
            className="ix-pillar"
            onClick={() => setFocus(p.key)}
            title={p.status}
          >
            <span>{p.label}</span>
            <span className="ix-track">
              <i
                style={{
                  width:
                    p.score != null && p.max_score > 0
                      ? Math.min(100, (100 * p.score) / p.max_score) + '%'
                      : '0%',
                }}
              />
            </span>
            <span>
              {p.score ?? '—'}
              <small> / {p.max_score}</small>
            </span>
            <ChevronRight />
          </button>
        ))}
      </div>
      <div className="ix-counts">
        <h2>Open alerts</h2>
        <div className="ix-totals">
          <strong>{summary.total_open}</strong>
          <span>{summary.acknowledged_count} acknowledged</span>
        </div>
        {total > 0 && (
          <div className="ix-stacked" aria-hidden="true">
            {severityOrder.map((k) => (
              <i data-level={k} key={k} style={{ flexGrow: summary.by_severity[k] }} />
            ))}
          </div>
        )}
        <div className="ix-key">
          {severityOrder.map((k) => (
            <button
              key={k}
              data-level={k}
              onClick={() => onSeverity(k === severity ? 'All' : k)}
              aria-pressed={k === severity}
            >
              <i />
              {k}
              <b>{summary.by_severity[k]}</b>
            </button>
          ))}
        </div>
      </div>
      {focus && (
        <Dialog title={selected?.label ?? 'Health score'} onClose={() => setFocus(null)}>
          <p className="nf-note">{health.summary}</p>
          {!selected && (
            <p className="nf-note">
              {summary.active_count} active · {summary.acknowledged_count} acknowledged ·{' '}
              {summary.resolved_count} resolved · {summary.dismissed_count} dismissed
            </p>
          )}
          {(selected ? [selected] : health.pillars).map((p) => (
            <div key={p.key} className="nf-alert-row">
              <b>
                {p.label} · {p.score ?? '—'}/{p.max_score} · {p.status}
              </b>
              {p.factors.map((reason, i) => (
                <p key={i}>{reason}</p>
              ))}
            </div>
          ))}
          <button className="nf-button" onClick={() => setFocus(null)}>
            Back to Pulse <ArrowRight />
          </button>
        </Dialog>
      )}
    </section>
  );
}
