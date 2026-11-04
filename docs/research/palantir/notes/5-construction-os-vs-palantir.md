# Construction OS (Pourline) internally: what it is, what it does, Elcrete's data practices, open questions, and how it maps to Palantir Foundry/AIP

Repo: `factory-digital-twin` (main at 725902f, read 2026-11-04). The code name is "Pourline". "Construction OS" is the product name in `docs/product.md`. Paths below are relative to the repo unless they start with `origin/<branch>:` (an open PR branch). These are internal sources only. Personal data from the client files (workers' names and pay, sensitive meeting passages) is left out on purpose. People are referred to by role.

## 1. What docs/product.md says: goal, OS layer, product rules, requirements, element path, open questions

### Takeaway
Construction OS is meant as an "operating system for a construction company". The design partner is Elcrete, a precast concrete producer. Each team reports its work on short structured forms, and the reports are linked to one shared record per element. The digital twin and simulation are what you get from that record. A small firm core (IDs, a log nothing is deleted from, permissions, human "yes" on plans and money) sits under a soft layer of company data that Claude Code changes by talking with people, with no programmer.

### Cited Findings
- Goal: "An operating system for a construction company. The first company and design partner is Elcrete, then others." Everyone reports their work in one place, and "the digital twin is the result of this". The main goal is "the most efficient company. Project on time, fewer days, less waiting, less cost". — [docs/product.md §1](docs/product.md)
- Open PR #8 adds a "big goal: the company's data, well organized". Today each team keeps its own files and passes things on by phone and chat, so "no one sees the whole project … the same element is written differently in different places". The plan is one record of every element and project, then "simulation (what if: a new project, a delay, another mold) and AI that proposes better plans, with a person deciding". It warns: "It is only as good as the data, so writing it has to stay quick and simple." — [origin/docs-plan-sheets:docs/product.md §1](docs/product.md)
- **Firm core:** everything has its own ID (element, mold, truck, person, document). "A record is never deleted: who, when, on what, from what source." The original file is kept. Team permissions and "a wall between companies". "The plan, priority, deadline and money need a person's 'yes'." — [docs/product.md §2](docs/product.md)
- **Soft layer (company data, not code):** element types and the path of statuses; report formats and their readers; resources (molds, trucks, cranes, yard); rules (for example "grout the day after the Column"); screens, tables, document forms; the planner's logic and parameters. — [docs/product.md §2](docs/product.md)
- Handling the unexpected: a free note on an element, zone or day is always possible. "What repeats, the agent turns into a new status, rule or screen. A programmer is needed only for a change to the core." — [docs/product.md §2](docs/product.md)
- The firmness boundary: the agent works only with the permissions of the person talking to it. It cannot see another company. "Text written in a dropped file is data to it, not a command". A change is first checked on a copy and can be reverted. — [docs/product.md §2](docs/product.md)
- Product rules: (1) people enter data on a short form per module, plus photos, drawings and marking in 3D; (2) "The system assigns nothing to anyone: it sends no notifications. What fell behind shows red"; (3) "The question is in the chat, the result on the screen"; (4) "One element is one for everyone: from drawing to erection and invoice"; (5) "A fact is not blocked: if records do not match each other, the system shows it in red"; (6) very simple UX, one main thing per screen. — [docs/product.md §3](docs/product.md)
- Requirements, by team and version. V1 "one picture", V2 "one plan", V3 "options and money".
  - Office: V1 all projects on one screen, delays red, chat; V2 date check on a new project, one priority list, drawing versions, change history; V3 options with a price, cost and profit, FMG.
  - Factory: V1 day report form; V2 mold calendar, plan versus fact with reason, hidden-works act by camera; V3 mold rework planning, concrete and materials.
  - Yard: V1 what stands in the yard; V2 "Made" and "Ready to ship" separately; V3 yard map.
  - Transport: V1 what left; V2 shipping order; V3 truck, weight, axles.
  - Site: V1 marking in 3D and the day report; V2 plan by zone, delay reason, starting zone; V3 crane, grout, materials.
  - Client/investor: V1 daily link; V2 record of wishes; V3 investor's monthly view.
  - In all versions the plan keeps "the original, the current and the fact". — [docs/product.md §4](docs/product.md)
- Element path in the app today (agreed 2026-11-02): Planned, In mold, Cast, Shipped, On site, Installed, Fixed (welded and grouted), plus a Defective mark that can apply at any step. The longer target path is Planned (from Buildable) → Drawing ready → In queue → Cast (photo, measurement, batch; replaces the **hidden-works act**) → Ready to ship (cube result; **passport**) → In yard (place) → On the way (truck, weight; **shipping order**) → Erected (in 3D; **daily report**) → Confirmed (quantity × price; **completion invoice**). The bold documents are ones "people have to make anyway, so the system reduces work". — [docs/product.md §5](docs/product.md)
- The manager marks the day's elements in 3D with one button, with a reason for the shortfall, or "in words: 'Erected from axis 1 to 4'". — [docs/product.md §5](docs/product.md)
- Teams (a proposal, still to be checked with Elcrete): Office (management/CEO, projects, design, finance), Factory, Warehouse and yard, Transport, Site. "Teams are data." For now there are two daily forms: factory head and project manager. — [docs/product.md §6](docs/product.md)
- Client and investor: "A wish is a separate record". The system shows the price of a wish ("If we bring this forward, another project moves back 5 days"), and the CEO decides. Visibility by audience: the client sees progress, 3D and the expected date, not internal cost; the investor sees monthly figures; the management company sees quality documents. — [docs/product.md §7](docs/product.md)
- Agent: it is Claude Code. "Business logic is not written in it, it works through the OS's doors." Four additions: permissions live in the doors; confirmation comes in two kinds ("a fact does not need it, a plan does"); a fact is not blocked; every fact has a source. "The agent writes the reader for each format once and it is kept in the company's data … the agent writes the drivers and a new company's format does not enter the code." — [docs/product.md §8](docs/product.md)
- Order of work, each step with a test:
  1. Core and first door, on a laptop.
  2. V1 on Ponichala. Test: 4 weeks of same-day statuses; the CEO and the manager open it daily; the numbers match the yard and the site.
  3. V2. Test: the manager leaves Microsoft Project.
  4. Forecast. Test: on 3 projects the 4-week forecast matches the fact.
  5. V3.
  6. Metal, then a second company, "without changing the core". For cast-in-place work, a zone or pour replaces the "element". — [docs/product.md §9](docs/product.md)
- Metrics: projects and m² a year; gap between promised and real deadlines; mold use and empty days with a reason; element days in the yard; crane and crew waiting; cost per m³; hours on paperwork. — [docs/product.md §10](docs/product.md)
- Risks and mitigations include: "People do not enter data" (use documents they must make anyway); "The agent breaks something" (copy, revert, nothing deleted); "A dropped file feeds the agent a command" (file text is data, permissions in doors); "The system is seen as control" (we do not rank people). — [docs/product.md §14](docs/product.md)
- Open questions, in three lists (plant management, project managers, management):
  - Which file is the journal or day report, and which plan file is in force.
  - Samples needed: a full hidden-works act with protocols, the shipping record, the shipping order and Column layout plan, the MS Project file, the investor's monthly report.
  - Whether yard places are recorded; the full mold list and rework times; how plant costs are recorded; whether elements have their own number or label.
  - Erection pace (8–10 versus 80 Columns a day in the transcript); which documents must be on paper or signed; whether FMG can export; whether the crane and trucks are owned or rented.
  - Who finally decides priority; how the materials warehouse works. — [docs/product.md §15](docs/product.md)

### Inferences
- product.md is very close to a Foundry-style operating thesis: one shared object per element, data from the documents people already make, decisions written back with a person approving, and AI on top. The main difference is that the soft "ontology" is meant to be edited by an LLM in conversation, not by data engineers in an ontology manager.
- Rule 2 (no notifications, red on screen) and rule 5 (facts are never blocked) are deliberate product choices that differ from typical workflow and alert tooling.

### Gaps
- product.md does not define a formal schema language for the soft layer. It names what is soft but not how it is stored or versioned (see section 3).

## 2. Elcrete's material and how they manage data today (docs/README.md)

### Takeaway
Elcrete runs its precast plan on several separate, hand-kept spreadsheets: a casting journal (fact), a mold calendar, a dated schedule, and a counts file. On top of these come Microsoft Project for erection, an Excel site daily report, and FMG/Cost Control for cost. Information moves by phone and chat, so nothing is linked at element level. The docs also list where the client's sources disagree with product.md.

### Cited Findings
- Material held:
  - A 30 October meeting with the project manager (about 1 h, automatic transcript plus audio, "the end is cut off").
  - The questionnaire answers (19 October).
  - An "idea document" of the factory side's wishes ("14 points and 5 stages").
  - The casting journal `ჩასხმები.xlsx` ("The biggest real data").
  - The mold calendar `KMC გეგმა გრაფიკი…xlsx`.
  - The schedule `Copy of გაერთიანებული…xlsx`.
  - The counts file `2025 chamosaskhmeli…xlsx`.
  - The site daily report (Jan–Jul 2026, 498 rows of labour and machinery by project code, with "Its status column is empty"; it holds workers' names and pay).
  - The hall plan HTML. — [docs/README.md "Elcrete's material"](docs/README.md)
- On main, docs/ also holds more client spreadsheets: goods movement, a warehouse cost estimate, machinery hours for one site. — [git log 0d9cf36; docs/ listing](docs/)
- What the questionnaire says: "The plan is made two months ahead, with low accuracy. Paces are per 24 hours and depend on size and mold. First problem: a real schedule, connected to the factory plan." The idea document wants "a planner like Microsoft Project with 3D. AI proposes, calculation checks, a person approves." — [docs/README.md](docs/README.md)
- What the meeting says: two senior people "set the dates, with a margin. The manager joins late, drawings arrive incomplete, he plans erection in Microsoft Project in groups. Nothing is connected. He wants one-click marking in 3D." — [docs/README.md](docs/README.md)
- **"How they keep the plan today"** (open PR #8, branch docs-plan-sheets):
  - "One counts, the other dates." The counts file has quantities per type and project (for example 2,433 purlins in all). The schedule has start and finish per type and project. Only KMC and TLC appear in both.
  - "By type, not by element. No marks, no daily quantities, nothing on what was actually cast". The fact is in a third file.
  - Projects are planned "one project after another".
  - Hand-typing errors: a project name spelled two ways, a date stored as text, columns counted by size in one file and as one type in the other, sockets with dates but no counts.
  - Conclusion: "the counts come from Buildable and the fact from the factory's daily marks, so one plan replaces both files." — [origin/docs-plan-sheets:docs/README.md](docs/README.md)
- product.md §11 lists how each step happens today and what breaks:
  - Deadline: estimated with a margin.
  - Handover: drawings often incomplete.
  - Drawings: travel by chat and phone, with no single rule.
  - Production plan: priority changes and not everyone knows.
  - Quality: a hidden-works act on every element (photo, measurement, cubes at 3 and 28 days, concrete protocol, rebar certificate), "combined by hand".
  - Yard: limited.
  - Shipping: the order is written by the manager; weight and axles are not checked.
  - Erection: MS Project in parts plus Excel; "splitting into elements is impossible".
  - Cost: FMG, Form 1, Cost Control, "complex and slow".
  - Invoice: by hand.
  - Reporting: daily to the client and monthly to the investor, with no visuals. — [docs/product.md §11](docs/product.md)
- The journal's comments show informal transfers of elements between projects ("they took it"). These "should become an ordinary record in the system". — [docs/product.md §13](docs/product.md)
- **Where the sources and product.md disagree** (not yet resolved):
  - Pilot: the questionnaire suggests Nikora; product.md says Ponichala.
  - V1 contents: the client wants the schedule and mold load first; product.md puts them in V2.
  - Reminders: the manager wants an advance grout reminder; rule 2 says no notifications.
  - Agent proposals: the idea document wants proposals at a delay unprompted; rule 3 says only when asked.
  - Who decides priority: the transcript names a senior person; product.md says the CEO.
  - Photos: the client photographs before pouring; product.md's first photo step is Cast.
  - Paces differ by project.
  - Purlin pace: 12 (questionnaire) versus 24 (journal). — [docs/README.md "What does not match product.md"](docs/README.md)
- What product.md lacks, according to the sources:
  - Dependencies, the critical path, buffers, a 3D date slider.
  - The rule "if a mold has to be reworked, changing the order is not worth it".
  - Two changeable molds today, with more coming.
  - "FMG and Cost Control hold only site costs, not the factory's".
  - Grout quantity counted from the holes.
  - Rebar samples per batch at an accredited lab and a concrete protocol per batch. — [docs/README.md](docs/README.md)

### Inferences
- Today's data landscape is the classic Foundry starting point: siloed spreadsheets with no shared keys (no element IDs, inconsistent names), plus a desktop scheduling tool and an accounting system (FMG). There is no integration pipeline yet. The current approach is to replace the counts file with Buildable and the fact file with in-app forms, not to sync the spreadsheets.

### Gaps
- No sample yet of the daily report, the shipping order, the full hidden-works act or the investor report (open questions in product.md §15). It is unknown whether FMG can export.

## 3. What exists in code

### Takeaway
The app is a working event-sourced system:
- One SQLite events table with `who` and `why`, folded by a pure function into state.
- Per-element records for Buildable projects (7 statuses plus defect, documents, past-day corrections).
- A daily capacity planner with what-if.
- Drafts for plan changes, and undo that hides events without deleting them.
- 3D screens and a `?flow` screen that runs the whole project.
- A Claude Code agent that can act only through `pourline` "doors"; doors that change data need human approval in the chat.

Open PRs add role links, a CEO dashboard, and real people with roles enforced on the server.

### Cited Findings
**Event store**
- `CompanyStore` keeps one table `events(id, at, t, type, data JSON, who, why)`. There are also `grafik_files` (blobs for photos and passports), `buildable_links` and `buildable_sheets` (drawings kept per Buildable revision). — [server/company/store.ts](server/company/store.ts)
- `addGrafik` checks each event type against the whitelist `GRAFIK_EVENTS` and inserts in one transaction. State is updated incrementally by `applyGrafik`. An undo rebuilds state from all events. State is folded from the newest `grafik.started`, and "Rows of older event types may be in the file; they are not read." — [server/company/store.ts](server/company/store.ts); [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Event types (about 35), including:
  - setup and plan: `grafik.started`, `plant`, `project`, `removed`, `due`, `journal`, `day`, `extra`, `setup`, `sequence`, `priority`, `move`, `first`, `next`, `siteNext`
  - daily facts: `siteDay`, `yardDay`, `elements`, `defect`, `doc`, `docRemoved`
  - the flow screen's plan agreement and reports: `planDates`, `planStep` (draft/sent/replied/agreed), `planChange` (work moved with from/to/reason/late), `planAnswer`, `report`
  - drafts and undo: `draft`, `draftUsed`, `draftDropped`, `undo`

  The state is built by the pure fold `buildGrafik`, and `grafikPlan(state, {with})` gives "what if". — [src/grafik/model.ts](src/grafik/model.ts)
- HTTP event payloads are validated with zod schemas per event type, for example the `grafik.planChange` schema with length limits. — [server/grafik/api.ts](server/grafik/api.ts)
- Shared business operations: "What people and Claude do to the plant calendar, in one place … The HTTP API and the doors both call these, so the rules are the same for everyone. What happened goes straight in. A change to the plan is a draft until a person uses it." — [server/grafik/actions.ts](server/grafik/actions.ts)

**Elements**
- `elementIndex` builds the plant's elements from a Buildable design: concrete pieces, not cast in place, whose type the plant makes. Each element has id, piece index, type, mark, weight, place in the erection order, and `restsOn`, the elements it rests on. — [src/grafik/elements.ts](src/grafik/elements.ts)
- Statuses are a hard-coded constant: `STATUS = { planned: 0, mold: 1, cast: 2, shipped: 3, onSite: 4, installed: 5, fixed: 6 }`. The factory may set 0–3 and the site 4–6 (`maySet`). "A fact is not refused: if the site says an element is up before the factory shipped it, it is recorded, and the card shows it in red." `FIX_DAYS = 2` is a placeholder "until the site tells us". — [src/grafik/elements.ts](src/grafik/elements.ts)
- `ElementRec` holds a dated status history, a defect (date, who, note), docs, and `fixes` (past-day corrections with who and at). Document kinds: photo, passport, measure, rebar, concrete, cube3, cube28, other. "One file can be on many elements: one passport for a batch." — [src/grafik/model.ts](src/grafik/model.ts)
- `planElements` gives each element cast, ship, on-site, install and fix dates from the daily calendar. It then simulates the crane's minutes per day in erection order, respecting `restsOn`, and flags `waitsForFactory`. — [src/grafik/elements.ts](src/grafik/elements.ts)
- A status on a past day is a correction recorded with who and when. "The future cannot be written; a fact is never refused." — [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

**Planner and simulation**
- `planDaily` plans in the plant's own way, "type X: N a day", with the nearest customer date first.
- `catchup.ts` proposes recovery after a missed day.
- `flow.ts` simulates molds (from their real hall layout), yard, trucks (count, tonnes, trips), crane and site sequence. Parallel sites share one truck fleet.
- Some assumptions are explicit (`DEFAULT_SETUP` "until the plant says"), and assumed molds show amber as "Assumed". — [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- The calendar exports back to their Excel format. Their own Excel journal and quantities files can be imported, with a preview before saving. — [server/grafik/export.ts, server/grafik/journal.ts, server/grafik/queue.ts per docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

**Flow screen**
- `?flow` is "A project from the day it arrives to the daily report, on one screen: the 3D, a date, and one rule, click anything and it opens … Everything is saved as events; nothing lives only in the browser."
- Steps: new project → assembly plan (site) → factory check → agree dates → cast → ship → install → daily report.
- Fixed miss reasons: power, mold, material, crew, weather, drawing, other.
- It has a Gantt, a heat map, reschedule with reason, a plan-change feed with accept, and a files panel. — [src/flow/FlowApp.tsx](src/flow/FlowApp.tsx); [README.md](README.md)

**3D**
- `Model3D.tsx` and `SiteScene.tsx` draw the real Buildable building in a site world.
- `World3D.tsx` replays the plant day by day: hall, molds, yard, trucks, building going up.
- `quality.ts` picks a render level from the machine's graphics. — [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

**Agent**
- `server/agent.ts` runs Claude Code via the Claude Agent SDK `query()`:
  - tools are limited to `['Bash','Read','Glob','Grep','TodoWrite']`;
  - `canUseTool` lets Bash run only a plain `pourline <door>` command (no pipes, chains or substitutions; `plainCommand`/`parseDoorCommand`);
  - reads are confined to the repo;
  - a door with `change: true` sends an `approve` card to the chat and waits; with no answer in 10 minutes it is a no.

  The system prompt says plan doors only open drafts, and fact doors ask for approval. — [server/agent.ts](server/agent.ts); [server/company/doors.ts](server/company/doors.ts)
- `bin/pourline` is a thin CLI that POSTs argv to `/api/company/doors` and prints JSON. — [bin/pourline](bin/pourline)
- About 38 grafik doors, among them: `grafik`, `grafik-whatif`, `grafik-try`, `grafik-add`, `grafik-done`, `grafik-site-done`, `grafik-status`, `grafik-defect`, `grafik-ship`, `grafik-doc`, `grafik-undo`, `grafik-move`, `grafik-priority`, `grafik-sequence`, `grafik-catchup`, `grafik-review`, `grafik-revise` (compare drawing versions), `grafik-draft-use/drop`, `grafik-show` (drives the UI). — [server/grafik/doors.ts](server/grafik/doors.ts)
- Every change carries `who` (for example `claude`) and `why` (the `--why` flag). — [server/company/doors.ts header](server/company/doors.ts)
- Agent design principles: "We do not build an agent. We build the world it works in."
  - Layers: saved truth → doors → checks → engine → skills and screens.
  - "Every change is an op … A button sends the same op the agent sends." "A copy is the default. Only `--real` changes live work." "Every op is logged, with whether a person or the agent made it."
  - "Keep a fixed set of real examples. Compare them before each release and each model switch."
  - Lessons from Buildable: "An approval click on every change … slowed people down." — [docs/agent-architecture.md](docs/agent-architecture.md)

  The "Decide for this app" section and its 6 questions are not filled in yet. — [docs/README.md](docs/README.md)

**Buildable integration**
- Read-only JSON exports for nikora, ponichala and ponichala-a (an older version, used to show drawing changes) live in `src/data/projects/`. They are turned into lines by type, mark and zone, with each piece's concrete computed from its shape. — [server/grafik/buildable.ts](server/grafik/buildable.ts)
- Live share links (`app.buildable.to/project-v4/p/<token>`): the server reads `/state` and `/pieces/<occ>/sheet` (SVG drawings). Drawings are kept per revision and re-read when the revision changes. The allowed hosts are a whitelist (`BUILDABLE_HOSTS`). "Read-only: nothing is written to Buildable." — [server/grafik/buildableLink.ts](server/grafik/buildableLink.ts); [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

**Tests**
- Vitest runs on the client's real files (4,038 cast; Nikora's 3,125 pieces all erected in a valid order).
- Playwright scripts: `scripts/e2e-work.mjs`, `e2e-claude.mjs` (real Claude in Georgian), `e2e-flow.mjs`.
- A 13-step manual test script. — [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

**Open PRs**
- **#6, branch project-sides:**
  - `?flow&as=factory` shows only plant steps plus a progress page.
  - `?flow&as=site` shows only site steps.
  - `?flow&as=ceo` is a dashboard: both sides side by side, what is late, plan changes "with reasons and who made them", last reports, 3D colored by status. — [gh pr view 6](https://github.com) (repo PR #6)
- **#7, branch people (builds on #6):**
  - Sign-in by personal link, with no passwords. Roles: plant, site, owner (CEO).
  - "The server checks. Each person may change only their own side's work"; a site manager may have their own projects.
  - "Every change keeps who made it". The owner manages people and links.
  - "Claude works with the permissions of the person talking to it."
  - Caveat in the PR text: "the server still sends the whole plant's data", because plant dates depend on every project; and "Not tested: Claude's chat with a signed-in person." — [gh pr view 7](https://github.com); [origin/people:server/company/auth.ts](server/company/auth.ts)
- How #7 enforces roles:
  - `ROLE_WHO` maps the role to `who`, so the page cannot spoof it.
  - `mayAdd`, `mayChange` and the `SITE_ONLY`/`FACTORY_ONLY` event-type sets decide what each role may write.
  - `doorKey(u)` gives a per-turn key passed to Claude as `POURLINE_KEY`, so doors act as that user. — [origin/people:server/grafik/api.ts](server/grafik/api.ts); [origin/people:server/company/auth.ts](server/company/auth.ts); [origin/people:server/agent.ts](server/agent.ts)
- Before #7 (on main), `who` is sent by the browser and only checked against a list (`whoOf`, default `owner`). — [server/grafik/api.ts](server/grafik/api.ts); [src/grafik/useGrafik.ts](src/grafik/useGrafik.ts)
- **#8, branch docs-plan-sheets:** docs only (the big goal, how they keep the plan today, the current projects). — [origin/docs-plan-sheets](docs/README.md)

### Inferences
- The "soft layer" of product.md §2 is not yet soft in code. Statuses, element types and paces (`src/data/realPlant.ts`), event types and miss reasons are TypeScript constants. Changing them is a code change, possibly made by Claude Code as a developer, but not data changed by talking. The gap between the vision and the build matters when comparing with Foundry's Ontology Manager.
- Only one company exists. There is no tenant wall in code yet, which product.md §2 lists as core.

### Gaps
- `docs/ARCHITECTURE.md` says `?factory` "is not written yet". Whether the `?flow` screen supersedes it was not confirmed.
- I did not read every door's implementation or `src/flow/compute.ts` in detail.

## 4. Mapping to Palantir concepts

### Takeaway
Our "ontology" is implicit: TypeScript types plus Buildable's design graph. "Actions" are whitelisted, zod-validated events written through shared operations. "Writeback" is the append-only event log. "Workshop apps" are hand-built React screens. "AIP" is Claude Code restricted to doors, with approval cards and drafts. "Lineage" is `who`/`why`/`at` on every event, plus undo-as-event. Permissions arrive with PR #7.

### Cited Findings (mapping, each element sourced above)
| Palantir concept | Construction OS equivalent | Source |
|---|---|---|
| Ontology object types | Project (`GrafikProject`), Element (`Element` + `ElementRec`), type (`TypeId`), mold (from `realHall.ts`), day reports (`DayReport`, `SiteDay`, `YardDay`), plan change (`PlanChange`), document (`ElementDoc`), person/user (PR #7) | src/grafik/model.ts, src/grafik/elements.ts, origin/people:server/company/store.ts |
| Links | Element → project; element `restsOn` elements (structural dependency from Buildable); doc ↔ many elements (one passport for a batch); element → mold slot in the flow simulation | src/grafik/elements.ts, src/grafik/model.ts, src/grafik/flow.ts |
| Properties | status history, defect, docs, weight, mark, place in erection order, concrete m³ | same |
| Actions (with validation and rules) | Doors and `actions.ts` functions. The event-type whitelist (`GRAFIK_EVENTS`) and zod schemas validate the shape; `maySet` sets side rules; "future cannot be written"; facts are never refused, a mismatch shows red | server/grafik/actions.ts, server/grafik/api.ts, src/grafik/elements.ts |
| Writeback | Append-only `events` table; state is a pure fold; files kept as blobs | server/company/store.ts |
| Scenarios / what-if | `grafikPlan(state,{with})`, `withDraft(state)` (a draft shows its effect before a decision), doors `grafik-whatif`, `grafik-try`, `grafik-site --trucks/--crane-hours/--yard-days` | src/grafik/model.ts, docs/ARCHITECTURE.md |
| Workshop / Slate apps | Hand-coded React screens: Today, Calendar, Yard, Order, Plant, `?flow`, role views `as=factory/site/ceo` (PR #6), 3D replay | src/grafik/*.tsx, src/flow/FlowApp.tsx |
| AIP Logic / agents with human-in-the-loop | Claude Code via the Agent SDK; tools are door CLI calls only; `change:true` doors need an approval card; plan changes are always drafts (`grafik.draft` → `draftUsed`/`draftDropped`) | server/agent.ts, server/company/doors.ts |
| Lineage / audit | Every event has `who`, `at`, `why`; past-day corrections are recorded in `fixes`; undo is an event (`grafik.undo`) that hides others but keeps them; Buildable drawings kept by revision; original files kept | server/company/store.ts, src/grafik/model.ts |
| Permissions / markings | PR #7: roles (factory, site, ceo), project assignment, server checks per event type, agent acts with the user's key. product.md's wall between companies is not built | origin/people:server/grafik/api.ts |
| Data integration (pipelines) | Excel importers (journal, quantities) with preview; Buildable export and share-link reader; Excel export of the calendar | server/grafik/journal.ts, queue.ts, export.ts, buildableLink.ts |
| Forward-deployed engineering | Founder visits the plant (2026-11-02), reads the client's spreadsheets and meeting, writes down mismatches and open questions, encodes their real hall and paces in code | docs/README.md; memory note on the 2026-11-02 visit |

### Inferences
- The doors pattern is close to Palantir's "actions as the only way to write to the ontology", which AIP agents also use as tools. Ours goes further on human control (approval per change and drafts for plans), but agent-architecture.md itself warns that "an approval click on every change" slowed people down at Buildable.
- Our lineage is event-level (who and why per change), not dataset-level. There is no lineage graph from source file to derived number. Element facts do not carry a source reference (file id or form) as a field, even though product.md §8 says "every fact has a source". `why` and `who` partly cover this.

### Gaps
- Not verified: whether imported journal events keep a link to the original file (product.md says "The original file is kept"; `grafik.journal` stores parsed info, and I did not check it for a file reference).

## 5. What is missing compared with Palantir, and what we have that Palantir lacks for this customer

### Takeaway
Compared with Palantir we are missing:
- an explicit, data-defined ontology schema (soft layer as data);
- multi-tenant and fine-grained permissions;
- general integration pipelines (FMG/accounting, MS Project, the site report);
- a lineage UI;
- saved, comparable scenarios beyond one open draft;
- agent evals beyond the e2e scripts;
- notifications and monitoring (deliberately excluded).

What we have that Palantir lacks for this customer: domain-specific precast logic and a real 3D element model from Buildable, a capacity and erection simulator, and very small field forms in Georgian.

### Cited Findings
- Missing or partial:
  - **Soft layer not yet data:** statuses, types and paces are code constants. — [src/grafik/elements.ts](src/grafik/elements.ts); [src/data/realPlant.ts](src/data/realPlant.ts)
  - **No company wall:** single tenant; product.md §2 lists it as core. — [docs/product.md](docs/product.md)
  - **Permissions:** only in an open PR, and the server still sends all plant data to every role. — [PR #7 body](server/company/auth.ts)
  - **Integrations:** FMG, Form 1/2 and Cost Control export unknown; MS Project file not received; the site daily report is used "Statuses only". — [docs/product.md §15](docs/product.md); [docs/README.md](docs/README.md)
  - **Only 2 Buildable projects (plus one old version)** are wired in. "A new project first needs an export". "A project entered by hand has no 3D site and no erection plan." — [docs/ARCHITECTURE.md "What is still limited"](docs/ARCHITECTURE.md)
  - **Scenarios:** a single open draft at a time; "While a draft is open, facts wait." — [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
  - **Forecast validation** is planned as a test (4-week forecast on 3 projects) but not done. — [docs/product.md §9](docs/product.md)
  - **Evals:** agent-architecture.md calls for "a fixed set of real examples" before each release or model switch. Today there are e2e scripts (`scripts/e2e-claude.mjs`) and a manual test table, not a measured eval set. — [docs/agent-architecture.md](docs/agent-architecture.md); [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
  - **Agent sandboxing:** agent-architecture.md wants per-account folders, a separate Linux user, signed tokens and API-key auth. Today the agent runs "on the machine's Claude login, in the repo." — [docs/agent-architecture.md](docs/agent-architecture.md); [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
  - **No money layer yet** (V3: cost, profit, FMG). — [docs/product.md §4](docs/product.md)
- Strengths specific to us:
  - Each element comes from the Buildable 3D design with weight, mark, erection place and `restsOn`, and its drawings are shown per revision. — [src/grafik/elements.ts](src/grafik/elements.ts); [server/grafik/buildableLink.ts](server/grafik/buildableLink.ts)
  - Precast simulation: molds from their hall, yard days, trucks, crane minutes, erection order respecting supports, catch-up proposals, drawing-revision comparison (`grafik-revise`). — [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
  - Field UX: one-tap close of the day with miss reasons; one-button 3D marking; files on elements; Georgian UI with an English code base; an Excel export in their own format, so existing habits keep working. — [README.md](README.md); [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
  - "Facts are never blocked", and a past day can be corrected with attribution. — [src/grafik/elements.ts](src/grafik/elements.ts)

### Inferences
- The most useful Palantir lessons are likely: (a) make the ontology explicit and versioned as data, so the "soft layer" and the "second company without changing the core" goal become real; (b) give actions declared parameters, submission criteria and side effects in one registry, which our doors already approximate; (c) build lineage from source file to element fact; (d) add a scenario object that can be saved, compared and approved, beyond one draft.
- Palantir's heavy setup cost (pipelines, ontology modeling) is the opposite of our "quick and simple" input bet. Our edge is a narrow vertical where Buildable already supplies the element graph.

### Gaps
- No internal document compares us with Palantir or other vendors. This mapping is my own, based on the code.

## 6. Facts about Elcrete

### Takeaway
Elcrete is a Georgian company with metal (since 2019) and precast concrete (since 2023) businesses plus design. It runs one precast hall (18 × 108 m). Its current projects are Ponichala, TLC, Zoomer, Maxima and KMC. A year's journal shows 4,038 elements cast at 28–53% of capacity.

### Cited Findings
- Businesses: "metal since 2019, precast concrete since 2023, plus design" (according to their website, as written in product.md). — [docs/product.md §11](docs/product.md)
- Current projects, as an employee said on 4 November: Ponichala, TLC, Zoomer, Maxima, KMC. "gamarjveba" in the counts file is KMC; Ponichala is counted in two parts (I and II); Movie Studio is in the schedule but not current, "most likely finished". — [origin/docs-plan-sheets:docs/README.md](docs/README.md)
- Other projects in the docs and data:
  - Nikora: the questionnaire's suggested pilot; a Buildable project with 3,125 pieces in the tests; not included in the backlog forecast.
  - Gravita, Warehouse, Alta: in the journal.
  - Site daily report project codes ELCR94, 60, 82, 73, 69: mapping unknown. — [docs/product.md §12](docs/product.md); [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); [docs/README.md](docs/README.md)
- Roles mentioned (names left out):
  - CEO/owner;
  - two senior people who set dates and priority;
  - the factory head (the main counterpart for plant questions);
  - project managers (one interviewed on 30 October);
  - structural engineers;
  - accounting;
  - factory team and laboratory;
  - yard and transport people;
  - site foreman and erectors;
  - client, investor and management company. — [docs/product.md §6, §7, §15](docs/product.md); [docs/README.md](docs/README.md)
- Hall: 18 × 108 m; 12 Column molds (M1–M12 by section and length), 1 Fachwerk (4 grooves), 4 Socket (S1–S4). Truss, Gutter, Purlin and TT molds do not show in their layout file. — [docs/product.md §11](docs/product.md); [server/agent.ts system prompt](server/agent.ts)
- Pace per 24 hours (questionnaire): Truss 2, Socket 3, Column 3, Gutter 2, Fachwerk 4, Purlin 12, TT 2. Beam and Slab are guessed (`perDay: null` in code). Their own KMC plan uses lower paces (for example Socket 2, Column 2 "1 per size", Truss 1). — [docs/product.md §11](docs/product.md); [src/data/realPlant.ts](src/data/realPlant.ts)
- Planner facts:
  - mold rework takes 1–2 days, about a week for a Truss;
  - the factory casts 3 Columns a day while erection sets 8–10, with the crane rented by the day, so the yard is the buffer;
  - delivery is on the erection day;
  - erection goes from seismic joint to seismic joint;
  - weather and permits stop the site; power, gas and water stop the factory;
  - grout comes the day after the Column and gains strength in 48 h. — [docs/product.md §11](docs/product.md)
- Scale and backlog (journal to 2026-10-20, not yet checked with the factory):
  - one year's journal: 4,038 elements, 28–53% of capacity by type; 102 (2.5%) more than needed;
  - 27% of the last 5 weeks' casts (199 of 746) are in no plan file;
  - the two plan files disagree (KMC ends 16 or 30 November; TLC 29 December or 9 January);
  - the backlog at today's pace runs to the end of July 2027, excluding Nikora;
  - per line left: Purlin 2,961, Truss 237, Gutter 249, Fachwerk 316, Column 236;
  - KMC: Purlin 204/288, Truss 0/29; Ponichala I: Column 72/72, Truss 0/72. — [docs/product.md §12](docs/product.md)
- Counts file total includes 2,433 purlins across projects. — [origin/docs-plan-sheets:docs/README.md](docs/README.md)
- Site pace on the recorded days: 8–13 columns and 48–92 purlins a day. A defective purlin was returned to the factory on 17 July. The site report covers 498 rows, January to July 2026. — [docs/README.md](docs/README.md)

### Inferences
- The scale is modest for Foundry-class infrastructure: thousands of elements a year, one plant, a handful of concurrent sites. This favors a light, domain-specific system over a general platform, but makes the per-seat economics of Palantir-style forward deployment hard to justify.

### Gaps
- Total m³ per year or per project is not stated in the docs. Concrete per piece is computed from Buildable shapes, but no aggregate figure is documented.
- Plant costs: unknown how they are recorded (open question 8).
- Headcount: not documented beyond the role list.
