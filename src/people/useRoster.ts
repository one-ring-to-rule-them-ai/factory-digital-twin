/** The roster for the live plant (its shifts) and the user's People & cost edits, built once per change. */
import { useTwinStore } from '@/store/useTwinStore';
import type { FactoryDef } from '@/types/factory';
import { usePeople } from './usePeople';
import { buildRoster, type Person } from './roster';
import type { Edits } from './labour';

let memo: { f: FactoryDef; shifts: number; edits: Edits; roster: Person[] } | null = null;

/** The roster for a plant, its shifts per day and the edits (the last one is kept). */
export function rosterFor(f: FactoryDef, shifts: number, edits: Edits): Person[] {
  if (!memo || memo.f !== f || memo.shifts !== shifts || memo.edits !== edits) memo = { f, shifts, edits, roster: buildRoster(f, shifts, edits) };
  return memo.roster;
}

/** The roster as the app runs now (outside React). */
export const currentRoster = () => {
  const s = useTwinStore.getState();
  return rosterFor(s.factory, s.scenario.shiftsPerDay, usePeople.getState().edits);
};

export function useRoster(): Person[] {
  const factory = useTwinStore((s) => s.factory);
  const shifts = useTwinStore((s) => s.scenario.shiftsPerDay);
  const edits = usePeople((s) => s.edits);
  return rosterFor(factory, shifts, edits);
}

export const personById = (roster: Person[], id: string) => roster.find((p) => p.id === id);
