# Factory digital twin plan

**A game-like view of a real precast factory. It shows what is happening, finds the slowest step, and tells you what to change: a robot, a machine or a better schedule.**

Build a simple digital twin of Elcrete's whole precast factory. Use it to find what the factory needs, test changes before making them, and research better ways to do each step. Keep it simple underneath and nice to look at on top.

Build this as an independent company. Element Holding gives access to a real working factory, and Elcrete becomes the first customer. The aim is for it to work in other factories later.

## The big picture

**One connected picture of how a precast building gets made, from design to the finished building.**

1. **Design (Buildable):** engineers design the building piece by piece.
2. **Factory (Pourline):** those exact pieces get made. You see each step, the queues and the bottleneck.
3. **Site:** the same pieces get delivered and lifted into place. You see progress and what the site is waiting for.

Every piece has one record that follows it the whole way: designed → cast → cured → stacked → delivered → installed.

Why it is strong:

- Most tools cover only one part: design software, factory software or site software. Almost nobody connects all three.
- Element has all three in one group, and Buildable already does design. That combination is rare and hard to copy.
- Connected, the twin answers real questions: "If the factory adds 4 molds, does Maxima finish 2 weeks earlier?" or "Where should the robot go?"
- The same data feeds the money options below: advice to factories, insight for robot companies, and per-piece quality and carbon records.

The real test: today it runs on sample numbers. It becomes real when Elcrete's real step times and one real site's progress feed into it.

## The idea

1. **Split the factory into steps.** Cover everything from raw materials to dispatch.
2. **Write a card for each step** with real numbers (see below).
3. **Join the cards into a twin.** It shows how work flows through the factory, where it waits, and which step holds everything back.
4. **Simulate changes.** Test a new schedule, layout, machine or robot in the twin before doing it for real.
5. **Research each step.** For example: "Step 3 uses this machine. What do better factories use? What would it cost?" Test the answer in the twin.
6. **Improve, measure, repeat.**

## What it looks like

A game-style 3D view of the factory, like a strategy game, running in a web browser. Simple shapes, not a detailed copy.

- The factory floor with each step: receiving & sorting, cutting & bending, cage assembly, into mold, pouring, curing, out & stacking. Trucks take stacked pieces to sites.
- Pieces moving through, with queues that turn red when they back up.
- Cranes and molds shown as free, busy or broken.
- Click a step to see its card: time, waiting, defects.
- Top numbers: pieces made today, on-time delivery, the current bottleneck.

The view is a window on real numbers, not a replacement for them. It also makes the product easy to sell and easy for factory staff to use.

## Step card

| Field | What to write down |
|---|---|
| Inputs and outputs | What goes in and what comes out |
| People | Who works on it and how many |
| Equipment | Machines, molds, cranes, tools |
| Time | How long it takes and how long things wait before and after |
| Problems | Breakdowns, defects, rework |
| Cost | Labour, materials, energy |
| Data source | Camera, production record or worker confirmation |

## Why simple first

- **Faster.** A simple twin of the whole factory takes weeks. A complex one takes months or years.
- **Easier to keep in sync.** Every extra detail is one more thing to update when the factory changes.
- **Gives the same decisions.** Finding the slowest step or testing a schedule needs times, queues and output, not a 3D copy.
- **Easier to trust.** Fewer parts make it easier to check and fix.

Add detail only where the twin points to it. If it says "a robot at step 4", model step 4 in detail and keep the rest simple.

## Rules to remember

- **Most losses sit between steps.** Measure waiting, not just the work.
- **Fix the slowest step first.** Speeding up any other step does not add output.
- **Prove the twin works.** Before trusting it, check that it matches a past month of real production.

## Keeping the twin in sync

- Keep it simple so updates are quick.
- Feed it live data from cameras and production records so most of it updates itself.
- Make factory changes go through the twin first, ideally tested there before they happen.
- Compare the twin with real output every week. A big gap means it missed a change.

A twin that stays in sync cheaply is itself something other factories would pay for.

## How we make money

Not proven yet. These are the options to test:

1. **The twin's answers.** It tells a factory what it needs: a robot, a machine, a new schedule, or nothing. Factories pay for that.
2. **Insight for robot companies.** "Precast factories most need help with these 3 tasks" tells them what to build and who will buy it.
3. **Cheap monitoring.** A low-cost way into many factories, with more data from each one. It will not earn much on its own, because camera monitoring is crowded.
4. **Robot training data.** Detailed recordings of workers doing tasks, with the quality result attached. Collect these only for the tasks the twin flags. Robot companies pay much more for this than for plain video.
5. **Later:** subscriptions, a share of savings, renting robots, a worker task guide, and a record of each piece's quality and carbon.

Get worker and owner permission for any data use in contracts from day one. Keep enough of the best data to build our own products.

## First milestone

1. ~~Build a clickable prototype of the view with sample precast data, to show at Elcrete and to buyers.~~ Done (see below).
2. Walk through Elcrete with operators and managers.
3. Write a card for every step with real numbers.
4. List the available cameras and records.
5. Find the bottleneck. It becomes the first step to research.
6. Talk to 5–10 factory owners outside Element and 2–3 robot companies about what they would pay for.

## Where we are (26 October 2026)

The prototype, **Pourline**, runs in the browser, on desktop and phone:

- **Map** of the plant, the building sites and trucks on the road.
- **Factory:** the 7 real steps (receiving & sorting → out & stacking) with queues, cranes, molds, the bottleneck and What if? tests.
- **Two building sites** with real buildings from Buildable (Movie Studio, 718 pieces; Maxima, 644). The factory makes their pieces, trucks deliver them, a crane installs them in a valid order, and the site shows when it is waiting for the factory.
- **Own look** (concrete & orange), light on the graphics card.
- **Test site** on the dev server, updated automatically from `main` (see README).

Only the two buildings are real. Factory times, crews, crane pace and locations are sample numbers. Next: steps 2–6 of the milestone above, starting with real Elcrete step times.

## Still open

Budget, team, technology choices, dates, savings and outside demand.

Background research: [construction-physical-ai-research](https://github.com/l0rtk/construction-physical-ai-research).
