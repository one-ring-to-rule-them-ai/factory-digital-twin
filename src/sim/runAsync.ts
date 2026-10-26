/**
 * `runScenarioAvg` in a Web Worker. Each call gets its own worker from a small pool, so a what-if
 * and its baseline run in parallel and the main thread never freezes. Falls back to running
 * inline where workers are missing (tests) or fail.
 */
import type { FactoryDef, Scenario, ScenarioResult } from '@/types/factory';
import { runScenarioAvg } from './run';
import type { WhatIfRequest } from './whatif.worker';

const POOL_SIZE = 2;
const pool: Worker[] = [];
let next = 0;
let nextId = 1;
let broken = false;

function worker(): Worker | null {
  if (broken || typeof Worker === 'undefined') return null;
  try {
    if (pool.length < POOL_SIZE) pool.push(new Worker(new URL('./whatif.worker.ts', import.meta.url), { type: 'module' }));
    return pool[next++ % pool.length]!;
  } catch {
    broken = true;
    return null;
  }
}

const inline = (factory: FactoryDef, scenario: Scenario, days: number, seeds: number[]) =>
  new Promise<ScenarioResult>((resolve) => setTimeout(() => resolve(runScenarioAvg(factory, scenario, days, seeds)), 0));

export function runScenarioAvgAsync(factory: FactoryDef, scenario: Scenario, days: number, seeds: number[]): Promise<ScenarioResult> {
  const w = worker();
  if (!w) return inline(factory, scenario, days, seeds);
  const id = nextId++;
  return new Promise((resolve) => {
    const done = (fallback: boolean, result?: ScenarioResult) => {
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
      if (fallback) resolve(inline(factory, scenario, days, seeds));
      else resolve(result!);
    };
    const onMessage = (e: MessageEvent<{ id: number; result?: ScenarioResult; error?: string }>) => {
      if (e.data.id !== id) return;
      done(!e.data.result, e.data.result);
    };
    const onError = () => {
      broken = true;
      done(true);
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    try {
      const msg: WhatIfRequest = { id, factory, scenario, days, seeds };
      w.postMessage(msg);
    } catch {
      done(true);
    }
  });
}
