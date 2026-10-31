/**
 * Shared colours so the 3D scene and the UI panels agree. "Concrete & orange": warm concrete greys,
 * charcoal steel, safety orange as the one signature colour.
 *
 * Colour meaning, everywhere:
 *   orange  active / working / selected (attention)
 *   ochre   waiting / backing up
 *   red     problem: blocked, down, late, the bottleneck
 *   green   done / free / fine
 *   grey    idle / off shift
 *   steel   curing (time passing), moving / on the road
 */

export const palette = {
  /** Background behind the site (also the canvas clear colour). */
  ground: '#d9d4cc',
  concrete: '#cdc8bf',
  concreteDark: '#a8a298',
  concreteLight: '#e6e2db',
  steel: '#7c7a76',
  steelLight: '#b4b0a9',
  charcoal: '#3a3835',
  orange: '#ee6a1f',
  safetyYellow: '#efb917',
  ink: '#1f1d1a',
  inkMuted: '#6f6a62',
  paper: '#f6f4f0',
  tree: '#8ea97d',
  treeDark: '#748f66',
} as const;
