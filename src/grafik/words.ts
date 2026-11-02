/**
 * Georgian words for the plant calendar: dates ("პარ, 30 ოქტ"), numbers ("3,142"). The screens,
 * the Excel file and Claude's doors use the same words.
 */
export const MONTHS = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
export const MONTHS_SHORT = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];
export const WEEKDAYS = ['კვირა', 'ორშაბათი', 'სამშაბათი', 'ოთხშაბათი', 'ხუთშაბათი', 'პარასკევი', 'შაბათი'];
export const WEEKDAYS_SHORT = ['კვ', 'ორ', 'სა', 'ოთ', 'ხუ', 'პა', 'შა'];
export const WEEKDAYS_MID = ['კვი', 'ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ'];

const parts = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() };
};

/**
 * "30 ოქტ"; with `weekday` "პარ, 30 ოქტ"; with `long` "პარასკევი, 30 ოქტომბერი"; the year is added
 * when asked, or when it is not this year (`thisYear`, default: the year of today).
 */
export function formatKa(iso: string, opts: { weekday?: boolean; long?: boolean; year?: boolean; thisYear?: number } = {}): string {
  const p = parts(iso);
  const month = (opts.long ? MONTHS : MONTHS_SHORT)[p.m]!;
  const year = opts.year || p.y !== (opts.thisYear ?? new Date().getUTCFullYear()) ? ` ${p.y}` : '';
  const wd = opts.weekday ? `${(opts.long ? WEEKDAYS : WEEKDAYS_MID)[p.wd]}, ` : '';
  return `${wd}${p.d} ${month}${year}`;
}

/** "3,142". */
export const formatN = (n: number) => Math.round(n).toLocaleString('en-US');

/** "1 დღით გვიან" / "ვადაშია". */
export const lateWords = (late: number | null) => (late == null ? '' : late > 0 ? `${late} დღით გვიან` : 'ვადაშია');

/** "+2 დღე" / "−1 დღე" / "იგივე". */
export const moveWords = (days: number | null) => (days == null ? '' : days === 0 ? 'იგივე' : `${days > 0 ? '+' : '−'}${Math.abs(days)} დღე`);

/** The name the English screens used for formatKa. */
export const formatDate = formatKa;
