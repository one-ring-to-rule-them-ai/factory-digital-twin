/** A worker thread that runs the calculator's simulations (one policy from a moment of the world). */
import { parentPort } from 'node:worker_threads';
import { simulateFrom, type PlanFrom } from '@/plan/fromNow';
import type { Policy } from '@/plan/planner';

parentPort?.on('message', (m: { id: number; from: PlanFrom; policy: Policy | null }) => {
  try {
    parentPort!.postMessage({ id: m.id, result: simulateFrom(m.from, m.policy) });
  } catch (err) {
    parentPort!.postMessage({ id: m.id, error: String((err as Error)?.stack ?? err) });
  }
});
