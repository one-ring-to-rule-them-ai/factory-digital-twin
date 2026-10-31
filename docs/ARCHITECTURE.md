# Architecture

**Pourline** is the digital twin of a precast concrete company: one app around the project (from
Buildable, read-only), the factory and the site, with Claude beside it. Claude sees everything and
changes things only after a "yes". The UI is in Georgian.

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
their way, from their own numbers. The app is `GrafikView.tsx`: it opens on the map, with its top bar
(რუკა · ქარხანა · ობიექტი · გეგმა, ⚙, თავიდან); `?view=grafik-site` and the like open one screen.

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

The events live in one SQLite table (`server/company/store.ts`) and are folded from the newest
`grafik.started`. Starting the calendar again keeps the plant's paces.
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
with its own database (see the end of this file), checks each step and writes the screenshots.

## Deploy

The test site (https://51-116-238-135.sslip.io, basic auth) lives on the Azure dev box. Caddy serves
`/var/www/pourline`; the systemd timer `factory-autodeploy` runs `~/deploy/auto-deploy-factory.sh` every
2 minutes, which fetches `origin/main` into a clean clone (`~/deploy/factory-digital-twin`), and on a new
commit runs `npm install && npm run build` and rsyncs `dist/` into place. `~/deploy-factory.sh` forces a
deploy. The working copy at `~/physical/factory-digital-twin` (used by the box's Claude session) is never
deployed directly. There is no public deploy (the real project designs stay behind the password).

## როგორ გავტესტოთ

### გაშვება

ორ ტერმინალში:

```
npm run agent   # სერვერი და Claude, პორტი 8787
npm run dev     # აპი: http://localhost:5173
```

მონაცემები ინახება `~/.pourline/company.db`-ში. სატესტო ბაზისთვის:
`POURLINE_DB=/სადმე/test.db npm run agent`.

### ავტომატური შემოწმება

```
npm test            # ყველა ტესტი
npx tsc --noEmit    # ტიპები
```

მთელი პროცესი ბრაუზერში, ნამდვილ Claude-თან, ცალკე ბაზაზე. სკრიპტი ამოწმებს ყველა ნაბიჯს და იღებს სქრინშოტებს `docs/screenshots/grafik/`-ში:

```
POURLINE_DB=/tmp/test.db AGENT_PORT=8797 npm run agent
AGENT_PORT=8797 npx vite --port 5197 --strictPort
node scripts/shot-grafik.mjs http://localhost:5197
```

### ხელით, ნულიდან

ყოველი ცვლილება, რომელიც ბაზაში იწერება, დადასტურებას ითხოვს. Claude-ის ბარათზე დააჭირე დადასტურებას.

| # | რა გააკეთო | რა უნდა მოხდეს |
|---|---|---|
| 1 | ზედა ზოლში **თავიდან** → **ნულიდან** | პროექტები და დახურული დღეები იშლება, თარიღი დღევანდელია, ჩატი ცარიელია. ქარხნის ტემპები რჩება. |
| 2 | ჩატში: „ჩვენი ჟურნალი ნახე: როგორ ვმუშაობთ?“ | პასუხი ნამდვილი ციფრებით `files/ჩასხმები.xlsx`-დან. |
| 3 | ჩატში: „ფონიჭალა შემოვიდა. ავიღოთ.“ | ჩანს, როდის მორჩება და რა წყვეტს თარიღს. Claude იკითხავს ჩამოსხმისა და აწყობის რიგს. |
| 4 | ჩატში: „ნიკორა შემოვიდა, ვადა 1 ივლისი. ავიღოთ?“ | ჩანს, ასწრებს თუ არა ვადას და ვინ გადაიწევს. Claude გზებსაც გთავაზობს. |
| 5 | **გეგმა → რიგი**: შეცვალე ჩამოსხმის რიგი, ზონები, მიმართულება, ეტაპები | ზოლები და თარიღები მაშინვე იცვლება. ღია ზოლი ჩამოსხმაა, მუქი აწყობა. |
| 6 | **გეგმა → ჩამოსხმა** | კალენდარი ახალი რიგით. Excel ღილაკი ფაილს ჩამოტვირთავს. |
| 7 | **რუკა**, ▶ | ქარხანა და ობიექტები თბილისთან, მანქანები მოძრაობენ, პინებზე ციფრები იცვლება. |
| 8 | **ქარხანა**, ▶ | ჩამოსხმა ყალიბებში, ეზო ივსება, მანქანები ეზოსთან იტვირთებიან და გზით მიდიან. |
| 9 | **ობიექტი**, ▶ (ორივე ობიექტზე) | შენობა შერჩეული რიგით იზრდება, ზონების პანელი ივსება. |
| 10 | ჩატში: „დღეს დენი გაითიშა, გრძივი ვერ ჩამოვასხით. დანარჩენი ჩამოისხა.“ | დღე იხურება, Claude დაწევის გზებს გთავაზობს. |
| 11 | ჩატში: „ნიკორას ობიექტზე დღეს 8-დან 6 დავამონტაჟეთ, 2 ვერ: ქარი იყო“ | ობიექტზე 6 აღმართულია, 2 წითლადაა მონიშნული. |
| 12 | ჩატში: „დილის მიმოხილვა“ | ვინ იგვიანებს, სად ცდება ყალიბი, ეზოს პიკი, ამწის ლოდინი. |
| 13 | ჩატში: „ფონიჭალას ნახაზი შეიცვალა: შეადარე ძველ ვერსიას (ponichala-a)“ | რა დაემატა, რა მოიხსნა, რა შეიცვალა და რა არის უკვე ჩამოსხმული. |

### რას ვაკვირდებით

- ყველა ციფრი გათვლიდანაა, მოგონილი არაფერია.
- Claude არაფერს ცვლის დადასტურების გარეშე.
- UI ქართულია, ტექსტი ცოტაა.
- ერთი დრო (▶) ყველა ადგილს ერთად ამოძრავებს: რუკას, ქარხანას, ობიექტს.

### რა არის ჯერ შეზღუდული

- Buildable-დან შემოდის მხოლოდ ნიკორა და ფონიჭალა (მისი ძველი ვერსიითაც). ახალ პროექტს ჯერ ექსპორტი სჭირდება.
- ხელით შეყვანილ პროექტს 3D ობიექტი და აწყობის გეგმა არ აქვს.
- ობიექტების ადგილები რუკაზე დაახლოებითია.
- ელემენტების დასაწყობების გეგმა ზონების მიხედვით არ არის: ობიექტზე ერთი მოედანია.
