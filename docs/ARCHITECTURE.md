# Architecture

**Pourline** is the digital twin of a precast concrete company: one app around the project (from
Buildable, read-only), the factory and the site, with Claude beside it. People can do everything by
hand; Claude's plan changes are drafts until a person says yes. The UI is in Georgian; code and documents are in English.

Stack: Vite, React 18, TypeScript (strict), three + @react-three/fiber + drei, maplibre-gl, zustand,
vitest, Playwright (browser run only). The server: Node, SQLite (better-sqlite3), exceljs, the Claude
Agent SDK. Icons: `lucide-react`.

```
npm run agent      # the server and Claude, port 8787; data in ~/.pourline/company.db
npm run dev        # the app, http://localhost:5173
npm run typecheck  # tsc --noEmit
npm test           # vitest run
npm run build      # typecheck + vite build
```

How to test the whole app: see the end of this file.

## Server

- `server/agent.ts`: Claude, as Claude Code on the machine's Claude login, in the repo. It reads the
  code and files, and it works through the doors: `pourline <door>` (`bin/pourline`). A door that
  changes something asks the user in the chat first. Port: `AGENT_PORT` (8787).
- `server/company/store.ts`: the events in SQLite, and the state built from them. `POURLINE_DB` is the
  file. Rows of older event types may be in the file; they are not read.
- `server/company/api.ts`: `/api/company/grafik...` and `POST /api/company/doors`.
- `server/company/doors.ts`: runs a door, and refuses a shell command that would do anything else.
- `src/data/projects/`: the Buildable exports, read-only ([README](../src/data/projects/README.md)).

## The plant (src/grafik, server/grafik)

The real plant, in Georgian. The plant plans in days ("type X: N a day"), so a **daily calculator** does it
their way, from their own numbers. The app is `GrafikView.tsx`: its top bar has Projects · Factory, the month calendar for the day on screen (`DatePicker.tsx`), undo and ⚙. Projects is a list or the map; a project opened has its own bar (back, how far, finish, 3D or the site's order, factory or site work) over its 3D, and a selected element's card shows its status as steps with one button for the next, then its drawing, files and history as tabs. Factory has Today (the list alone; a row opens its project with those elements picked) · Calendar · Yard. The address follows the screen.

**Drawings from Buildable** (`server/grafik/buildableLink.ts`, `src/grafik/Drawing.tsx`): a project's Buildable share link (`app.buildable.to/project-v4/p/<token>`) is connected by us, not the plant's people (`scripts/link-buildable.mjs`), and kept (`buildable_links`); the twin finds the project by Buildable's project id. An element's card shows its drawing (nothing when its project has no link) as Buildable draws it (`/pieces/<id>/sheet`, one drawing per mark); it opens full screen with its sheets (formwork, reinforcement, schedule…), zoom and pan. Sheets are kept by the project's revision (`buildable_sheets`), read again when Buildable's revision changes. Read-only: nothing is written to Buildable. `BUILDABLE_HOSTS` lists the hosts a link may point to.

**Elements, one by one** (`src/grafik/elements.ts`, `server/grafik/actions.ts`): every piece of a Buildable project the plant makes has a record built from events: `grafik.elements` (a status on a day), `grafik.defect`, `grafik.doc` and `grafik.docRemoved` (files live in the `grafik_files` table). `planElements` gives each element its cast, on-site, install and fix dates from the calendar and the crane. A status on a past day is a correction, recorded with who and when; the future cannot be written; a fact is never refused. `grafik.undo` takes events back: the state is built again without them, and they stay on record.

**Plan changes are drafts** (`grafik.draft`, then `grafik.draftUsed` or `grafik.draftDropped`): the state on screen is `withDraft(state)`, so the calendar and the 3D show the effect before anyone decides. While a draft is open, facts wait. Moves are `grafik.move` (a type's start, at the factory or on site), `grafik.first` (first on a type), `grafik.next` and `grafik.siteNext`. Claude's plan doors only open drafts; its fact doors ask for approval in the chat.

**The work screens** (`Work.tsx`, `Model3D.tsx`, `workspace.css`): the real 3D, drawn on demand, with today's list, the selected elements' card and the plan beside it. `Calendar.tsx` adds clicking and dragging blocks. The replay (`World3D.tsx`, `TimeBar.tsx`) follows the calendar's day.

**The 3D's look** (`SiteScene.tsx`, `quality.ts`): a project's building stands on its site in a small world: a sky dome from blue to haze, grass, the gravel pad with its fence, cabins and gate, a road, tower cranes, trucks and trees in clumps (scenery only, never picked). No shadows: a frame of thin members threw thin jagged lines. The factory's replay uses the same grass, trees, trucks and light; each project's trucks wait in their own row, and a truck is drawn only on its trip under way. `quality()` picks how much the machine can afford from its graphics: a discrete card (or Apple's chips) gets shading in the corners (N8AO); built-in graphics the same scene without it (about 12 ms a frame on a laptop's AMD graphics); phones and software drawing simpler materials and fewer trees. `?quality=high|mid|low` forces one.

**Claude's window** (`src/agent/`): the top bar's Claude button opens and closes a floating window over the work (full screen on a phone); it starts closed.

(Projects · Factory, ⚙, Start over); the address follows the screen, so a link opens it: `?view=factory-all`, `?view=sites`, `?view=map`, `?site=nikora&side=site`, `?site=nikora&view=order`.

```
src/data/realPlant.ts    the plant's types (Socket, Column, Truss, Gutter, Purlin, Fachwerk, Beam, TT, Slab,
                         Wall), paces from the questionnaire (Sunday off), guessed paces (Beam, Slab: "?"),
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
src/grafik/words.ts      dates ("Fri, 30 Oct") for the screens, the Excel file and the doors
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
                         (`grafik.setup` changes, edited in Plant; DEFAULT_SETUP until the plant says)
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
                         (* asks approval, in English)
src/grafik/*.tsx         the screens (below); useGrafik (state from the server, polled every 3 s while open)
```

The events live in one SQLite table (`server/company/store.ts`) and are folded from the newest
`grafik.started`. Starting the calendar again keeps the plant's paces.
"Today" is the first day not closed: closing a day (`grafik.day`: planned and done per project and
type, the reason for what was not done) takes the cast pieces off the projects and moves today to
the next working day. Journal projects without a customer's date are ordered by their last cast
(the ones being cast now first).

**Screens** (`src/grafik/`, laptop and phone; screenshots in `docs/screenshots/grafik/`):
- Order (`Order.tsx`): the project's own plan (Site → Plan) and the plant's casting order (on the Calendar): which project the plant casts first (`grafik.priority`;
  "By date" goes back to the customers' dates) and how each site goes up, with a chart of each zone and
  step: cast (light) and up (solid). A new project opens here first.
- Calendar (`Calendar.tsx`): the projects as chips (finish, late), the calendar in their format
  (2 / 3 / 6 weeks or all; closed days on the left with what was done, a red corner where something
  was not; today outlined; a chip shows one project), ⬇ Excel, and "when each is done" (left,
  customer's date, finish, vs the first plan, what decides the date).
- Today (`Today.tsx`): the day's list (project, type, marks, pieces, concrete when known); untick what
  was not done, with its reason and how many were; "close the day" shows what moved and the best way
  to catch up ("yes" sets it as extra work; or talk it over with Claude).
- Projects (`Projects.tsx`): each project's finish, customer's date (edited here), what is left by
  type, 3D for Buildable projects; reading the journal or the quantities file (`Dialogs.tsx`: what it
  found first; a quantities project can be added to one of the same name, only its missing types).
  Starting again from zero or from today is the top bar's Start over (it clears the chat, the day and
  the project picked too).
- Plant (`Plant.tsx`): pieces a day per type, next to their own plan's pace and the journal's;
  days off; extra work on given days.
- + Project (`AddProject.tsx`): from Buildable or by quantities, the customer's date, then "what if
  we take it": its finish as the biggest number, why, each other project before -> after, one bar per
  project (dashed now, solid with it, customer's dates flagged); Accept / Not now.
- 3D (`World3D.tsx`, loaded on demand; nikora.json too): the whole process, day by day, with one
  date slider and ▶ (1×, 3×, 10× days a second): one wide hall under one overhead crane, their own
  layout inside (`src/data/realHall.ts`, copied from their file; `realHall.test.ts` checks it) with each day's casts in
  their molds (labels: mark and project), the assumed molds beside the hall (amber, "Assumed"), the
  yard, the trucks loading by the yard and leaving down the road, the site's laydown and crane, and the building going up (solid in
  its type's colour, the rest see-through). Views: the factory, the site, both. Numbers on top: cast
  today, in the yard, by truck today, waiting on site, up so far.
- The chat is always in English; ways to choose from come as a short list, and tables show as tables.

Tests: `src/grafik/flow.test.ts` (the molds cast exactly the calendar, never more than a mold holds;
each of Nikora's pieces cast once; a valid erection with the trucks and crane it has; all 3,125 up;
warnings; the assumptions), `src/data/realHall.test.ts`, `src/plan/daily.test.ts` (the questionnaire's 100 Fachwerk example, ordering, sharing, Sundays,
their KMC plan's dates), `server/grafik/grafik.test.ts` (the client's real files: 4,038 cast, what is
left per project, the quantities, Nikora by type, the Excel file read back),
`server/grafik/doors.test.ts` (the whole flow through the doors, the journal and quantities files,
a restart), `server/grafik/elements.test.ts` (element records, closing days, undo, drafts, the doors). `scripts/e2e-work.mjs` and `scripts/e2e-claude.mjs` run the test tasks in a browser and with real Claude (see the end of this file).

## Deploy

The test site (https://51-116-238-135.sslip.io, basic auth) lives on the Azure dev box. Caddy serves
`/var/www/pourline`; the systemd timer `factory-autodeploy` runs `~/deploy/auto-deploy-factory.sh` every
2 minutes, which fetches `origin/main` into a clean clone (`~/deploy/factory-digital-twin`), and on a new
commit runs `npm install && npm run build` and rsyncs `dist/` into place. `~/deploy-factory.sh` forces a
deploy. The working copy at `~/physical/factory-digital-twin` (used by the box's Claude session) is never
deployed directly. There is no public deploy (the real project designs stay behind the password).

## How to test

### Running

In two terminals:

```
npm run agent   # the server and Claude, port 8787
npm run dev     # the app: http://localhost:5173
```

Data is kept in `~/.pourline/company.db`. For a test database:
`POURLINE_DB=/somewhere/test.db npm run agent`.

### Automatic checks

```
npm test            # all tests
npx tsc --noEmit    # types
```

The test tasks, on a separate database. The first runs them by hand in a browser at laptop, tablet and phone sizes and takes screenshots in `docs/screenshots/work/`; the second asks real Claude in Georgian:

```
POURLINE_DB=/tmp/test.db AGENT_PORT=8797 npm run agent
AGENT_PORT=8797 npx vite --port 5197 --strictPort
node scripts/seed-grafik.mjs http://localhost:5197
node scripts/e2e-work.mjs http://localhost:5197
node scripts/seed-grafik.mjs http://localhost:5197
node scripts/e2e-claude.mjs http://localhost:5197
```

### By hand, from zero

What Claude writes asks for confirmation: press confirm on its card. Its plan changes open a draft at the top of the screen.

| # | What to do | What should happen |
|---|---|---|
| 1 | In ⚙ **Start over** → **From zero** | Projects and closed days are deleted, the date is today, the chat is empty. The factory's paces stay. |
| 2 | In the chat: "Look at our journal: how are we working?" | An answer with real numbers from `files/ჩასხმები.xlsx`. |
| 3 | In the chat: "Ponichala has come in. Let's take it." | You see when it finishes and what decides the date. Claude asks for the casting and erection order. |
| 4 | In the chat: "Nikora has come in, due 1 July. Shall we take it?" | You see whether it meets the date and who gets pushed back. Claude also offers ways. |
| 5 | **Factory → All projects** for the casting order, **Site → Order** for zones, direction, steps | The bars and dates change at once. The light bar is casting, the dark one erection. |
| 6 | **Factory → All projects** | The calendar with the new order. The Excel button downloads the file. |
| 7 | **Map**, ▶ | The factory and sites near Tbilisi, trucks move, the numbers on the pins change. |
| 8 | **Factory → Replay**, ▶ | Casting in the molds, the yard fills, trucks load by the yard and leave by the road. |
| 9 | **Site → Replay**, ▶ (on both sites) | The building grows in the chosen order, the zones panel fills. |
| 10 | In the chat: "The power went out today, we could not cast the Purlins. The rest was cast." | The day closes, Claude offers ways to catch up. |
| 11 | In the chat: "On the Nikora site today we erected 6 of 8, 2 we could not: it was windy" | On the site 6 are up, 2 are marked red. |
| 12 | In the chat: "Morning review" | Who is late, where a mold does not fit, the yard's peak, the crane's waiting. |
| 13 | In the chat: "Ponichala's drawing changed: compare it with the old version (ponichala-a)" | What was added, what was removed, what changed and what is already cast. |

### What we watch for

- Every number comes from a calculation, nothing is made up.
- Claude changes nothing without confirmation, and a plan change is a draft until a person says yes.
- The UI is in Georgian, with little text.
- One day on screen for every place, picked on the calendar; ▶ moves it.

### What is still limited

- From Buildable only Nikora and Ponichala come in (Ponichala with its old version too). A new project first needs an export.
- A project entered by hand has no 3D site and no erection plan.
- The sites' places on the map are approximate.
- The element laydown plan is not by zone: a site has one laydown area.
