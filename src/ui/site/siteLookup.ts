/** Plain words and colours for building sites (shared by the site rail, numbers and cards). */
import type { FactoryDef, SiteDef, SitePieceStage, SiteState } from '@/types/factory';
import { statusColor } from '@/lib/theme';
import { dayOf, formatClock, MIN_PER_DAY } from '@/lib/time';
import { sitePieceLabel, sitePiecePlural } from '@/data/sites';
import type { PillSpec } from '../lookup';

export const siteDef = (f: FactoryDef, id: string): SiteDef | undefined => f.sites?.find((s) => s.id === id);

export function parseSitePiece(id: string): { siteId: string; index: number } {
  const [siteId = '', i = '-1'] = id.split(':');
  return { siteId, index: Number(i) };
}

export const siteStageLabel: Record<SitePieceStage, string> = {
  planned: 'Not called off yet',
  ordered: 'Called off',
  inFactory: 'At the plant',
  onTruck: 'On the road',
  laydown: 'On the laydown',
  lifting: 'On the hook',
  installed: 'Installed',
};

export const siteStageColor: Record<SitePieceStage, string> = {
  planned: statusColor.off,
  ordered: statusColor.off,
  inFactory: '#6f6a62',
  onTruck: statusColor.info,
  laydown: statusColor.warn,
  lifting: statusColor.busy,
  installed: statusColor.ok,
};

export function sitePiecePill(stage: SitePieceStage, castInPlace: boolean): PillSpec {
  if (castInPlace && stage === 'lifting') return { label: 'Being cast', color: statusColor.busy };
  if (castInPlace && stage === 'planned') return { label: 'Cast on site', color: statusColor.off };
  return { label: siteStageLabel[stage], color: siteStageColor[stage] };
}

/** "Day 12 · 14:20". */
export const dayClock = (t: number) => `Day ${dayOf(t)} · ${formatClock(t)}`;

/** Forecast finish as "Day 31" and how far off it is ("in 12 d"). */
export function forecastWords(site: SiteState, now: number): { day: string; left: string } {
  if (site.complete >= 1) return { day: 'Done', left: '' };
  if (site.forecastAt === null) return { day: '—', left: 'no pace yet' };
  const days = (site.forecastAt - now) / MIN_PER_DAY;
  return { day: `Day ${dayOf(site.forecastAt)}`, left: days < 1 ? 'under a day' : `in ${Math.round(days)} d` };
}

export const kindWord = (kind: keyof typeof sitePieceLabel, n: number) =>
  n === 1 ? sitePieceLabel[kind].toLowerCase() : sitePiecePlural[kind];

/** "12.8 t", "1.21 t", "45 kg". */
export const weightWords = (t: number) => (t >= 10 ? `${t.toFixed(1)} t` : t >= 0.1 ? `${t.toFixed(2)} t` : `${Math.max(1, Math.round(t * 1000))} kg`);
