/**
 * The two real precast buildings exported read-only from Buildable (see projects/README.md).
 * Units: metres, z up, x / y in plan as in the design.
 */
import movieStudioJson from './projects/movie-studio.json';
import maximaJson from './projects/maxima.json';
import type { SitePieceKind } from '@/types/factory';

export interface ProjectShape {
  id: string;
  element: string;
  name: string;
  /** Loft in the piece's own frame: x along the member, [y across, z up the section]. */
  sections: { x: number; pts: [number, number][] }[];
  size: [number, number, number];
  volumeM3: number;
}

export interface ProjectPiece {
  id: string;
  mark: string;
  kind: SitePieceKind;
  material: 'concrete' | 'steel';
  element: string;
  shape: string;
  /** world = origin + R · local (R row-major 3x3). */
  origin: [number, number, number];
  R: number[];
  centre: [number, number, number];
  box: [number, number, number];
  weightT: number;
  restsOn: string[];
  restsInferred?: boolean;
  castInPlace?: boolean;
  stage: number;
}

export interface ProjectData {
  name: string;
  slug: string;
  source: { system: string; collection: string; id: string; revision: number; exportedAt: string; readOnly: boolean };
  units: string;
  bounds: [number, number, number, number, number, number];
  grid: { x: { name: string; pos: number }[]; y: { name: string; pos: number }[] };
  levels: { id: string; name: string; elevation: number }[];
  shapes: ProjectShape[];
  pieces: ProjectPiece[];
}

export const projectData: Record<string, ProjectData> = {
  'movie-studio': movieStudioJson as unknown as ProjectData,
  maxima: maximaJson as unknown as ProjectData,
};
