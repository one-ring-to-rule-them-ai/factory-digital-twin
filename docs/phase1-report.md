# Phase 1 report (2026-10-27)

The goal in GOAL.txt, phase 1: done and checked on the test site build. Everything is still
simulated: the sample factory and the two real projects (Maxima, Movie Studio).

## What changed

1. **Store.** Everything that happens is an event in SQLite on the server
   (`~/.pourline/company.db`). The company's state is built from the events. Reloading the page
   keeps everything.
2. **Plan from now.** The simulator runs the world day by day and writes what happened (pieces
   cast, made, delivered, installed). The calculator plans from where the factory is that day, so
   nothing already made changes. When a new project comes in, the projects already in keep their
   plan and the new one is fitted around them.
3. **Projects come in.** "+ Project" lets you pick one of the two Buildable projects and give
   the customer's date. "What if we take it" shows both dates. Accept makes it real; Not now drops
   it.
4. **The three plans.** Make (each mold, each day), deliver (each truck's trips), assemble (each
   crane's pieces in order). Each plan stores the plan in use, its drafts and the old way. The 3D
   view and the map follow the plan exactly: 727 pieces checked, 0 differences.
5. **Claude Code with doors.** The chat runs full Claude Code. It reads and changes the company
   only through `pourline` commands, the doors (state, plan, day, find, add-project, replan,
   break-mold, fix-mold, apply, simulate…). It asks "Yes, do it / No" in the chat before any
   change. Each change is saved with who made it and why.
6. **Screens.**
   - The top bar has two tabs, Projects and Factory plan, and the date with ‹ › and Today. A past
     day shows what happened; a later day shows the plan.
   - The owner's Projects screen has Needs you, the projects with their planned finish, on time or
     late, progress and cost, and Since yesterday.
   - The Factory plan has the drafts banner with Compare, the big plan, the mold calendar, the
     truck timeline, the cranes and the day plan for each lead.
   - The Claude box is at the bottom of every screen.

## DONE WHEN, checked on the deployed build

Checked on the deployed build: the same files and the same live server as
https://51-116-238-135.sslip.io, run without the password. Screenshots are in
`docs/screenshots/done-when/` and `docs/screenshots/company/` (1280 and 1440 px wide).

| Step | Result |
|---|---|
| 1. Empty factory, add Maxima, plan made | pass |
| 2. Time runs (6 days): 102 cast, 207 delivered, 72 installed | pass |
| 3. Day 7: what if we take Movie Studio → both dates (Maxima +2 days, Movie Studio Thu 3 Dec) | pass |
| 4. Planned again from day 7: 102 pieces already cast, 0 changed | pass |
| 5. CM-02 breaks → Claude's draft (Maxima +1 day) → approved | pass |
| 6. vs the old way: done Thu 3 Dec vs Sat 19 Dec (16 days sooner); less crane waiting; labour ₾369k vs ₾542k | pass |
| 7. Steps 1–5 by only talking to Claude (each change with its why) | pass |
| 8. Reload: projects, plan and broken mold still there | pass |

Tests: 65 pass (`npm test`).

## Not done yet

- Changing the plan **by dragging** on the mold calendar. For now you change it by telling Claude.
- **Roles as settings** (owner / planner, who approves what). Each draft shows whether it would
  go to the owner (a promised date moves, a new customer), but anyone can approve it.
- **Real mode.** Today the past is replayed in the simulator. With real reports, the calculator
  must start from the reported state instead.
- Factory changes (more molds, a third shift) cannot be added on a later day yet. A mold can
  break and come back.
- Trucks: the plan makes more, smaller trips than the old way (about 11 t vs 16 t per trip),
  because pieces come just in time.

## Real data needed for phase 2

From the factory (Elcrete or another plant):
1. Molds: how many of each kind, which pieces fit which mold, sizes.
2. Times per step for each kind of piece: rebar, cage, setting the mold, pouring, curing (with
   and without steam), demolding. Also how much they vary.
3. Shifts and working days, holidays, overtime rules.
4. Cranes, the yard (stack places), the batching plant (m³ per hour).
5. Trucks: how many, capacity, loading time, travel times to each site, delivery hours.
6. Breakdowns and defects: how often, how long a repair takes.
7. People and rates: crews per step, hourly cost.
8. Material costs: concrete, rebar, steel.

From each site:
9. Crane: lift times per kind of piece, working hours, crew.
10. Laydown space; supplier lead times for steel.
11. The customer's date, and the site location.

Every day, from the plant and the sites (later through WhatsApp):
12. What was cast, in which mold; what was delivered by which truck; what was installed.
13. Broken equipment, missing people, weather stops.

From Buildable:
14. The erection order and the site's phases, if they differ from foundations → columns →
    beams → roof.
