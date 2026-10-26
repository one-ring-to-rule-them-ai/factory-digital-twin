/**
 * Where the plant and the places it delivers to are on the map. These are SAMPLE coordinates in
 * Georgia (around Rustavi and Tbilisi), picked so the distances roughly match each project's label.
 * Change them here, or drag the pins on the map ("Move pins"): moved pins are kept in this browser.
 *
 * Coordinates are [latitude, longitude], as Google Maps shows them (right-click a place to copy).
 */
import { create } from 'zustand';

export type LatLng = readonly [lat: number, lng: number];

/** Id of the plant's own pin. Every other pin is a ProjectDef id. */
export const PLANT_PIN = 'plant';

export const DEFAULT_LOCATIONS: Record<string, LatLng> = {
  [PLANT_PIN]: [41.548, 45.005],
  'site-movie-studio': [41.689, 44.896],
  'site-maxima': [41.642, 44.93],
  'p-riverside': [41.597, 44.893],
  'p-hilltop': [41.735, 44.78],
  'p-logistics': [41.842, 44.728],
  'p-school': [41.571, 45.07],
};

const STORAGE_KEY = 'pourline.locations.v1';

function loadSaved(): Record<string, LatLng> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LatLng>) : {};
  } catch {
    return {};
  }
}

function save(moved: Record<string, LatLng>) {
  try {
    if (Object.keys(moved).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(moved));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked (private window): moves last until reload.
  }
}

interface GeoState {
  /** Pins moved on the map, by id (on top of DEFAULT_LOCATIONS). */
  moved: Record<string, LatLng>;
  move(id: string, at: LatLng): void;
  resetAll(): void;
}

export const useGeo = create<GeoState>()((set, get) => ({
  moved: loadSaved(),
  move: (id, at) => {
    const moved = { ...get().moved, [id]: [round(at[0]), round(at[1])] as const };
    save(moved);
    set({ moved });
  },
  resetAll: () => {
    save({});
    set({ moved: {} });
  },
}));

const round = (v: number) => Math.round(v * 1e5) / 1e5;

/** Where a pin is now (moved, else default). Unknown ids get a spot near the plant. */
export function locationOf(id: string, moved: Record<string, LatLng> = useGeo.getState().moved): LatLng {
  const at = moved[id] ?? DEFAULT_LOCATIONS[id];
  if (at) return at;
  const p = moved[PLANT_PIN] ?? DEFAULT_LOCATIONS[PLANT_PIN]!;
  return [p[0] + 0.05, p[1] - 0.05];
}

/** Straight-line distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r;
  const dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
