/// <reference lib="webworker" />
/** Runs headless what-if scenarios off the main thread, so the 3D view and the panels keep moving. */
import type { FactoryDef, Scenario } from '@/types/factory';
import { runScenarioAvg } from './run';

export interface WhatIfRequest {
  id: number;
  factory: FactoryDef;
  scenario: Scenario;
  days: number;
  seeds: number[];
}

self.onmessage = (e: MessageEvent<WhatIfRequest>) => {
  const { id, factory, scenario, days, seeds } = e.data;
  try {
    self.postMessage({ id, result: runScenarioAvg(factory, scenario, days, seeds) });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
