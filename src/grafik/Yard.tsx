/**
 * The plant head's yard form: for each project and type that has been cast, how many are newly ready
 * to ship, how many hidden-works acts were done, how many left, and where they lie. It counts by type
 * until each piece has its own id. A count that does not add up is shown in red, never refused.
 */
import { useState } from 'react';
import { typeName, type TypeId } from '@/data/realPlant';
import type { YardRow } from './model';
import { Dot, Empty } from './parts';
import { useGrafik } from './useGrafik';
import { formatDate, formatN } from './words';

type Edit = Partial<Pick<YardRow, 'ready' | 'acts' | 'out' | 'place'>>;

export default function YardScreen() {
  const s = useGrafik((x) => x.state)!;
  const busy = useGrafik((x) => x.busy);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const rows = s.projects.flatMap((p) => {
    const cast = new Map<TypeId, number>();
    for (const l of p.lines) if (l.total > l.left) cast.set(l.type, (cast.get(l.type) ?? 0) + l.total - l.left);
    return [...cast].map(([type, n]) => ({ p, type, cast: n, key: `${p.id}|${type}` }));
  });
  if (!rows.length) return <Empty title="ეზოში ჯერ არაფერია" />;
  const edit = (k: string, c: Edit) => setEdits((e) => ({ ...e, [k]: { ...e[k], ...c } }));
  const num = (k: string, f: 'ready' | 'acts' | 'out', label: string) => (
    <input aria-label={label} type="number" min={0} value={edits[k]?.[f] ?? ''} placeholder="0" onChange={(e) => edit(k, { [f]: Math.max(0, Math.round(Number(e.target.value)) || 0) })} />
  );
  const changed = rows.filter((r) => {
    const e = edits[r.key];
    return e && (e.ready || e.acts || e.out || (e.place !== undefined && e.place !== (s.yard[r.key]?.place ?? '')));
  });
  const save = async () => {
    const data = changed.map((r) => {
      const e = edits[r.key]!;
      return { project: r.p.id, type: r.type, ready: e.ready ?? 0, acts: e.acts ?? 0, out: e.out ?? 0, ...(e.place !== undefined ? { place: e.place } : {}) };
    });
    if (await useGrafik.getState().add([{ type: 'grafik.yardDay', data: { date: s.today, rows: data } }], 'ინახება')) setEdits({});
  };
  return (
    <div className="gk-screen">
      <div className="gk-head">
        <h2>ეზო</h2>
        <span className="gk-muted">{formatDate(s.today, { weekday: true, long: true })}</span>
      </div>
      <section className="gk-card gk-yard-wrap">
        <table className="gk-yard">
          <thead>
            <tr>
              <th>პროექტი</th>
              <th>ტიპი</th>
              <th>ჩამოსხმული</th>
              <th>მზადაა გასაგზავნად</th>
              <th>ფარული სამუშაოების აქტი</th>
              <th>გაგზავნილია</th>
              <th>ეზოშია</th>
              <th>მდებარეობა</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const y = s.yard[r.key];
              const inYard = r.cast - (y?.out ?? 0);
              return (
                <tr key={r.key}>
                  <td>
                    <Dot color={r.p.color} /> {r.p.name}
                  </td>
                  <td>{typeName(r.type)}</td>
                  <td>{formatN(r.cast)}</td>
                  <td>
                    {num(r.key, 'ready', 'დღეს მზადაა გასაგზავნად')}
                    <small className={(y?.ready ?? 0) > r.cast ? 'is-bad' : undefined}>სულ {formatN(y?.ready ?? 0)}</small>
                  </td>
                  <td>
                    {num(r.key, 'acts', 'დღეს შედგენილი აქტი')}
                    <small className={(y?.acts ?? 0) > r.cast ? 'is-bad' : undefined}>სულ {formatN(y?.acts ?? 0)}</small>
                  </td>
                  <td>
                    {num(r.key, 'out', 'დღეს გავიდა')}
                    <small className={(y?.out ?? 0) > (y?.ready ?? 0) ? 'is-bad' : undefined}>სულ {formatN(y?.out ?? 0)}</small>
                  </td>
                  <td className={inYard < 0 ? 'is-bad' : undefined}>{formatN(inYard)}</td>
                  <td>
                    <input aria-label="მდებარეობა" type="text" maxLength={80} value={edits[r.key]?.place ?? y?.place ?? ''} onChange={(e) => edit(r.key, { place: e.target.value })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <div className="gk-yard-foot">
        <button type="button" className="ui-btn ui-btn-primary gk-big-btn" disabled={!!busy || !changed.length} onClick={() => void save()}>
          შენახვა
        </button>
      </div>
    </div>
  );
}
