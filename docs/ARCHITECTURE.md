# Architecture

A clickable prototype of a precast concrete factory twin, styled like a strategy game.
Everything runs in the browser. **All data is sample data** and the UI must say so.

Stack: Vite, React 18, TypeScript (strict), three + @react-three/fiber 8 + @react-three/drei 9, zustand 4, vitest, Playwright (screenshots only). Icons: `lucide-react`. Font: Inter (`@fontsource/inter`, already imported in `main.tsx`). `clsx` for class names.

```
npm run dev        # http://localhost:5173
npm run typecheck  # tsc --noEmit
npm test           # vitest run
npm run build      # typecheck + vite build
npm run screenshot -- http://localhost:5183   # needs a running dev server; writes docs/screenshots/
```

## Data flow

```
src/data/samplePlant.ts  (FactoryDef + Scenarios, static)
          |
          v
src/sim   createSim(factory, scenario, seed) -> Sim { step(min), snapshot() }
          runScenario(factory, scenario, days, seed) -> ScenarioResult   (headless)
          |
          v
src/store/useTwinStore.ts  (zustand: sim, snapshot, play/speed, selection, hover, draft, comparison)
          |                      ^
          v                      | select / hover / setSpeed / updateDraft / runComparison
src/scene (3D, reads snapshot)   src/ui (HUD cards, reads snapshot + factory)
```

`useSimTicker()` (mounted once in `App`) runs a `requestAnimationFrame` loop: each frame it calls
`sim.step(realSeconds * speed)`. The 3D scene animates from the newest frame (`liveSnapshot()`);
the store's `snapshot`, which the HUD renders, is published about 7 times a second. `speed` is
**sim-minutes per real second**, one of `SPEEDS = [1, 10, 60, 300]`. While paused the canvas renders
on demand only.

Performance (see `src/scene/quality.ts`): the GPU cost is mostly per pixel, so the scene caps the
pixel ratio (High: up to 1.5x and about 3.7 M device pixels; Medium: 1x; Low: 1x and no sun
shadows) and replaces three's 17-tap PCF shadow filter with a 4-tap bilinear one. The Graphics
setting (Auto / High / Low, in the legend popover, or `?graphics=high|low` in the URL) is kept in
localStorage; Auto steps down while frames stay under ~48 fps. What-if runs (`runComparison`) go
through `src/sim/runAsync.ts`, which runs `runScenarioAvg` in Web Workers, so the UI never freezes.
In a production build the dev hooks (`window.__twin`, `window.__twinThree`) need `?debug` in the URL.

## Contracts (`src/types/factory.ts`)

Units: time in **sim minutes** (`t = 0` is Day 1 00:00), distance in **metres**. three.js world:
Y up, floor is the XZ plane, north = -z, east = +x. `Footprint` is centred `{x, z, w (along x), d (along z)}`.

- **FactoryDef**: `stations[]`, `cranes[]`, `molds[]`, `crews[]`, `trucks[]`, `batchingPlant`,
  `projects[]`, `pieceTypes` (dims, weight, concrete, mold kind), `shifts`, `demand`, `layout`.
- **StationDef**: `id, name, kind (StageKind), step, description, footprint, queueAt, capacity,
  cycle {minutes per piece type, cv}, steamCycle?, parts?, dropAt?, crews, workersPerCrew, equipment[],
  needsMold?, needsCrane?, usesConcrete?, defectRate?, breakdown?, costPerPiece?`.
  The seven numbered steps of the real process (`STAGE_ORDER`): 1 receiving (Receiving & sorting)
  -> 2 cutting (Cutting & bending) -> 3 cage (Cage assembly) -> 4 intoMold (Into mold: clean & oil
  the mold, cage in, embeds) -> 5 pouring -> 6 curing -> 7 stacking (Out & stacking: demold, crane
  lift, carry out, stack in the yard). Station ids equal their kind in the sample plant. The yard
  and the trucks are the end of the flow, not numbered steps: `PieceStage` adds `stacked` (in the
  yard) and `shipping` (loading / on a truck) before `delivered`.
- **CraneDef**: `runway {xMin, xMax, zMin, zMax, height}` (bridge moves along x, hook along z),
  `serves[]` station ids, `capacityT, speedMPerMin, hookMinutes, home`.
- **MoldDef** (`kind`: tiltingTable, slabBed, beamMold, columnMold, stairMold), **CrewDef**,
  **TruckDef**, **BatchingPlantDef** (`footprint, deliveryPoint`), **ProjectDef** (`travelMinutes`).
- **FactoryLayout**: `bounds, hall (+height), yard, moldStore, yardSlots[], truckBay,
  truckParking[], siteExit, roads[][], flowPath[], moldReturnPath[], rebarDock?, doors[]`.
  `FactoryDef` also has `truckLoading?` (strapping a piece on a truck) and `rebarDeliveries?`
  (rebar trucks unloading at step 1).
- **Scenario** (what-if knobs): `molds per kind, hallCranes, yardCranes, crews per station,
  shiftsPerDay, steamCuring, trucks, demandPerDay, breakdowns`.
- **Piece**: `id, mark ("WP-0142"), type, orderId, projectId, releasedAt, dueAt, stage, status,
  stationId?, moldId?, craneId?, truckId?, progress 0..1, pos {x,y,z}, rotY?, defect?, late,
  history[] {stage, stationId, enteredAt, startedAt, finishedAt}`.
- **SimSnapshot**: `t, day, minuteOfDay, shiftActive, pieces[], stations{id: StationState},
  cranes{}, molds{}, crews{}, trucks{}, batching, kpis, bottleneck, events[], yard?[] (stacked piece
  ids), rebarDelivery?`.
  - StationState: `status (idle|working|blocked|starved|down|offShift), queue[], active[], slots,
    utilization, avgWaitMin, processedToday, defectsToday, queueAlert (ok|warn|critical), note?`.
  - CraneState: `x, z, hookY, status, task? {kind, pieceId, from, to, progress},
    carryingPieceId?, utilization, liftsToday, enabled`.
  - TruckState: `status (parked|loading|enRoute|atSite|returning), pos, heading, onSite, eta,
    pieceIds, loadT, progress, projectId`.
  - Kpis: `finishedToday, deliveredToday, targetPerDay, onTimePct, wip, inYard,
    avgLeadTimeHours, moldUtilization, craneUtilization, latePieces, concreteM3Today`.
  - Bottleneck: `stationId, reason (plain language), score`.
- **ScenarioResult**: `finishedPerDay[], piecesFinished, piecesDelivered, throughputPerDay,
  onTimePct, avgLeadTimeHours, avgWip, stationUtilization{}, bottleneckShare{},
  bottleneckStationId, moldUtilization, craneUtilization, truckTrips, runtimeMs`.
- **Selection** `{kind: station|crane|mold|crew|truck|batchingPlant|piece, id}`.

Snapshots are fresh objects; never mutate them. Treat a snapshot as immutable.

## Shared helpers

- `src/lib/time.ts`: `formatClock`, `formatDayClock` ("Day 2 · 09:42"), `formatDuration`, `dayOf`,
  `minuteOfDay`, `isShiftActive`.
- `src/lib/theme.ts`: palette and status colours used by **both** the scene and the UI
  (`stationStatusColor`, `alertColor`, `moldStatusColor`, `craneStatusColor`, `truckStatusColor`,
  `pieceColor`, `stationStatusLabel`).
- `src/lib/rng.ts`: seeded PRNG (`createRng(seed)`), for deterministic sims.
- `src/styles/global.css`: CSS tokens (`--card`, `--accent`, `--ok`, `--warn`, `--bad`, ...),
  `.hud` overlay (pointer-events none, children re-enabled), `.card`, `.pill`.

## Folder ownership

| Folder | Owner | Notes |
|---|---|---|
| `src/sim/**` | **A** simulation | Replace the stub in `src/sim/index.ts`. Keep `createSim`, `runScenario` exports and `src/sim/contract.test.ts` passing. |
| `src/scene/**` | **B** 3D scene | `src/scene/Scene.tsx` default export is mounted by `App`. Replace the placeholder. |
| `src/ui/**` | **C** UI panels | `src/ui/Hud.tsx` default export is the overlay root. Replace the placeholder. Own CSS goes in `src/ui/`. |
| `src/types/**`, `src/store/**`, `src/lib/**`, `src/data/**` | shared | **Additive changes only** (new optional fields, new types/actions/helpers). Never rename/remove. |
| `package.json`, configs, `src/App.tsx`, `src/main.tsx`, `src/styles/global.css` | foundation | Do not edit. |

## Rules for parallel agents

1. Work only in your folder. Shared files: additive changes only, and keep them small.
   In `src/data/samplePlant.ts`, A may tune numbers (cycle times, capacities); B may adjust
   layout coordinates if a drawing needs it. Do not restructure the file.
2. **Never edit `package.json`** or run `npm install`. Every dependency is already installed.
3. **Never commit** (or push). The orchestrator commits.
4. Keep `npm run typecheck` and `npm test` green before you finish.
5. Use your own dev server port so you do not collide: A `5181`, B `5182`, C `5183`
   (`npx vite --port 5182 --strictPort`). Put screenshots in `screenshots/` (git-ignored).
6. All on-screen data is sample data: keep a visible "Sample data" label; site name
   "Sample precast plant"; no real company names, logos or branding.
7. Performance: read the newest frame in `useFrame` via `liveSnapshot()` when animating;
   subscribe with narrow selectors in React components. HUD panels that cover the scene carry
   `data-occlude="top|right|bottom"` so the camera frames the plant in the free space.
8. Code style: small typed modules, comments only where they help.

## Simulation behaviour

Fixed sub-steps of at most 1 sim minute; seeded random streams per concern, so what-if runs compare
fairly. The sim starts with finished stock in the yard and warms up to Day 3 09:00. Each day the
market orders `demandPerDay` pieces; the planner books each mold kind only up to ~1.3 days of what
the floor has been taking of it and turns the rest away, so the order book stays steady. Pieces flow
through the seven steps: 1 receiving & sorting (a rebar truck at 07:00 and 15:00 takes a receiving
crew while it is unloaded) -> 2 cutting & bending -> 3 cage assembly -> cage buffer -> 4 into mold
(mold claimed, cleaned and oiled, crane lifts the cage in, embeds) -> 5 pouring -> 6 curing (~10 h,
~7 h with steam; 30 rack places) -> 7 out & stacking (strip and check, ~4 % patched; the hall crane
lifts the piece onto the outbound cart, the crew carries it out and stacks it in the yard). Steps 1-3
each have their own crews, cycle times and queue, so any of them can become the bottleneck. From the
yard the gantry loads trucks: they ship full loads within 24 h of the due date, or when waiting for
the next delivery window would make a piece late. A started pour is finished in overtime; cranes
finish the lift in hand. On-time delivery is measured over every piece that came due in the window
(made or not), lead time from the order. Cranes, molds, crews, the batching plant and trucks are
shared and can break down. The bottleneck scores each limiting resource (each mold kind separately)
by on-shift busyness and pressure (orders turned away, waits); in the baseline it is the tilting
tables (wall panels), about 26 pieces a day. What-if runs average 3 seeds. See `src/sim/engine.ts`.
