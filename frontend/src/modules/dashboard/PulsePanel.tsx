import { useState } from 'react';
import {
  BriefcaseBusiness,
  ChevronRight,
  Database,
  Info,
  Layers,
  Lightbulb,
  RefreshCw,
  SquareCheck,
} from 'lucide-react';
import { HealthRing } from './HealthRing';
import { Dialog } from '../../components/Dialog';
import type { HealthState } from '../../hooks/usePulseHealth';

const pillarIcons = {
  financial: Database,
  projects: Layers,
  tasks: SquareCheck,
  sales_crm: BriefcaseBusiness,
};
export function PulsePanel({
  pulse,
  refresh,
  open,
}: {
  pulse: HealthState;
  refresh: () => void;
  open: () => void;
}) {
  const [insight, setInsight] = useState(false);
  const { health, error, loading } = pulse;
  return (
    <section className="nf-card nf-pulse" aria-busy={!!loading}>
      <div className="nf-between">
        <div>
          <h2>Business Pulse</h2>
          <p>Overall operational health</p>
        </div>
        <button
          className="nf-icon"
          aria-label="About Business Pulse"
          onClick={() => setInsight(true)}
        >
          <Info />
        </button>
      </div>
      {loading ? (
        <div className="nf-skeleton" />
      ) : !health || health.score == null ? (
        <div className="nf-pulse-empty">
          <HealthRing />
          <div>
            <strong>{error ? 'Pulse unavailable' : 'No health score yet'}</strong>
            <p>{error || health?.summary || 'A score needs workspace activity.'}</p>
            <button className="nf-link" onClick={refresh}>
              <RefreshCw />
              Retry
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="nf-pulse-data">
            <HealthRing health={health} />
            <dl>
              {health.pillars.map((p) => {
                const Icon = pillarIcons[p.key] ?? Layers;
                return (
                  <div key={p.key}>
                    <dt>
                      <Icon />
                      {p.label}
                    </dt>
                    <dd
                      className={
                        p.score == null
                          ? ''
                          : p.score >= 20
                            ? 'good'
                            : p.score >= 15
                              ? 'watch'
                              : 'risk'
                      }
                      title={p.status}
                    >
                      {p.status === 'Attention Needed' ? 'Attention' : p.status}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
          <button className="nf-insight" onClick={() => setInsight(true)}>
            <Lightbulb />
            <span>
              <b>Health insight</b>
              <span>{health.summary}</span>
            </span>
            <ChevronRight />
          </button>
        </>
      )}
      {insight && (
        <Dialog title="Business Pulse" onClose={() => setInsight(false)}>
          <p className="nf-note">
            {health?.summary || 'The score combines four health checks worth up to 25 points each.'}
          </p>
          {health?.pillars.map((p) => (
            <article key={p.key} className="nf-alert-row">
              <strong>
                {p.label} · {p.score == null ? 'No score' : p.score + '/' + p.max_score}
              </strong>
              {p.factors.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </article>
          ))}
          <button
            className="nf-option"
            onClick={() => {
              setInsight(false);
              open();
            }}
          >
            Open Business Pulse
            <ChevronRight />
          </button>
        </Dialog>
      )}
    </section>
  );
}
