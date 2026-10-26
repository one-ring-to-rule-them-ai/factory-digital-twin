/** Sim time helpers. Sim time is minutes since Day 1 00:00. */

export const MIN_PER_HOUR = 60;
export const MIN_PER_DAY = 1440;

export const dayOf = (t: number): number => Math.floor(t / MIN_PER_DAY) + 1;
export const minuteOfDay = (t: number): number => ((t % MIN_PER_DAY) + MIN_PER_DAY) % MIN_PER_DAY;

const pad = (n: number) => String(n).padStart(2, '0');

/** "09:42" */
export function formatClock(t: number): string {
  const m = Math.floor(minuteOfDay(t));
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** "Day 2 · 09:42" */
export function formatDayClock(t: number): string {
  return `Day ${dayOf(t)} · ${formatClock(t)}`;
}

/** "2 h 15 min", "45 min", "1 d 3 h" */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  if (m < MIN_PER_DAY) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  const d = Math.floor(m / MIN_PER_DAY);
  const h = Math.floor((m % MIN_PER_DAY) / 60);
  return h ? `${d} d ${h} h` : `${d} d`;
}

/** Is `t` inside working hours for a shift pattern? */
export function isShiftActive(
  t: number,
  dayStartHour: number,
  shiftHours: number,
  shiftsPerDay: number,
): boolean {
  const start = dayStartHour * MIN_PER_HOUR;
  const len = shiftHours * shiftsPerDay * MIN_PER_HOUR;
  const since = (minuteOfDay(t) - start + MIN_PER_DAY) % MIN_PER_DAY;
  return since < len;
}
