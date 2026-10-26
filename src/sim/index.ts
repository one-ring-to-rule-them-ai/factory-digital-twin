/**
 * Simulation of the sample precast plant. Public API (the contract in src/types/factory.ts):
 *   createSim(factory, scenario, seed?, opts?) -> Sim { step(minutes), snapshot() }
 *   runScenario(factory, scenario, days, seed?) -> ScenarioResult
 * See engine.ts for the model.
 */
import type { CreateSim, FactoryDef, Scenario, Sim } from '@/types/factory';
import { PrecastSim, type SimOptions } from './engine';

export type { SimOptions } from './engine';
export { PrecastSim } from './engine';
export { mergeResults, runScenario, runScenarioAvg } from './run';

export const createSim: CreateSim & ((f: FactoryDef, s: Scenario, seed?: number, opts?: SimOptions) => Sim) = (
  factory,
  scenario,
  seed = 1,
  opts?: SimOptions,
) => new PrecastSim(factory, scenario, seed, opts);
