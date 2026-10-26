/**
 * Every piece of a building site in one table: what it is (mark, type, bay, size, weight, concrete),
 * where it comes from, the mold it was cast in, and when it was cast, delivered and installed.
 * Opens over the 3D view from the site rail ("All pieces"). Search, filter by where the piece is,
 * sort by any column; click a row to select the piece (its card opens, the 3D view marks it).
 *
 * The rows are rebuilt only when the site changes (SiteState.version), not on every snapshot.
 */
import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, Search, X } from 'lucide-react';
import type { SiteDef, SitePieceStage, SiteState } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { useIsMobile } from '@/lib/device';
import { dayOf, formatClock } from '@/lib/time';
import { sitePieceLabel } from '@/data/sites';
import { projectData } from '@/data/projectData';
import { moldCode } from '../lookup';
import { siteDef, sitePiecePill, weightWords } from './siteLookup';

type Filter = 'all' | 'installed' | 'site' | 'road' | 'plant' | 'planned';

const FILTERS: { id: Filter; label: string; stages: SitePieceStage[] }[] = [
  { id: 'all', label: 'All', stages: [] },
  { id: 'installed', label: 'Installed', stages: ['installed'] },
  { id: 'site', label: 'On site', stages: ['laydown', 'lifting'] },
  { id: 'road', label: 'On the road', stages: ['onTruck'] },
  { id: 'plant', label: 'At the plant', stages: ['ordered', 'inFactory'] },
  { id: 'planned', label: 'Not started', stages: ['planned'] },
];

type SortKey = 'order' | 'mark' | 'kind' | 'bay' | 'from' | 'weight' | 'concrete' | 'cast' | 'delivered' | 'installed';

const SOURCE_WORDS = { factory: 'Plant', supplier: 'Steel supplier', site: 'Cast on site' } as const;

interface Row {
  i: number;
  order: number;
  mark: string;
  kind: string;
  bay: string;
  bayNo: number;
  from: string;
  size: string;
  weightT: number;
  concreteM3: number;
  stage: SitePieceStage;
  castInPlace: boolean;
  mold: string | null;
  cast: number | null;
  delivered: number | null;
  installed: number | null;
  before: boolean;
}

/** "12.00 × 0.40 × 0.60" (length × width × height, m) from the design's shape. */
function sizesOf(def: SiteDef): string[] {
  const d = projectData[def.id];
  if (!d) return def.pieces.map(() => '—');
  const shapes = new Map(d.shapes.map((s) => [s.id, s.size]));
  return d.pieces.map((p) => {
    const s = shapes.get(p.shape);
    return s ? s.map((v) => v.toFixed(2)).join(' × ') : '—';
  });
}

function buildRows(def: SiteDef, site: SiteState, sizes: string[], orderPos: number[]): Row[] {
  return def.pieces.map((p, i) => ({
    i,
    order: orderPos[i]! + 1,
    mark: p.mark,
    kind: sitePieceLabel[p.kind],
    bay: def.zones[p.zone]?.name ?? '—',
    bayNo: p.zone,
    from: SOURCE_WORDS[p.source],
    size: sizes[i]!,
    weightT: p.weightT,
    concreteM3: p.concreteM3,
    stage: site.stage[i]!,
    castInPlace: p.source === 'site',
    mold: site.mold[i] ?? null,
    cast: site.castAt[i] ?? null,
    delivered: site.deliveredAt[i] ?? null,
    installed: site.installedAt[i] ?? null,
    before: site.before[i]!,
  }));
}

const sortValue = (r: Row, k: SortKey): number | string => {
  switch (k) {
    case 'order':
      return r.order;
    case 'mark':
      return r.mark;
    case 'kind':
      return r.kind;
    case 'bay':
      return r.bayNo;
    case 'from':
      return r.from;
    case 'weight':
      return r.weightT;
    case 'concrete':
      return r.concreteM3;
    // Not yet happened sorts last either way; "before the twin" first.
    case 'cast':
      return r.cast ?? (r.before ? -1 : Infinity);
    case 'delivered':
      return r.delivered ?? (r.before && r.stage !== 'planned' ? -1 : Infinity);
    case 'installed':
      return r.installed ?? (r.before && r.stage === 'installed' ? -1 : Infinity);
  }
};

/** "D12 14:20". */
const when = (t: number | null) => (t === null ? '' : `D${dayOf(t)} ${formatClock(t)}`);

export function PieceTable({ siteId }: { siteId: string }) {
  const def = useTwinStore((s) => siteDef(s.factory, siteId));
  const version = useTwinStore((s) => s.snapshot.sites?.[siteId]?.version ?? -1);
  const selected = useTwinStore((s) => (s.selection?.kind === 'sitePiece' && s.selection.id.startsWith(`${siteId}:`) ? Number(s.selection.id.split(':')[1]) : -1));
  const close = () => useTwinStore.getState().setPieceTable(null);
  const mobile = useIsMobile();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'order', desc: false });

  const sizes = useMemo(() => (def ? sizesOf(def) : []), [def]);
  const orderPos = useMemo(() => {
    const pos: number[] = [];
    def?.order.forEach((i, k) => (pos[i] = k));
    return pos;
  }, [def]);
  const rows = useMemo(() => {
    const site = useTwinStore.getState().snapshot.sites?.[siteId];
    return def && site ? buildRows(def, site, sizes, orderPos) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def, version, sizes, orderPos, siteId]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(FILTERS.map((f) => [f.id, 0])) as Record<Filter, number>;
    for (const r of rows) {
      c.all++;
      for (const f of FILTERS) if (f.stages.includes(r.stage)) c[f.id]++;
    }
    return c;
  }, [rows]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const stages = FILTERS.find((f) => f.id === filter)!.stages;
    const out = rows.filter(
      (r) =>
        (!stages.length || stages.includes(r.stage)) &&
        (!q || r.mark.toLowerCase().includes(q) || r.kind.toLowerCase().includes(q) || (r.mold && moldCode(r.mold).toLowerCase().includes(q))),
    );
    const dir = sort.desc ? -1 : 1;
    out.sort((a, b) => {
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
      return c * dir || a.order - b.order;
    });
    return out;
  }, [rows, query, filter, sort]);

  const weights = useMemo(() => {
    let total = 0;
    let up = 0;
    for (const r of rows) {
      total += r.weightT;
      if (r.stage === 'installed') up += r.weightT;
    }
    return { total, up };
  }, [rows]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !useTwinStore.getState().selection) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!def) return null;
  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: false }));
  const pick = (i: number) => {
    useTwinStore.getState().select({ kind: 'sitePiece', id: `${siteId}:${i}` });
    // On a phone the card opens in the sheet under the table: get out of its way.
    if (mobile) close();
  };

  return (
    <section className="ui-ptable" aria-label={`${def.name}: all pieces`}>
      <header className="ui-ptable-head">
        <div className="ui-ptable-title">
          <b>{def.name} · all pieces</b>
          <span>
            {counts.installed}/{rows.length} installed · {weightWords(weights.up)} of {weightWords(weights.total)} up · source: {def.source.system} rev.{' '}
            {def.source.revision}
          </span>
        </div>
        <label className="ui-ptable-search">
          <Search size={14} />
          <input
            id="ptable-search"
            type="search"
            placeholder="Mark, type or mold…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Find a piece"
          />
        </label>
        <button type="button" className="ui-icon-btn" onClick={close} aria-label="Close the table" title="Close (Esc)">
          <X size={16} />
        </button>
      </header>
      <div className="ui-ptable-filters" role="tablist" aria-label="Where the pieces are">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={clsx(filter === f.id && 'is-on')} onClick={() => setFilter(f.id)}>
            {f.label} <span>{counts[f.id]}</span>
          </button>
        ))}
      </div>
      <div className="ui-ptable-scroll">
        <table>
          <thead>
            <tr>
              <Th k="order" sort={sort} onSort={onSort} title="Place in the erection order">
                #
              </Th>
              <Th k="mark" sort={sort} onSort={onSort}>
                Mark
              </Th>
              <Th k="kind" sort={sort} onSort={onSort}>
                Type
              </Th>
              <Th k="bay" sort={sort} onSort={onSort}>
                Bay
              </Th>
              <Th k="from" sort={sort} onSort={onSort}>
                From
              </Th>
              <th title="Length × width × height of the casting, in metres">Size, m</th>
              <Th k="weight" sort={sort} onSort={onSort} num>
                Weight
              </Th>
              <Th k="concrete" sort={sort} onSort={onSort} num>
                Concrete
              </Th>
              <th>Mold</th>
              <Th k="cast" sort={sort} onSort={onSort}>
                Cast
              </Th>
              <Th k="delivered" sort={sort} onSort={onSort}>
                Delivered
              </Th>
              <Th k="installed" sort={sort} onSort={onSort}>
                Installed
              </Th>
              <th>Now</th>
            </tr>
          </thead>
          <Rows rows={shown} selected={selected} onPick={pick} />
        </table>
        {shown.length === 0 && <p className="ui-ptable-empty">No pieces match.</p>}
      </div>
    </section>
  );
}

function Th({
  k,
  sort,
  onSort,
  num,
  title,
  children,
}: {
  k: SortKey;
  sort: { key: SortKey; desc: boolean };
  onSort(k: SortKey): void;
  num?: boolean;
  title?: string;
  children: ReactNode;
}) {
  const on = sort.key === k;
  return (
    <th className={clsx(num && 'is-num')} aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button type="button" onClick={() => onSort(k)} title={title ?? 'Sort'}>
        {children}
        {on && (sort.desc ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
      </button>
    </th>
  );
}

const Rows = memo(function Rows({ rows, selected, onPick }: { rows: Row[]; selected: number; onPick(i: number): void }) {
  return (
    <tbody>
      {rows.map((r) => {
        const pill = sitePiecePill(r.stage, r.castInPlace);
        const earlier = r.before ? 'before' : '';
        return (
          <tr
            key={r.i}
            className={clsx(r.i === selected && 'is-sel')}
            onClick={() => onPick(r.i)}
            title={r.before ? '"before": done before the twin started (no record of when)' : undefined}
          >
            <td className="is-mono is-dim">{r.order}</td>
            <td className="is-mark">{r.mark}</td>
            <td>{r.kind}</td>
            <td className="is-mono">{r.bay}</td>
            <td className={clsx(r.from !== 'Plant' && 'is-dim')}>{r.from}</td>
            <td className="is-mono">{r.size}</td>
            <td className="is-mono is-num">{weightWords(r.weightT)}</td>
            <td className="is-mono is-num">{r.concreteM3 > 0 ? `${r.concreteM3.toFixed(2)} m³` : ''}</td>
            <td className="is-mono">{r.mold ? moldCode(r.mold) : ''}</td>
            <td className="is-mono">{r.from === 'Plant' ? when(r.cast) || earlier : ''}</td>
            <td className="is-mono">{when(r.delivered) || (r.stage !== 'planned' && r.stage !== 'ordered' ? earlier : '')}</td>
            <td className="is-mono">{when(r.installed) || (r.stage === 'installed' ? earlier : '')}</td>
            <td>
              <span className="ui-ptable-stage">
                <i style={{ background: pill.color }} />
                {pill.label}
              </span>
            </td>
          </tr>
        );
      })}
    </tbody>
  );
});
