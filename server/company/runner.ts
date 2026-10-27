/**
 * Runs the calculator's simulations: in a pool of worker threads when the built worker is there
 * (dist-agent/planWorker.mjs, next to the server), else inline (tests, `npm run agent` from source).
 */
import { existsSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { simulateFrom, type PlanFrom } from '@/plan/fromNow';
import type { Policy } from '@/plan/planner';

export type Simulate = (from: PlanFrom, policy: Policy | null) => Promise<ReturnType<typeof simulateFrom>>;

const tick = () => new Promise<void>((r) => setImmediate(r));

export const inlineSimulate: Simulate = async (from, policy) => {
  await tick();
  return simulateFrom(from, policy);
};

/** A pool of `size` workers; jobs wait for a free one. */
export function poolSimulate(file: string, size = Math.max(1, Math.min(3, cpus().length - 1))): Simulate {
  type Job = { id: number; from: PlanFrom; policy: Policy | null; resolve: (r: never) => void; reject: (e: Error) => void };
  const idle: Worker[] = [];
  const queue: Job[] = [];
  const busy = new Map<Worker, Job>();
  let seq = 0;
  const pump = () => {
    while (idle.length && queue.length) {
      const w = idle.pop()!;
      const job = queue.shift()!;
      busy.set(w, job);
      w.postMessage({ id: job.id, from: job.from, policy: job.policy });
    }
  };
  for (let i = 0; i < size; i++) {
    const w = new Worker(file);
    w.unref();
    w.on('message', (m: { result?: never; error?: string }) => {
      const job = busy.get(w);
      busy.delete(w);
      idle.push(w);
      if (job) m.error ? job.reject(new Error(m.error)) : job.resolve(m.result!);
      pump();
    });
    idle.push(w);
  }
  return (from, policy) =>
    new Promise((resolve, reject) => {
      queue.push({ id: ++seq, from, policy, resolve: resolve as (r: never) => void, reject });
      pump();
    });
}

/** The pool if the built worker sits next to this file, else inline. */
export function defaultSimulate(): Simulate {
  const file = fileURLToPath(new URL('./planWorker.mjs', import.meta.url));
  return existsSync(file) ? poolSimulate(file) : inlineSimulate;
}
