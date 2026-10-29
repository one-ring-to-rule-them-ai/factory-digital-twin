# Real project data (read-only export)

Four real precast buildings (and an earlier version of one), exported from **Buildable** (the precast design tool) so the site view
has something true to erect:

| File | Project | Source id | Revision | Pieces | Size (x × y × z) |
|---|---|---|---|---|---|
| `movie-studio.json` | Movie Studio | `1dd8644e948e` | 26 | 718 | 99.5 × 39.5 × 14.0 m |
| `maxima.json` | Maxima | `7ec7238ba46f` | 1012 | 644 | 72.5 × 83.5 × 13.0 m |
| `nikora.json` | Domusi Nikora | `da0a9a79133d` | 24 | 3142 | 147.6 × 298.2 × 20.4 m |
| `ponichala.json` | Ponichala | `aa25401abb07` | 112 | 3136 | 355.0 × 125.2 × 24.5 m |
| `ponichala-a.json` | ponichala a (an earlier version) | `a0db05472f83` | 47 | 3181 | — |

**How it was made.** Read-only: the project document, its stored parts (`project_v4_parts`) and the
elements it places (`elements_v4`) were read with `find` only and saved locally
(`scripts/projects-export/fetch.py`). Everything after that ran offline, with the network and the
live database disabled, using Buildable's own code: `piece_spec` replays each piece's ops on its
element, `_placement_frame` gives its world placement (`scripts/projects-export/export.py`). Nothing
was written to the database. `preview.py` draws plan / side / end views for a quick check.

**What is in a file.** Units are metres, z up, x / y in plan as in the project.

- `grid` (axis names and positions), `levels`, `bounds` (world box of the whole building).
- `shapes`: each distinct casting as a loft — `sections[]` of `{x, pts[[y, z]]}` in the piece's own
  frame (x along the member, y across, z up the section), `size` (local box) and `volumeM3`.
- `pieces`: `id`, `mark`, `kind`, `material`, `element`, `shape`, `origin` and `R` (3×3 rotation,
  row-major: world = origin + R · local), `centre`, `box`, `weightT`, `restsOn` (ids of the pieces
  it stands or bears on), `stage` (0 = on the ground, else 1 + the highest stage it rests on),
  `restsInferred` / `castInPlace` when set.

**What is approximate.**

- `kind` is a small set read from the element (`footing, column, roofBeam, gutter, purlin, beam,
  groundBeam, wall, slab, girt, steelColumn, steelBeam, plate`). Maxima reuses its footing casting as
  a generic box for walls (`W-`), ground slabs (`S-`) and steel plates / pads; those are read by
  their mark and size.
- `weightT` = loft volume, minus pockets and hollow cores along the member, × 2.5 t/m³ (concrete)
  or 7.85 t/m³ (steel). Small cross holes are ignored. Rebar is not counted separately.
- `restsOn` comes from the project's connections (`stands_on`, `bears_on`). Pieces with none
  (mostly steel girts and plates) get it from geometry: the touching pieces one erection rank lower
  (`restsInferred: true`).
- `castInPlace: true` marks walls and slabs too big to be one precast piece (70-98 m walls,
  11 × 23 m ground slabs), and Ponichala's bored piles, pile caps, pedestals and foundation beams.
  The twin builds them on site instead of in the factory.
