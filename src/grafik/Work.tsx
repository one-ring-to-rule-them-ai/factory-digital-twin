/**
 * The work screen: the project's 3D on one side, and on the other what to do with it: today's list,
 * the selected elements (status, defect, documents) and the plan. The factory and the site use the
 * same screen, each with its own steps and its own plan.
 */
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { AlertTriangle, ArrowRight, Box, Check, CheckCheck, CopyPlus, FileText, Loader2, Maximize, Minus, Plus, Rocket, Search, Sparkles, Truck, X, ZoomIn } from 'lucide-react';
import { TYPE_IDS, typeName, type TypeId } from '@/data/realPlant';
import { addDays, dayOf, isOff, shifts, whyFinish, type Cast } from '@/plan/daily';
import { useAgent } from '@/agent/useAgent';
import { REASONS, grafikPlan, type DayItem, type DocKind, type ElementDoc, type ElementRec, type GrafikProject, type GrafikState, type MissReason, type SiteDayItem } from './model';
import { FACTORY_STATUSES, SITE_STATUSES, STATUS, STATUS_NAMES, docsOn, isDefective, readyToShip, siteToday, siteTodos, statusAt, statusOn, type Element, type ElementPlan, type ProjectElementPlan, type Side, type SiteTodo } from './elements';
import { catchUp, type CatchUp } from './catchup';
import { useGrafik } from './useGrafik';
import { sideOf, useGrafikUi, viewOf } from './useGrafikUi';
import { useElementPlan, useModel, useShown, type Model } from './useModel';
import { STATUS_COLOR, type Paint } from './Model3D';
import { formatKa, formatN, moveWords } from './words';
import { Dot, concrete } from './parts';
import { AddCast } from './Today';
import { Drawing, useHasDrawing } from './Drawing';
import { pendingBlock, takeBlock } from './Calendar';

const Model3D = lazy(() => import('./Model3D'));

const takeBlockFor = (project: string) => (pendingBlock?.project === project ? takeBlock() : null);
const recsNow = (project: string) => useGrafik.getState().state?.elements[project] ?? {};

export const today = (s: GrafikState, side: Side, project: string | null) => (side === 'site' && project ? siteToday(s, project) : s.today);

export const statusColor = (side: Side, st: number) =>
  side === 'factory'
    ? st === 0
      ? STATUS_COLOR.planned
      : st === 1
        ? STATUS_COLOR.mold
        : st === 2
          ? STATUS_COLOR.cast
          : STATUS_COLOR.shipped
    : st === 3
      ? STATUS_COLOR.shipped
      : st === 4
        ? STATUS_COLOR.onSite
        : st === 5
          ? STATUS_COLOR.installed
          : st === 6
            ? STATUS_COLOR.fixed
            : STATUS_COLOR.planned;

const LEGEND: Record<Side, { key: string; label: string; color: string }[]> = {
  factory: [
    { key: '0', label: STATUS_NAMES[0], color: STATUS_COLOR.planned },
    { key: '1', label: STATUS_NAMES[1], color: STATUS_COLOR.mold },
    { key: '2', label: STATUS_NAMES[2], color: STATUS_COLOR.cast },
    { key: '3,4,5,6', label: STATUS_NAMES[3], color: STATUS_COLOR.shipped },
  ],
  site: [
    { key: '0,1,2', label: 'საწარმოშია', color: STATUS_COLOR.planned },
    { key: '3', label: 'გზაშია', color: STATUS_COLOR.shipped },
    { key: '4', label: STATUS_NAMES[4], color: STATUS_COLOR.onSite },
    { key: '5', label: STATUS_NAMES[5], color: STATUS_COLOR.installed },
    { key: '6', label: STATUS_NAMES[6], color: STATUS_COLOR.fixed },
  ],
};

const isGhost = (side: Side, st: number) => (side === 'factory' ? st === STATUS.planned : st < STATUS.onSite);

export default function Work({ p }: { p: GrafikProject | undefined }) {
  const s = useGrafik((x) => x.state)!;
  const ui = useGrafikUi();
  const side = sideOf(ui);
  const view = viewOf(ui);
  const model = useModel(p, s);
  const ep = useElementPlan(s, p, model);
  const shown = useShown(s);
  const now = today(s, side, p?.id ?? null);
  const date = ui.date ?? now;
  const recs = (p && s.elements[p.id]) ?? {};
  const statusOfE = (e: Element, x: ElementPlan) => statusOn(x, recs[e.id], date, now);
  const paint = useMemo(() => {
    const allowed = ui.filterStatus && ui.filterStatus !== 'defect' && ui.filterStatus !== 'docs' ? new Set(ui.filterStatus.split(',').map(Number)) : null;
    return (e: Element): Paint => {
      const x = ep?.byId.get(e.id);
      const st = x ? statusOfE(e, x) : 0;
      const bad = isDefective(recs[e.id], date);
      const picked = ui.selected.has(e.id);
      const hidden = !picked && ((!!ui.filterType && e.type !== ui.filterType) || (!!allowed && !allowed.has(st)) || (ui.filterStatus === 'defect' && !bad) || (ui.filterStatus === 'docs' && !docsOn(recs[e.id], date).length));
      return { color: picked ? (bad ? STATUS_COLOR.selectedBad : STATUS_COLOR.selected) : bad ? STATUS_COLOR.defect : statusColor(side, st), ghost: !picked && !bad && isGhost(side, st), hidden };
    };
  }, [ep, recs, date, now, ui.selected, ui.filterType, ui.filterStatus, side]);
  const [find, setFind] = useState('');
  const onPick = (id: string, add: boolean) => (add || ui.multi ? ui.toggle(id) : ui.select([id]));
  const picked = !!model && [...ui.selected].some((id) => model.idx.byId.has(id));
  // On a phone the 3D opens above the list: bring it into view.
  useEffect(() => {
    if (ui.show3d && window.matchMedia('(max-width: 760px)').matches) document.querySelector('.gw-body')?.scrollTo({ top: 0 });
  }, [ui.show3d, ui.fly.seq]);
  const types = model ? TYPE_IDS.filter((t) => model.idx.list.some((e) => e.type === t)) : [];
  const counts = useMemo(() => {
    const c = { status: {} as Record<number, number>, defect: 0, docs: 0 };
    if (!model || !ep) return c;
    for (const e of model.idx.list) {
      if (ui.filterType && e.type !== ui.filterType) continue;
      const st = statusOfE(e, ep.byId.get(e.id)!);
      c.status[st] = (c.status[st] ?? 0) + 1;
      if (isDefective(recs[e.id], date)) c.defect++;
      if (docsOn(recs[e.id], date).length) c.docs++;
    }
    return c;
  }, [model, ep, recs, date, now, ui.filterType]);

  return (
    <div className={clsx('gw-work', view === 'today' && ui.tab === 'factory' && 'is-today', ui.show3d && 'show-3d')}>
      <section className="gw-stage" aria-label="3D მოდელი">
        {!p?.ref ? (
          <div className="gw-no3d">
            <Box size={28} />
            <p>{p ? `${p.name}-ს 3D მოდელი არ აქვს: ეს პროექტი რაოდენობებითაა. 3D ჩანს Buildable-დან შემოსულ პროექტებზე.` : '3D მოდელიანი პროექტი ჯერ არ არის.'}</p>
          </div>
        ) : !model ? (
          <p className="gk-wait">
            <Loader2 size={18} className="gk-spin" /> 3D იტვირთება…
          </p>
        ) : (
          <>
            <div className="gw-canvas">
              <Suspense fallback={<p className="gk-wait">3D იტვირთება…</p>}>
                <Model3D data={model.data} idx={model.idx} paint={paint} onPick={onPick} onMiss={() => !ui.multi && ui.clear()} fly={ui.fly} selected={ui.selected} />
              </Suspense>
              <div className="gw-tools">
                {side === 'factory' && ui.tab === 'factory' && s.projects.length > 1 && (
                  <label className="gw-project">
                    <span className="gw-vh">პროექტი</span>
                    <i style={{ background: p.color }} />
                    <select value={p.id} onChange={(e) => ui.setProject(e.target.value)}>
                      {s.projects.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <form
                  className="gw-find"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const q = find.trim().toLowerCase();
                    const hit = model.idx.list.filter((x) => x.mark.toLowerCase() === q || x.id.toLowerCase() === q);
                    const near = hit.length ? hit : model.idx.list.filter((x) => x.mark.toLowerCase().startsWith(q));
                    if (!q) return;
                    if (near.length) {
                      ui.select(near.map((x) => x.id), { fly: true });
                    } else useGrafik.getState().say(`ასეთი მარკა ვერ ვიპოვე: ${find}`);
                  }}
                >
                  <Search size={15} aria-hidden />
                  <input type="search" list="gw-marks" value={find} onChange={(e) => setFind(e.target.value)} placeholder="მარკა" aria-label="მარკის ძებნა" />
                  <datalist id="gw-marks">
                    {[...new Set(model.idx.list.map((x) => x.mark))].slice(0, 400).map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </form>
                <label className="gw-type">
                  <span className="gw-vh">ტიპი</span>
                  <select value={ui.filterType ?? ''} onChange={(e) => ui.setFilterType((e.target.value || null) as TypeId | null)}>
                    <option value="">ყველა ტიპი</option>
                    {types.map((t) => (
                      <option key={t} value={t}>
                        {typeName(t)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="gw-corner">
                <button type="button" className={clsx('ui-btn gk-icon', ui.multi && 'is-on')} aria-pressed={ui.multi} onClick={() => ui.setMulti(!ui.multi)} title="რამდენიმეს მონიშვნა" aria-label="რამდენიმეს მონიშვნა">
                  <CopyPlus size={16} />
                </button>
                <button type="button" className="ui-btn gk-icon" onClick={() => ui.flyHome()} title="სრული ხედი" aria-label="სრული ხედი">
                  <Maximize size={16} />
                </button>
              </div>
              <div className="gw-legend" role="group" aria-label="მხოლოდ ეს სტატუსი">
                {LEGEND[side].map((l) => (
                  <button key={l.key} type="button" className={clsx(ui.filterStatus === l.key && 'is-on')} aria-pressed={ui.filterStatus === l.key} onClick={() => ui.setFilterStatus(ui.filterStatus === l.key ? null : l.key)}>
                    <i style={{ background: l.color }} />
                    <span>{l.label}</span>
                    <em>{formatN(l.key.split(',').reduce((a, k) => a + (counts.status[Number(k)] ?? 0), 0))}</em>
                  </button>
                ))}
                {counts.defect > 0 && (
                  <button type="button" className={clsx(ui.filterStatus === 'defect' && 'is-on')} aria-pressed={ui.filterStatus === 'defect'} onClick={() => ui.setFilterStatus(ui.filterStatus === 'defect' ? null : 'defect')}>
                    <i style={{ background: STATUS_COLOR.defect }} />
                    <span>დეფექტური</span>
                    <em>{counts.defect}</em>
                  </button>
                )}
                {counts.docs > 0 && (
                  <button type="button" className={clsx(ui.filterStatus === 'docs' && 'is-on')} aria-pressed={ui.filterStatus === 'docs'} onClick={() => ui.setFilterStatus(ui.filterStatus === 'docs' ? null : 'docs')}>
                    <FileText size={12} />
                    <span>ფაილებით</span>
                    <em>{formatN(counts.docs)}</em>
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </section>
      <aside className="gw-side">
        {view === 'today' && ui.tab === 'factory' && p?.ref && (
          <button type="button" className="ui-btn gw-toggle3d" onClick={() => ui.setShow3d(!ui.show3d)} aria-expanded={ui.show3d}>
            <Box size={15} /> {ui.show3d ? '3D ხედის დამალვა' : '3D ხედის ჩვენება'}
          </button>
        )}
        {p && model && ep && <SelectionCard p={p} model={model} ep={ep} date={date} now={now} />}
        {!picked && view === 'today' && (ui.tab === 'factory' || side === 'site') && <TodayCard p={p} date={date} now={now} />}
        {!picked && p && <PlanCard p={p} model={model} ep={ep} date={date} now={now} shownState={shown.state} />}
      </aside>
    </div>
  );
}

/* ---------- Today ---------- */

interface RowEdit {
  done: number;
  reason?: MissReason;
}

const SITE_REASONS = ['ქარი', 'ამწე', 'მიწოდება', 'ნახაზი', 'სხვა'];

function SiteReasons({ value, onChange }: { value: string | undefined; onChange: (r: string) => void }) {
  return (
    <div className="gw-reasons" role="radiogroup" aria-label="რატომ არ გაკეთდა">
      <span>რატომ?</span>
      {SITE_REASONS.map((r) => (
        <button key={r} type="button" role="radio" aria-checked={value === r} className={clsx('gw-fchip', value === r && 'is-on')} onClick={() => onChange(r)}>
          {r}
        </button>
      ))}
    </div>
  );
}

/** Closing the day: says what will be recorded, and waits for the reason if something was not done. */
function CloseButton({ short, noReason, locked, onClose }: { short: number; noReason: boolean; locked: boolean; onClose: () => void }) {
  return (
    <>
      <button type="button" className="ui-btn ui-btn-primary gw-big" disabled={locked || noReason} onClick={onClose}>
        <CheckCheck size={18} /> {short ? `დღის დახურვა: ${short} არ შესრულდა` : 'ყველაფერი შესრულდა: დღის დახურვა'}
      </button>
      {(noReason || short > 0) && <p className="gw-note">{noReason ? 'აირჩიეთ, რატომ არ შესრულდა.' : 'დარჩენილი გეგმაში დაბრუნდება.'}</p>}
    </>
  );
}

function Stepper({ n, max, onChange }: { n: number; max: number; onChange: (n: number) => void }) {
  return (
    <span className="gw-stepper">
      <button type="button" disabled={n <= 0} onClick={() => onChange(n - 1)} aria-label="ერთით ნაკლები">
        <Minus size={15} />
      </button>
      <output>
        {n}/{max}
      </output>
      <button type="button" disabled={n >= max} onClick={() => onChange(n + 1)} aria-label="ერთით მეტი">
        <Plus size={15} />
      </button>
    </span>
  );
}

function Reasons({ value, onChange }: { value: MissReason | undefined; onChange: (r: MissReason) => void }) {
  return (
    <div className="gw-reasons" role="radiogroup" aria-label="რატომ არ გაკეთდა">
      <span>რატომ?</span>
      {(Object.keys(REASONS) as MissReason[]).map((r) => (
        <button key={r} type="button" role="radio" aria-checked={value === r} className={clsx('gw-fchip', value === r && 'is-on')} onClick={() => onChange(r)}>
          {REASONS[r]}
        </button>
      ))}
    </div>
  );
}

const marksText = (marks: readonly string[]) => {
  const named = marks.filter(Boolean);
  return `${named.slice(0, 3).join(', ')}${named.length > 3 ? ` +${named.length - 3}` : ''}`;
};

function TodayCard({ p, date, now }: { p: GrafikProject | undefined; date: string; now: string }) {
  const side = useGrafikUi((u) => sideOf(u));
  if (side === 'site') return p ? <SiteToday p={p} date={date} now={now} /> : <section className="gw-card"><p className="gk-muted">ობიექტი ჯერ არ არის: დაამატეთ პროექტი Buildable-დან.</p></section>;
  return <FactoryToday date={date} now={now} />;
}

interface ClosedInfo {
  date: string;
  next: string;
  moved: { id: string; before: string | null; after: string | null; days: number | null }[];
  missed: DayItem[];
  options: CatchUp[];
  answered?: 'yes' | 'no';
}

export function FactoryToday({ date, now }: { date: string; now: string }) {
  const s = useGrafik((x) => x.state)!;
  const busy = useGrafik((x) => x.busy);
  const { plan } = useShown(s);
  const ui = useGrafikUi();
  const [edits, setEdits] = useState<Record<string, RowEdit>>({});
  const [closed, setClosed] = useState<ClosedInfo | null>(null);
  const [added, setAdded] = useState<DayItem[]>([]);
  useEffect(() => {
    setEdits({});
    setAdded([]);
    // Undone: the summary of that closing no longer holds.
    setClosed((c) => (c && c.next !== s.today ? null : c));
  }, [s.today]);
  const name = (id: string) => s.projects.find((x) => x.id === id)?.name ?? id;
  const color = (id: string) => s.projects.find((x) => x.id === id)?.color ?? '#ddd';
  const pickCast = async (c: { project: string; type: TypeId; marks: readonly string[] }) => {
    // The day's row opens its project with those elements picked.
    pendingSelect = c;
    ui.openProject(c.project, 'factory');
  };

  if (date !== now) {
    const past = date < now;
    const day = s.days.find((d) => d.date === date);
    const planned = dayOf(plan, s.plant, date);
    const rows = past ? (day?.items ?? []) : planned.casts;
    return (
      <section className="gw-card">
        <h3>{past ? 'რა გაკეთდა ამ დღეს' : 'რას ამბობს გეგმა'}</h3>
        {!rows.length && <p className="gk-muted">{isOff(s.plant, date) ? 'კვირაა: არასამუშაო დღე.' : past ? (day ? 'ამ დღეს ჩამოსხმა არ ყოფილა.' : 'ეს დღე არ დახურულა.') : 'ამ დღეს არაფერია დაგეგმილი.'}</p>}
        {rows.map((r, k) => {
          const it = r as DayItem;
          const cast = r as Cast;
          const marks = past ? it.marks : cast.marks.map((m) => m.mark);
          return (
            <div key={k} className="gw-row">
              <button type="button" className="gw-row-name" onClick={() => void pickCast({ project: r.project, type: r.type, marks })}>
                <Dot color={color(r.project)} /> <b>{typeName(r.type)}</b> <small>{name(r.project)}{marksText(marks) ? ` · ${marksText(marks)}` : ''}</small>
              </button>
              {past ? (
                <span className={clsx('gw-row-n', it.done < it.planned && 'is-bad')} title={it.reason ? REASONS[it.reason] : undefined}>
                  {it.done}/{it.planned}
                  {it.reason ? ` · ${REASONS[it.reason]}` : ''}
                </span>
              ) : (
                <span className="gw-row-n">{cast.n}</span>
              )}
            </div>
          );
        })}
        {past && <p className="gw-note">შეცდომაა? მონიშნეთ ელემენტი 3D-ში და შეცვალეთ სტატუსი: ეს დღე გასწორდება და ჩაიწერება, ვინ შეცვალა.</p>}
      </section>
    );
  }

  const day = dayOf(grafikPlan(s), s.plant, now);
  const casts = [...day.casts].sort((a, b) => TYPE_IDS.indexOf(a.type) - TYPE_IDS.indexOf(b.type));
  const key = (c: Cast) => `${c.project}|${c.type}`;
  const pieces = casts.reduce((a, c) => a + c.n, 0);
  const conc = concrete(casts);
  const locked = !!s.draft;
  const short = casts.reduce((a, c) => a + c.n - (edits[key(c)]?.done ?? c.n), 0);
  const noReason = casts.some((c) => (edits[key(c)]?.done ?? c.n) < c.n && !edits[key(c)]?.reason);
  const close = async () => {
    const before = grafikPlan(s);
    const items = casts.map((c) => {
      const e = edits[key(c)];
      return { project: c.project, type: c.type, done: e?.done ?? c.n, ...(e && e.done < c.n ? { reason: e.reason ?? ('other' as MissReason) } : {}) };
    });
    const r = await useGrafik.getState().closeFactory(items, added);
    if (!r) return;
    const next = useGrafik.getState().state!;
    setEdits({});
    setAdded([]);
    const missed = (next.days.find((d) => d.date === r.closed)?.items ?? []).filter((x) => x.done < x.planned);
    setClosed({ date: r.closed, next: r.today, moved: shifts(before, grafikPlan(next)).filter((x) => x.days), missed, options: catchUp(next) });
    ui.setDate(null);
  };
  return (
    <>
      {closed && <ClosedCard c={closed} name={name} onAnswer={(a) => setClosed({ ...closed, answered: a })} onClose={() => setClosed(null)} />}
      <section className="gw-card">
        <div className="gw-card-head">
          <h3>დღეს ჩამოსასხმელი</h3>
          <span className="gk-muted">
            {formatN(pieces)} ელემენტი
            {conc?.all ? ` · ${conc.m3.toLocaleString('en-US')} მ³` : ''}
          </span>
        </div>
        {day.off || !casts.length ? (
          <>
            <p className="gk-muted">{day.off ? 'კვირაა: არასამუშაო დღე.' : s.projects.length ? 'დღეს ჩამოსასხმელი არაფერია.' : 'ჯერ პროექტი არ არის.'}</p>
            {s.projects.length > 0 && (
              <button type="button" className="ui-btn gw-wide" disabled={locked || !!busy} onClick={() => void close()}>
                შემდეგ სამუშაო დღეზე გადასვლა
              </button>
            )}
          </>
        ) : (
          <>
            <CloseButton short={short} noReason={noReason} locked={locked || !!busy} onClose={() => void close()} />
            <div className="gw-list">
              {casts.map((c) => {
                const e = edits[key(c)];
                const n = e?.done ?? c.n;
                return (
                  <div key={key(c)} className="gw-row">
                    <button type="button" className="gw-row-name" onClick={() => void pickCast({ project: c.project, type: c.type, marks: c.marks.map((m) => m.mark) })} title="3D-ში ჩვენება">
                      <Dot color={color(c.project)} /> <b>{typeName(c.type)}</b> <small>{name(c.project)}{marksText(c.marks.map((m) => m.mark)) ? ` · ${marksText(c.marks.map((m) => m.mark))}` : ''}</small>
                    </button>
                    <Stepper n={n} max={c.n} onChange={(v) => setEdits((x) => ({ ...x, [key(c)]: { ...e, done: v } }))} />
                    {n < c.n && <Reasons value={e?.reason} onChange={(r) => setEdits((x) => ({ ...x, [key(c)]: { done: n, reason: r } }))} />}
                  </div>
                );
              })}
            </div>
          </>
        )}
        {s.projects.length > 0 && <AddCast added={added} onChange={setAdded} name={name} />}
        {added.length > 0 && !casts.length && (
          <button type="button" className="ui-btn ui-btn-primary gw-big" disabled={locked || !!busy} onClick={() => void close()}>
            <Check size={18} /> დღის დახურვა
          </button>
        )}
      </section>
      <ShipCard now={now} />
    </>
  );
}

/** One place the Today list can ask the 3D to select: it needs the project's model loaded first. */
let pendingSelect: { project: string; type: TypeId; marks: readonly string[] } | null = null;

function ShipRow({ p, model, now }: { p: GrafikProject; model: Model | null; now: string }) {
  const s = useGrafik((x) => x.state)!;
  const busy = useGrafik((x) => x.busy);
  const ep = useElementPlan(s, p, model);
  const [edits, setEdits] = useState<Partial<Record<TypeId, number>>>({});
  if (!model || !ep) return null;
  const rows = readyToShip(ep, model.idx, now);
  return (
    <>
      {rows.map((r) => {
        const n = Math.min(edits[r.type] ?? r.n, r.n);
        return (
          <div key={`${p.id}|${r.type}`} className="gw-row">
            <span className="gw-row-name">
              <Dot color={p.color} /> <b>{typeName(r.type)}</b> <small>{p.name} · მზადაა გასაგზავნად {r.n}</small>
            </span>
            <Stepper n={n} max={r.n} onChange={(v) => setEdits((x) => ({ ...x, [r.type]: v }))} />
            <button type="button" className="ui-btn gw-row-go" disabled={!n || !!busy || !!s.draft} onClick={() => void useGrafik.getState().ship(p.id, r.type, n)}>
              <Truck size={14} /> გაგზავნა
            </button>
          </div>
        );
      })}
    </>
  );
}

function ShipLoader({ p, now, onCount }: { p: GrafikProject; now: string; onCount: (id: string, has: boolean) => void }) {
  const s = useGrafik((x) => x.state)!;
  const model = useModel(p, s);
  const ep = useElementPlan(s, p, model);
  const has = !!model && !!ep && readyToShip(ep, model.idx, now).length > 0;
  useEffect(() => onCount(p.id, has), [has]);
  return <ShipRow p={p} model={model} now={now} />;
}

function ShipCard({ now }: { now: string }) {
  const s = useGrafik((x) => x.state)!;
  const refs = s.projects.filter((p) => p.ref);
  const [has, setHas] = useState<Record<string, boolean>>({});
  const any = refs.some((p) => has[p.id]);
  return (
    <section className={clsx('gw-card', !any && 'gw-hidden')}>
      <div className="gw-card-head">
        <h3>გასაგზავნი ობიექტზე</h3>
      </div>
      {refs.map((p) => (
        <ShipLoader key={p.id} p={p} now={now} onCount={(id, v) => setHas((x) => (x[id] === v ? x : { ...x, [id]: v }))} />
      ))}
    </section>
  );
}

const SITE_DONE: Record<SiteTodo['kind'], string> = { receive: 'მიღებულია', install: 'დამონტაჟდა', fix: 'დამაგრდა' };
const SITE_TITLES: Record<SiteTodo['kind'], string> = { receive: 'მისაღები (გზაშია)', install: 'დღეს დასამონტაჟებელი', fix: 'დასამაგრებელი (დუღება, გრაუტი)' };

function SiteToday({ p, date, now }: { p: GrafikProject; date: string; now: string }) {
  const s = useGrafik((x) => x.state)!;
  const busy = useGrafik((x) => x.busy);
  const ui = useGrafikUi();
  const model = useModel(p, s);
  const [edits, setEdits] = useState<Record<string, { done: number; reason?: string }>>({});
  useEffect(() => setEdits({}), [now, p.id]);
  const { plan } = useShown(s);
  const todos = useMemo(() => (model ? siteTodos(s, p, model.idx, plan) : []), [s, p, model, plan]);
  if (!p.ref) return <section className="gw-card"><p className="gk-muted">{p.name}-ს 3D მოდელი არ აქვს, ობიექტის სია მხოლოდ Buildable-ის პროექტებზეა.</p></section>;
  if (date !== now) {
    const past = date < now;
    const day = s.siteDays.find((d) => d.project === p.id && d.date === date);
    return (
      <section className="gw-card">
        <h3>{past ? 'რა გაკეთდა ამ დღეს' : 'რას ამბობს გეგმა'}</h3>
        {past ? (
          day?.items?.length ? (
            day.items.map((it: SiteDayItem, k) => (
              <div key={k} className="gw-row">
                <span className="gw-row-name">
                  <b>{typeName(it.type)}</b> <small>{SITE_DONE[it.kind]}</small>
                </span>
                <span className={clsx('gw-row-n', it.done < it.planned && 'is-bad')}>
                  {it.done}/{it.planned}
                  {it.reason ? ` · ${it.reason}` : ''}
                </span>
              </div>
            ))
          ) : (
            <p className="gk-muted">{day ? `აიწყო ${day.up}${day.missed ? `, ვერ ${day.missed}${day.reason ? `: ${day.reason}` : ''}` : ''}.` : 'ეს დღე არ დახურულა.'}</p>
          )
        ) : (
          <PlannedInstalls p={p} model={model} date={date} />
        )}
        {past && <p className="gw-note">შეცდომაა? მონიშნეთ ელემენტი 3D-ში და შეცვალეთ სტატუსი: ეს დღე გასწორდება და ჩაიწერება, ვინ შეცვალა.</p>}
      </section>
    );
  }
  const key = (t: SiteTodo) => `${t.kind}|${t.type}`;
  const locked = !!s.draft;
  const total = todos.reduce((a, t) => a + t.ids.length, 0);
  const short = todos.reduce((a, t) => a + t.ids.length - (edits[key(t)]?.done ?? t.ids.length), 0);
  const noReason = todos.some((t) => (edits[key(t)]?.done ?? t.ids.length) < t.ids.length && !edits[key(t)]?.reason);
  const close = async () => {
    const items = todos.map((t) => {
      const e = edits[key(t)];
      return { kind: t.kind, type: t.type, done: e?.done ?? t.ids.length, ...(e && e.done < t.ids.length ? { reason: e.reason ?? 'სხვა' } : {}) };
    });
    const r = await useGrafik.getState().closeSite(p.id, items);
    if (r) {
      setEdits({});
      ui.setDate(null);
    }
  };
  return (
    <section className="gw-card">
      <div className="gw-card-head">
        <h3>დღეს · {p.name}</h3>
        <span className="gk-muted">{formatN(total)} ელემენტი</span>
      </div>
      {!total ? (
        <>
          <p className="gk-muted">{isOff(s.plant, now) ? 'კვირაა: არასამუშაო დღე.' : 'დღეს ობიექტზე საქმე არ არის: საწარმოდან ჯერ არაფერი მოსულა.'}</p>
          <button type="button" className="ui-btn gw-wide" disabled={locked || !!busy} onClick={() => void close()}>
            შემდეგ სამუშაო დღეზე გადასვლა
          </button>
        </>
      ) : (
        <>
          <CloseButton short={short} noReason={noReason} locked={locked || !!busy} onClose={() => void close()} />
          {(['receive', 'install', 'fix'] as const).map((kind) => {
            const rows = todos.filter((t) => t.kind === kind);
            if (!rows.length) return null;
            return (
              <div key={kind} className="gw-list">
                <div className="gw-sect">{SITE_TITLES[kind]}</div>
                {rows.map((t) => {
                  const e = edits[key(t)];
                  const n = e?.done ?? t.ids.length;
                  return (
                    <div key={key(t)} className="gw-row">
                      <button type="button" className="gw-row-name" onClick={() => (ui.window3d(), ui.select(t.ids, { fly: true }))} title="3D-ში ჩვენება">
                        <b>{typeName(t.type)}</b> <small>{marksText(t.marks)}</small>
                      </button>
                      <Stepper n={n} max={t.ids.length} onChange={(v) => setEdits((x) => ({ ...x, [key(t)]: { ...e, done: v } }))} />
                      {n < t.ids.length && <SiteReasons value={e?.reason} onChange={(r) => setEdits((x) => ({ ...x, [key(t)]: { done: n, reason: r } }))} />}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

function PlannedInstalls({ p, model, date }: { p: GrafikProject; model: Model | null; date: string }) {
  const s = useGrafik((x) => x.state)!;
  const ep = useElementPlan(s, p, model);
  const ui = useGrafikUi();
  if (!model || !ep) return null;
  const rows = TYPE_IDS.flatMap((t) => {
    const ids = model.idx.list.filter((e) => e.type === t && ep.byId.get(e.id)!.status < STATUS.installed && ep.byId.get(e.id)!.install === date).map((e) => e.id);
    return ids.length ? [{ t, ids }] : [];
  });
  if (!rows.length) return <p className="gk-muted">ამ დღეს მონტაჟი არ არის დაგეგმილი.</p>;
  return (
    <>
      {rows.map((r) => (
        <div key={r.t} className="gw-row">
          <button type="button" className="gw-row-name" onClick={() => ui.select(r.ids, { fly: true })}>
            <b>{typeName(r.t)}</b> <small>მონტაჟი</small>
          </button>
          <span className="gw-row-n">{r.ids.length}</span>
        </div>
      ))}
    </>
  );
}

function ClosedCard({ c, name, onAnswer, onClose }: { c: ClosedInfo; name: (id: string) => string; onAnswer: (a: 'yes' | 'no') => void; onClose: () => void }) {
  const s = useGrafik((x) => x.state)!;
  // Why it moved, even when another project's piece is the one missed.
  const why = (id: string) => {
    const w = whyFinish(grafikPlan(s), s.plant, id);
    if (!w) return '';
    const ahead = w.after.map((x) => s.projects.find((q) => q.id === x)?.name ?? x);
    return `: თარიღს განსაზღვრავს ${typeName(w.type)}${ahead.length ? ` (ჯერ ${ahead.join(', ')})` : ''}`;
  };
  const best = c.options[0];
  const later = c.moved.filter((m) => (m.days ?? 0) > 0);
  const ask = () => {
    const text = `${formatKa(c.date, { weekday: true })} ვერ გაკეთდა: ${c.missed.map((m) => `${name(m.project)} ${typeName(m.type)} ${m.planned - m.done} (${REASONS[m.reason ?? 'other']})`).join(', ')}. როგორ დავეწიოთ?`;
    const a = useAgent.getState();
    a.setOpen(true);
    void a.send(text);
  };
  const accept = async () => {
    if (!best) return;
    const ok = await useGrafik.getState().add([{ type: 'grafik.extra', data: { date: best.date, type: best.type, n: best.n, why: best.text } }], 'ინახება');
    if (ok) onAnswer('yes');
  };
  return (
    <section className={clsx('gw-card gw-closed', later.length ? 'is-warn' : 'is-ok')} aria-live="polite">
      <button type="button" className="gw-x" onClick={onClose} aria-label="დახურვა">
        <X size={15} />
      </button>
      <h3>
        {formatKa(c.date, { weekday: true })} დაიხურა. ახლა: {formatKa(c.next, { weekday: true })}
      </h3>
      {c.missed.length > 0 && <p>არ გაკეთდა: {c.missed.map((m) => `${name(m.project)} ${typeName(m.type)} ${m.planned - m.done} (${REASONS[m.reason ?? 'other']})`).join(', ')}.</p>}
      {later.length ? (
        <p>
          <AlertTriangle size={14} /> გადაიწია: {later.map((m) => `${name(m.id)} ${m.before ? formatKa(m.before) : '—'} → ${m.after ? formatKa(m.after) : '—'} (${moveWords(m.days)})${why(m.id)}`).join(' · ')}
        </p>
      ) : (
        <p>{c.missed.length ? 'დასრულების თარიღები არ იცვლება.' : 'ყველაფერი გეგმით შესრულდა.'}</p>
      )}
      {best && c.answered !== 'no' && (
        <div className="gw-suggest">
          <Sparkles size={15} />
          <div>
            <b>შეთავაზება:</b> {best.text}.
            {c.answered === 'yes' ? (
              <p>
                <Check size={14} /> შენახულია.
              </p>
            ) : (
              <div className="gw-actions">
                <button type="button" className="ui-btn ui-btn-primary" onClick={() => void accept()}>
                  კი, გავაკეთოთ
                </button>
                <button type="button" className="ui-btn" onClick={() => onAnswer('no')}>
                  არა
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {!best && later.length > 0 && (
        <button type="button" className="ui-btn" onClick={ask}>
          <Sparkles size={14} /> ჰკითხეთ Claude-ს, როგორ დავეწიოთ
        </button>
      )}
    </section>
  );
}

/* ---------- The selected elements ---------- */

function SelectionCard({ p, model, ep, date, now }: { p: GrafikProject; model: Model; ep: ProjectElementPlan; date: string; now: string }) {
  const s = useGrafik((x) => x.state)!;
  const hasDrawing = useHasDrawing(p.ref);
  const busy = useGrafik((x) => x.busy);
  const ui = useGrafikUi();
  // A row of the day's list asks for its elements once this project's model is here.
  useEffect(() => {
    const run = () => {
      const c = pendingSelect;
      if (!c || c.project !== p.id) return;
      pendingSelect = null;
      const planned = model.idx.list.filter((e) => e.type === c.type && (!c.marks.length || c.marks.includes(e.mark)));
      const on = date === now ? planned.filter((e) => ep.byId.get(e.id)!.cast === date) : planned.filter((e) => ep.byId.get(e.id)!.cast === date);
      ui.select((on.length ? on : planned).map((e) => e.id), { fly: true });
    };
    run();
    window.addEventListener('gw-select', run);
    return () => window.removeEventListener('gw-select', run);
  }, [p.id, model, ep, date, now]);
  // A block picked on the calendar: its elements that day, once this project's model is here.
  useEffect(() => {
    const run = () => {
      const b = takeBlockFor(p.id);
      if (!b) return;
      const closedDay = s.days.some((d) => d.date === b.date);
      const on = model.idx.list.filter((e) => {
        if (e.type !== b.type) return false;
        if (closedDay) return (recsNow(p.id)[e.id]?.hist ?? []).some((h) => h[0] === b.date && h[1] === STATUS.cast);
        return ep.byId.get(e.id)!.cast === b.date;
      });
      ui.select(on.map((e) => e.id), { fly: true });
    };
    run();
    window.addEventListener('gw-block', run);
    return () => window.removeEventListener('gw-block', run);
  }, [p.id, model, ep]);
  const side = sideOf(ui);
  const ids = [...ui.selected].filter((id) => model.idx.byId.has(id));
  if (!ids.length) {
    if (viewOf(ui) === 'today') return null;
    return (
      <section className="gw-card gw-quiet">
        <h3>არაფერია მონიშნული</h3>
        <p className="gk-muted">დააჭირეთ ელემენტს 3D-ში, ან ტიპის სახელს გეგმაში.</p>
      </section>
    );
  }
  const list = ids.map((id) => model.idx.byId.get(id)!);
  const one = list.length === 1 ? list[0]! : null;
  const recs = s.elements[p.id] ?? {};
  const statuses = list.map((e) => statusOn(ep.byId.get(e.id)!, recs[e.id], date, now));
  const same = statuses.every((x) => x === statuses[0]) ? statuses[0]! : -1;
  const marks = [...new Set(list.map((e) => e.mark))];
  const canSay = date <= now && !s.draft;
  const options = side === 'factory' ? FACTORY_STATUSES : SITE_STATUSES;
  const notShipped = side === 'site' && list.some((e) => statusAt(recs[e.id], date) < STATUS.shipped);
  const onSiteAlready = side === 'factory' && list.every((e) => statusAt(recs[e.id], date) > STATUS.shipped);
  const allBad = list.every((e) => isDefective(recs[e.id], date));
  const set = (status: number) => void useGrafik.getState().setElements({ side, project: p.id, ids, status, ...(date !== now ? { date } : {}) });
  const x = one ? ep.byId.get(one.id)! : null;
  const rec = one ? recs[one.id] : undefined;
  const last = options[options.length - 1]!;
  const nextSt = canSay && !onSiteAlready && same >= 0 && same < last ? (options.find((o) => o > same) ?? null) : null;
  const pickNext = () => {
    const types = [...new Set(list.map((e) => e.type))];
    if (side === 'factory') {
      void useGrafik.getState().propose('factory', `${p.name}: შემდეგი ჩამოსხმა ${marks.slice(0, 4).join(', ')}`, types.map((type) => ({ type: 'grafik.next' as const, data: { project: p.id, type, marks: [...new Set(list.filter((e) => e.type === type).map((e) => e.mark))] } })));
    } else {
      void useGrafik.getState().propose('site', `${p.name}: შემდეგი მონტაჟი ${marks.slice(0, 4).join(', ')}`, [{ type: 'grafik.siteNext', data: { project: p.id, ids } }]);
    }
  };
  return (
    <section className="gw-card gw-selected" aria-label="მონიშნული ელემენტები">
      <div className="gw-card-head">
        <h3>{one ? `${one.mark} · ${typeName(one.type)}` : `${formatN(list.length)} ელემენტი მონიშნულია`}</h3>
        <span className="gk-muted">{one ? `${one.weightT} ტ` : `${marks.slice(0, 5).join(', ')}${marks.length > 5 ? ` +${marks.length - 5}` : ''}`}</span>
        <button type="button" className="gw-x" onClick={() => ui.clear()} aria-label="მონიშვნის მოხსნა">
          <X size={15} />
        </button>
      </div>
      <div className="gw-steps" role="group" aria-label="სტატუსი">
        {options.map((st, k) => {
          const reached = same >= st;
          return (
            <button key={st} type="button" className={clsx('gw-step', reached && 'is-done', same === st && 'is-on')} aria-pressed={same === st} disabled={!canSay || onSiteAlready || !!busy} onClick={() => set(st)} title={STATUS_NAMES[st]}>
              <i style={reached ? { background: statusColor(side, st), borderColor: statusColor(side, st) } : undefined} />
              {k > 0 && <b className={clsx(reached && 'is-done')} style={reached ? { background: statusColor(side, st) } : undefined} />}
              <span>{STATUS_NAMES[st]}</span>
            </button>
          );
        })}
      </div>
      {one && x && <p className="gw-when">{whenLine(side, same, rec, x)}</p>}
      {nextSt !== null && (
        <button type="button" className="ui-btn ui-btn-primary gw-next" disabled={!!busy} onClick={() => set(nextSt)}>
          {STATUS_NAMES[nextSt]} <ArrowRight size={16} />
        </button>
      )}
      {(notShipped || onSiteAlready || date > now || s.draft) && (
        <p className="gw-note">
          {s.draft ? 'ჯერ დაადასტურეთ ან გააუქმეთ ცვლილება.' : date > now ? 'მომავალი დღეა: სტატუსი არ იცვლება.' : onSiteAlready ? 'უკვე ობიექტზეა: სტატუსს ობიექტი ცვლის.' : 'საწარმოს ჩანაწერით ჯერ არ გამოგზავნილა.'}
        </p>
      )}
      {one && isDefective(rec, date) && (
        <p className="gw-defect">
          <AlertTriangle size={14} /> დეფექტურია · {formatKa(rec!.defect!.date)} · {who(rec!.defect!.who)}
          {rec!.defect!.note ? ` · ${rec!.defect!.note}` : ''}
        </p>
      )}
      <CardTabs
        drawing={marks.length === 1 && hasDrawing ? <Drawing refId={p.ref} occ={(one ?? list[0]!).id} mark={marks[0]!} bare /> : null}
        files={<Documents p={p} ids={ids} date={date} can={canSay} bare />}
        nFiles={one ? docsOn(rec, date).length : 0}
        history={
          one && x ? (
            <dl className="gw-dates">
              {(rec?.hist ?? []).map(([d, st]) => (
                <div key={st}>
                  <dt>{STATUS_NAMES[st]}</dt>
                  <dd>{formatKa(d)}</dd>
                </div>
              ))}
              {x.status < STATUS.cast && x.cast && (
                <div className="is-plan">
                  <dt>გეგმა: ჩამოსხმა</dt>
                  <dd>{formatKa(x.cast)}</dd>
                </div>
              )}
              {x.status < STATUS.onSite && x.onSite && (
                <div className="is-plan">
                  <dt>გეგმა: ობიექტზე</dt>
                  <dd>{formatKa(x.onSite)}</dd>
                </div>
              )}
              {x.status < STATUS.installed && x.install && (
                <div className="is-plan">
                  <dt>გეგმა: მონტაჟი</dt>
                  <dd>{formatKa(x.install)}</dd>
                </div>
              )}
              {x.status < STATUS.fixed && x.fix && (
                <div className="is-plan">
                  <dt>გეგმა: დამაგრება</dt>
                  <dd>{formatKa(x.fix)}</dd>
                </div>
              )}
              {rec?.fixes.map((f, k) => (
                <div key={k} className="is-fix">
                  <dt>გასწორდა</dt>
                  <dd>
                    {formatKa(f.date)}: {STATUS_NAMES[f.status]} · {who(f.who)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null
        }
      />
      <div className="gw-actions gw-card-foot">
        <button type="button" className={clsx('ui-btn', allBad && 'is-on')} disabled={!canSay || !!busy} onClick={() => void useGrafik.getState().setDefect({ side, project: p.id, ids, on: !allBad, ...(date !== now ? { date } : {}) })}>
          <AlertTriangle size={14} /> {allBad ? 'დეფექტის მოხსნა' : 'დეფექტურად მონიშვნა'}
        </button>
        {one && (
          <button type="button" className="ui-btn" onClick={() => ui.select(model.idx.list.filter((e) => e.mark === one.mark).map((e) => e.id), { fly: true })}>
            ყველა {one.mark}
          </button>
        )}
        <button type="button" className="ui-btn" disabled={date !== now || !!busy} onClick={pickNext}>
          <Rocket size={14} /> {side === 'factory' ? 'შემდეგ ჩამოისხას' : 'შემდეგ დამონტაჟდეს'}
        </button>
        <button type="button" className="ui-btn" onClick={() => ui.select(ids, { fly: true })}>
          <ZoomIn size={14} /> მიახლოება
        </button>
      </div>
    </section>
  );
}

const WHO: Record<string, string> = { factory: 'საწარმო', site: 'ობიექტი', owner: 'მფლობელი', planner: 'დამგეგმავი', vakho: 'ვახო', claude: 'Claude' };
export const who = (w: string) => WHO[w] ?? w;

/** The element's status with its day, and what comes next by the plan. */
function whenLine(side: Side, st: number, rec: ElementRec | undefined, x: ElementPlan): string {
  const at = rec?.hist.find((h) => h[1] === st)?.[0];
  const now = st >= 0 ? `${STATUS_NAMES[st]}${at ? ` · ${formatKa(at)}` : ''}` : '';
  const plan: [number, string | null][] =
    side === 'factory'
      ? [
          [STATUS.cast, x.cast],
          [STATUS.shipped, x.ship],
        ]
      : [
          [STATUS.onSite, x.onSite],
          [STATUS.installed, x.install],
          [STATUS.fixed, x.fix],
        ];
  const next = plan.find(([k, d]) => k > st && d);
  return next ? `${now}${now ? '   →   ' : ''}${STATUS_NAMES[next[0]]}: ${formatKa(next[1]!)}` : now;
}

/** The selected element's drawing, files and history: one at a time. */
function CardTabs({ drawing, files, nFiles, history }: { drawing: ReactNode; files: ReactNode; nFiles: number; history: ReactNode }) {
  const tabs = [drawing && (['drawing', 'ნახაზი'] as const), ['files', nFiles ? `ფაილები ${nFiles}` : 'ფაილები'] as const, history && (['history', 'ისტორია'] as const)].filter(Boolean) as (readonly [string, string])[];
  const [on, setOn] = useState<string>('drawing');
  const cur = tabs.some((t) => t[0] === on) ? on : tabs[0]![0];
  return (
    <div className="gw-ctabs">
      <div className="gw-ctabs-bar" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={cur === id} className={clsx(cur === id && 'is-on')} onClick={() => setOn(id)}>
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel">{cur === 'drawing' ? drawing : cur === 'files' ? files : history}</div>
    </div>
  );
}

const KINDS: { kind: DocKind; label: string }[] = [
  { kind: 'photo', label: 'ფოტო' },
  { kind: 'passport', label: 'პასპორტი' },
  { kind: 'other', label: 'სხვა' },
];
const kindName = (k: DocKind) => KINDS.find((x) => x.kind === k)?.label ?? 'სხვა';
const fileUrl = (d: Pick<ElementDoc, 'file'>) => `api/company/grafik/files/${d.file}`;

function Documents({ p, ids, date, can, bare }: { p: GrafikProject; ids: string[]; date: string; can: boolean; bare?: boolean }) {
  const s = useGrafik((x) => x.state)!;
  const busy = useGrafik((x) => x.busy);
  const side = useGrafikUi((u) => sideOf(u));
  const [viewing, setViewing] = useState<ElementDoc | null>(null);
  const recs = s.elements[p.id] ?? {};
  const one = ids.length === 1;
  const docs = one ? docsOn(recs[ids[0]!], date) : [];
  const withDocs = one ? 0 : ids.filter((id) => docsOn(recs[id], date).length).length;
  const add = async (kind: DocKind, files: FileList | null) => {
    for (const file of [...(files ?? [])]) await useGrafik.getState().addDoc({ side, project: p.id, ids, kind, file, date });
  };
  return (
    <div className={clsx('gw-docs', bare && 'is-bare')}>
      {!bare && <div className="gw-sect">დოკუმენტები</div>}
      {one ? (
        docs.length ? (
          docs.map((d) => (
            <div key={d.file} className="gw-doc">
              {d.type.startsWith('image/') ? (
                <button type="button" className="gw-thumb" onClick={() => setViewing(d)} aria-label={`გახსნა: ${d.name}`}>
                  <img src={fileUrl(d)} alt="" loading="lazy" />
                </button>
              ) : (
                <a className="gw-thumb" href={fileUrl(d)} target="_blank" rel="noreferrer" aria-label={`გახსნა: ${d.name}`}>
                  <FileText size={18} />
                </a>
              )}
              <span className="gw-doc-name">
                <b>{kindName(d.kind)}</b> {d.name}
                <small>
                  {formatKa(d.date)} · {who(d.who)}
                </small>
              </span>
              {can && (
                <button type="button" className="gw-x" onClick={() => void useGrafik.getState().removeDoc({ side, project: p.id, ids, file: d.file, name: d.name })} aria-label={`მოხსნა: ${d.name}`}>
                  <X size={14} />
                </button>
              )}
            </div>
          ))
        ) : (
          <p className="gk-muted">ფაილი ჯერ არ არის.</p>
        )
      ) : (
        <p className="gk-muted">
          {withDocs ? `${ids.length}-დან ${withDocs}-ს აქვს დოკუმენტი.` : 'არცერთს არ აქვს დოკუმენტი.'} ფაილი ყველა მონიშნულს დაემატება.
        </p>
      )}
      <div className="gw-actions">
        {KINDS.map((k) => (
          <label key={k.kind} className={clsx('ui-btn gw-add-doc', (!can || busy) && 'is-off')}>
            <input type="file" multiple accept={k.kind === 'photo' ? 'image/*' : undefined} disabled={!can || !!busy} onChange={(e) => void add(k.kind, e.target.files).then(() => (e.target.value = ''))} aria-label={`დამატება: ${k.label}`} />
            <Plus size={14} /> {k.label}
          </label>
        ))}
      </div>
      {viewing && (
        <div className="gw-lightbox" role="dialog" aria-label={viewing.name} onClick={() => setViewing(null)}>
          <div className="gw-lightbox-bar">
            <span>{viewing.name}</span>
            <button type="button" className="ui-btn" onClick={() => setViewing(null)}>
              <X size={15} /> დახურვა
            </button>
          </div>
          <img src={fileUrl(viewing)} alt={viewing.name} onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}

/* ---------- The plan ---------- */

function PlanCard({ p, model, ep, date, now, shownState }: { p: GrafikProject; model: Model | null; ep: ProjectElementPlan | null; date: string; now: string; shownState: GrafikState }) {
  const s = useGrafik((x) => x.state)!;
  const ui = useGrafikUi();
  const side = sideOf(ui);
  const factory = side === 'factory';
  const recs = s.elements[p.id] ?? {};
  const shownP = shownState.projects.find((x) => x.id === p.id);
  if (!model || !ep) {
    return (
      <section className="gw-card">
        <h3>წარმოების გეგმა</h3>
        {(shownP?.lines ?? []).length === 0 && <p className="gk-muted">ხაზები არ არის.</p>}
        <p className="gk-muted">დარჩენილი: {formatN((shownP?.lines ?? []).reduce((a, l) => a + l.left, 0))} ელემენტი. გეგმის გადატანა კალენდარზეა (ყველა პროექტი).</p>
      </section>
    );
  }
  const ranges = factory ? ep.factory : ep.site;
  const done = (t: TypeId) => model.idx.list.filter((e) => e.type === t && (factory ? statusOn(ep.byId.get(e.id)!, recs[e.id], date, now) >= STATUS.cast : statusOn(ep.byId.get(e.id)!, recs[e.id], date, now) >= STATUS.installed)).length;
  const move = (type: TypeId, first: string, days: number) => {
    const start = addDays(first, days) < now ? now : addDays(first, days);
    const events = [{ type: 'grafik.move' as const, data: { side, project: p.id, type, start } }];
    void useGrafik.getState().propose(side, `${p.name}, ${typeName(type)}: ${days > 0 ? 'კვირით გვიან' : 'კვირით ადრე'}, იწყება ${formatKa(start)}`, days < 0 && factory && s.first[type]?.[0] !== p.id ? [...events, { type: 'grafik.first' as const, data: { project: p.id, type } }] : events);
  };
  const finish = factory ? ep.factoryFinish : ep.siteFinish;
  const isOverdue = !!p.due && !!finish && finish > p.due;
  return (
    <section className="gw-card">
      <div className="gw-card-head">
        <h3>{factory ? 'წარმოების გეგმა' : 'მონტაჟის გეგმა'} · {p.name}</h3>
        <span className={clsx('gw-finish', isOverdue && 'is-bad')}>მთავრდება {finish ? formatKa(finish) : '—'}</span>
      </div>
      <div className="gw-sched">
        {ranges.map((r) => (
          <div key={r.type} className="gw-sched-row">
            <button type="button" className="gw-sched-name" title="მონიშვნა 3D-ში" onClick={() => ui.select(model.idx.list.filter((e) => e.type === r.type && ep.byId.get(e.id)!.status < (factory ? STATUS.cast : STATUS.fixed)).map((e) => e.id), { fly: true })}>
              {typeName(r.type)}
            </button>
            <span className="gw-sched-n">
              {formatN(done(r.type))} / {formatN(r.total)}
            </span>
            <div className="gw-track" role="img" aria-label={`${formatN(done(r.type))} / ${formatN(r.total)}`}>
              <i className="is-plan" style={{ left: 0, width: `${r.total ? (done(r.type) / r.total) * 100 : 0}%`, background: p.color }} />
            </div>
            <span className="gw-sched-dates">{r.first && r.last ? `${formatKa(r.first)} → ${formatKa(r.last)}${r.waits ? ' · საწარმოს ელოდება' : ''}` : 'დასრულდა'}</span>
            <span className="gw-shift">
              <button type="button" disabled={date !== now || !r.first} onClick={() => move(r.type, r.first!, -7)}>
                −1 კვირა
              </button>
              <button type="button" disabled={date !== now || !r.first} onClick={() => move(r.type, r.first!, 7)}>
                +1 კვირა
              </button>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
