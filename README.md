# Factory digital twin

A clickable prototype of a "digital twin" for a precast concrete factory, styled like a strategy game.

## What this is

A 3D view of a sample precast plant running in the browser (working name **Pourline**). Pieces move
from rebar, through molds, casting and curing, to the yard and out on trucks. The top bar shows pieces
made today, on-time delivery and the slowest step (the bottleneck). The left rail shows the seven
steps as one process line, with the queue waiting before each step. Click any step, crane, mold,
truck or piece to see its details on the right. "What if?" tests a change (for example steam curing
or a third shift) over 5 simulated days and compares it with today.

All numbers are made-up sample data. See [PLAN.md](PLAN.md) for the idea behind it.

## How to run

```
npm install
npm run dev     # then open http://localhost:5173
```

Screenshots are in [docs/screenshots](docs/screenshots). How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
