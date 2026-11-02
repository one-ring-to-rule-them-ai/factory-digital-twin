/** What an open draft moves, in plain words: the screen's banner and Claude say the same thing. */
import { TYPE_IDS, typeName } from '@/data/realPlant';
import { shifts } from '@/plan/daily';
import { grafikPlan, withDraft, type GrafikState } from './model';
import { formatKa } from './words';

export function draftWords(s: GrafikState) {
  const a = grafikPlan(s);
  const shown = withDraft(s);
  const b = grafikPlan(shown);
  const name = (id: string) => shown.projects.find((p) => p.id === id)?.name ?? id;
  const changes: string[] = [];
  const breaks: string[] = [];
  for (const id of b.order) {
    const due = shown.projects.find((p) => p.id === id)?.due;
    for (const t of TYPE_IDS) {
      const x = a.projects[id]?.byType[t];
      const y = b.projects[id]?.byType[t];
      if (x && y && (x.start !== y.start || x.finish !== y.finish)) changes.push(`${name(id)}, ${typeName(t)}: ${formatKa(x.start)} → ${formatKa(x.finish)} ხდება ${formatKa(y.start)} → ${formatKa(y.finish)}`);
      if (due && y && y.finish > due && !(x && x.finish > due)) breaks.push(`${name(id)}, ${typeName(t)}: ვადას (${formatKa(due)}) გადასცდება`);
    }
  }
  const finishes = shifts(a, b)
    .filter((x) => x.days)
    .map((m) => `${name(m.id)} ${m.before ? formatKa(m.before) : '—'} → ${m.after ? formatKa(m.after) : '—'}`);
  return { changes, breaks, finishes };
}
