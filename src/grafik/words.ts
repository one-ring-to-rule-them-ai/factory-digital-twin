/**
 * The words of the plant calendar: dates ("Fri, 30 Oct"), numbers ("3,142"). The screens, the Excel
 * file and Claude's doors use the same words. Also the old Georgian words, for saved events and for
 * people who still type them.
 */
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAYS_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
export const WEEKDAYS_MID = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parts = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() };
};

/**
 * "30 Oct"; with `weekday` "Fri, 30 Oct"; with `long` "Friday, 30 October"; the year is added
 * when asked, or when it is not this year (`thisYear`, default: the year of today).
 */
export function formatDate(iso: string, opts: { weekday?: boolean; long?: boolean; year?: boolean; thisYear?: number } = {}): string {
  const p = parts(iso);
  const month = (opts.long ? MONTHS : MONTHS_SHORT)[p.m]!;
  const year = opts.year || p.y !== (opts.thisYear ?? new Date().getUTCFullYear()) ? ` ${p.y}` : '';
  const wd = opts.weekday ? `${(opts.long ? WEEKDAYS : WEEKDAYS_MID)[p.wd]}, ` : '';
  return `${wd}${p.d} ${month}${year}`;
}

/** "3,142". */
export const formatN = (n: number) => Math.round(n).toLocaleString('en-US');

const dayCount = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** "1 day late" / "on time". */
export const lateWords = (late: number | null) => (late == null ? '' : late > 0 ? `${dayCount(late)} late` : 'on time');

/** "+2 days" / "−1 day" / "same". */
export const moveWords = (days: number | null) => (days == null ? '' : days === 0 ? 'same' : `${days > 0 ? '+' : '−'}${dayCount(Math.abs(days))}`);

/** The Buildable projects' old Georgian short names: saved events hold them, and the client's Excel files use them. */
const PROJECT_WORDS = new Map([
  ['ნიკორა', 'Nikora'],
  ['ფონიჭალა', 'Ponichala'],
  ['ფონიჭალა (ძველი ვერსია)', 'Ponichala (old version)'],
]);

/** A project's name in English when it is one of the known ones; any other name as it is. */
export const projectWord = (name: string) => PROJECT_WORDS.get(name.trim()) ?? name;

/** A project's name for matching: ფონიჭალა and Ponichala are the same project. */
export const nameKey = (name: string) => projectWord(name).trim().toLowerCase();

/** The reasons in their old Georgian words: a site's saved reason is free text. */
const REASON_WORDS = new Map([
  ['ქარი', 'Wind'],
  ['ნახაზი', 'Drawing'],
  ['დენი', 'Power'],
  ['მასალა', 'Material'],
  ['სხვა', 'Other'],
]);

/** A reason in English when it is one of the known ones; any other text as it is. */
export const reasonWord = (r: string | undefined) => (r === undefined ? r : (REASON_WORDS.get(r.trim()) ?? r));
