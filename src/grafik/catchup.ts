/**
 * Ways to win back lost days after a day that did not go to plan: for the projects now later than
 * their first plan, the type that decides their date, on the next working day up to the most the
 * plant has cast in one day (from the journal; else twice the pace), or on the next day off at the
 * usual pace. Each option is planned to show what it does. Used by the evening screen and Claude.
 */
import { typeName, type TypeId } from '@/data/realPlant';
import { addDays, isOff, nextWorkday, shifts } from '@/plan/daily';
import { grafikPlan, type GrafikState } from './model';
import { formatDate } from './words';

export interface CatchUp {
  date: string;
  type: TypeId;
  /** Pieces that day (instead of the usual pace). */
  n: number;
  /** Plain words. */
  text: string;
  /** Projects whose finish moves, before and after. */
  effect: { id: string; name: string; before: string | null; after: string | null; days: number | null }[];
  /** Every project is back on its first plan (or sooner). */
  backOnPlan: boolean;
}

export function catchUp(s: GrafikState): CatchUp[] {
  const now = grafikPlan(s);
  const behind = s.projects.filter((p) => p.baseline && now.projects[p.id]?.finish && now.projects[p.id]!.finish! > p.baseline);
  const types = [...new Set(behind.map((p) => now.projects[p.id]?.last).filter((t): t is TypeId => !!t))];
  const out: CatchUp[] = [];
  const next = isOff(s.plant, s.today) ? nextWorkday(s.plant, s.today) : s.today;
  for (const t of types) {
    const rate = s.plant.rates[t] ?? 0;
    const most = Math.max(s.journal?.most[t] ?? 0, rate * 2);
    const options: { date: string; n: number; text: string }[] = [];
    if (most > rate) options.push({ date: next, n: most, text: `${formatDate(next, { weekday: true })}: ${typeName(t)} ${most} (usually ${rate})${s.journal?.most[t] === most ? '; the journal shows days like this' : ''}` });
    let sunday = addDays(next, 1);
    for (let k = 0; k < 7 && !isOff(s.plant, sunday); k++) sunday = addDays(sunday, 1);
    if (isOff(s.plant, sunday) && rate > 0) options.push({ date: sunday, n: rate, text: `${formatDate(sunday, { weekday: true })} (day off): ${typeName(t)} ${rate}` });
    for (const o of options) {
      const plan = grafikPlan(s, { extra: [...s.extra, { date: o.date, type: t, n: o.n }] });
      const effect = shifts(now, plan)
        .filter((x) => x.days)
        .map((x) => ({ ...x, name: s.projects.find((p) => p.id === x.id)?.name ?? x.id }));
      if (!effect.length) continue;
      const backOnPlan = behind.every((p) => (plan.projects[p.id]?.finish ?? '9999') <= p.baseline!);
      out.push({ date: o.date, type: t, n: o.n, text: o.text, effect, backOnPlan });
    }
  }
  return out.sort((a, b) => Number(b.backOnPlan) - Number(a.backOnPlan) || a.date.localeCompare(b.date));
}

