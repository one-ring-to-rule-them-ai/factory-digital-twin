/**
 * The day-by-day flow (flow.ts) for the whole company: the plant's casts (the same in every flow),
 * and one flow per site, each with its own trucks and crane. The designs load on demand.
 */
import { useEffect, useMemo, useState } from 'react';
import type { ProjectData } from '@/data/projectData';
import { buildSiteFrom } from '@/data/sites';
import { buildFlow, buildFlows, setupOf, type Flow, type SiteInput } from './flow';
import { useGrafik } from './useGrafik';
import { usePlanOf } from './parts';

const loaded = new Map<string, ProjectData>();

/** A Buildable project's design: loaded when first asked for, and kept. */
const designs = new Map<string, Promise<ProjectData>>();
export function loadDesign(ref: string): Promise<ProjectData> {
  let d = designs.get(ref);
  if (!d) {
    d = loadData(ref);
    designs.set(ref, d);
  }
  return d;
}

async function loadData(ref: string): Promise<ProjectData> {
  if (ref === 'nikora') return (await import('@/data/projects/nikora.json')).default as unknown as ProjectData;
  if (ref === 'ponichala') return (await import('@/data/projects/ponichala.json')).default as unknown as ProjectData;
  if (ref === 'ponichala-a') return (await import('@/data/projects/ponichala-a.json')).default as unknown as ProjectData;
  throw new Error(ref);
}

/** Every Buildable project's site (once its design is loaded). */
export function useSites(): SiteInput[] {
  const projects = useGrafik((x) => x.state?.projects ?? []);
  const refs = projects.filter((p) => p.ref).map((p) => p.ref!);
  const [, bump] = useState(0);
  useEffect(() => {
    for (const r of refs)
      if (!loaded.has(r))
        void loadDesign(r).then((d) => {
          loaded.set(r, d);
          bump((n) => n + 1);
        });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refs.join(',')]);
  return useMemo(
    () =>
      projects
        .filter((p) => p.ref && loaded.has(p.ref))
        .map((p) => {
          const data = loaded.get(p.ref!)!;
          return { project: p.id, data, def: buildSiteFrom(p.ref!, data, { projectId: p.id }) };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, loaded.size],
  );
}

export interface Flows {
  /** The plant (casts, yard): the first site's flow, or one without a site. */
  plant: Flow;
  /** One per site, by project id. */
  sites: Map<string, { site: SiteInput; flow: Flow }>;
  /** Days there are to show (the longest flow). */
  last: number;
}

export function useFlows(): Flows | null {
  const s = useGrafik((x) => x.state);
  const plan = usePlanOf(s);
  const sites = useSites();
  return useMemo(() => {
    if (!s || !plan) return null;
    const setup = setupOf(s.setup, s.plant.rates);
    // One fleet for every site (flow.ts, buildFlows).
    const bySite = buildFlows(s, plan, setup, sites);
    const plant = [...bySite.values()][0]?.flow ?? buildFlow(s, plan, setup, null);
    const last = Math.max(plant.dates.length, ...[...bySite.values()].map((x) => x.flow.dates.length)) - 1;
    return { plant, sites: bySite, last };
  }, [s, plan, sites]);
}
