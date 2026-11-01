# Pourline

The digital twin of a precast concrete company, on its real data: one app around the project, the
factory and the site, with Claude beside it. Claude sees everything and changes things only after a
"yes". The app is in English.

**See it live: https://51-116-238-135.sslip.io** (password-protected; ask Luka for the login. It is the
latest `main`. If it does not open, start the box first, see [Test site](#test-site).)

The top bar has Map · Factory (3D · Today · Yard · Calendar) · Sites (pick one: 3D · Plan · Report) and ⚙. One clock (▶) moves the
map, the factory and the sites together. **Start over** starts again.

- **Map:** the plant, the sites, the trucks on the road. The places are approximate.
- **Factory:** each day's casts in the plant's own molds, the yard, the trucks; today's list; the yard form; the casting calendar in their Excel format, with the casting order.
- **Sites:** pick a site from the list: the building going up, zone by zone, with what is waiting and why; the project's own plan: how it goes up, its casting, when it finishes; the project manager's daily report.
- **⚙:** the projects, and the plant's numbers: paces, days off, the assumptions.

Numbers come from their own files in `files/` and from Buildable. What we had to assume is marked, and
Claude says so. The product: [docs/product.md](docs/product.md). Everything we hold, explained: [docs/README.md](docs/README.md).

## How to run

```
npm install
npm run agent   # Claude and the company's data, port 8787; needs a Claude Code login
npm run dev     # in a second terminal, then open http://localhost:5173
```

How to test it, step by step: the end of [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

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

Screenshots are in [docs/screenshots/grafik](docs/screenshots/grafik) (`m-*.png` for phones). How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
