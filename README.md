# Pourline

The digital twin of a precast concrete company, on its real data: one app around the project, the
factory and the site, with Claude beside it. People can do everything by hand; Claude helps when asked,
and its plan changes are only drafts until a person says yes. The app is in Georgian.

**See it live: https://51-116-238-135.sslip.io** (password-protected; ask Luka for the login. It is the
latest `main`. If it does not open, start the box first, see [Test site](#test-site).)

The top bar has Map · Factory (Today · All projects · One project · Yard · Replay) · Sites (pick one: Today · Assembly plan · Order · Replay), a month calendar for the day on screen, undo and ⚙. The calendar drives every screen: past days show what happened and can be corrected, coming days show the plan. **Start over** is in ⚙.

- **Map:** the plant, the sites, the trucks on the road. The places are approximate.
- **Factory:** today's list, closed in one tap, with what was not done and why; all projects on the calendar in their Excel format with the 3D under it: click a block to see its elements, drag it to move it; one project's 3D, where elements are clicked to set their status, mark a defect or add documents; the yard form; the replay of the plant.
- **Sites:** pick a site from the list: its list for the day (receive, install, fix); its assembly plan on the same 3D; how it goes up; the replay of the building going up.
- **Every element** of a project from Buildable has its own record: status (Planned, In mold, Cast, Shipped, On site, Installed, Fixed), a dated history, a defect mark, and documents.
- **⚙:** the projects, and the plant's numbers: paces, days off, the assumptions.

Numbers come from their own files in `files/` and from Buildable. What we had to assume is marked, and
Claude says so. The product: [docs/product.md](docs/product.md). Everything we hold, explained: [docs/README.md](docs/README.md).

## The project flow (`?flow`)

One screen for a project from the day it arrives to the daily report: the 3D, a date, and click anything to open it. The site plans assembly stage by stage (foundations, columns, beams and up), the plant checks its load, both agree; then each marks the day's work, with reasons and new dates for what slips. Files go on elements.

Each side has its own link with only its own work, and its own 3D colors on a progress page with its reports and files:

- `?flow&as=factory`: the plant: check the load, cast, ship, the day's report, progress.
- `?flow&as=site`: the site: new project, assembly plan, agree, assembly, the day's report, progress.
- `?flow&as=ceo`: the owner's dashboard, to look at: both sides' progress, what is late, what moved and why, the last reports.

People sign in: each has a personal link (`?flow&login=…`) and stays signed in. Their role (plant, site, owner) picks the screens above, and the server lets each change only their own side's work; a site manager can be given their projects. Every change keeps the person's name. The first person to open the app gives their name and becomes the owner; the owner adds the others (menu, top right: ხალხი), copies their links, gives new ones or turns people off. Claude works with the permissions of the person talking to it. Before anyone is made, `?as=` and plain `?flow` (every step) still work. Test: `scripts/e2e-flow.mjs`, against a dev server with its own `HOME`, never the live one.

## The interviews (`?interview`)

Claude interviews each person about their work, in Georgian, one question at a time with answers to tap: their job, team, daily report, the sheets they keep, handoffs, documents, where time is lost. It starts from what we already know (docs, `files/`, earlier interviews) and asks them to confirm it. Their picture fills in beside the chat. People they name wait for the owner's yes.

- The owner adds a person (ხალხი: name, job title, access) and sends them `?interview&login=…`; the page opens on its own.
- `?interview&all` (menu: ინტერვიუები): who is done, what each said, the people named, to add with a link or skip.
- Files are read with names, personal numbers, pay and bank details hidden (`server/interview/files.ts`). The plan: [docs/product.md](docs/product.md) section 16.

## How to run

```
npm install
npm run agent   # Claude and the company's data, port 8787; needs a Claude Code login
npm run dev     # in a second terminal, then open http://localhost:5173
```

How to test it, step by step: the end of [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The test tasks, by hand and by asking Claude: `scripts/e2e-work.mjs` and `scripts/e2e-claude.mjs`.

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
claude.ai/code. The box has no GPU: it can run the app, but measure speed on a laptop. The laptop and the box are
separate copies: pull before you start, push when you stop.

Screenshots are in [docs/screenshots/work](docs/screenshots/work) (laptop, tablet, phone; older ones in [docs/screenshots/grafik](docs/screenshots/grafik)). How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
