/** Plans from the server, by id (cached: a plan never changes once made). */
import { useEffect, useState } from 'react';
import type { StoredPlan } from './plans';
import { useCompany } from './useCompany';

const cache = new Map<string, Promise<StoredPlan>>();

export function fetchPlan(id: string): Promise<StoredPlan> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(`api/company/plans/${id}`).then((r) => {
      if (!r.ok) throw new Error(`plan ${id}: ${r.status}`);
      return r.json() as Promise<StoredPlan>;
    });
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}

/** A plan by id (null while loading, or with no id). */
export function usePlanById(id: string | null | undefined): StoredPlan | null {
  const [plan, setPlan] = useState<StoredPlan | null>(null);
  useEffect(() => {
    if (!id) return setPlan(null);
    let live = true;
    void fetchPlan(id).then(
      (p) => live && setPlan(p),
      () => live && setPlan(null),
    );
    return () => {
      live = false;
    };
  }, [id]);
  return plan && plan.id === id ? plan : null;
}

/** The plan in use now. */
export const useCurrentPlan = () => usePlanById(useCompany((s) => s.state?.plan?.id));
