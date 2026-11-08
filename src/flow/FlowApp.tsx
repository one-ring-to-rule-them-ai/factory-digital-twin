/**
 * A project from the day it arrives to the daily report, on one screen: the 3D, a date, and one rule,
 * click anything and it opens. The site plans assembly, the plant says what it can cast, both agree;
 * then each marks the day's work. Everything is saved as events; nothing lives only in the browser.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as PE } from 'react';
import { AlertTriangle, ArrowRight, CalendarDays, Check, CheckCheck, ChevronLeft, ChevronRight, Loader2, LogOut, Maximize, MessagesSquare, Send, Sparkles, Truck, Undo2, Users, X } from 'lucide-react';
import type { TypeId } from '@/data/realPlant';
import { typeName } from '@/data/realPlant';
import { useAgent } from '@/agent/useAgent';
import { ROLE_NAME, useMe } from '@/auth/useMe';
import People from '@/auth/People';
import { addDays, daysBetween, nextWorkday } from '@/plan/daily';
import Model3D, { type Paint } from '@/grafik/Model3D';
import { siteToday, STATUS, type Element } from '@/grafik/elements';
import { formatKa, formatN, MONTHS_SHORT } from '@/grafik/words';
import { nextColor, type DocKind, type ElementDoc, type GrafikProject, type GrafikState, type MissReason, type NewGrafikEvent, type PlanChange } from '@/grafik/model';
import { pollGrafik, setWho, useGrafik, type BuildableSummary } from '@/grafik/useGrafik';
import { DEFAULT_SEQUENCE, sequenceOf } from '@/grafik/sequence';
import { useElementPlan, useModel } from '@/grafik/useModel';
import { addWork, STAGE_KEY, loadGrid, mondayOf, prevWorkday, spreadDates, toWorkday, useFlow, zoneReady, type FlowData, type Side } from './compute';
import { Files, guessKind, kindName, SLOTS, type Shown } from './Files';
import './flow.css';

const C = { pale: '#cfd3d8', done: '#c9c7c0', todo: '#f2a93b', ok: '#22a06b', bad: '#e5484d', sel: '#1f5eff', way: '#5b8def', yard: '#8d7ce8' };
const ZC = ['#5b7cfa', '#35b3a2', '#eaa64a', '#dc6f96', '#8d7ce8', '#6fb3e0', '#c7a04f', '#7fc57f', '#b08bd9', '#e08a6f'];
const STEPS = [
  { key: 'import', title: 'ახალი პროექტი', side: 'site' },
  { key: 'assembly', title: 'მონტაჟის გეგმა', side: 'site' },
  { key: 'factory', title: 'საწარმოს შემოწმება', side: 'factory' },
  { key: 'agree', title: 'თარიღების შეთანხმება', side: 'site' },
  { key: 'cast', title: 'ჩამოსხმა', side: 'factory' },
  { key: 'ship', title: 'გაგზავნა', side: 'factory' },
  { key: 'install', title: 'მონტაჟი', side: 'site' },
  { key: 'report', title: 'დღის ანგარიში', side: 'site' },
  { key: 'project', title: 'პროექტი', side: 'site' },
] as const;
type Key = (typeof STEPS)[number]['key'];
const WHO: Record<string, string> = { factory: 'საწარმოს მენეჯერი', site: 'პროექტის მენეჯერი', owner: 'მფლობელი', claude: 'Claude', planner: 'დამგეგმავი', vakho: 'საწარმოს მენეჯერი' };
const REASONS: { name: string; code: MissReason }[] = [{ name: 'დენი', code: 'power' }, { name: 'ყალიბი', code: 'other' }, { name: 'მასალა', code: 'material' }, { name: 'ბრიგადა', code: 'other' }, { name: 'ამინდი', code: 'other' }, { name: 'ნახაზი', code: 'drawing' }, { name: 'სხვა', code: 'other' }];
/** A precast frame goes up stage by stage across the whole building, not block by block. */
const BY_STAGE = { ...DEFAULT_SEQUENCE, by: 'step' as const };
const TRUCK: Partial<Record<TypeId, number>> = { column: 2, truss: 3, gutter: 6, purlin: 15, beam: 4, slab: 4, tt: 3, fachwerk: 8, socket: 6 };
const by = <T,>(l: readonly T[], f: (x: T) => string) => {
  const m = new Map<string, T[]>();
  l.forEach((x) => {
    const k = f(x);
    const v = m.get(k);
    if (v) v.push(x);
    else m.set(k, [x]);
  });
  return [...m];
};
const words = (l: readonly Element[]) => by(l, (e) => e.type).map(([t, v]) => `${v.length} ${typeName(t as TypeId).toLowerCase()}`).join(', ');
const groupsByDate = (pairs: [string, string][]) => by(pairs, (x) => x[0]).map(([date, v]) => ({ date, ids: v.map((x) => x[1]) }));
const when = (d: string | null) => (d ? formatKa(d) : 'გეგმაში არ არის');
const weekdayLong = (d: string) => formatKa(d, { weekday: true, long: true, year: false });

/** Each side has its own link with only its own work; the owner's link is the whole project, to look at. */
type Role = Side | 'ceo';
const ROLE_STEPS: Record<Role, Key[]> = { factory: ['factory', 'cast', 'ship', 'report', 'project'], site: ['import', 'assembly', 'agree', 'install', 'report', 'project'], ceo: ['project'] };
const ROLE_HOME: Record<Role, Key> = { factory: 'cast', site: 'install', ceo: 'project' };

function readUrl() {
  const q = new URLSearchParams(window.location.search);
  // The signed-in person's role; ?as= only before anyone is made.
  const as = useMe.getState().me?.role ?? q.get('as');
  const role: Role | null = as === 'factory' || as === 'site' || as === 'ceo' ? as : null;
  let key = STEPS.find((x) => x.key === q.get('step'))?.key;
  if (role && (!key || !ROLE_STEPS[role].includes(key))) key = ROLE_HOME[role];
  const step = Math.max(0, STEPS.findIndex((x) => x.key === key));
  return { step, project: q.get('project'), role };
}

export default function FlowApp() {
  const s = useGrafik((x) => x.state);
  useEffect(() => pollGrafik(), []);
  if (!s) return <div className="fl"><div className="shell"><div className="wait3d"><Loader2 size={18} /></div></div></div>;
  return <Flow s={s} />;
}

function Flow({ s }: { s: GrafikState }) {
  const busy = useGrafik((x) => x.busy);
  const error = useGrafik((x) => x.error);
  const toast = useGrafik((x) => x.toast);
  const chat = useAgent((a) => a.open);

  const [step, setStep] = useState(() => readUrl().step);
  const [role] = useState(() => readUrl().role);
  const shown = (i: number) => !role || ROLE_STEPS[role].includes(STEPS[i]!.key);
  const [projectId, setProjectId] = useState<string | null>(() => readUrl().project);
  const [viewDay, setViewDay] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [many, setMany] = useState(false);
  const [fly, setFly] = useState({ seq: 0, to: 'home' as 'home' | 'selection' });
  const [res, setRes] = useState<{ list: Element[]; whole: boolean } | null>(null);
  // On the plant's link, its report is the plant's.
  const [reportSide, setReportSide] = useState<Side>(() => (readUrl().role === 'factory' ? 'factory' : 'site'));
  const [projectSide, setProjectSide] = useState<Side>('site');
  const [pourOpen, setPourOpen] = useState(false);
  const key: Key = STEPS[step]!.key;
  const side: Side = role && role !== 'ceo' ? role : key === 'report' ? reportSide : key === 'project' ? projectSide : STEPS[step]!.side;
  useEffect(() => setWho(side), [side]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => useGrafik.getState().dismiss(), 8000);
    return () => window.clearTimeout(t);
  }, [toast?.seq]);

  const me = useMe((x) => x.me);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const allProjects = useMemo(() => (s?.projects ?? []).filter((p) => p.ref), [s]);
  // A site manager sees their own projects; the plant and the owner see all.
  const projects = useMemo(() => (me?.role === 'site' && me.projects.length ? allProjects.filter((p) => me.projects.includes(p.id)) : allProjects), [allProjects, me]);
  const p: GrafikProject | undefined = projects.find((x) => x.id === projectId) ?? projects[0];
  // With no project yet, the site starts by adding one.
  useEffect(() => {
    if (!projects.length && key !== 'import' && shown(0)) setStep(0);
  }, [projects.length]);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    q.set('flow', '');
    q.set('step', key);
    if (p) q.set('project', p.id);
    window.history.replaceState(null, '', `?${q.toString()}`);
  }, [key, p?.id]);

  const model = useModel(p, s);
  const plan = useElementPlan(s, p, model);
  const f = useFlow(s, p, model, plan);

  const Tf = s?.today ?? '';
  const Ts = s && p ? siteToday(s, p.id) : Tf;
  const today = side === 'factory' ? Tf : Ts;
  const day = viewDay ?? today;
  const isView = viewDay !== null && viewDay !== today;
  const planStep = (p && s?.planSteps[p.id]) || 'draft';
  const changes = useMemo(() => (s && p ? s.planChanges.filter((c) => c.project === p.id) : []), [s, p?.id]);

  const home = () => setFly((x) => ({ seq: x.seq + 1, to: 'home' }));
  const closeAll = () => {
    setSel(new Set());
    setMany(false);
    setRes(null);
    setPourOpen(false);
  };
  const go = (n: number) => {
    let k = n;
    while (k < STEPS.length - 1 && !shown(k)) k++;
    setStep(shown(k) ? k : step);
    setViewDay(null);
    closeAll();
    home();
  };
  const pickDay = (d: string) => {
    if (!s) return;
    setViewDay(toWorkday(s, d));
    closeAll();
    home();
  };
  const select = (l: Element[]) => {
    setSel(new Set(l.map((e) => e.id)));
    setFly((x) => ({ seq: x.seq + 1, to: 'selection' }));
  };
  const selected = useMemo(() => (model ? [...sel].map((id) => model.idx.byId.get(id)!).filter(Boolean) : []), [sel, model]);

  const today2 = useMemo(() => {
    if (!f) return null;
    const castAll = f.list.filter((e) => f.cast(e) === Tf);
    const castLate = f.list.filter((e) => { const d = f.cast(e); return d && d < Tf && f.stNow(e, Tf) < STATUS.cast; });
    const instAll = f.list.filter((e) => f.inst(e) === Ts);
    const instLate = f.list.filter((e) => { const d = f.inst(e); return d && d < Ts && f.stNow(e, Ts) < STATUS.installed; });
    const next = s ? nextWorkday(s.plant, Tf) : Tf;
    const toShip = f.list.filter((e) => f.stNow(e, Tf) === STATUS.cast && (f.inst(e) ?? '9') <= next);
    const trucks: Element[][] = [];
    for (const [t, l] of by(toShip, (e) => e.type)) {
      const n = TRUCK[t as TypeId] ?? 4;
      for (let i = 0; i < l.length; i += n) trucks.push(l.slice(i, i + n));
    }
    const left = f.list.filter((e) => f.ship(e) === Tf && f.stNow(e, Tf) >= STATUS.shipped);
    return { castAll, castLate, instAll, instLate, trucks, left };
  }, [f, Tf, Ts, s?.plant]);

  const paint = (e: Element): Paint => {
    const P = (color: string, ghost = false): Paint => ({ color, ghost, hidden: false });
    if (sel.has(e.id)) return P(C.sel);
    if (!f || !today2) return P(C.pale, true);
    if (sel.size && key !== 'import') return P(C.pale, true);
    if (f.bad(e, day)) return P(C.bad);
    if (isView) {
      const c = f.cast(e), i = f.inst(e), h = f.ship(e);
      const stNow = f.stAt(e, day, today);
      if (day < today && c === day && stNow < STATUS.cast) return P(C.bad);
      if (i === day) return P(C.ok);
      if (c === day) return P(C.todo);
      if (h === day) return P(C.way);
      return stNow >= STATUS.installed ? P(C.done) : P(C.pale, true);
    }
    if (key === 'import') return P(C.pale, true);
    if (key === 'project' && role === 'factory') {
      if (f.lateCast(e, Tf)) return P(C.bad);
      const st = f.stNow(e, Tf), c = f.cast(e);
      if (st >= STATUS.shipped) return P(C.way);
      if (st >= STATUS.cast) return P(C.yard);
      if (c && c < addDays(Tf, 7)) return P(C.todo);
      return P(C.pale, true);
    }
    if (key === 'project' && role === 'site') {
      if (f.lateInst(e, Ts)) return P(C.bad);
      const i = f.inst(e);
      if (f.stNow(e, Ts) >= STATUS.installed) return P(C.ok);
      if (i && i < addDays(Ts, 7)) return P(C.todo);
      return P(C.pale, true);
    }
    if (key === 'project') {
      if (f.lateCast(e, Tf) || f.lateInst(e, Ts)) return P(C.bad);
      const st = f.stNow(e, Ts);
      if (st >= STATUS.installed) return P(C.ok);
      if (st >= STATUS.shipped) return P(C.way);
      if (f.stNow(e, Tf) >= STATUS.cast) return P(C.yard);
      return P(C.pale, true);
    }
    if (key === 'assembly' || key === 'agree' || key === 'factory') return P(ZC[f.zoneOf(e) % ZC.length]!);
    if (key === 'cast') {
      const st = f.stNow(e, Tf), c = f.cast(e);
      if (c && c < Tf && st < STATUS.cast) return P(C.bad);
      if (c === Tf) return st >= STATUS.cast ? P(C.ok) : P(C.todo);
      return st >= STATUS.cast ? P(C.done) : P(C.pale, true);
    }
    if (key === 'ship') {
      const st = f.stNow(e, Tf);
      if (today2.trucks.some((t) => t.includes(e))) return P(C.todo);
      if (st >= STATUS.shipped && f.ship(e) === Tf) return P(C.way);
      return st >= STATUS.cast ? P(C.done) : P(C.pale, true);
    }
    const st = f.stNow(e, Ts), i = f.inst(e);
    if (i && i < Ts && st < STATUS.installed) return P(C.bad);
    if (i === Ts) return st >= STATUS.installed ? P(C.ok) : P(C.todo);
    return st >= STATUS.installed ? P(C.done) : P(C.pale, true);
  };
  const onPick = (id: string, add: boolean) => {
    if (key === 'import') return;
    const multi = add || many;
    const n = new Set(multi ? sel : []);
    if (multi && n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };

  const store = useGrafik.getState();
  const planEvent = (sd: Side, groups: { date: string | null; ids: string[] }[]): NewGrafikEvent => ({ type: 'grafik.planDates', data: { project: p!.id, side: sd, groups } });
  const setPlan = (list: Element[], date: string) => {
    if (!s || !f) return;
    const sd = key === 'factory' ? 'factory' : 'site';
    const groups = spreadDates(s, sd, list, date, sd === 'factory' ? f.cast : f.inst, f.list);
    void store.add([planEvent(sd, groups)], 'ინახება', `${list.length} ელემენტის თარიღი შეიცვალა`);
  };
  const shiftZone = (k: number, days: number) => {
    if (!s || !f || !days) return;
    const pairs: [string, string][] = [];
    for (const e of f.zones[k]!) {
      const i = f.inst(e);
      if (i && f.stNow(e, Ts) < STATUS.installed) pairs.push([toWorkday(s, addDays(i, days)), e.id]);
    }
    if (pairs.length) void store.add([planEvent('site', groupsByDate(pairs))], 'ინახება', `${f.zoneNames[k]}: გადაიწია`);
  };
  const doMove = (list: Element[], to: string, why: string, note: string) => {
    if (!f || !s || !list.length) return;
    const sd: Side = key === 'install' ? 'site' : 'factory';
    const first = (sd === 'factory' ? f.cast : f.inst)(list[0]!);
    const lateList = sd === 'factory' ? list.filter((e) => { const h = f.ship(e); return h && to >= h; }) : [];
    const needs = lateList.map((e) => f.ship(e)!).sort();
    const change: NewGrafikEvent = { type: 'grafik.planChange', data: { id: `${Date.now()}`, project: p!.id, side: sd, what: words(list), ids: list.map((e) => e.id), from: first, to, reason: why, ...(note ? { note } : {}), late: lateList.length, needBy: needs[0] ?? null } };
    void store.add([planEvent(sd, [{ date: to, ids: list.map((e) => e.id) }]), change], 'ინახება', `გადაიწია ${formatKa(to)}-ზე: ${why}`);
    closeAll();
  };
  const accept = (c: PlanChange) => {
    if (!s) return;
    const at = addWork(s, c.to, 2);
    void store.add([{ type: 'grafik.planAnswer', data: { id: c.id } }, planEvent('site', [{ date: at, ids: c.ids }])], 'ინახება', 'ახალი თარიღები მიღებულია');
  };
  const lostDay = (why: string, note: string) => {
    if (!f || !today2 || !s) return;
    const sd: Side = key === 'install' ? 'site' : 'factory';
    const T = sd === 'factory' ? Tf : Ts;
    const set = (sd === 'factory' ? s.planDates.factory : s.planDates.site)[p!.id] ?? {};
    const pairs: [string, string][] = Object.entries(set).filter(([, d]) => d >= T).map(([id, d]) => [nextWorkday(s.plant, d), id]);
    const list = sd === 'factory' ? today2.castAll.filter((e) => f.stNow(e, T) < STATUS.cast) : today2.instAll.filter((e) => f.stNow(e, T) < STATUS.installed);
    const code = REASONS.find((r) => r.name === why)?.code ?? 'other';
    const ev: NewGrafikEvent[] = [{ type: 'grafik.planChange', data: { id: `${Date.now()}`, project: p!.id, side: sd, what: words(list), ids: list.map((e) => e.id), from: T, to: nextWorkday(s.plant, T), reason: why, ...(note ? { note } : {}), whole: true } }];
    if (pairs.length) ev.push(planEvent(sd, groupsByDate(pairs)));
    if (sd === 'factory') ev.push({ type: 'grafik.day', data: { date: T, items: by(list, (e) => e.type).map(([t, l]) => ({ project: p!.id, type: t as TypeId, marks: [...new Set(l.map((e) => e.mark))].slice(0, 50), planned: l.length, done: 0, reason: code })) } });
    else ev.push({ type: 'grafik.siteDay', data: { project: p!.id, date: T, up: 0, missed: list.length, reason: why } });
    void store.add(ev, 'ინახება', `დღე გადაიწია: ${why}`);
    closeAll();
  };
  const sendReport = (note: string, crew: string, doneWords: string, notDone: Element[]) => {
    const T = reportSide === 'factory' ? Tf : Ts;
    const ev: NewGrafikEvent[] = [];
    // What was not done stays on this day, so tomorrow it shows as overdue and nobody loses it.
    if (notDone.length) ev.push(planEvent(reportSide, [{ date: T, ids: notDone.map((e) => e.id) }]));
    ev.push({ type: 'grafik.report', data: { project: p!.id, side: reportSide, date: T, done: doneWords, ...(notDone.length ? { notDone: words(notDone) } : {}), ...(note ? { note } : {}), ...(crew ? { crew } : {}) } });
    if (reportSide === 'factory') ev.push({ type: 'grafik.day', data: { date: T, items: [] } });
    else ev.push({ type: 'grafik.siteDay', data: { project: p!.id, date: T, up: f!.list.filter((e) => f!.stNow(e, T) >= STATUS.installed && f!.inst(e) === T).length, missed: notDone.length } });
    void store.add(ev, 'ინახება', 'ანგარიში გაიგზავნა, დღე დაიხურა');
  };

  const stepsDone: Record<Key, boolean> = {
    import: projects.length > 0,
    assembly: planStep !== 'draft',
    factory: planStep === 'replied' || planStep === 'agreed',
    agree: planStep === 'agreed',
    cast: !!today2 && today2.castAll.length > 0 && today2.castAll.every((e) => f!.stNow(e, Tf) >= STATUS.cast),
    ship: !!today2 && today2.trucks.length === 0 && today2.left.length > 0,
    install: !!today2 && today2.instAll.length > 0 && today2.instAll.every((e) => f!.stNow(e, Ts) >= STATUS.installed),
    report: !!s && !!p && s.reports.some((r) => r.project === p.id),
    project: false,
  };

  return (
    <div className="fl">
      <div className="shell">
        <div className="canvas">
          {model && p && <Model3D data={model.data} idx={model.idx} paint={paint} onPick={onPick} onMiss={() => { if (!many) setSel(new Set()); }} fly={fly} selected={sel} />}
          {!model && p && <div className="wait3d">3D იტვირთება…</div>}
        </div>
        <header className="top">
          <div className="brand">
            {projects.length > 0 ? (
              <select aria-label="პროექტი" value={p?.id} onChange={(e) => { setProjectId(e.target.value); closeAll(); home(); }}>
                {projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            ) : 'პროექტი'}
          </div>
          {role === 'ceo' ? <div className="phases"><span className="plabel">დაფა</span></div> : <nav className="phases" aria-label="ეტაპები">
            {([['გეგმა', 0, 4], ['მშენებლობა', 4, 7], ['ანგარიში', 7, 9]] as const).filter(([, a, b]) => STEPS.slice(a, b).some((_, j) => shown(a + j))).map(([name, a, b]) => (
              <div key={name} className={`phase${step >= a && step < b ? ' on' : ''}`}>
                <span className="plabel">{name}</span>
                <div className="bars">
                  {STEPS.slice(a, b).map((t, j) => {
                    const i = a + j;
                    if (!shown(i)) return null;
                    return <button key={t.key} type="button" className={`st${i === step ? ' on' : ''}${stepsDone[t.key] ? ' done' : ''}`} onClick={() => go(i)} aria-label={t.title} aria-current={i === step ? 'step' : undefined}><span className="tip">{t.title}</span></button>;
                  })}
                </div>
              </div>
            ))}
          </nav>}
          <div className="tright">
            {s && p && (
              <div className="datef">
                <button type="button" className="dnav" aria-label="წინა დღე" onClick={() => pickDay(prevWorkday(s, day))}><ChevronLeft size={15} /></button>
                <label className="dval"><CalendarDays size={14} /><span>{formatKa(day, { weekday: true })}</span><input aria-label="თარიღი" type="date" value={day} onChange={(e) => e.target.value && pickDay(e.target.value)} /></label>
                <button type="button" className="dnav" aria-label="შემდეგი დღე" onClick={() => pickDay(nextWorkday(s.plant, day))}><ChevronRight size={15} /></button>
              </div>
            )}
            {isView && <button type="button" className="dtoday" onClick={() => { setViewDay(null); closeAll(); home(); }}>დღეს</button>}
            <button type="button" className="icon" aria-label="მთელი შენობა" title="მთელი შენობა" onClick={home}><Maximize size={16} /></button>
            <button type="button" className={`ask${chat ? ' on' : ''}`} onClick={() => useAgent.getState().setOpen(!chat)}><Sparkles size={15} />Claude</button>
            {me && <MeMenu name={me.name} role={ROLE_NAME[me.role]} canPeople={me.role === 'ceo'} onPeople={() => setPeopleOpen(true)} />}
          </div>
        </header>

        <aside className="panel" key={isView ? 'view' : key}>
          {error && <div className="banner"><span className="err">{error}</span><button type="button" className="quiet" onClick={() => store.clearError()}>დახურვა</button></div>}
          {s?.draft && <div className="banner"><b>Claude-ის წინადადება</b><span>{s.draft.notes.join('; ')}</span><span className="fine">გეგმა ჯერ არ შეცვლილა.</span><div className="dacts"><button type="button" className="primary sm" onClick={() => void store.decide(side, true)}>დადასტურება</button><button type="button" className="quiet" onClick={() => void store.decide(side, false)}>გაუქმება</button></div></div>}
          {isView && f && s && <DayView f={f} s={s} p={p!} day={day} today={today} onSelect={select} changes={changes} />}
          {!isView && res && f && s && <Resched list={res.list} whole={res.whole} side={key === 'install' ? 'site' : 'factory'} today={key === 'install' ? Ts : Tf} s={s} f={f} onCancel={() => setRes(null)} onMove={doMove} onLost={lostDay} />}
          {!isView && !res && (
            <>
              {!(key === 'import') && <div className="who">{role === 'ceo' ? 'ხელმძღვანელობა' : WHO[side]} · {STEPS[step]!.title}</div>}
              {key === 'import' && s && <ImportStep s={s} onDone={(id) => { setProjectId(id); go(1); }} />}
              {key !== 'import' && !p && <p className="lead">{shown(0) ? 'ჯერ დაამატეთ პროექტი.' : 'ჯერ პროექტი არ არის. მას ობიექტის მენეჯერი დაამატებს.'}</p>}
              {key === 'assembly' && f && s && p && <AssemblyPanel f={f} s={s} p={p} planStep={planStep} onSend={() => { void store.add([{ type: 'grafik.planStep', data: { project: p.id, step: 'sent' } }], 'ინახება', 'გეგმა საწარმოს გაეგზავნა'); go(2); }} />}
              {key === 'factory' && f && s && p && <FactoryPanel f={f} s={s} p={p} planStep={planStep} onReply={() => { void store.add([{ type: 'grafik.planStep', data: { project: p.id, step: 'replied' } }], 'ინახება', 'პასუხი გაიგზავნა'); go(3); }} />}
              {key === 'agree' && f && s && p && <AgreePanel f={f} s={s} p={p} planStep={planStep} onAgree={(pairs) => { const ev: NewGrafikEvent[] = []; if (pairs.length) ev.push(planEvent('site', groupsByDate(pairs))); ev.push({ type: 'grafik.planStep', data: { project: p.id, step: 'agreed' } }); void store.add(ev, 'ინახება', 'გეგმა შეთანხმდა'); go(4); }} onPriority={() => void store.add([{ type: 'grafik.priority', data: { order: [p.id, ...s.projects.filter((x) => x.id !== p.id).map((x) => x.id)] } }], 'ინახება', `${p.name} პირველია ჩამოსხმის რიგში`)} />}
              {key === 'cast' && today2 && f && p && <><h1>{weekdayLong(Tf)}</h1><DayList list={today2.castAll} late={today2.castLate} lateFrom={today2.castLate.length ? f.cast(today2.castLate[0]!) : null} done={(e) => f.stNow(e, Tf) >= STATUS.cast} doneWord="ყველა ჩამოსხმულია" onAll={(l) => void store.setElements({ side: 'factory', project: p.id, ids: l.map((e) => e.id), status: STATUS.cast })} onSelect={select} onResched={(l, w) => setRes({ list: l, whole: w })} onLateDone={(l) => void store.setElements({ side: 'factory', project: p.id, ids: l.map((e) => e.id), status: STATUS.cast })} /><Feed changes={changes} me="factory" onAccept={accept} /></>}
              {key === 'ship' && today2 && f && p && <><h1>ხვალინდელი მანქანები</h1><div className="trucks">{today2.trucks.map((t, i) => <div key={t[0]!.id} className="truck"><button type="button" className="tbody" onClick={() => select(t)}><Truck size={17} /><span><b>მანქანა {i + 1}</b><small>{words(t)} · {t.reduce((a, e) => a + e.weightT, 0).toFixed(1)} ტ</small></span></button><button type="button" className="ghost sm" onClick={() => void store.setElements({ side: 'factory', project: p.id, ids: t.map((e) => e.id), status: STATUS.shipped })}>გავიდა</button></div>)}{!today2.trucks.length && <p className="fine pad">{today2.left.length ? `დღეს გავიდა: ${words(today2.left)}.` : 'ხვალისთვის გასაგზავნი არაფერია.'}</p>}</div></>}
              {key === 'install' && today2 && f && p && <><h1>{weekdayLong(Ts)}</h1>{s && (() => { const set = s.planDates.site[p.id] ?? {}; const st = set[STAGE_KEY.start], en = set[STAGE_KEY.end]; return st && !set[STAGE_KEY.done] && st <= Ts ? <div className="overdue"><div className="ohead" style={{ color: 'var(--ink)' }}><b>საძირკველი</b><span>{formatKa(st)} - {when(en ?? null)}</span></div><div className="dacts"><button type="button" className="ghost sm" onClick={() => void store.add([planEvent('site', [{ date: Ts, ids: [STAGE_KEY.done] }])], 'ინახება', 'საძირკველი დასრულდა')}>დასრულდა</button></div></div> : null; })()}<DayList list={today2.instAll} late={today2.instLate} lateFrom={today2.instLate.length ? f.inst(today2.instLate[0]!) : null} done={(e) => f.stNow(e, Ts) >= STATUS.installed} doneWord="ყველა დამონტაჟებულია" onAll={(l) => void store.setElements({ side: 'site', project: p.id, ids: l.map((e) => e.id), status: STATUS.installed })} onSelect={select} onResched={(l, w) => setRes({ list: l, whole: w })} onLateDone={(l) => void store.setElements({ side: 'site', project: p.id, ids: l.map((e) => e.id), status: STATUS.installed })} /><Feed changes={changes} me="site" onAccept={accept} /></>}
              {key === 'project' && f && s && p && role === 'ceo' && <Dashboard f={f} s={s} p={p} Tf={Tf} Ts={Ts} changes={changes} onSelect={select} />}
              {key === 'project' && f && s && p && (role === 'factory' || role === 'site') && <><h1>{p.name}</h1><SideProgress f={f} side={role} Tf={Tf} Ts={Ts} mine onSelect={select} /><Feed changes={changes} me={role} onAccept={accept} /><SideDocs f={f} s={s} p={p} side={role} onSelect={select} /></>}
              {key === 'project' && f && s && p && !role && <ProjectView f={f} s={s} p={p} side={projectSide} setSide={setProjectSide} Tf={Tf} Ts={Ts} changes={changes} onSelect={select} onAccept={accept} />}
              {key === 'report' && f && s && p && today2 && <Report f={f} s={s} p={p} side={role && role !== 'ceo' ? role : reportSide} setSide={role ? undefined : setReportSide} today={reportSide === 'factory' ? Tf : Ts} today2={today2} changes={changes} onSend={sendReport} />}
            </>
          )}
        </aside>

        {!isView && !res && key === 'assembly' && f && s && p && <Gantt s={s} f={f} p={p} canDrag onShift={shiftZone} onOpen={(k) => (f.zones[k]!.length ? select(f.zones[k]!) : setPourOpen(true))} sel={sel} />}
        {!isView && !res && key === 'agree' && f && s && p && <Gantt s={s} f={f} p={p} onOpen={(k) => (f.zones[k]!.length ? select(f.zones[k]!) : setPourOpen(true))} sel={sel} />}
        {!isView && !res && key === 'factory' && f && s && p && <Heat s={s} f={f} p={p} onCell={(t, w) => select(f.list.filter((e) => e.type === t && (() => { const d = f.cast(e); return d && mondayOf(d) === w; })()))} onType={(t) => select(f.list.filter((e) => e.type === t))} />}

        {peopleOpen && <People projects={(s?.projects ?? []).map((x) => ({ id: x.id, name: x.name }))} onClose={() => setPeopleOpen(false)} />}
        {pourOpen && s && p && <PourPop s={s} p={p} onClose={() => setPourOpen(false)} />}
        {many && <div className="boxhint">დააჭირეთ სხვა ელემენტებს 3D-ში</div>}
        {selected.length > 0 && key !== 'import' && f && s && p && (
          <Pop key={selected[0]!.id + (selected.length > 1 ? 'g' : '')} list={selected} stage={isView ? 'view' : key} side={side} s={s} p={p} f={f} day={day} today={today} changes={changes} busy={!!busy} adding={many} setAdding={setMany} onPlan={setPlan} onMove={doMove} onClose={closeAll} />
        )}
        {toast && (
          <div className="toast" role="status">
            {toast.text}
            {toast.canUndo && <button type="button" className="tundo" onClick={() => void store.undo()}><Undo2 size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />გაუქმება</button>}
            <button type="button" className="tundo" aria-label="დახურვა" onClick={() => store.dismiss()}><X size={13} style={{ verticalAlign: '-2px' }} /></button>
          </div>
        )}
      </div>
    </div>
  );
}

function MeMenu({ name, role, canPeople, onPeople }: { name: string; role: string; canPeople: boolean; onPeople: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="memenu">
      <button type="button" className="ask" aria-expanded={open} onClick={() => setOpen(!open)}><span className="avatar">{name.slice(0, 1)}</span><span className="mename">{name}</span></button>
      {open && (
        <div className="menu" role="menu">
          <div className="mhead"><b>{name}</b><small>{role}</small></div>
          {canPeople && <button type="button" role="menuitem" onClick={() => { setOpen(false); onPeople(); }}><Users size={15} />ხალხი</button>}
          {canPeople && <a role="menuitem" href="?interview&all"><MessagesSquare size={15} />ინტერვიუები</a>}
          <button type="button" role="menuitem" onClick={() => void useMe.getState().logout()}><LogOut size={15} />გასვლა</button>
        </div>
      )}
    </div>
  );
}

function ImportStep({ s, onDone }: { s: GrafikState; onDone: (id: string) => void }) {
  const [list, setList] = useState<BuildableSummary[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [due, setDue] = useState('');
  const [working, setWorking] = useState(false);
  useEffect(() => {
    void useGrafik.getState().buildable().then(setList);
  }, []);
  const chosen = list?.find((x) => x.id === pick);
  const go = async () => {
    if (!chosen) return;
    setWorking(true);
    const st = useGrafik.getState();
    const input = await st.buildableProject(chosen.id, due || null);
    if (input) {
      const next = await st.add([{ type: 'grafik.project', data: { ...input, color: nextColor(s.projects) } }, { type: 'grafik.sequence', data: { project: input.id, seq: BY_STAGE } }], 'ინახება', `${input.name} დაემატა`);
      if (next) onDone(input.id);
    }
    setWorking(false);
  };
  return (
    <>
      <div className="who">პროექტის მენეჯერი · ახალი პროექტი</div>
      <h1>ახალი პროექტი</h1>
      <p className="lead">აირჩიეთ პროექტი Buildable-დან. 3D და ელემენტები მასთან ერთად მოდის.</p>
      {!list && <p className="fine">იტვირთება…</p>}
      <div className="picklist">
        {list?.map((x) => <button key={x.id} type="button" className={pick === x.id ? 'on' : ''} disabled={x.inPlan} onClick={() => setPick(x.id)}><span><b>{x.name}</b><br /><small>{formatN(x.plantPieces)} ელემენტი · {formatN(x.m3)} მ³</small></span><small>{x.inPlan ? 'უკვე გეგმაშია' : pick === x.id ? 'არჩეულია' : ''}</small></button>)}
      </div>
      <div className="field"><label htmlFor="due">ხელშეკრულების თარიღი</label><input id="due" className="dateinp" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
      <button type="button" className="primary" disabled={!chosen || working} onClick={() => void go()}>{working ? 'იტვირთება…' : 'პროექტის დამატება'} <ArrowRight size={16} /></button>
    </>
  );
}

const Ends = ({ end, due }: { end: string | null; due: string | null }) => {
  const late = end && due ? daysBetween(due, end) : 0;
  return <div className={`callout ${late > 0 ? 'warn' : 'good'}`}>{late > 0 ? <AlertTriangle size={15} /> : <Check size={15} />}<span>დასრულდება <b>{when(end)}</b>{due ? `. ხელშეკრულება: ${formatKa(due)}` : ''}{late > 0 ? `, ${late} დღით გვიან.` : '.'}</span></div>;
};
const endOf = (f: FlowData) => f.list.map(f.inst).filter(Boolean).reduce((a, b) => (a! > b! ? a : b), null as string | null) as string | null;

function AssemblyPanel({ f, s, p, planStep, onSend }: { f: FlowData; s: GrafikState; p: GrafikProject; planStep: string; onSend: () => void }) {
  // A column cannot go up before its foundation, nor a truss before its column.
  const byId = new Map(f.list.map((e) => [e.id, e]));
  const early = f.list.filter((e) => {
    const i = f.inst(e);
    return i && e.restsOn.some((id) => {
      const under = byId.get(id);
      const d = under && f.inst(under);
      return d && d > i;
    });
  });
  const byZone = sequenceOf(s, p.id).by !== 'step';
  return (
    <>
      <h1>როდის ავაშენებთ?</h1>
      <p className="lead">ჯერ საძირკველი, მერე სვეტები და ა.შ. გადაიტანეთ ეტაპი ვადებზე, ან დააჭირეთ მას, რომ გახსნათ.</p>
      <Ends end={endOf(f)} due={p.due} />
      {early.length > 0 && <div className="callout bad"><AlertTriangle size={15} /><span><b>{early.length} ელემენტი</b> უფრო ადრეა დაგეგმილი, ვიდრე ის, რაზეც დგას.</span></div>}
      {byZone && <button type="button" className="ghost full" onClick={() => void useGrafik.getState().add([{ type: 'grafik.sequence', data: { project: p.id, seq: BY_STAGE } }], 'ინახება', 'გეგმა ეტაპებად გადავიდა')}>გეგმის ეტაპებად აგება</button>}
      <button type="button" className="primary" onClick={onSend}><Send size={15} />{planStep === 'draft' ? 'საწარმოს გაგზავნა' : 'თავიდან გაგზავნა'}</button>
      {planStep !== 'draft' && <p className="fine">საწარმომ უკვე მიიღო ეს გეგმა.</p>}
    </>
  );
}

function FactoryPanel({ f, s, p, planStep, onReply }: { f: FlowData; s: GrafikState; p: GrafikProject; planStep: string; onReply: () => void }) {
  const zones = zoneReady(s, f, s.today);
  const late = zones.filter((z) => z.late.length > 0);
  const lateN = late.reduce((a, z) => a + z.late.length, 0);
  const g = loadGrid(s, p, f);
  const overTypes = g.types.filter((t) => g.weeks.some((w) => g.cell(t, w).over));
  const level = () => {
    const set = s.planDates.factory[p.id] ?? {};
    const ids = Object.keys(set).filter((id) => { const e = f.list.find((x) => x.id === id); return e && overTypes.includes(e.type); });
    if (ids.length) void useGrafik.getState().add([{ type: 'grafik.planDates', data: { project: p.id, side: 'factory', groups: [{ date: null, ids }] } }], 'ინახება', 'დატვირთვა გასწორდა');
  };
  return (
    <>
      <h1>მოვასწრებთ ჩამოსხმას?</h1>
      <p className="lead">{planStep === 'draft' ? 'პროექტის მენეჯერს გეგმა ჯერ არ გამოუგზავნია.' : 'დააჭირეთ რიცხვს, რომ ის ელემენტები გახსნათ.'}</p>
      {overTypes.length > 0 && <><div className="callout warn"><AlertTriangle size={15} /><span><b>{overTypes.length} ტიპი</b> აღემატება სიმძლავრეს.</span></div><button type="button" className="ghost full" onClick={level}>დატვირთვის გასწორება</button></>}
      <div className={`callout ${late.length ? 'warn' : 'good'}`}>{late.length ? <AlertTriangle size={15} /> : <Check size={15} />}<span>{late.length ? <><b>{lateN} ელემენტი</b> ობიექტის თარიღზე გვიან მზადდება ({late.length} ეტაპზე).</> : 'ყველა ელემენტი დროზე მზადდება.'}</span></div>
      <button type="button" className="primary" onClick={onReply}><Send size={15} />პროექტის მენეჯერს პასუხი</button>
    </>
  );
}

function AgreePanel({ f, s, p, planStep, onAgree, onPriority }: { f: FlowData; s: GrafikState; p: GrafikProject; planStep: string; onAgree: (pairs: [string, string][]) => void; onPriority: () => void }) {
  const Ts = siteToday(s, p.id);
  const zones = zoneReady(s, f, Ts);
  // Only what the plant cannot have ready moves, to the first day it can go up; the rest stays.
  const agree = () => onAgree(zones.flatMap((z) => z.late.map((x) => [x.to, x.e.id] as [string, string])));
  const lastEnd = zones.flatMap((z) => [z.end, ...z.late.map((x) => x.to)]).reduce((a, b) => (b && (!a || b > a) ? b : a), null as string | null);
  return (
    <>
      <h1>საწარმოს პასუხი</h1>
      {planStep === 'draft' || planStep === 'sent' ? <p className="lead">საწარმოს ჯერ არ უპასუხია. ეს არის მისი ამჟამინდელი შესაძლებლობა.</p> : null}
      <div className="rows">
        {zones.map((z) => <div key={z.k} className="r"><span><i className="sw" style={{ background: ZC[z.k % ZC.length] }} />{z.name}<small>{z.start ? `${when(z.start)} - ${when(z.end)}` : 'ადგილზე ისხმება'}{z.late.length ? ` · ${z.late.length} ელემენტი იწევს` : ''}</small></span><em className={`chip ${z.lateBy ? 'late' : 'fine2'}`}>{z.lateBy ? `+${z.lateBy} დღე` : 'იგივე'}</em></div>)}
      </div>
      <Ends end={lastEnd} due={p.due} />
      {planStep === 'agreed' ? <div className="callout good"><Check size={15} /><span><b>შეთანხმებულია.</b></span></div> : <button type="button" className="primary" onClick={agree}><CheckCheck size={16} />თარიღების შეთანხმება</button>}
      <button type="button" className="quiet" onClick={onPriority}>ხელმძღვანელობას: ამ პროექტს პრიორიტეტი</button>
    </>
  );
}

function DayList({ list, late, lateFrom, done, doneWord, onAll, onSelect, onResched, onLateDone }: { list: Element[]; late: Element[]; lateFrom: string | null; done: (e: Element) => boolean; doneWord: string; onAll: (l: Element[]) => void; onSelect: (l: Element[]) => void; onResched: (l: Element[], whole: boolean) => void; onLateDone: (l: Element[]) => void }) {
  const open = list.filter((e) => !done(e));
  const groups = by(list, (e) => e.mark);
  return (
    <>
      {late.length > 0 && (
        <div className="overdue">
          <div className="ohead"><b>ვადაგადაცილებული</b>{lateFrom && <span>{formatKa(lateFrom)}-დან</span>}</div>
          <button type="button" className="dln" onClick={() => onSelect(late)}><span><b>{words(late)}</b><small>{[...new Set(late.map((e) => e.mark))].slice(0, 6).join(', ')}</small></span></button>
          <div className="dacts"><button type="button" className="ghost sm" onClick={() => onResched(late, false)}>გადატანა</button><button type="button" className="quiet sm" onClick={() => onLateDone(late)}>უკვე გაკეთდა</button></div>
        </div>
      )}
      <div className="prog"><div className="pnum"><b>{list.length - open.length}</b><span>{list.length}-დან შესრულდა</span></div><div className="pbar"><i style={{ width: `${list.length ? ((list.length - open.length) / list.length) * 100 : 0}%` }} /></div></div>
      <button type="button" className="primary" disabled={!open.length} onClick={() => onAll(open)}><CheckCheck size={17} />{list.length && !open.length ? 'ყველაფერი შესრულდა' : doneWord}</button>
      <div className="daylist">
        {groups.map(([mark, l]) => {
          const d = l.filter(done).length;
          return <button key={mark} type="button" className="dln row1" onClick={() => onSelect(l)}><i className={`ring${d === l.length ? ' full' : ''}`} /><span><b>{mark}</b><small>{typeName(l[0]!.type)}</small></span><span className="dlc">{d ? `${d}/${l.length}` : l.length}</span><ChevronRight size={15} /></button>;
        })}
        {!list.length && <p className="fine pad">დღეს არაფერია დაგეგმილი.</p>}
      </div>
      {open.length > 0 && <button type="button" className="quiet" onClick={() => onResched(open, true)}>დღეს ვერ ვმუშაობთ</button>}
    </>
  );
}

function Feed({ changes, me, onAccept }: { changes: PlanChange[]; me: Side | 'ceo'; onAccept?: (c: PlanChange) => void }) {
  if (!changes.length) return null;
  return (
    <div className="feed">
      <div className="slabel">გეგმის ცვლილებები</div>
      {[...changes].reverse().slice(0, 12).map((c) => (
        <div key={c.id} className="chg">
          <b>{c.whole ? 'მთელი დღე: ' : ''}{c.what || 'ელემენტები'}</b>
          <small>{when(c.from)} → {when(c.to)} · {c.reason} · {c.by ?? WHO[c.side]}</small>
          {c.note && <p>{c.note}</p>}
          {!!c.late && !c.accepted && (c.side === me || !onAccept ? <em className="chip late">ველოდებით პასუხს</em> : <><p className="warnline">ობიექტს {c.late} ელემენტი სჭირდება {when(c.needBy ?? null)}-მდე.</p><button type="button" className="primary sm" onClick={() => onAccept?.(c)}>ახალი თარიღების მიღება</button></>)}
          {c.accepted && <em className="chip fine2">მიღებულია{c.accepted.by ? `: ${c.accepted.by}` : ''}</em>}
        </div>
      ))}
    </div>
  );
}

function Resched({ list, whole, side, today, s, f, onCancel, onMove, onLost }: { list: Element[]; whole: boolean; side: Side; today: string; s: GrafikState; f: FlowData; onCancel: () => void; onMove: (l: Element[], to: string, why: string, note: string) => void; onLost: (why: string, note: string) => void }) {
  const [why, setWhy] = useState(side === 'factory' ? 'დენი' : 'ამინდი');
  const [note, setNote] = useState('');
  const options = [1, 2, 3, 6].map((n) => addWork(s, today, n));
  const [to, setTo] = useState(options[0]!);
  const late = side === 'factory' ? list.filter((e) => { const h = f.ship(e); return h && to >= h; }) : [];
  const needs = list.map(f.ship).filter(Boolean).sort() as string[];
  return (
    <>
      <h1>{whole ? 'დღეს ვერ ვმუშაობთ' : 'გადატანა'}</h1>
      <p className="lead">{words(list)}</p>
      <div className="field"><label>რატომ?</label><div className="chips">{REASONS.map((r) => <button key={r.name} type="button" className={why === r.name ? 'on' : ''} onClick={() => setWhy(r.name)}>{r.name}</button>)}</div></div>
      <div className="field"><label htmlFor="rn">რა მოხდა? (არასავალდებულო)</label><textarea id="rn" className="ta" value={note} onChange={(e) => setNote(e.target.value)} placeholder="მაგ.: დენი არ იყო 11:00-დან 15:00-მდე" /></div>
      {!whole ? (
        <div className="field">
          <label htmlFor="rd">ახალი თარიღი</label>
          <div className="dates">{options.map((d) => <button key={d} type="button" className={to === d ? 'on' : ''} onClick={() => setTo(d)}><b>{formatKa(d, { weekday: true })}</b></button>)}</div>
          <input id="rd" className="dateinp" type="date" value={to} min={today} onChange={(e) => e.target.value && setTo(toWorkday(s, e.target.value))} />
        </div>
      ) : (
        <div className="callout warn"><AlertTriangle size={15} /><span>დღევანდელი {list.length} ელემენტი გადადის <b>{when(options[0]!)}</b>-ზე. მის შემდეგ დაგეგმილიც ერთი დღით გადაიწევს.</span></div>
      )}
      {side === 'factory' && !whole && (late.length ? <div className="callout bad"><AlertTriangle size={15} /><span><b>ობიექტზე აისახება.</b> {late.length} ელემენტი სჭირდება {when(needs[0] ?? null)}-მდე. პროექტის მენეჯერმა უნდა მიიღოს.</span></div> : <div className="callout good"><Check size={15} /><span>ვასწრებთ. ობიექტს სჭირდება {when(needs[0] ?? null)}-მდე.</span></div>)}
      {side === 'site' && <div className="callout warn"><AlertTriangle size={15} /><span>საწარმო ამას ხედავს და მანქანებს შეაჩერებს.</span></div>}
      <button type="button" className="primary" onClick={() => (whole ? onLost(why, note) : onMove(list, to, why, note))}>{whole ? 'გეგმის გადაწევა' : 'გადატანა'}</button>
      <button type="button" className="quiet" onClick={onCancel}>გაუქმება</button>
    </>
  );
}

function DayView({ f, s, p, day, today, onSelect, changes }: { f: FlowData; s: GrafikState; p: GrafikProject; day: string; today: string; onSelect: (l: Element[]) => void; changes: PlanChange[] }) {
  const past = day < today;
  const on = (d: (e: Element) => string | null) => f.list.filter((e) => d(e) === day);
  const cast = on(f.cast), ship = on(f.ship), inst = on(f.inst);
  const built = f.list.filter((e) => f.stAt(e, day, today) >= STATUS.installed).length;
  const notDone = past ? cast.filter((e) => f.stAt(e, day, today) < STATUS.cast) : [];
  const moved = changes.filter((c) => c.from === day || c.to === day);
  const reports = s.reports.filter((r) => r.project === p.id && r.date === day);
  const rows: [Element[], string, string][] = [[cast.filter((e) => !notDone.includes(e)), past ? 'ჩამოსხმულია' : 'ჩამოსასხმელი', C.todo], [ship, past ? 'გაგზავნილია' : 'გასაგზავნი', C.way], [inst, past ? 'დამონტაჟებულია' : 'დასამონტაჟებელი', C.ok], [notDone, 'არ შესრულდა', C.bad]];
  return (
    <>
      <div className="who">{past ? 'რა მოხდა' : 'გეგმა'}</div>
      <h1>{weekdayLong(day)}</h1>
      <div className="prog"><div className="pnum"><b>{Math.round((built / f.list.length) * 100)}%</b><span>{past ? 'აშენებული იყო' : 'აშენდება ამ დღისთვის'}</span></div><div className="pbar"><i style={{ width: `${(built / f.list.length) * 100}%` }} /></div></div>
      <div className="daylist">
        {rows.filter(([l]) => l.length).map(([l, name, col]) => <button key={name} type="button" className="dln row1" onClick={() => onSelect(l)}><i className="sw round2" style={{ background: col }} /><span><b>{name}</b><small>{words(l)}</small></span><span className="dlc">{l.length}</span><ChevronRight size={15} /></button>)}
        {!rows.some(([l]) => l.length) && <p className="fine pad">ამ დღეს არაფერია.</p>}
      </div>
      {reports.map((r) => <div key={r.side} className="rep"><h3>{WHO[r.side]}: ანგარიში</h3><p>{r.done}</p>{r.notDone && <p>არ შესრულდა: {r.notDone}</p>}{r.crew && <p>{r.crew}</p>}{r.note && <p>{r.note}</p>}</div>)}
      {moved.length > 0 && <div className="feed"><div className="slabel">გეგმის ცვლილებები</div>{moved.map((c) => <div key={c.id} className="chg"><b>{c.what}</b><small>{when(c.from)} → {when(c.to)} · {c.reason} · {WHO[c.side]}</small></div>)}</div>}
    </>
  );
}

/** Who wrote a file or report, as a side: the plant's people are the factory. */
const sideOfWho = (w: string): Side | null => (w === 'site' ? 'site' : w === 'factory' || w === 'vakho' || w === 'planner' ? 'factory' : null);

/** One project, two sides: each sees its own progress and documents first, and the other side's progress beside it. */
function ProjectView({ f, s, p, side, setSide, Tf, Ts, changes, onSelect, onAccept }: { f: FlowData; s: GrafikState; p: GrafikProject; side: Side; setSide: (x: Side) => void; Tf: string; Ts: string; changes: PlanChange[]; onSelect: (l: Element[]) => void; onAccept: (c: PlanChange) => void }) {
  const other: Side = side === 'site' ? 'factory' : 'site';
  return (
    <>
      <div className="seg"><button type="button" className={side === 'site' ? 'on' : ''} onClick={() => setSide('site')}>ობიექტი</button><button type="button" className={side === 'factory' ? 'on' : ''} onClick={() => setSide('factory')}>საწარმო</button></div>
      <h1>{p.name}</h1>
      <SideProgress f={f} side={side} Tf={Tf} Ts={Ts} mine onSelect={onSelect} />
      <SideProgress f={f} side={other} Tf={Tf} Ts={Ts} onSelect={onSelect} />
      <Feed changes={changes} me={side} onAccept={onAccept} />
      <SideDocs f={f} s={s} p={p} side={side} onSelect={onSelect} />
    </>
  );
}

/** The owner's link: the whole project at a glance, both sides, nothing to press but to look closer. */
function Dashboard({ f, s, p, Tf, Ts, changes, onSelect }: { f: FlowData; s: GrafikState; p: GrafikProject; Tf: string; Ts: string; changes: PlanChange[]; onSelect: (l: Element[]) => void }) {
  const last = (sd: Side) => s.reports.filter((r) => r.project === p.id && r.side === sd).at(-1);
  const legend: [string, string][] = [[C.ok, 'დამონტაჟებული'], [C.way, 'გაგზავნილი'], [C.yard, 'საწყობში'], [C.bad, 'ჩამორჩება']];
  return (
    <>
      <h1>{p.name}</h1>
      {p.due && <p className="lead">ხელშეკრულება: {formatKa(p.due)}</p>}
      <div className="legend">{legend.map(([c, t]) => <span key={t}><i className="sw round2" style={{ background: c }} />{t}</span>)}</div>
      <SideProgress f={f} side="factory" Tf={Tf} Ts={Ts} onSelect={onSelect} />
      <SideProgress f={f} side="site" Tf={Tf} Ts={Ts} onSelect={onSelect} />
      <Feed changes={changes} me="ceo" />
      {(['factory', 'site'] as const).map((sd) => { const r = last(sd); return r ? <div key={sd} className="rep sidep"><h3>{WHO[sd]}: ბოლო ანგარიში, {formatKa(r.date)}{r.by ? ` · ${r.by}` : ''}</h3><p>{r.done}</p>{r.notDone && <p>არ შესრულდა: {r.notDone}</p>}{r.crew && <p>{r.crew}</p>}{r.note && <p>{r.note}</p>}</div> : null; })}
    </>
  );
}

function SideProgress({ f, side, Tf, Ts, mine, onSelect }: { f: FlowData; side: Side; Tf: string; Ts: string; mine?: boolean; onSelect: (l: Element[]) => void }) {
  const factory = side === 'factory';
  const T = factory ? Tf : Ts;
  const week = addDays(T, 7);
  const goal = factory ? STATUS.cast : STATUS.installed;
  const dayOf = factory ? f.cast : f.inst;
  const done = f.list.filter((e) => f.stNow(e, T) >= goal);
  const late = f.list.filter((e) => (factory ? f.lateCast(e, T) : f.lateInst(e, T)));
  const soon = f.list.filter((e) => { const d = dayOf(e); return !!d && d >= T && d < week && f.stNow(e, T) < goal; });
  const lateFrom = late.map((e) => dayOf(e)!).sort()[0];
  const end = f.list.map((e) => dayOf(e)).reduce<string | null>((a, d) => (d && (!a || d > a) ? d : a), null);
  const rows: [Element[], string, string, string][] = factory
    ? [[late, 'ჩამორჩება', lateFrom ? `${when(lateFrom)}-დან` : '', C.bad], [soon, 'ჩამოისხმება 7 დღეში', '', C.todo], [done.filter((e) => f.stNow(e, Tf) < STATUS.shipped), 'საწყობშია', '', C.yard], [done.filter((e) => f.stNow(e, Tf) >= STATUS.shipped), 'გაგზავნილია', '', C.way]]
    : [[late, 'ჩამორჩება', lateFrom ? `${when(lateFrom)}-დან` : '', C.bad], [soon, 'დამონტაჟდება 7 დღეში', '', C.todo], [done, 'დამონტაჟებულია', '', C.ok]];
  const pct = Math.round((done.length / Math.max(1, f.list.length)) * 100);
  return (
    <div className={`sidep${mine ? ' mine' : ''}`}>
      <div className="slabel">{factory ? 'საწარმო: ჩამოსხმა' : 'ობიექტი: მონტაჟი'}</div>
      <div className="prog"><div className="pnum"><b>{pct}%</b><span>{done.length} / {f.list.length}{end ? ` · დასრულდება ${when(end)}` : ''}</span></div><div className="pbar"><i style={{ width: `${pct}%` }} /></div></div>
      <div className="daylist">
        {rows.filter(([l]) => l.length).map(([l, name, sub, col]) => <button key={name} type="button" className="dln row1" onClick={() => onSelect(l)}><i className="sw round2" style={{ background: col }} /><span><b>{name}</b><small>{sub ? `${sub} · ` : ''}{words(l)}</small></span><span className="dlc">{l.length}</span><ChevronRight size={15} /></button>)}
      </div>
    </div>
  );
}

function SideDocs({ f, s, p, side, onSelect }: { f: FlowData; s: GrafikState; p: GrafikProject; side: Side; onSelect: (l: Element[]) => void }) {
  const [all, setAll] = useState(false);
  const reports = s.reports.filter((r) => r.project === p.id && r.side === side).slice().reverse();
  const recs = s.elements[p.id] ?? {};
  const files = new Map<string, { doc: ElementDoc; ids: string[] }>();
  for (const e of f.list) for (const d of recs[e.id]?.docs ?? []) {
    if (sideOfWho(d.who) !== side) continue;
    const x = files.get(d.file);
    if (x) x.ids.push(e.id);
    else files.set(d.file, { doc: d, ids: [e.id] });
  }
  const fileList = [...files.values()].sort((a, b) => b.doc.date.localeCompare(a.doc.date));
  const byId = new Map(f.list.map((e) => [e.id, e]));
  const shown = all ? reports : reports.slice(0, 3);
  return (
    <div className="sidep">
      <div className="slabel">დოკუმენტები<em>{reports.length + fileList.length || ''}</em></div>
      {!reports.length && !fileList.length && <p className="fine">ჯერ არაფერია. დღის ანგარიშები და ელემენტების ფაილები აქ გამოჩნდება.</p>}
      {shown.map((r) => <div key={r.date} className="rep"><h3>დღის ანგარიში, {formatKa(r.date)}{r.by ? ` · ${r.by}` : ''}</h3><p>{r.done}</p>{r.notDone && <p>არ შესრულდა: {r.notDone}</p>}{r.crew && <p>{r.crew}</p>}{r.note && <p>{r.note}</p>}</div>)}
      {reports.length > 3 && <button type="button" className="quiet sm" onClick={() => setAll(!all)}>{all ? 'ნაკლები' : `ყველა ანგარიში (${reports.length})`}</button>}
      {fileList.length > 0 && <div className="daylist">{fileList.slice(0, 12).map(({ doc, ids }) => <button key={doc.file} type="button" className="dln row1" onClick={() => onSelect(ids.map((id) => byId.get(id)!).filter(Boolean))}><span><b>{doc.name}</b><small>{kindName(doc.kind)} · {formatKa(doc.date)}{doc.by ? ` · ${doc.by}` : ''} · {ids.length === 1 ? byId.get(ids[0]!)?.mark : `${ids.length} ელემენტი`}</small></span><ChevronRight size={15} /></button>)}</div>}
    </div>
  );
}

function Report({ f, s, p, side, setSide, today, today2, changes, onSend }: { f: FlowData; s: GrafikState; p: GrafikProject; side: Side; setSide?: (x: Side) => void; today: string; today2: { castAll: Element[]; instAll: Element[]; castLate: Element[]; instLate: Element[] }; changes: PlanChange[]; onSend: (note: string, crew: string, done: string, notDone: Element[]) => void }) {
  const [note, setNote] = useState('');
  const [crew, setCrew] = useState('');
  const st = side === 'factory' ? STATUS.cast : STATUS.installed;
  const recs = s.elements[p.id] ?? {};
  const done = f.list.filter((e) => recs[e.id]?.hist.some((h) => h[0] === today && h[1] === st));
  const planned = side === 'factory' ? today2.castAll : today2.instAll;
  const notDone = planned.filter((e) => f.stNow(e, today) < st);
  const moved = changes.filter((c) => c.side === side && c.from === today);
  const doneWords = done.length ? words(done) : 'არაფერი';
  const prev = s.reports.filter((r) => r.project === p.id && r.side === side).at(-1);
  return (
    <>
      {setSide && <div className="seg"><button type="button" className={side === 'site' ? 'on' : ''} onClick={() => setSide('site')}>ობიექტი</button><button type="button" className={side === 'factory' ? 'on' : ''} onClick={() => setSide('factory')}>საწარმო</button></div>}
      <h1>დღის ანგარიში</h1>
      <p className="lead">{weekdayLong(today)}. დაწერილია დღევანდელი ნიშნებიდან.</p>
      <div className="rep">
        <h3>შესრულდა</h3><p>{doneWords}</p>
        {notDone.length > 0 && <><h3>არ შესრულდა</h3><p>{words(notDone)}</p></>}
        {moved.length > 0 && <><h3>გადატანილია</h3>{moved.map((c) => <p key={c.id}>{c.what}: {when(c.to)}. {c.reason}.</p>)}</>}
        <h3><label htmlFor="crew">{side === 'site' ? 'ბრიგადა და ტექნიკა' : 'ბრიგადა'}</label></h3><textarea id="crew" value={crew} onChange={(e) => setCrew(e.target.value)} placeholder={side === 'site' ? 'მაგ.: 12 კაცი, ამწე 8 სთ' : 'მაგ.: 10 კაცი'} />
        <h3><label htmlFor="note">ამინდი, გაჩერებები, შენიშვნები</label></h3><textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <button type="button" className="primary" onClick={() => onSend(note, crew, doneWords, notDone)}><Send size={15} />დადასტურება და გაგზავნა</button>
      {notDone.length > 0 && <p className="fine">რაც არ შესრულდა, ხვალ ვადაგადაცილებულად გამოჩნდება.</p>}
      {prev && <p className="fine">ბოლო ანგარიში: {formatKa(prev.date)}.</p>}
    </>
  );
}

function Gantt({ s, f, p, canDrag, onShift, onOpen, sel }: { s: GrafikState; f: FlowData; p: GrafikProject; canDrag?: boolean; onShift?: (k: number, days: number) => void; onOpen: (k: number) => void; sel: Set<string> }) {
  const zones = zoneReady(s, f, s.today);
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ k: number; x: number; dx: number } | null>(null);
  const first = mondayOf(zones.reduce((a, z) => (z.start && z.start < a ? z.start : a), s.today));
  const lastAll = zones.reduce((a, z) => (z.end && z.end > a ? z.end : a), p.due && p.due > s.today ? p.due : s.today);
  const span = Math.max(56, daysBetween(first, lastAll) + 14);
  const x = (d: string) => (daysBetween(first, d) / span) * 100;
  const ticks: string[] = [];
  for (let w = first; daysBetween(first, w) < span; w = addDays(w, span > 420 ? 84 : span > 200 ? 56 : 28)) if (!p.due || Math.abs(daysBetween(w, p.due)) > span * 0.1) ticks.push(w);
  const dayPx = () => (box.current?.clientWidth ?? 800) / span;
  const dragDays = (dx: number) => Math.round(dx / dayPx() / 7) * 7;
  const down = (k: number) => (e: PE) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ k, x: e.clientX, dx: 0 });
  };
  const move = (e: PE) => drag && setDrag({ ...drag, dx: e.clientX - drag.x });
  const up = () => {
    if (!drag) return;
    if (Math.abs(drag.dx) < 4 || !canDrag || !zones[drag.k]!.list.length) onOpen(drag.k);
    else onShift?.(drag.k, dragDays(drag.dx));
    setDrag(null);
  };
  return (
    <div className="tray">
      <div className="thead"><b>მონტაჟი</b></div>
      <div className="gscroll">
        <div className="gantt real">
          <div className="gnames">{zones.map((z) => <div key={z.k} className="gname"  title={z.name}><i className="sw" style={{ background: ZC[z.k % ZC.length] }} />{z.name}</div>)}</div>
          <div className="gbody" ref={box}>
            <div className="gweeksr">{ticks.map((w) => <span key={w} style={{ left: `${x(w)}%` }}>{`${MONTHS_SHORT[Number(w.slice(5, 7)) - 1]} ’${w.slice(2, 4)}`}</span>)}</div>
            {p.due && <div className="gdead" style={{ left: `${x(p.due)}%` }}><em>ხელშეკრულება</em></div>}
            {zones.map((z) => {
              const off = drag?.k === z.k && canDrag ? dragDays(drag.dx) : 0;
              const on = z.list.length > 0 && z.list.every((e) => sel.has(e.id));
              return (
                <div key={z.k} className="grow2">
                  {z.poured && !z.start && <button type="button" className="gnote can" onClick={() => onOpen(z.k)}>ადგილზე ისხმება: თარიღების დანიშვნა</button>}
                  {!z.list.length && !z.poured && <span className="gnote">ადგილზე ისხმება: საწარმოს არ ეხება</span>}
                  {z.start && z.end && <div role="button" aria-label={`${z.name}, ${formatKa(z.start)} - ${formatKa(z.end)}`} className={`gbar${on ? ' on' : ''}${canDrag && z.list.length ? ' can' : ''}`} style={{ left: `${x(addDays(z.start, z.list.length ? off : 0))}%`, width: `${Math.max(0.6, (daysBetween(z.start, z.end) / span) * 100)}%`, background: ZC[z.k % ZC.length] }} title={`${formatKa(z.start)} - ${formatKa(z.end)}`} onPointerDown={down(z.k)} onPointerMove={move} onPointerUp={up} />}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function Heat({ s, f, p, onCell, onType }: { s: GrafikState; f: FlowData; p: GrafikProject; onCell: (t: TypeId, w: string) => void; onType: (t: TypeId) => void }) {
  const g = loadGrid(s, p, f);
  return (
    <div className="tray">
      <div className="thead"><b>საწარმოს დატვირთვა</b><span>ელემენტი კვირაში</span><div className="grow" /><span className="lg"><i className="lgo" />სიმძლავრეზე მეტი</span></div>
      <div className="heatwrap">
        <table className="heat real">
          <thead><tr><th />{g.weeks.map((w, i) => <th key={w}>{i % 4 === 0 ? <span className="hw">{`${MONTHS_SHORT[Number(w.slice(5, 7)) - 1]} ${Number(w.slice(8))}`}</span> : ''}</th>)}</tr></thead>
          <tbody>
            {g.types.map((t) => (
              <tr key={t}>
                <th><button type="button" onClick={() => onType(t)}>{typeName(t)}</button></th>
                {g.weeks.map((w) => {
                  const c = g.cell(t, w);
                  return <td key={w} className={`${c.over ? 'o' : ''}${c.v ? ' can' : ''}`} title={`${c.v} + სხვა პროექტები ${c.other} / ${c.cap}`} onClick={() => c.v && onCell(t, w)} style={c.over || !c.v ? undefined : { background: `color-mix(in srgb, var(--heat) ${Math.round(6 + Math.min(1, (c.v + c.other) / c.cap) * 26)}%, transparent)` }}>{c.v || ''}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Pop({ list, stage, side, s, p, f, day, today, changes, busy, adding, setAdding, onPlan, onMove, onClose }: { list: Element[]; stage: Key | 'view'; side: Side; s: GrafikState; p: GrafikProject; f: FlowData; day: string; today: string; changes: PlanChange[]; busy: boolean; adding: boolean; setAdding: (b: boolean) => void; onPlan: (l: Element[], d: string) => void; onMove: (l: Element[], to: string, why: string, note: string) => void; onClose: () => void }) {
  const store = useGrafik.getState();
  const one = list.length === 1 ? list[0]! : null;
  const [tab, setTab] = useState<'info' | 'files'>('info');
  const [prob, setProb] = useState(false);
  const [n, setN] = useState(1);
  const [why, setWhy] = useState(REASONS[0]!.name);
  const [to, setTo] = useState(() => nextWorkday(s.plant, today));
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.look')) onClose();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });
  const canPlan = stage === 'assembly' || stage === 'factory';
  const isF = stage === 'factory';
  const work = stage === 'cast' || stage === 'ship' || stage === 'install' || stage === 'report';
  const past = stage === 'view' && day < today;
  const recs = s.elements[p.id] ?? {};
  const range = (g: (e: Element) => string | null) => {
    const v = list.map(g).filter(Boolean) as string[];
    if (!v.length) return 'გეგმაში არ არის';
    const a = v.reduce((x, y) => (x < y ? x : y)), b = v.reduce((x, y) => (x > y ? x : y));
    return a === b ? formatKa(a) : `${formatKa(a)} - ${formatKa(b)}`;
  };
  const model = useMemo(() => ({ weight: list.reduce((a, e) => a + e.weightT, 0) }), [list]);
  const zones = [...new Set(list.map(f.zoneOf))];
  const marks = [...new Set(list.map((e) => e.mark))];
  const axes = [...new Set(list.map(f.axesOf))].filter(Boolean);
  const seq = (side === 'site' ? [[STATUS.onSite, 'ობიექტზეა'], [STATUS.installed, 'დამონტაჟდა'], [STATUS.fixed, 'დამაგრდა']] : [[STATUS.cast, 'ჩამოისხა'], [STATUS.shipped, 'გავიდა']]) as [number, string][];
  const stLow = Math.min(...list.map((e) => f.stAt(e, day, today)));
  const statusDay = stage === 'view' ? day : today;
  const docs: Shown[] = useMemo(() => {
    const m = new Map<string, Shown>();
    for (const e of list) for (const d of recs[e.id]?.docs ?? []) {
      const had = m.get(d.file);
      if (had) had.on++;
      else m.set(d.file, { ...d, on: 1 });
    }
    return [...m.values()];
  }, [list, recs]);
  const passport = SLOTS.filter((v) => docs.some((d) => d.kind === v.kind && d.on === list.length)).length;
  const ids = list.map((e) => e.id);
  const addFiles = (files: File[]) => {
    void (async () => {
      for (const file of files) await store.addDoc({ side, project: p.id, ids, kind: guessKind(file), file, date: today });
    })();
  };
  const changeKind = (d: ElementDoc, kind: DocKind) => {
    const on = ids.filter((id) => recs[id]?.docs.some((x) => x.file === d.file));
    const { who: _who, ...doc } = d as ElementDoc & { on?: number };
    delete (doc as { on?: number }).on;
    void store.add([{ type: 'grafik.docRemoved', data: { project: p.id, ids: on, file: d.file } }, { type: 'grafik.doc', data: { project: p.id, ids: on, doc: { ...doc, kind } } }], 'ინახება');
  };
  const clash = canPlan ? (isF ? list.filter((e) => { const c = f.cast(e), h = f.ship(e); return c && h && c >= h; }) : list.filter((e) => { const c = f.cast(e), i = f.inst(e); return c && i && i <= c; })) : [];
  const editDay = (list.map(isF ? f.cast : f.inst).filter(Boolean) as string[]).sort()[0] ?? today;
  const hist = one ? changes.filter((c) => c.ids.includes(one.id)) : [];
  const oneRec = one ? recs[one.id] : undefined;
  return (
    <div className="pop" role="dialog" aria-label={one ? one.mark : `${list.length} ელემენტი`}>
      <div className="chead"><div><h1>{one ? one.mark : marks.length === 1 ? marks[0] : `${formatN(list.length)} ელემენტი`}</h1><p className="lead">{one ? typeName(one.type) : words(list)}</p></div><button type="button" className="icon" onClick={onClose} aria-label="დახურვა"><X size={17} /></button></div>
      <div className="tabs" role="tablist"><button type="button" role="tab" aria-selected={tab === 'info'} className={tab === 'info' ? 'on' : ''} onClick={() => setTab('info')}>დეტალები</button><button type="button" role="tab" aria-selected={tab === 'files'} className={tab === 'files' ? 'on' : ''} onClick={() => setTab('files')}>ფაილები<em>{docs.length}</em></button></div>
      {tab === 'files' && <Files docs={docs} count={list.length} busy={busy} onAdd={addFiles} onRemove={(d) => void store.removeDoc({ side, project: p.id, ids: ids.filter((id) => recs[id]?.docs.some((x) => x.file === d.file)), file: d.file, name: d.name })} onKind={changeKind} />}
      {tab === 'info' && (
        <>
          <div className="big3"><div><b>{model.weight.toLocaleString('en-US', { maximumFractionDigits: 1 })}</b><span>ტონა</span></div>{!one && <div><b>{formatN(list.length)}</b><span>ელემენტი</span></div>}</div>
          <dl className="facts">
            <div><dt>{zones.length > 1 ? 'ეტაპები' : 'ეტაპი'}</dt><dd>{zones.length > 3 ? `${zones.length} ეტაპი` : zones.map((z) => f.zoneNames[z]).join(', ')}</dd></div>
            {axes.length > 0 && <div><dt>ღერძები</dt><dd>{axes.length > 2 ? `${axes[0]} … ${axes[axes.length - 1]}` : axes.join(', ')}</dd></div>}
            {!one && marks.length > 1 && <div><dt>მარკები</dt><dd>{marks.slice(0, 3).join(', ')}{marks.length > 3 ? ` +${marks.length - 3}` : ''}</dd></div>}
            <div><dt>ჩამოსხმა</dt><dd>{range(f.cast)}</dd></div>
            <div><dt>მონტაჟი</dt><dd>{range(f.inst)}</dd></div>
            <div className="link" role="button" tabIndex={0} onClick={() => setTab('files')} onKeyDown={(e) => e.key === 'Enter' && setTab('files')}><dt>პასპორტი</dt><dd>{passport} / {SLOTS.length}<ChevronRight size={14} /></dd></div>
          </dl>
          {canPlan && <div className="field line"><label htmlFor="d">{isF ? 'ჩამოსხმის თარიღი' : 'მონტაჟის თარიღი'}</label><input id="d" className="dateinp" type="date" value={editDay} onChange={(e) => e.target.value && onPlan(list, e.target.value)} /></div>}
          {canPlan && list.length > 1 && <small className="under">ნაწილდება დღეებზე ჩვეულებრივი სიჩქარით.</small>}
          {clash.length > 0 && <div className="callout bad"><AlertTriangle size={15} /><span>{isF ? <><b>ობიექტისთვის გვიანია.</b> {clash.length} ელემენტს ობიექტი ადრე ელოდება.</> : <><b>მანამდე არ იქნება მზად.</b> საწარმო {clash.length} ელემენტს მერე ასხამს.</>}</span></div>}
          {(work || past) && (
            <div className="seg">
              {seq.map(([v, name]) => <button key={v} type="button" className={stLow >= v ? 'on' : ''} onClick={() => void store.setElements({ side, project: p.id, ids, status: v, date: statusDay })}>{stLow >= v && <Check size={12} strokeWidth={3} />}{name}</button>)}
            </div>
          )}
          {past && <small className="under">წარსული დღის შესწორება ჩაიწერება, ვინ შეასწორა.</small>}
          {work && !prob && <div className="dacts"><button type="button" className="quiet" onClick={() => setProb(true)}>პრობლემა</button>{side === 'site' && <button type="button" className="quiet" onClick={() => void store.setDefect({ side, project: p.id, ids, on: !list.every((e) => f.bad(e, today)) })}>{list.every((e) => f.bad(e, today)) ? 'დეფექტის მოხსნა' : 'დეფექტური'}</button>}</div>}
          {work && prob && (
            <div className="probf">
              {!one && <div className="cnts"><span>რამდენი არ შესრულდა?</span><button type="button" className="round s" aria-label="ნაკლები" onClick={() => setN(Math.max(1, n - 1))}>−</button><b>{n}</b><button type="button" className="round s" aria-label="მეტი" onClick={() => setN(Math.min(list.length, n + 1))}>+</button></div>}
              <div className="chips">{REASONS.map((r) => <button key={r.name} type="button" className={why === r.name ? 'on' : ''} onClick={() => setWhy(r.name)}>{r.name}</button>)}</div>
              <div className="field line"><label htmlFor="to">ახალი თარიღი</label><input id="to" className="dateinp" type="date" value={to} onChange={(e) => e.target.value && setTo(toWorkday(s, e.target.value))} /></div>
              <button type="button" className="primary" onClick={() => onMove(one ? list : list.slice(-n), to, why, '')}>შენახვა</button>
            </div>
          )}
          {one && oneRec && (oneRec.hist.length > 0 || hist.length > 0 || oneRec.fixes.length > 0) && (
            <div className="hist2">
              <div className="slabel">ისტორია</div>
              {oneRec.hist.map(([d, st]) => <span key={`${d}${st}`}><small>{formatKa(d)}</small> · {['', 'ყალიბშია', 'ჩამოისხა', 'გავიდა', 'ობიექტზეა', 'დამონტაჟდა', 'დამაგრდა'][st]}</span>)}
              {oneRec.fixes.map((x) => <span key={x.at}><small>{formatKa(x.date)}</small> · შესწორება: {WHO[x.who] ?? x.who}</span>)}
              {hist.map((c) => <span key={c.id}><small>{when(c.from)} → {when(c.to)}</small> · {c.reason} · {WHO[c.side]}</span>)}
            </div>
          )}
          {canPlan && <button type="button" className="quiet" onClick={() => setAdding(!adding)}>{adding ? 'დამატება დასრულდა' : 'სხვა ელემენტების დამატება'}</button>}
        </>
      )}
    </div>
  );
}

/** Foundations poured on site: not elements, but the columns wait for them. */
function PourPop({ s, p, onClose }: { s: GrafikState; p: GrafikProject; onClose: () => void }) {
  const set = s.planDates.site[p.id] ?? {};
  const save = (id: string, date: string | null) => void useGrafik.getState().add([{ type: 'grafik.planDates', data: { project: p.id, side: 'site', groups: [{ date, ids: [id] }] } }], 'ინახება', date ? 'საძირკვლის თარიღი შეინახა' : undefined);
  return (
    <div className="pop" role="dialog" aria-label="საძირკველი">
      <div className="chead"><div><h1>საძირკველი</h1><p className="lead">ადგილზე ისხმება. სვეტები მის შემდეგ იწყება.</p></div><button type="button" className="icon" onClick={onClose} aria-label="დახურვა"><X size={17} /></button></div>
      <div className="field line"><label htmlFor="ps">დასაწყისი</label><input id="ps" className="dateinp" type="date" value={set[STAGE_KEY.start] ?? ''} onChange={(e) => e.target.value && save(STAGE_KEY.start, toWorkday(s, e.target.value))} /></div>
      <div className="field line"><label htmlFor="pe">დასასრული</label><input id="pe" className="dateinp" type="date" value={set[STAGE_KEY.end] ?? ''} onChange={(e) => e.target.value && save(STAGE_KEY.end, toWorkday(s, e.target.value))} /></div>
      {set[STAGE_KEY.done] ? <div className="callout good"><Check size={15} /><span><b>დასრულდა</b> {formatKa(set[STAGE_KEY.done]!)}</span></div> : <button type="button" className="ghost full" disabled={!set[STAGE_KEY.start]} onClick={() => save(STAGE_KEY.done, siteToday(s, p.id))}>დასრულდა</button>}
    </div>
  );
}
