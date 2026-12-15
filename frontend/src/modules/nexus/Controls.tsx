import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, List, Network, PanelRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { kinds, labels, matches, type Entity, type Kind } from './graph';
import { KindIcon } from './Node';
import { RecordRow } from './Inspector';

interface Props {
  records: Entity[];
  hidden: Kind[];
  toggle: (k?: Kind) => void;
  pick: (n: Entity) => void;
  list: boolean;
  setList: (v: boolean) => void;
  inspect: boolean;
  show: () => void;
  back?: () => void;
  available: Kind[];
}
export function Controls({
  records,
  hidden,
  toggle,
  pick,
  list,
  setList,
  inspect,
  show,
  back,
  available,
}: Props) {
  const [panel, open] = useState<'filters' | 'search'>();
  const [query, change] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const filters = useRef<HTMLButtonElement>(null);
  const results = records.filter((n) => matches(n, query));
  useEffect(() => {
    const away = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) open(undefined);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && panel) {
        (panel === 'filters' ? filters : search).current?.focus();
        open(undefined);
      }
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !(e.target as Element)?.closest('input,textarea,dialog,[contenteditable]') &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault();
        search.current?.focus();
        open('search');
      }
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('focusin', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('focusin', away);
      document.removeEventListener('keydown', key);
    };
  }, [panel]);
  function choose(n: Entity) {
    pick(n);
    open(undefined);
    change('');
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLButtonElement>('.nx-node[aria-pressed=true]')
        ?.focus({ preventScroll: true })
    );
  }
  return (
    <div className="nx-toolbar">
      {back && (
        <button aria-label="Back to previous record" className="nx-tool nx-back" onClick={back}>
          <ArrowLeft />
        </button>
      )}
      <div className="nx-finders" ref={ref}>
        <label className="nx-search">
          <Search />
          <input
            ref={search}
            type="search"
            value={query}
            placeholder="Find a record…"
            aria-label="Find a record"
            aria-expanded={panel === 'search'}
            onFocus={() => open('search')}
            onClick={() => open('search')}
            onChange={(e) => {
              change(e.target.value);
              open('search');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results.length && panel === 'search') {
                e.preventDefault();
                choose(results[0]);
              }
              if (e.key === 'ArrowDown' && panel === 'search') {
                e.preventDefault();
                ref.current?.querySelector<HTMLButtonElement>('.nx-row')?.focus();
              }
            }}
          />
          {!query && <kbd>/</kbd>}
        </label>
        {panel === 'search' && (
          <div className="nx-pop nx-results">
            <div className="nx-between">
              <h3>
                {results.length ? 'Matching records · ' + results.length : 'No matching records'}
              </h3>
              <button aria-label="Close results" onClick={() => open(undefined)}>
                <X />
              </button>
            </div>
            {results.slice(0, 60).map((n) => (
              <RecordRow key={n.key} node={n} choose={() => choose(n)} />
            ))}
            {results.length > 60 && <p>Showing the first 60. Refine your search.</p>}
            <p>Search covers loaded records and expanded payments.</p>
          </div>
        )}
        <button
          ref={filters}
          className="nx-tool nx-filter"
          aria-label="Entity filters"
          aria-expanded={panel === 'filters'}
          onClick={() => open(panel === 'filters' ? undefined : 'filters')}
        >
          <SlidersHorizontal />
          <span>Filters</span>
          {!!hidden.length && <b>{hidden.length}</b>}
        </button>
        {panel === 'filters' && (
          <div className="nx-pop nx-options">
            <div className="nx-between">
              <h3>Entity types</h3>
              <button onClick={() => toggle()}>Show all</button>
            </div>
            {kinds
              .filter((k) => available.includes(k))
              .map((k) => (
                <label key={k}>
                  <KindIcon kind={k} />
                  {labels[k]}s
                  <input type="checkbox" checked={!hidden.includes(k)} onChange={() => toggle(k)} />
                </label>
              ))}
          </div>
        )}
      </div>
      <div className="nx-switch">
        <button aria-label="Map view" aria-pressed={!list} onClick={() => setList(false)}>
          <Network />
          <span>Map</span>
        </button>
        <button aria-label="List view" aria-pressed={list} onClick={() => setList(true)}>
          <List />
          <span>List</span>
        </button>
      </div>
      <button
        className="nx-tool nx-show"
        aria-pressed={inspect}
        aria-label="Toggle inspector"
        title="Toggle inspector"
        onClick={show}
      >
        <PanelRight />
      </button>
    </div>
  );
}
