/**
 * A project's 3D design and elements, loaded on demand and kept; and what each element's day is,
 * worked out from the state on screen (the open draft included, so a draft shows in the 3D).
 */
import { useEffect, useMemo, useState } from 'react';
import type { ProjectData } from '@/data/projectData';
import { elementIndex, planElements, type ElementIndex, type ProjectElementPlan } from './elements';
import { grafikPlan, withDraft, type GrafikProject, type GrafikState } from './model';
import { sequenceOf } from './sequence';
import { loadDesign } from './useFlows';

export interface Model {
  ref: string;
  data: ProjectData;
  idx: ElementIndex;
}

export function useModel(p: Pick<GrafikProject, 'id' | 'ref'> | undefined, s: Pick<GrafikState, 'sequences'>): Model | null {
  const ref = p?.ref;
  const [data, setData] = useState<{ ref: string; data: ProjectData } | null>(null);
  useEffect(() => {
    if (!ref) return;
    let on = true;
    void loadDesign(ref).then((d) => on && setData({ ref, data: d }));
    return () => {
      on = false;
    };
  }, [ref]);
  const seq = p ? sequenceOf(s, p.id) : null;
  const key = JSON.stringify(seq);
  return useMemo(() => (ref && seq && data?.ref === ref ? { ref, data: data.data, idx: elementIndex(ref, data.data, seq) } : null), [ref, data, key]);
}

/** The state with the open draft in, and its plan. */
export function useShown(s: GrafikState) {
  return useMemo(() => {
    const state = withDraft(s);
    return { state, plan: grafikPlan(state) };
  }, [s]);
}

export function useElementPlan(s: GrafikState, p: GrafikProject | undefined, model: Model | null): ProjectElementPlan | null {
  const { state, plan } = useShown(s);
  return useMemo(() => (p && model ? planElements(state, p, model.idx, plan) : null), [state, plan, p?.id, model]);
}
