# Architecture

A clickable prototype of a precast concrete factory twin, styled like a strategy game. Working name:
**Pourline**. Everything runs in the browser. **All plant data is sample data** and the UI must say so;
the two building sites erect real buildings exported read-only from Buildable (`src/data/projects/`).

Stack: Vite, React 18, TypeScript (strict), three + @react-three/fiber 8 + @react-three/drei 9, zustand 4, vitest, Playwright (screenshots only). Icons: `lucide-react`. Fonts: Inter 400-900 (`@fontsource/inter`, imported in `main.tsx`) for text and big numbers, the system monospace (`--mono`) for codes, times and counts. `clsx` for class names.

```
npm run dev        # http://localhost:5173
npm run typecheck  # tsc --noEmit
npm test           # vitest run
npm run build      # typecheck + vite build
npm run screenshot -- http://localhost:5195   # needs a running dev server; writes docs/screenshots/ (SHOT_GPU=1: real GPU)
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
src/scene (3D, reads snapshot)   src/ui (HUD panels, reads snapshot + factory)
```

`useSimTicker()` (mounted once in `App`) runs a `requestAnimationFrame` loop: each frame it calls
`sim.step(realSeconds * speed)`. The 3D scene animates from the newest frame (`liveSnapshot()`);
the store's `snapshot`, which the HUD renders, is published about 7 times a second. `speed` is
**sim-minutes per real second**, one of `SPEEDS = [1, 10, 60, 300]`. While paused the canvas renders
on demand only.

Performance: the scene uses flat-shaded Lambert materials and **no real-time shadow maps**. The
static models' shadows are baked once into the floor (`src/scene/bakedShadows.ts`: models inside
`<group userData={{ bake: true }}>` are projected along the sun onto a small texture, blurred, and used
as the floor's AO map); trucks and cranes carry soft blob shadows (`BlobShadow`). `MergeStatic`
(`src/scene/primitives.tsx`) bakes the plain meshes inside it into one mesh per material and hides the
originals (they still take clicks), for static props and the rigid parts of trucks and cranes. What
is left of the GPU cost is per pixel, so the Graphics setting (Auto / High / Low, in the legend
popover, or `?graphics=high|low` in the URL; kept in localStorage) only sets the pixel ratio
(`src/scene/quality.ts`): High up to 1.5x within about 3.7 M device pixels, Medium 1x (1.25x on
phones), Low 1x or less on huge canvases. Auto starts at High (Medium on phones), steps down while
frames stay under ~48 fps and back up while they are smooth. What-if runs (`runComparison`) go
through `src/sim/runAsync.ts`, which runs `runScenarioAvg` in Web Workers, so the UI never freezes.
In a production build the dev hooks (`window.__twin`, `window.__twinThree`) need `?debug` in the URL.

## Company model (server)

Everything that happens is an event; the company's state is built from the events. One source of
truth on the server, every screen reads it.

```
src/company/types.ts      event types (EventData), CompanyEvent, CompanyState
src/company/model.ts      buildState(events): the pure fold; dayStart / worldDay (days turn at 05:00)
src/company/useCompany.ts the app's copy: load() from the server, add(events) to change it
server/company/store.ts   SQLite (better-sqlite3, one file: $POURLINE_DB, default ~/.pourline/company.db)
server/company/api.ts     state, events, start, world (spec), simulate, plan, plans/:id(/apply), projects
```

**The world** (`src/company/world.ts`): the sample plant and both real sites run by the simulator
from Day 1 (empty factory, sites closed until their project comes in). It is a pure function of its
spec: seed, setup and decisions with times (`open` a site, put `plan`s in use, a `mold` breaks or is
back); the same spec plays out the same way on the server and in the app. Engine hooks:
`PrecastSim.openSite`, `setSitePlan`, `setMoldBroken`; `SiteRt.opened`, `SiteRt.plan`, `SiteRt.truck`.

**Test mode** (`server/company/companyWorld.ts`): the simulator plays the real world. `advance(days)`
runs the world day by day and writes the facts (`piece.cast`, `piece.made`, `piece.delivered`,
`piece.installed`, `project.finished`) and `clock.advanced`. The live world is rebuilt from the
decision events; after a restart `check()` rewrites the simulated facts if a new simulator version
plays the decisions differently.

**The calculator from now** (`src/plan/fromNow.ts`): `worldAt(from)` plays the world to now, a
candidate's site plans go into use there (`sitePlansFor`), and it runs until every open site is up,
so everything already made stays as it was. `planFromNow` tries the first plan, the just-in-time
candidates and, when plans are in use, `keepPolicies` (keep them, fit new projects in after them);
it picks by `planScore`: days late against customer dates, then the days each project takes added
up, then stock. Runs go to a pool of worker threads (`server/company/runner.ts`,
`dist-agent/planWorker.mjs`), inline in tests. Plans are kept in the `plans` table (`StoredPlan`:
site plans, the whole schedule, the old way, the events it comes with); `plan.applied` puts one
in use from now (only on the moment it was made from).

**Projects come in** (`src/company/NewProject.tsx`, opened by "+ Project" in the top bar or on the
map): pick one of the two projects exported from Buildable, give the customer's date (sample) and
see "what if we take it": `POST /drafts {kind: 'project'}` makes a draft (`draft.made`: per project
the finish day with the plan in use and with the draft, and a plain why). The what-if screen shows
the new project's ready date, each other project's date before -> after, one bar per project over
the weeks (dashed = now, solid = with the draft, customer dates flagged). Accept applies the plan
(with its `project.added`), Not now discards it. A new day or a plan applied drops every draft.

**The app plays the company's world** (`src/company/worldSync.ts`): it reads the world's spec
(`GET /world`), plays it to now in half-day slices (no freeze), and the twin store's live sim is
that world (`useTwinStore.world`; it steps in whole minutes through `World.runTo`, so decisions
apply at their times). Past now it goes on with the plan in use. New decisions after where the
app's world is are added to it; otherwise it is played again from Day 1. The map and the place
switch show only the sites whose project has come in. "Next day" (the SIMULATED tag) has the
simulator run the world one day on. The state is re-read every 3 s (`pollCompany`).

**The three plans** (`src/company/schedule.ts`, from a `StoredPlan`'s outcome): make (`castsOf`:
each mold, each day, which piece), deliver (`tripsOf`: each truck's trips, pieces and tonnes to which
site; from `SiteRt.truck` / `shippedAt`), assemble (`liftsOf`: each crane's pieces in order). The
calculator times all three in the simulation; the world follows them exactly (the app's world is
checked against the plan piece by piece). Trucks to a site with a plan wait up to `C.planHoldMin`
for a fuller load unless the crane needs the pieces sooner. Each plan keeps the full old-way
outcome from the same world (`StoredPlan.old`) to compare against.

**Factory plan screen** (`src/plan/PlanView.tsx`, top bar "Factory plan"): the plan in use
(`useCurrentPlan`, GET /plans/:id): the answer (each project's date vs the old way and the
customer's date), Make (the mold calendar), Deliver (the truck timeline), Assemble (progress plan vs
old way and pieces per crane per day), the Day plan (one day's list per lead: plant, transport, each
site; today by default) and mold use; People & cost as before. Past days are shaded, today is the
orange line.

**Claude with doors** (`server/agent.ts`, `server/company/doors.ts`, `bin/pourline`): the chat runs
full Claude Code (the `claude_code` system prompt with Pourline's context appended, like Buildable's
Project Studio agent) on the box's Claude login, in the repo (it may Read / Grep / Glob there).
Bash runs only doors: `pourline <door> [args] [--flags]`, one plain command (`parseDoorCommand`,
`plainCommand`: no pipes, chains, redirects or substitutions). The CLI posts to
`/api/company/doors` and prints JSON. Reading doors (state, projects, plan, day, find, molds,
events) and draft doors (add-project, replan [--first], break-mold, fix-mold) run freely; doors
that change the company (apply, discard, simulate) send an `approve` card to the chat and wait for
the user's Yes / No (`POST /api/agent/answer`). Changes are events with who `claude` and the
`--why`. A door's answer with a new draft opens it in the app; `show` opens a screen.

**Screens** (laptop first; screenshots in `docs/screenshots/company/`):
- Top bar (`src/ui/TopBar.tsx`): Pourline, tabs **Projects** (the map; a badge counts drafts) and
  **Factory plan**, the 3D places, the date with ‹ › and Today (`TimeNav`: `worldSync.showAt` moves
  the app's world to any time: past days are replayed (what happened), later days run on with the
  plan in use; everything on screen follows), SIMULATED with Next day, play / speed, + Project.
- Projects (`src/company/ProjectsPanel.tsx`, on the map): Needs you (drafts with Not now / Use this
  plan), each project (planned finish as the big number, on time or N days late against the
  customer's date, status, progress, pieces cast and installed, labour so far vs planned,
  `money.ts`), the plant, Since yesterday (`GET /feed`; a later day lists what the plan has).
  Click a project or the plant: the map flies in to its 3D view.
- Factory plan: drafts banner on top (`DraftBanner.tsx`: what Claude or the planner changed and
  why, the effect on each project, whether it goes to the owner; Use this plan / Compare /
  Discard). Compare shows the draft with the plan in use dashed (big plan bars and the mold
  calendar). Then the big plan (one bar per project over the weeks, customer dates flagged).
- The Claude box (`src/agent/ClaudeBox.tsx`): small, at the bottom of every screen, questions
  that fit the screen; using it opens the chat panel.

The agent server (`server/agent.ts`, pourline-agent.service) serves `/api/company/*` too. The app
may add only `CLIENT_EVENTS`; plans and the simulator's events come from the server. A
`company.started` event starts an empty company (the state is built from the newest one).

## Plant calendar (გეგმა-გრაფიკი)

The real plant's calendar, in Georgian, for the client's plant (docs/friday-plan.md). It does not
use the simulator: the plant plans in days ("type X: N a day"), so a **daily calculator** does it
their way, from their own numbers. This is the app now (`GrafikView.tsx`): it opens on the map, with its
own top bar (რუკა · ქარხანა · ობიექტი · გეგმა, ⚙, თავიდან); `?view=sample` opens the old sample plant.

```
src/data/realPlant.ts    the plant's types (სოკეტი, სვეტი, ფერმა, წყალმიმღები, გრძივი, ფახვერკი, კოჭი, TT, ფილა,
                         კედელი), paces from the questionnaire (Sunday off), guessed paces (კოჭი, ფილა: "?"),
                         the paces of their own KMC plan; journal marks and Buildable kinds -> types
src/plan/daily.ts        planDaily(plant, projects, {from, extra}): each working day, each type: the nearest
                         customer's date first, what it does not need goes to the next project; whyFinish, shifts
src/grafik/model.ts      events grafik.* (started, plant, project, removed, due, journal, day, extra,
                         extraRemoved) and the pure fold buildGrafik; grafikPlan(state, {with}) = what if
src/grafik/catchup.ts    after a day that did not go to plan: more of the deciding type on the next working
                         day (up to the most the journal shows in a day) or a Sunday, each with its effect
src/grafik/sequence.ts   how a site goes up: by zone or by step, how many zones, from which end, the steps in
                         order (`grafik.sequence`, per project); sequenceOrder gives the erection order
src/grafik/zones.ts      a site's zones and steps, with progress, for the site panel and the order screen
src/grafik/words.ts      Georgian dates ("პარ, 30 ოქტ") for the screens, the Excel file and the doors
src/grafik/flow.ts       the calendar as it happens, for the 3D: buildFlow(state, plan, setup, site): each day's
                         casts in a mold slot (their molds from src/data/realHall.ts, columns by section and
                         length; assumed molds for the types their layout lacks; a warning when the calendar
                         casts more than the molds hold), the yard (a piece leaves its mold the next day and may
                         go `yardDays` after), the trucks (count, tonnes, trips a day; a piece goes only when what
                         it rests on is on site, in the site's order, up to the laydown), the crane (minutes per
                         lift, hours a day; a piece once everything under it is up). The site goes up in its
                         sequence's order (sequence.ts); Buildable lines follow that order, so the calendar
                         casts what the site needs first. Parallel sites share one truck fleet (`buildFlows`,
                         in the plan's project order). FlowSetup = the assumptions
                         (`grafik.setup` changes, edited in საწარმო; DEFAULT_SETUP until the plant says)
server/grafik/sheet.ts   Excel in (exceljs, server only): a sheet as a grid of values
server/grafik/journal.ts ჩასხმები.xlsx: sections by project (name in A), mark rows (A size, B mark, C total,
                         D left, E made, then one column per day); day headers like 25.1 / "1,1,26" are dated
                         by consecutive columns; left is counted per mark, never below zero; unreadable rows
                         are listed; the pace per type over 12 weeks and the most in one day
server/grafik/queue.ts   2025 chamosaskhmeli.xlsx: a column per project, a row per type, sizes as marks
server/grafik/buildable.ts the Buildable exports (nikora, maxima, movie-studio) as lines by type, mark and zone,
                         with each piece's concrete from its shape, in the site's order (`castOrder`)
server/grafik/export.ts  the calendar as their Excel file: paired rows (mark / pieces) per type, a column
                         per day, project colours, red Sundays, colours and dates, start / finish per type
server/grafik/api.ts     /api/company/grafik: GET (?have=lastEventId), POST events / start / import
                         (preview, then save), GET buildable(/:id), GET export.xlsx; new projects get their
                         first plan's finish as `baseline`
server/grafik/doors.ts   Claude's doors: grafik, grafik-day, grafik-whatif, grafik-add*, grafik-done*,
                         grafik-catchup, grafik-extra*, grafik-due*, grafik-site (the 3D's site: first / half /
                         all up, crane and trucks busy; --trucks / --crane-hours / --yard-days try a change),
                         grafik-zones, grafik-sequence*, grafik-priority*, and more: `pourline` lists them
                         (* asks approval, in Georgian)
src/grafik/*.tsx         the screens (below); useGrafik (state from the server, polled every 3 s while open)
```

The events live in the company's SQLite table but are folded on their own, from the newest
`grafik.started`: the company's queries leave them out, and starting the sample world again
leaves the calendar alone (and the reverse). Starting the calendar again keeps the plant's paces.
"Today" is the first day not closed: closing a day (`grafik.day`: planned and done per project and
type, the reason for what was not done) takes the cast pieces off the projects and moves today to
the next working day. Journal projects without a customer's date are ordered by their last cast
(the ones being cast now first).

**Screens** (`src/grafik/`, laptop and phone; screenshots in `docs/screenshots/grafik/`):
- რიგი (`Order.tsx`): the plan's two orders: which project the plant casts first (`grafik.priority`;
  "ვადით" goes back to the customers' dates) and how each site goes up, with a chart of each zone and
  step: cast (light) and up (solid). A new project opens here first.
- კალენდარი (`Calendar.tsx`): the projects as chips (finish, late), the calendar in their format
  (2 / 3 / 6 weeks or all; closed days on the left with what was done, a red corner where something
  was not; today outlined; a chip shows one project), ⬇ Excel, and "when each is done" (left,
  customer's date, finish, vs the first plan, what decides the date).
- დღეს (`Today.tsx`): the day's list (project, type, marks, pieces, concrete when known); untick what
  was not done, with its reason and how many were; "close the day" shows what moved and the best way
  to catch up ("yes" sets it as extra work; or talk it over with Claude).
- პროექტები (`Projects.tsx`): each project's finish, customer's date (edited here), what is left by
  type, 3D for Buildable projects; reading the journal or the quantities file (`Dialogs.tsx`: what it
  found first; a quantities project can be added to one of the same name, only its missing types).
  Starting again from zero or from today is the top bar's თავიდან (it clears the chat, the day and
  the project picked too).
- საწარმო (`Plant.tsx`): pieces a day per type, next to their own plan's pace and the journal's;
  days off; extra work on given days.
- + პროექტი (`AddProject.tsx`): from Buildable or by quantities, the customer's date, then "what if
  we take it": its finish as the biggest number, why, each other project before -> after, one bar per
  project (dashed now, solid with it, customer's dates flagged); Accept / Not now.
- 3D (`World3D.tsx`, loaded on demand; nikora.json too): the whole process, day by day, with one
  date slider and ▶ (1×, 3×, 10× days a second): one wide hall under one overhead crane, their own
  layout inside (`src/data/realHall.ts`, copied from their file; `realHall.test.ts` checks it) with each day's casts in
  their molds (labels: mark and project), the assumed molds beside the hall (amber, "ვარაუდი"), the
  yard, the trucks loading by the yard and leaving down the road, the site's laydown and crane, and the building going up (solid in
  its type's colour, the rest see-through). Views: the factory, the site, both. Numbers on top: cast
  today, in the yard, by truck today, waiting on site, up so far.
- The chat is always in Georgian; ways to choose from come as a short list, and tables show as tables.

Tests: `src/grafik/flow.test.ts` (the molds cast exactly the calendar, never more than a mold holds;
each of Nikora's pieces cast once; a valid erection with the trucks and crane it has; all 3,125 up;
warnings; the assumptions), `src/data/realHall.test.ts`, `src/plan/daily.test.ts` (the questionnaire's 100 ფახვერკი example, ordering, sharing, Sundays,
their KMC plan's dates), `server/grafik/grafik.test.ts` (the client's real files: 4,038 cast, what is
left per project, the quantities, Nikora by type, the Excel file read back),
`server/grafik/doors.test.ts` (the whole flow through the doors, the journal and quantities files,
a restart). `node scripts/shot-grafik.mjs` plays the whole app in a browser with real Claude against a server
with its own database (docs/testing.md), checks each step and writes the screenshots.

## Planner

`src/plan/`: the production planner and its screen.

- `needDates.ts`: when each site crane would need each piece at full speed (erection order, lift
  minutes, site hours).
- `planner.ts`: `simulate(setup, policy)` runs the plant with only the two sites, from empty sites
  (Day 1 06:00, no warm-up, no breakdowns, seed 42) until both are up, and records every piece
  (cast, mold, stacked, delivered, installed), crane waiting and mold use. `policy: null` is the old
  way (each site keeps 36 pieces called off in erection order); a `Policy` (`leadDays`, `biasDays`)
  gives each site a `SiteDef.plan` (`callOffAt`, `needAt`): plant pieces are called off by
  `callOffAt` and made and shipped in `needAt` order (`PrecastSim.rank`). Due dates stay the
  customer's. Sites erect the whole building step by step (`erectionOrder`: footings, columns,
  beams, roof). `planAll` runs the old way and a first plan (`mode: 'ahead'`, every mold as early as
  it can), measures each mold kind's pace (`measureRates`), then tries `candidatePolicies`: mostly
  `mode: 'jit'`, where each site aims at its soonest finish with the crane working without gaps
  (`latestNeedTimes`) and each mold kind casts backwards from those needs at its pace. `pickBest`
  keeps the soonest finish, then (within half a day) the least stock (`stockDays`). Plan runs step
  in whole minutes, live too, so watching a plan ends on its planned days. `CHANGES` are the
  factory changes it suggests (more molds of a kind, a third shift, steam curing).
- `plan.worker.ts` / `planAsync.ts`: `simulate` in a pool of Web Workers. `usePlan.ts`: the
  planner's state (setup, applied changes, old way, best plan, suggestions).
- `PlanView.tsx`: the plan screen (store `planOpen`). "Watch the plan" calls the twin store's
  `setLive('plan', { setup, policy })`, which runs the same factory and scenario live (sim options
  `PLAN_SIM_OPTS`), so the live run matches the plan.


`src/map/MapView.tsx` (MapLibre GL, OpenFreeMap "positron" tiles, no key) is the start screen, drawn
over the 3D view while the store's `mapOpen` is true (`?view=3d` starts with it off). Pins are HTML
markers rendered through React portals: the plant, the building sites (clickable: `flyTo`, then
`setPlace`) and the market customers. Routes are arcs from the plant to each project; trucks are a
GeoJSON circle layer placed along their route from `TruckState.status` / `progress`, refreshed 10 times
a second while the map shows. While the map covers the scene the canvas stops rendering
(`frameloop: 'never'`). Locations: `src/data/geo.ts` (`DEFAULT_LOCATIONS`, sample spots in Georgia;
"Move pins" drags them, kept in localStorage). Sim travel times do not follow the map distances.

**Build from zero** (demo): the store's `setDemo(true)` swaps `factory` to `plantFromZero`
(`src/data/sites.ts`: the same sites with no `before` work), restarts the sim and sets the speed to
`DEMO_SPEED` (720×, offered in the speed control only while the demo runs: `speedsFor(demo)`).
`setDemo(false)` goes back to `plantWithSites`.

## Building sites

**Real pieces in the plant.** Plant pieces of the building sites (`Piece.site`) are drawn as their
real castings at real size (`src/scene/realPieces.ts`: the site's lofted shapes, laid as on the
laydown; one instanced mesh per casting in `Pieces.tsx`); molds stretch to the piece they hold, the
yard has two long lanes (12 m pieces fit one stack), and stacks use real heights
(`SitePieceDef.dims`, `PrecastSim.dimsOf`).
Molds holding a real piece are drawn as that casting's own form and its cage is shaped to it
(`src/scene/realForms.ts`: the footprint traced on a 5 cm grid gives the base plate, side forms
and stirrups); real pieces are tinted with their building's colour, and `PieceLabels.tsx` tags the
ones in molds ("C1 · Maxima · pouring 60%") close up.

`src/ui/site/PieceTable.tsx`: the full piece table of one site (store `pieceTable`, opened from the
site rail). Rows are rebuilt only when `SiteState.version` changes; sizes come from the design's shapes.

```
src/data/projects/*.json   real buildings (read-only export from Buildable; README there)
src/data/projectData.ts    typed access to them
src/data/sites.ts          SiteDef per building: pieces (kind, source, factory type, weight, restsOn, bay),
                           erectionOrder(), plantWithSites (the sample plant + both sites; the app runs it)
src/sim/site.ts            SiteRt: call-offs, deliveries, laydown, crane lifts, in-situ casting, waiting
src/scene/site/*           SiteScene: ground + excavation, props, Building (instanced solid / ghost
                           per casting), TowerCrane (+ the piece on the hook), trucks, crew, labels
src/ui/site/*              SiteNumbers (top bar), SiteRail, SiteDetails (piece and crane cards)
```

- **Place**: the store's `place` is `'factory'` or a site id; `setPlace` swaps the 3D scene and the left
  rail (the top bar stays). Selecting a `sitePiece` / `siteCrane` switches to its site, a plant thing
  to the plant.
- **Pieces**: each site piece has a `source`: `factory` (precast, cast as a factory piece type: footings in
  the special molds, columns in column molds, beams / roof beams / gutters in beam molds, purlins on the
  long-line slab beds), `supplier` (steel girts, beams, plates: delivered at 10:00 and 14:00) or `site`
  (walls and slabs too big to precast: cast in place by the in-situ crew).
- **Link**: each morning a site calls off the next pieces in erection order (a pipeline of 36 plant
  pieces); the plan books them before market orders (never turned away) and the market fills the rest
  of `demandPerDay`. Plant pieces carry `Piece.site`, real `weightT` / `concreteM3` and `kindLabel`.
  Trucks take them as soon as the site's laydown has room (or the crane needs them soon). The crane
  lifts a piece only when everything it rests on is installed, from the next 60 pieces of the order
  (else any ready piece, rather than stand idle). When nothing is ready it waits; `SiteState.waiting`
  says for what, and the plant's log gets the same line.
- **Snapshot**: `snap.sites[id]` (`SiteState`): per-piece arrays (stage, cast / stacked / delivered /
  installed times, mold, factory id), shared between snapshots until a piece changes stage
  (`version`); the lift in progress (phase + progress), crane, deliveries at the gate, counts, progress
  by bay and by kind, forecast finish (recent pace), what it waits for, site log.
- **Scene**: one solid and one ghost `InstancedMesh` per distinct casting (~50 per site), rebuilt only on
  `version` change; the laydown places pieces in rows; the lift interpolates laydown -> hoist -> slew
  round the mast -> lower; contact shadows are baked into the site ground and re-baked (throttled)
  while the building grows.
- Tests: `src/sim/site.test.ts` (erection order validity, piece conservation: every plant piece made,
  delivered and installed exactly once, the factory-site link).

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
- **Selection** `{kind: station|crane|mold|crew|truck|batchingPlant|piece|sitePiece|siteCrane, id}`
  (`sitePiece` id is `siteId:index`, `siteCrane` id is the site id).
- **SiteDef / SiteState**: see Building sites above.

Snapshots are fresh objects; never mutate them. Treat a snapshot as immutable.

## Shared helpers

- `src/lib/time.ts`: `formatClock`, `formatDayClock` ("Day 2 · 09:42"), `formatDuration`, `dayOf`,
  `minuteOfDay`, `isShiftActive`.
- `src/lib/theme.ts`: palette and status colours used by **both** the scene and the UI
  (`stationStatusColor`, `alertColor`, `moldStatusColor`, `craneStatusColor`, `truckStatusColor`,
  `pieceColor`, `CURING_COLOR`, `stationStatusLabel`). One meaning per colour everywhere: orange =
  working / selected, ochre = waiting / backing up, red = problem (blocked, down, late, bottleneck),
  green = done / free, grey = idle / off shift, steel blue = curing / on the road.
- `src/lib/rng.ts`: seeded PRNG (`createRng(seed)`), for deterministic sims.
- `src/styles/global.css`: CSS tokens (`--paper`, `--ink`, `--muted`, `--rule`, `--orange`, `--red`,
  `--ochre`, `--green`, `--mono`, `--hazard`, ...) and the `.hud` overlay (pointer-events none,
  children re-enabled).

## Look and layout

"Concrete & orange": warm concrete greys, off-white paper panels with dark ink, square-ish corners,
thin rules, big bold numbers, monospace for codes and times, safety orange as the one signature
colour (with ink text on orange buttons, like a site sign), hazard stripes for "sample data" and the
What-if panel. The HUD (`src/ui/Hud.tsx`) frames the 3D view like an engineering tool:

```
[ mark · plant | made · on time · in progress · bottleneck |  sample · playback · clock · What if? ]
[ process rail ]                                                       [ details or What if?  ]
[ search       ]                     3D view                           [ (slides in on        ]
[ orders → 1…7 ]                                                [+-⌂i][  selection)          ]
[ → yard, trucks; equipment tabs ][ log ···························· followed piece   ]
```

- `TopBar.tsx`: product mark and plant menu, the key numbers inline (the bottleneck is the one red
  item and opens its step), sample-data flag, playback and speed, clock, What if?.
- `ProcessRail.tsx`: the signature. The plant as one vertical line: orders in, steps 1-7, yard,
  trucks. The connector into each step carries that step's queue and turns ochre / red as it backs
  up (most losses sit between steps); each step shows status, slots in work and busy %; the
  bottleneck step is marked red. `SearchBox.tsx` sits on top, `ResourceList.tsx` (cranes, molds,
  trucks) below.
- `DetailsPanel.tsx` + `details/*`: docked right, slides in on selection. A piece's details include
  its journey as a small vertical line (`details/PieceJourney.tsx`, logic in `journey.ts`).
- `WhatIfPanel.tsx`: the same slot, hazard-striped; presets, knobs, run, compare, apply.
- `StatusBar.tsx`: plant log (latest event, the last ten on click) and the followed piece (selected,
  or on the selected truck / mold / crane, else the next due) as a strip of nine stops.
- `SceneControls.tsx`: zoom, home, legend with the colour meanings and the Graphics setting.
- Styles live in `src/ui/styles/` (base, frame, rail, panel, whatif, mobile); 3D labels in `src/scene/scene.css`.

### Phones and small tablets

Below `MOBILE_QUERY` (`src/lib/device.ts`: width up to 900 px, or a landscape phone up to 500 px
high) `Hud` renders `src/ui/mobile/MobileHud.tsx` instead of the desktop frame, and `<html>` gets
the `is-mobile` class. The 3D view stays full screen behind it.

```
[ mark · place menu (clock) ·········· sample · play · speed ]
[ chips: made · on time · bottleneck · in progress  (scroll) ]    <- inside the bar on wide landscape
                     3D view                          [ ⌖ ]
[ ─── handle · one-line summary (selection / latest event) ─── ]
[ Process · Details · What if · Log · More                     ]   bottom sheet: peek ~27 %,
[ the active tab: process / site rail, details, What if?, ...  ]   half ~52 %, full
```

- `BottomSheet.tsx`: drag the head (handle, summary, tabs) to move it; a flick goes to the next
  snap; only the head takes the drag, the tab body scrolls. The sheet sits at full height and is
  moved with a transform; its body is padded so each tab scrolls to its end. In landscape it docks
  bottom-left (440 px wide) and has two snaps (peek, full).
- Selecting anything opens the sheet on Details (at least half); What if? opens it full. The tabs
  re-use the desktop panels (`ProcessRail`, `SiteRail`, `DetailsPanel`, `WhatIfPanel`,
  `LegendContent`) inside a container marked `data-occlude-ignore`; an invisible `.m-occlude` box
  reports what the sheet covers so the camera frames the plant above it (half at most).
- Touch: MapControls' defaults (one finger pans, two fingers pinch-zoom and turn). Taps use a larger
  drag tolerance, finger moves never set hover, and a tap that hits nothing selects the nearest
  crane, truck, mold or piece within 28 px (`TapAssist` in `Scene.tsx`). The page itself cannot
  zoom or scroll (viewport meta, `touch-action`, `overscroll-behavior`, 100dvh, safe-area insets).
- 3D labels on phones: step-number badges only (with the queue as a red / ochre count); the
  selected step and the bottleneck get a full tag. `src/scene/labelPos.ts` keeps labels inside the
  free area (between the bars and the sheet) instead of letting them clip at the edges.
- `mobile.css` scopes everything to `.is-mobile`: text is at least 12 px, tap targets at least 40 px.
  `scripts/screenshot.mjs` checks both, plus sideways scroll, pinch, pan, sheet drag and tap select,
  on a Pixel 7, an iPhone 13, a landscape phone and a 768 px tablet.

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
   `data-occlude="top|right|bottom|left"` so the camera frames the plant in the free space.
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

## Deploy

The test site (https://51-116-238-135.sslip.io, basic auth) lives on the Azure dev box. Caddy serves
`/var/www/pourline`; the systemd timer `factory-autodeploy` runs `~/deploy/auto-deploy-factory.sh` every
2 minutes, which fetches `origin/main` into a clean clone (`~/deploy/factory-digital-twin`), and on a new
commit runs `npm install && npm run build` and rsyncs `dist/` into place. `~/deploy-factory.sh` forces a
deploy. The working copy at `~/physical/factory-digital-twin` (used by the box's Claude session) is never
deployed directly. There is no public deploy (the real project designs stay behind the password).
