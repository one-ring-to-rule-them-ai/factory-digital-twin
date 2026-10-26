/** Find anything in the plant (steps, cranes, molds, trucks, crews, pieces). "/" focuses it. */
import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Search } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { kindIcon } from './icons';
import { search, searchKindLabel, type SearchHit } from './search';

export function SearchBox() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const select = useTwinStore((s) => s.select);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const run = (text: string) => {
    setQ(text);
    const { factory, snapshot, place } = useTwinStore.getState();
    setHits(search(factory, snapshot, text, 8, place));
    setActive(0);
    setOpen(true);
  };

  const choose = (hit: SearchHit | undefined) => {
    if (!hit) return;
    select(hit.sel);
    setOpen(false);
    setQ('');
    input.current?.blur();
  };

  return (
    <div className="ui-search">
      <Search size={14} className="ui-search-icon" />
      <input
        ref={input}
        value={q}
        placeholder="Find a piece, mold, truck…"
        aria-label="Search the plant"
        onChange={(e) => run(e.target.value)}
        onFocus={() => q && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, hits.length - 1));
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
          else if (e.key === 'Enter') choose(hits[active]);
          else if (e.key === 'Escape') {
            setOpen(false);
            input.current?.blur();
          } else return;
          e.preventDefault();
        }}
      />
      <kbd>/</kbd>
      {open && q && (
        <div className="ui-menu ui-search-menu" role="listbox">
          {hits.length === 0 && <div className="ui-search-empty">Nothing matches “{q}”</div>}
          {hits.map((h, i) => (
            <button
              key={`${h.sel.kind}:${h.sel.id}`}
              type="button"
              role="option"
              aria-selected={i === active}
              className={clsx('ui-search-hit', i === active && 'is-active')}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(h)}
            >
              <span className="ui-search-hit-icon">{kindIcon(h.sel.kind, 14)}</span>
              <span className="ui-search-hit-text">
                <b>{h.title}</b>
                <small>{h.sub}</small>
              </span>
              <span className="ui-search-hit-kind">{searchKindLabel(h.sel.kind)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
