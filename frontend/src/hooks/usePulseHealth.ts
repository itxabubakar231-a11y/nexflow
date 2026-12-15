import { useEffect, useState } from 'react';
import type { PulseHealthScore } from '../types/api';
import { fetchPulseOverview } from '../services/api';

export interface HealthState {
  health?: PulseHealthScore;
  loading?: boolean;
  error?: string;
}

export function usePulseHealth(enabled: boolean) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<HealthState>({ loading: enabled });
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setState({ loading: true });
    fetchPulseOverview(controller.signal)
      .then(({ health }) => {
        if (!controller.signal.aborted) setState({ health });
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          setState({ error: err instanceof Error ? err.message : 'Business Pulse unavailable.' });
      });
    return () => controller.abort();
  }, [enabled, version]);
  return { ...state, refresh: () => setVersion((v) => v + 1) };
}
