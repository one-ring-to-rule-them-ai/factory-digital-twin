/**
 * `simulate` in a pool of Web Workers, so the planner can try many plans at once without freezing
 * the screen. Falls back to running inline where workers are missing (tests) or fail.
 */
import { simulate, type PlanOutcome, type PlanSetup, type Policy } from './planner';
import type { PlanRequest } from './plan.worker';

const POOL_SIZE = Math.max(1, Math.min(4, (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 2) - 1));
const pool: Worker[] = [];
let next = 0;
let nextId = 1;
let broken = false;

function worker(): Worker | null {
  if (broken || typeof Worker === 'undefined') return null;
  try {
    if (pool.length < POOL_SIZE) pool.push(new Worker(new URL('./plan.worker.ts', import.meta.url), { type: 'module' }));
    return pool[next++ % pool.length]!;
  } catch {
    broken = true;
    return null;
  }
}

const inline = (setup: PlanSetup, policy: Policy | null) =>
  new Promise<PlanOutcome>((resolve) => setTimeout(() => resolve(simulate(setup, policy)), 0));

export function simulateAsync(setup: PlanSetup, policy: Policy | null): Promise<PlanOutcome> {
  const w = worker();
  if (!w) return inline(setup, policy);
  const id = nextId++;
  return new Promise((resolve) => {
    const done = (result?: PlanOutcome) => {
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
      resolve(result ?? inline(setup, policy));
    };
    const onMessage = (e: MessageEvent<{ id: number; result?: PlanOutcome }>) => {
      if (e.data.id === id) done(e.data.result);
    };
    const onError = () => {
      broken = true;
      done();
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    try {
      const msg: PlanRequest = { id, setup, policy };
      w.postMessage(msg);
    } catch {
      done();
    }
  });
}
