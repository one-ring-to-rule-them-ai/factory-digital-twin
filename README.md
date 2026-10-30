# Factory digital twin

A clickable prototype of a "digital twin" for a precast concrete factory, styled like a strategy game.

**See it live: https://51-116-238-135.sslip.io** (password-protected; ask Luka for the login. It is
the latest `main`. If it does not open, start the box first, see [Test site](#test-site).)

Demo in five minutes (start from an empty factory: "Start over" at the bottom of the Projects
panel): **+ Project** → Maxima → **What if we take it** → Accept → **Next day** a few times →
**+ Project** → Movie Studio → both dates → Accept → tell Claude (the box at the bottom) "column mold
CM-02 broke" → it makes a draft → **Yes, do it**. **Factory plan** shows the plan vs the old way;
‹ › at the top moves through the days. Phase 1 report: [docs/phase1-report.md](docs/phase1-report.md).

**გეგმა-გრაფიკი** (the real plant's calendar, in Georgian): the top bar's "გეგმა-გრაფიკი" tab, or
`?view=grafik`. The plant's own way of planning, done for them: + პროექტი → ნიკორა from Buildable or a
project by quantities → "რა მოხდება, თუ ავიღებთ?" → მივიღოთ → the calendar in their Excel format; დღეს:
the day's list, close the day with what was not done → a way to catch up; პროექტები → ჟურნალი: read
ჩასხმები.xlsx and plan from today; 3D: the whole process day by day (their own hall and molds, the yard,
the trucks, Nikora going up bay by bay; ▶ and a date slider). Plan and status: [docs/friday-plan.md](docs/friday-plan.md).

## What this is

A 3D view of a sample precast plant running in the browser (working name **Pourline**). Pieces move
from rebar, through molds, casting and curing, to the yard and out on trucks. The top bar shows pieces
made today, on-time delivery and the slowest step (the bottleneck). The left rail shows the seven
steps as one process line, with the queue waiting before each step. Click any step, crane, mold,
truck or piece to see its details on the right. "What if?" tests a change (for example steam curing
or a third shift) over 5 simulated days and compares it with today.

**Map.** The app opens on a real map with the plant, the two building sites and the other customers,
the truck routes between them and the trucks on the road. Click the plant or a site and the map flies
down onto it and opens its 3D view; the map tab in the top bar comes back. The locations are sample
spots in Georgia: change them in [src/data/geo.ts](src/data/geo.ts), or click "Move pins" and drag
them (moved pins are kept in your browser). `?view=3d` in the URL skips the map.

**Plan.** The "Plan" button (top bar) opens the production plan for Maxima and Movie Studio from
empty sites: a program (not AI) tries 15 plans in the simulation and keeps the one that finishes both
buildings soonest. Sites build the whole building step by step (foundations, columns, beams, roof);
each kind of mold makes its own pieces in that order, as late as it can and still be on time, and the
slowest molds start on day 1. It shows the answer (with the sample factory: both done in about 35
days instead of 49 the old way, where each site orders its next 36 pieces in erection order), progress by day,
which molds limit it, factory changes that would make it faster (each tried in the simulation; "Add"
plans again with it), and a day-by-day calendar of every mold. "Watch the plan" plays it live on the
map and in 3D, and finishes on the days the plan says.

**People & cost.** A tab of the plan screen: every role in the plant (per shift) and on each site,
how many people, their hourly rate in lari (sample numbers), hours and cost per day, and labour per
building and per m³, plan vs old way (the plan takes fewer days, so it costs less). People and rates
are editable; edits stay in your browser.

**People, one by one.** Every worker is a (sample) person with a name, role, crew, shift and rate:
the **People** tab under the process line lists the plant's people (at work first), the little
workers in 3D (plant and sites) are clickable, and a person's card shows what they are doing now,
hours and pay today, the pieces they worked on and their crew. Each piece's card says who made it,
step by step, and who installed it. In a real plant this would come from people checking in to a
task (badge or QR code), not from tracking them.

**Ask.** "Ask" in the top bar opens a chat with Pourline's agent (Claude, through the Claude Agent
SDK on the test server's Claude login). It answers from the planner's numbers ("why is the plan
faster?", "what if a footing mold breaks?", "when is C1 installed?"), and when asked it changes the
plan, opens a screen or a piece, or plays the plan; the app follows. It has no file, shell or web
tools, only Pourline's own. Run it locally with `npm run agent` (port 8787; `npm run dev` proxies
`/api` to it); it needs a Claude Code login on the machine.

**All pieces.** On a site, "All … pieces" in the left panel opens a table of every piece of the
building: erection order, mark, type, bay, where it comes from, size, weight, concrete, the mold it
was cast in, and when it was cast, delivered and installed, plus where it is now. Search, filter and
sort it; click a row to see the piece's card and find it in the 3D view.

**Build from zero.** The button on the map's card restarts the twin with both building sites empty and
runs it at 720×, so you can watch the plant make every piece and both buildings go up (about two
minutes; Movie Studio finishes around day 31, Maxima around day 50). "Back to today" returns to
today's state.

**Building sites.** The switcher in the top bar (Factory · Movie Studio · Maxima) swaps the 3D view and
the left rail to one of two building sites. These are two real precast buildings, exported read-only
from Buildable (the precast design tool): 718 and 644 pieces with their real shapes, positions and
what each piece rests on (see [src/data/projects/README.md](src/data/projects/README.md)). Their
precast pieces join the plant's production plan, trucks deliver them, and each site's tower crane
lifts them into place in a valid order: installed pieces are solid, the rest are ghosts, delivered
pieces wait on the laydown. When the plant falls behind, the site waits and says what for ("Waiting
for 6 columns from the factory"), on the site and in the plant's log. Click any piece for its card:
mark, type, weight, the mold it was cast in, when it was cast, delivered and installed.

**On a phone** (or a small tablet) the 3D view fills the screen. A compact top bar holds the place
switcher, the clock, play / pause and speed; the key numbers sit under it as chips. Everything else
(the process line, details, What if?, the log and the legend) is in a bottom sheet you drag up and
down; tapping anything in 3D opens its details there. One finger pans, pinch zooms, two fingers turn.

The plant's numbers and the site's crane, crew and pace are made-up sample data; only the two
buildings are real. See [PLAN.md](PLAN.md) for the idea behind it.

## How to run

```
npm install
npm run dev     # then open http://localhost:5173
```

How to test it, step by step: [docs/testing.md](docs/testing.md).

## Test site

**https://51-116-238-135.sslip.io** (password-protected; ask Luka for the login). It runs on the Azure
dev box `buildable-dev` (51.116.238.135) and serves the latest `main`:

- **Auto-deploy:** a systemd timer (`factory-autodeploy`) checks GitHub every 2 minutes. When `main`
  changes it builds from its own clean clone (`~/deploy/factory-digital-twin`) and publishes to
  `/var/www/pourline`, which Caddy serves with HTTPS and basic auth. Unfinished work in other folders
  never reaches the site.
- **Deploy now:** `~/deploy-factory.sh` on the box. Log: `journalctl -u factory-autodeploy`.
- **The box turns itself off** after 30 minutes idle and every night; website visits don't keep it on.
  Start it (and "keep on 2 h") with the box's start button before testing.

The site is behind a password because it contains real Buildable project designs, so it is not put on
GitHub Pages or any other public host.

## Working from the server

The repo is cloned on the dev box at `~/physical/factory-digital-twin`. A Claude Code Remote Control
session named **factory** runs there (tmux session `rc`, window `factory`, started by `~/rc-start.sh`)
under its own Claude account (`CLAUDE_CONFIG_DIR=~/.claude-factory`). Open it from the Claude app or
claude.ai/code. The box has no GPU: it can run the app and take screenshots
(`node scripts/screenshot.mjs <url>`), but measure speed on a laptop. The laptop and the box are
separate copies: pull before you start, push when you stop.

Screenshots are in [docs/screenshots](docs/screenshots) (`mobile-*.png` for phones). How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
