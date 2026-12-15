import { useEffect, useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { fetchCustomers, fetchInvoices, fetchProjects, fetchTasks } from '../services/api';
import { destinations, sections, type Account, type Section, type Navigate } from './workspace';

interface Hit {
  section: Section;
  id: string;
  title: string;
}
const searches = {
  customers: async (search: string, signal: AbortSignal) =>
    (await fetchCustomers({ search }, signal))
      .slice(0, 4)
      .map((r) => ({ id: r.id, title: [r.full_name, r.company_name].filter(Boolean).join(' · ') })),
  tasks: async (search: string, signal: AbortSignal) =>
    (await fetchTasks({ search, per_page: 4 }, signal)).data.map((r) => ({
      id: r.id,
      title: r.title,
    })),
  projects: async (search: string, signal: AbortSignal) =>
    (await fetchProjects({ search, per_page: 4 }, signal)).data.map((r) => ({
      id: r.id,
      title: r.name,
    })),
  finance: async (search: string, signal: AbortSignal) =>
    (await fetchInvoices({ search, per_page: 4 }, signal)).data.map((r) => ({
      id: r.id,
      title: [r.invoice_number, r.title].filter(Boolean).join(' · '),
    })),
};

export function WorkspaceSearch({
  account,
  navigate,
  close,
}: {
  account: Account;
  navigate: Navigate;
  close: () => void;
}) {
  const [term, setTerm] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [status, setStatus] = useState('');
  const search = term.trim();
  const nav = sections.filter(
    (id) => account.canView(id) && destinations[id][0].toLowerCase().includes(search.toLowerCase())
  );
  const allowed = (Object.keys(searches) as (keyof typeof searches)[])
    .filter(account.canView)
    .join(',');
  useEffect(() => {
    setHits([]);
    setStatus('');
    if (search.length < 2 || !allowed || account.preview) return;
    const controller = new AbortController();
    setStatus('Searching records…');
    const timer = window.setTimeout(async () => {
      const keys = allowed.split(',') as (keyof typeof searches)[];
      const results = await Promise.allSettled(
        keys.map((id) => searches[id](search, controller.signal))
      );
      if (controller.signal.aborted) return;
      const failed: string[] = [];
      const matches = results.flatMap((result, i) => {
        const section = keys[i];
        if (result.status === 'rejected') {
          failed.push(destinations[section][0]);
          return [];
        }
        return result.value.map((row) => ({ section, ...row }));
      });
      setHits(matches);
      setStatus(
        failed.length
          ? 'Unavailable — ' + failed.join(', ')
          : matches.length
            ? ''
            : 'No matching records.'
      );
    }, 280);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [allowed, search, account.preview]);

  return (
    <>
      <label className="nf-search-input">
        <Search />
        <input
          data-initial
          type="search"
          value={term}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              close();
            }
          }}
          onChange={(e) => setTerm(e.target.value)}
          placeholder={account.preview ? 'Find a module' : 'Find a module or record'}
          aria-label="Search workspace"
        />
      </label>
      <p className="nf-note" role="status">
        {account.preview
          ? 'Design preview · Module search only'
          : status || (search.length < 2 ? 'Enter two letters to search records.' : '')}
      </p>
      {hits.map((hit) => (
        <button
          className="nf-option"
          key={hit.section + hit.id}
          onClick={() => {
            close();
            location.hash = hit.section + '?record=' + encodeURIComponent(hit.id);
          }}
        >
          <span>{hit.title}</span>
          <small>{destinations[hit.section][0]}</small>
        </button>
      ))}
      {nav.map((id) => {
        const [label, Icon] = destinations[id];
        return (
          <button className="nf-option" key={id} onClick={() => navigate(id)}>
            <Icon />
            {label}
            <ArrowUpRight />
          </button>
        );
      })}
      {account.preview && !nav.length && <p>No matching modules.</p>}
    </>
  );
}
