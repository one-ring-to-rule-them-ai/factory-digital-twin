/**
 * A project's 3D design and elements, loaded on demand and kept; and what each element's day is,
 * worked out from the state on screen (the open draft included, so a draft shows in the 3D).
 */
import { useEffect, useMemo, useState } from 'react';
import { projectData, type ProjectData } from '@/data/projectData';
import { elementIndex, planElements, type ElementIndex, type ProjectElementPlan } from './elements';
import { grafikPlan, withDraft, type GrafikProject, type GrafikState } from './model';

export interface Model {
  ref: string;
  data: ProjectData;
  idx: ElementIndex;
}

const models = new Map<string, Promise<Model>>();

function load(ref: string): Promise<Model> {
  let m = models.get(ref);
  if (!m) {
    m = (async () => {
      const data = projectData[ref] ?? (ref === 'nikora' ? ((await import('@/data/projects/nikora.json')).default as unknown as ProjectData) : null);
      if (!data) throw new Error(ref);
      return { ref, data, idx: elementIndex(ref, data) };
    })();
    models.set(ref, m);
  }
  return m;
}

export function useModel(ref: string | null | undefined): Model | null {
  const [model, setModel] = useState<Model | null>(null);
  useEffect(() => {
    if (!ref) return;
    let on = true;
    void load(ref).then((x) => on && setModel(x));
    return () => {
      on = false;
    };
  }, [ref]);
  return ref && model?.ref === ref ? model : null;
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
