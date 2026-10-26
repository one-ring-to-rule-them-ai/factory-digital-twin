/// <reference lib="webworker" />
/** Runs planner simulations off the main thread, so the map, the 3D view and the panels keep moving. */
import { simulate, type PlanSetup, type Policy } from './planner';

export interface PlanRequest {
  id: number;
  setup: PlanSetup;
  policy: Policy | null;
}

self.onmessage = (e: MessageEvent<PlanRequest>) => {
  const { id, setup, policy } = e.data;
  try {
    self.postMessage({ id, result: simulate(setup, policy) });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
