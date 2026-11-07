# Palantir lessons for Construction OS

Research from 4 November 2026. The question: Palantir solves a problem close to ours (a company whose data does not move in an organized way). What does it do, how, and what should we take from it?

**The answer in one line:** copy Palantir's design (one shared model of real things, every change a checked and logged action, the same for people and AI), but not its business model (million-dollar deals with engineers working inside the customer).

## How to read this

| Time | Read |
|---|---|
| 5 minutes | This page |
| 25 minutes | [report.md](report.md), the full report with sources |
| Deeper | The five research notes below, one topic each |
| ქართულად | [ka.md](ka.md), how Palantir works, simply, for print |
| How it works | [en.md](en.md), how Palantir works in technical detail, for print |

## The ten things to know

1. **Palantir's real product is the decision written back.** Data is mapped onto objects (machines, orders, plants) and links. That model is the "Ontology". Every change is an *action*: typed parameters, rules that decide whether it may run, side effects, and a log entry. Humans and AI agents call the same actions.
2. **We already built a small version of this.** The append-only event log, the `pourline` doors shared by the buttons and the agent, drafts for plan changes, and the element graph from Buildable. See the table in [report.md](report.md#construction-os-is-already-a-small-foundry-with-four-gaps-that-matter).
3. **Their AI agents get tools, not tables.** An agent can only query objects and call actions, and an action either runs on its own or waits for a person to confirm. This is the same as our rule that agent changes are drafts a person approves.
4. **Their money comes from a few huge customers.** The top 20 customers pay $146M a year on average. Forward-deployed engineers only make sense for deals of $1M and up. This does not fit a company the size of Elcrete.
5. **Their sales trick is the bootcamp.** Real workflows on the customer's own data in five days, at Palantir's expense, instead of a pilot of one to three months.
6. **They have barely entered construction.** McCarthy (June 2026, no results yet), Thomas Cavanagh (a mid-size civil contractor that moved its daily operations onto Foundry), and Jacobs. Their construction offering is mostly back-office work.
7. **Their failures have one cause.** Value has to be proven again and again. The NHS rollout is the warning: fewer than a quarter of hospitals were really using it, because local tools already did the job.
8. **Nobody owns the element's whole life.** Procore, Autodesk and Trimble are built around documents. Precast software (Tekla, Allplan, RIB, Elematic, IDAT) passes files one way, and erection status rarely reaches the factory. This is our opening.
9. **Most Palantir results are self-reported.** Customers state them on Palantir's stage, and nobody has audited them. Treat the numbers as claims.
10. **Do not call it "Palantir for construction".** Palantir now owns that phrase. Ours: *the operating record of every precast element, from design through mold, yard, truck, crane and invoice.*

## What this means for us

What the research suggests we change. Nothing is decided yet.

| Lesson from Palantir | What it means here | Where |
|---|---|---|
| The ontology is versioned data, not code | Move statuses, element types, rules and paces out of TypeScript constants into a versioned registry, changed only through doors | `STATUS` in `src/grafik/elements.ts`, `src/data/realPlant.ts`, product.md §2 |
| Every action has a declared signature | One registry for the doors: parameters, rules with failure messages, side effects, fact or plan | `server/company/store.ts`, `server/grafik/actions.ts` |
| Lineage: every number has a source | Add `source` (file, form or door call) to each element fact, and keep the original file | product.md: "every fact has a source" |
| Scenarios: many forks, compared side by side | Replace the single open draft with saved what-if plans that can be compared and merged | `grafikPlan`, `grafik-whatif` |
| Markings: restrictions follow the data | Enforce roles on the server before any client or investor link exists | PR #7, product.md §7 |
| AIP Evals | A fixed set of real Elcrete conversations in Georgian, scored before each release | agent-architecture.md |
| Bootcamp, not embedded engineers | A 1–3 day session that turns a prospect's last year of Excel into a 3D replay: capacity use, casts in no plan, conflicting dates, backlog | Sales |
| Land on one daily decision | Pick one measure: mold use, days in the yard, crane waiting, or promised vs real deadline | V1 scope |
| Notifications are a side effect of actions | Reconsider "no notifications" for narrow reminders, such as the grout reminder the manager asked for | product.md rule 2 |

## Risks for us

- **The services trap.** If every new producer needs code changes, we become a services business. Every Elcrete-specific change should end up as configuration.
- **The NHS pattern.** If we add forms on top of Excel instead of replacing it, people keep Excel.
- **One customer.** Fine for a start, but the product must not fit only Elcrete's habits.
- **Value must be re-proven.** Keep the forecast-matches-fact check as a standing report.
- **Focus.** Katerra raised more than $2B and went bankrupt by doing everything at once.

**The test that matters:** can a second precast producer be set up mainly by configuring data and running a bootcamp-style session on its own spreadsheets, with no new code?

## The research notes

Each note has the same shape per section: a takeaway, findings with sources, inferences, and gaps.

| Note | About |
|---|---|
| [1. Palantir's product](notes/1-palantir-product.md) | Foundry, the Ontology, actions, AIP, Apollo, security |
| [2. How Palantir sells and earns](notes/2-palantir-sales-and-money.md) | Forward-deployed engineers, bootcamps, pricing, Q3 2026 numbers |
| [3. Cases and failures](notes/3-palantir-cases-and-failures.md) | Industrial results, construction customers, churn, the NHS |
| [4. Construction software](notes/4-construction-software.md) | Procore, Autodesk, Trimble, precast vendors, startups |
| [5. Construction OS vs Palantir](notes/5-construction-os-vs-palantir.md) | Our product and code mapped onto Palantir's ideas, and the gaps |

The notes read the repo at `main` 725902f. Note 5 leaves out personal data from Elcrete's files on purpose.
