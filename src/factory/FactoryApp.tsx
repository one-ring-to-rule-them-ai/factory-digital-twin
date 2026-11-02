/**
 * The plant's first version (?factory): three pages for the plant head. Today: the day's list beside
 * the plant in 3D. Calendar: what is cast when. Tasks: what came in, by when, how far along and why it
 * is late. It works on the same state as the rest of the app, written as the plant head.
 */
import { lazy, Suspense, useEffect } from 'react';
import clsx from 'clsx';
import { Loader2 } from 'lucide-react';
import CalendarScreen from '@/grafik/Calendar';
import { Dialog } from '@/grafik/GrafikView';
import { REASONS, leftOf, totalOf, type GrafikProject, type MissReason } from '@/grafik/model';
import { Status, usePlanOf } from '@/grafik/parts';
import TodayScreen from '@/grafik/Today';
import YardScreen from '@/grafik/Yard';
import { useGrafik, pollGrafik, setWho } from '@/grafik/useGrafik';
import { useGrafikUi } from '@/grafik/useGrafikUi';
import { useFlows } from '@/grafik/useFlows';
import { useGrafikTime } from '@/grafik/time';
import { formatKa, formatN } from '@/grafik/words';
import '@/grafik/grafik.css';
import './factory.css';

const World3D = lazy(() => import('@/grafik/World3D'));

const PAGES = [
  { id: 'today', label: 'დღეს' },
  { id: 'yard', label: 'ეზო' },
  { id: 'calendar', label: 'კალენდარი' },
  { id: 'plant', label: 'დავალებები' },
] as const;

export default function FactoryApp() {
  const tab = useGrafikUi((u) => u.tab);
  const view = useGrafikUi((u) => u.factoryView);
  const page = tab === 'plant' ? 'plant' : view === 'all' ? 'calendar' : view === 'yard' ? view : 'today';
  const s = useGrafik((x) => x.state);
  const status = useGrafik((x) => x.status);
  const error = useGrafik((x) => x.error);
  useEffect(() => {
    setWho('vakho');
    useGrafikUi.getState().setTab('today');
    return pollGrafik();
  }, []);
  return (
    <div className="gk-layer fx" lang="ka">
      <header className="fx-top">
        <b>საწარმო</b>
        <nav className="gk-seg" aria-label="გვერდები">
          {PAGES.map((p) => (
            <button key={p.id} type="button" className={clsx(page === p.id && 'is-on')} aria-current={page === p.id ? 'page' : undefined} onClick={() => useGrafikUi.getState().setTab(p.id === 'calendar' ? 'all' : p.id)}>
              {p.label}
            </button>
          ))}
        </nav>
      </header>
      {error && (
        <p className="gk-error gk-error-top" role="alert">
          {error}{' '}
          <button type="button" className="gk-link" onClick={() => useGrafik.getState().clearError()}>
            კარგი
          </button>
        </p>
      )}
      {!s ? (
        <p className="gk-wait">{status === 'offline' ? 'სერვერთან კავშირი არ არის. ცოტა ხანში ისევ ვცდი…' : <Loader2 size={18} className="gk-spin" />}</p>
      ) : page === 'calendar' ? (
        <main className="fx-page">
          <CalendarScreen />
        </main>
      ) : page === 'yard' ? (
        <main className="fx-page">
          <YardScreen />
        </main>
      ) : page === 'plant' ? (
        <main className="fx-page">
          <Tasks />
        </main>
      ) : (
        <main className="fx-today">
          <section className="fx-world" aria-label="საწარმოს 3D ხედი">
            <Plant3D />
          </section>
          <section className="fx-list">
            <TodayScreen addable />
          </section>
        </main>
      )}
      <Dialog />
    </div>
  );
}

/** The plant on the day being worked: the same 3D as the sketch, held on today. */
function Plant3D() {
  const flows = useFlows();
  const today = useGrafik((x) => x.state?.today);
  useEffect(() => {
    if (!flows || !today) return;
    const k = flows.plant.dates.indexOf(today);
    useGrafikTime.getState().set({ last: flows.last, k: Math.max(0, k), p: 0.5, playing: false });
  }, [flows, today]);
  const wait = (
    <p className="gk-wait">
      <Loader2 size={18} className="gk-spin" />
    </p>
  );
  if (!flows) return wait;
  return (
    <Suspense fallback={wait}>
      <World3D flows={flows} place="factory" />
    </Suspense>
  );
}

/** Each project's work at the plant: the date it is due, how much is made, and the last reason it slipped. */
function Tasks() {
  const s = useGrafik((x) => x.state)!;
  const plan = usePlanOf(s)!;
  const lastReason = (p: GrafikProject): string | null => {
    for (const d of [...s.days].reverse()) {
      const miss = d.items.find((i) => i.project === p.id && i.done < i.planned);
      if (miss) return `${formatKa(d.date)}: ${REASONS[(miss.reason ?? 'other') as MissReason]}`;
    }
    return null;
  };
  return (
    <div className="gk-screen fx-tasks">
      <div className="fx-tasks-head">
        <h2>დავალებები</h2>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => useGrafikUi.getState().setDialog({ kind: 'add' })}>
          ახალი დავალება
        </button>
      </div>
      {s.projects.map((p) => {
        const total = totalOf(p);
        const made = total - leftOf(p);
        const why = lastReason(p);
        const finish = plan.projects[p.id]?.finish;
        return (
          <article key={p.id} className="fx-task">
            <div className="fx-task-top">
              <h3>{p.name}</h3>
              <Status p={p} plan={plan} />
            </div>
            <div className="fx-bar" role="img" aria-label={`${formatN(made)} / ${formatN(total)}`}>
              <i style={{ width: `${total ? Math.round((made / total) * 100) : 0}%`, background: p.color }} />
            </div>
            <div className="fx-task-foot">
              <span>
                {formatN(made)} / {formatN(total)}
              </span>
              <label>
                ვადა{' '}
                <input type="date" value={p.due ?? ''} onChange={(e) => void useGrafik.getState().add([{ type: 'grafik.due', data: { id: p.id, due: e.target.value || null } }])} />
              </label>
              {finish && <span>მორჩება {formatKa(finish)}</span>}
            </div>
            {why && <p className="fx-why">ბოლო შეფერხება: {why}</p>}
          </article>
        );
      })}
    </div>
  );
}
