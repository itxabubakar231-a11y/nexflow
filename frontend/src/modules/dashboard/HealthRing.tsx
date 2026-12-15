import type { PulseHealthScore } from '../../types/api';

export function HealthRing({ health, mini }: { health?: PulseHealthScore | null; mini?: boolean }) {
  const score = health?.score;
  const percent =
    score != null && health && health.max_score > 0
      ? Math.round((100 * score) / health.max_score)
      : null;
  const tone =
    percent == null ? 'unknown' : percent >= 80 ? 'good' : percent >= 60 ? 'watch' : 'risk';
  return (
    <div className={'nf-ring ' + tone + (mini ? ' mini' : '')}>
      <svg viewBox="0 0 110 110" aria-hidden="true">
        <circle cx="55" cy="55" r="49" stroke="currentColor" />
        {percent != null && (
          <circle
            className="ring-value"
            cx="55"
            cy="55"
            r="49"
            pathLength="100"
            stroke="var(--ring-start)"
            strokeDasharray={percent + ' 100'}
            transform="rotate(-90 55 55)"
          />
        )}
      </svg>
      <div>
        {percent == null ? '—' : percent + '%'}
        {!mini && <small>{percent == null ? 'No score' : health?.band}</small>}
      </div>
    </div>
  );
}
