import { useEffect } from 'react';
import type { Section } from '../layouts/workspace';

// Consume a search result once, even when the current module is already mounted.
export function useRecordLink(section: Section, open: (id: string) => void, parameter = 'record') {
  useEffect(() => {
    function readLink() {
      const [route, params] = location.hash.slice(1).split('?');
      if (route !== section) return;
      const query = new URLSearchParams(params);
      const id = query.get(parameter);
      if (!id || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return;
      open(id);
      query.delete(parameter);
      history.replaceState(history.state, '', '#' + route + (query.size ? '?' + query : ''));
    }
    readLink();
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, [open, section, parameter]);
}
