# Navigator

What we hold, what each thing is and where to start. It is for the team: it holds Elcrete's data inside, so it does not go to the client like this.

## Where to start

| I want | To read |
|---|---|
| What we are building and why | [product.md](product.md) |
| Running the app, the test site | [../README.md](../README.md) |
| How the code is put together, how to test | [ARCHITECTURE.md](ARCHITECTURE.md) |
| How to build the agent | [agent-architecture.md](agent-architecture.md) |
| What to learn from Palantir, and where we stand next to other construction software | [research/palantir/](research/palantir/README.md) |
| How Elcrete works, in their own words | The transcript, the questionnaire, the idea document (below) |

## Our documents

| File | What it is | State |
|---|---|---|
| [product.md](product.md) | The only document on the product: the OS, requirements, the element's path, the order of work, open questions | In force. If it differs from another document, this one applies |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Stack, server, doors, screens, deploy, test | Describes today's app (Pourline), the `?factory` screen is not written yet |
| [agent-architecture.md](agent-architecture.md) | General template: the agent is Claude Code, the app is its environment | The "for this app" part and the 6 questions to decide at the end are not filled in yet |
| [../README.md](../README.md) | Running, the test site, working on the server | In force. `?factory` is not written yet |
| [research/palantir/](research/palantir/README.md) | Research, 4 November: Palantir's design, sales and failures, construction software, and how Construction OS compares | Research. Suggestions, nothing decided |
| [screenshots/work/](screenshots/work) | The work screens at laptop, tablet and phone sizes | Created by `scripts/e2e-work.mjs` |
| [screenshots/grafik/](screenshots/grafik) | The app's screens. `m-*` for the phone | Created automatically by the old run, since removed |

## Elcrete's material

Where the numbers come from: the last column shows where the code uses them.

| File | What it is | Main point | In code |
|---|---|---|---|
| [`Oct_30_at_4_02_PM_kat.html`](Oct_30_at_4_02_PM_kat.html) and `.m4a` | The 30 October meeting with the project manager, 1 h 3 min, the end is cut off | Kakauridze and Khvichia set the dates, with a margin. The manager joins late, drawings arrive incomplete, he plans erection in Microsoft Project in groups. Nothing is connected. He wants one-click marking in 3D | No |
| `files/Buildable მოკლე კითხვარი…docx` | Their answers to the questionnaire, 19 October | The plan is made two months ahead, with low accuracy. Paces are per 24 hours and depend on size and mold. First problem: a real schedule, connected to the factory plan | `src/data/realPlant.ts` |
| `files/buldable გეგმა გრაფიკის…docx` | The factory side's wishes, 14 points and 5 stages, 19 October | A planner like Microsoft Project with 3D. AI proposes, calculation checks, a person approves | No |
| `files/ჩასხმები.xlsx` | Fact: what was cast, by mark and day. Sheet2's numbers are unknown | The biggest real data | `grafik-journal`, `realPlant.ts` |
| `files/KMC გეგმა გრაფიკი…xlsx` | The mold calendar, by day, colour = project | KMC's paces | `realPlant.ts` |
| `files/Copy of გაერთიანებული…xlsx` | The casting schedule, 16 October: start and finish by project and type, for Movie Studio (twice), KMC and TLC | The plan only, no counts and no fact. See below | Not directly |
| `files/ობიექტის ყოველდღიური რეპორტი.xlsx` | The site's daily report, January to July 2026: 498 rows of labour and machinery, by project code (ELCR94, 60, 82, 73, 69), 151,085 ₾. Its status column is empty. **Holds workers' names and pay** | After installing come welding, hook cutting and grout, which is why there is a Fixed status; a defective purlin went back to the factory on 17 July; real site pace (8–13 columns, 48–92 purlins on the days recorded); stops and why. Which projects the codes are is not known yet | Statuses only |
| `files/2025 chamosaskhmeli…xlsx` | What is in production, 9 October, by Nikoloz Kakauridze: counts by project and type for Ponichala I and II, gamarjveba, TLC, Zoomer, Maxim | gamarjveba is the same as KMC. No dates. See below | Not directly |
| `files/საწარმო • 3D განლაგება.html` | The hall's plan with dimensions, built by them | The molds' places | `src/data/realHall.ts` |

### How they keep the plan today

From the two spreadsheets above, the plan is made and kept by hand in two separate files:

- **One counts, the other dates.** The counts file has how many of each type a project needs (for example 2,433 purlins in all). The schedule has a start and a finish per type and project. The only projects in both are KMC (gamarjveba) and TLC, so for the rest the counts cannot be put against the dates.
- **By type, not by element.** No marks, no daily quantities, nothing on what was actually cast. That is in `ჩასხმები.xlsx`, a third file.
- **One project after another.** Each project's dates start about where the one before ends: Movie Studio from 17 September, KMC from 8 October, TLC until 9 January 2027.
- **Small errors of typing by hand.** Movie Studio spelled two ways (კინოსტიდია, კინოსტუდია); one date written as text (30/09/2026); columns counted by size (50×50 to 70×60) in one file and as one type in the other; sockets have dates but no counts.

**Current projects (an employee, 4 November):** Ponichala, TLC, Zoomer, Maxima, KMC. These are the counts file's projects (gamarjveba is KMC; Ponichala is counted in two parts), so the counts file is the current list. Movie Studio, in the schedule, is not among them: most likely finished.

What it means for us: the counts come from Buildable and the fact from the factory's daily marks, so one plan replaces both files.

### Transcript: caution

- It is automatic and has errors. Check a number or a name in the audio first.
- The speaker numbers are unreliable. Speaker 1 is the project manager, Speaker 2 the questioner, Speaker 4 comes in at 38:27. The names are not confirmed.
- The commit says Nika Gunashvili, but this surname does not appear in the text, Nika is spoken of in the third person.
- It does not go to the client or outside: 10:42 and 51:11 are sensitive passages.

## What does not match product.md

We read the sources and compared them with product.md. This is to be decided, product.md has not been changed yet.

| Topic | Source | product.md |
|---|---|---|
| Pilot | Questionnaire, Q12: „ნიკორას პროექტი უკეთესი ვარიანტი იქნება“ [The Nikora project would be the better option] | §9: V1 on Ponichala, §12 Nikora is not included |
| V1's contents | Questionnaire Q12 and stage 1: first the schedule, mold load | §4: both are in V2 |
| Reminder | Manager, 32:03: an advance reminder for grout | Rule 2: no notifications, but §6 says "reminders" |
| Agent's proposal | Idea document, §14: at a delay it proposes by itself | Rule 3: when asked or when the plan changes |
| Who decides | Transcript, 55:05: Kakauridze changes the priority | §7 CEO, §15 still a question. Kakauridze is written nowhere |
| Photo | 38:16: before the concrete is poured | §5: at the status "Cast", there is no step before pouring |
| Paces | Questionnaire Q3: not the same for all projects | §11 does not state this condition |
| Purlin pace | Questionnaire: 12 | §12: 24 from the journal, the basis is different |

## What product.md lacks

- Dependencies, critical work, each project's buffer and the 3D date slider (idea document).
- Rule: if a mold has to be reworked, changing the order is not worth it (43:05).
- There are two changeable molds, more are coming (9:33).
- FMG and Cost Control hold only site costs, not the factory's (22:47).
- The grout quantity is counted from the holes (33:17).
- The middle link between the client and the elements' client (10:32, 20:38).
- Rebar samples per batch at an accredited laboratory (41:09), a concrete protocol for every delivered batch (40:00).
- Who does the act's photo and the cubes (39:20, 39:38). This partly answers the question in §15.

## To check in the audio

Column 80 a day (15:31, 16:15) or 8–10 (46:49); mold dimensions 60×70 (9:21) and 70×65 (44:21); whether "Form 2" is Cost Control or not (21:33).
