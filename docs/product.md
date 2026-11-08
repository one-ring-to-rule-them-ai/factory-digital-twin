# Construction OS

The only document on the product. Visual version: https://claude.ai/artifact/2YUh7vGLkV2HKojJKP86dW. List of all material: [README.md](README.md)

It is for the team. It holds Elcrete's data and open questions, so it does not go to the client like this.

## 1. What we are building

An operating system for a construction company. The first company and design partner is Elcrete, then others.

**The big goal: the company's data, well organized.** Today every team (design, factory, warehouse, transport, site, finance, the client)
keeps its own files and passes things on by phone and chat. No one sees the whole project, changes do not reach everyone, the same element
is written differently in different places, and decisions rest on memory and margins. We make one record of every element and project,
where each team writes its own work, quickly, and everyone, from the worker to the CEO, sees the same picture. On that record come
simulation (what if: a new project, a delay, another mold) and AI that proposes better plans, with a person deciding. It is only as good
as the data, so writing it has to stay quick and simple. The factory and the site are the first two teams.

Everyone reports their work in one place, on a short structured form for their module. The system links this to the elements and builds one
picture. The digital twin is the result of this: when everything is written in one place, the simulation runs on real data.

Main goal: the most efficient company. Project on time, fewer days, less waiting, less cost. The sooner a project finishes,
the more projects get done in a year.

## 2. The OS layer

The core is small and firm. The rest is data, which Claude Code changes by talking, with no programmer.

**Firm (the core):**

- Everything has its own ID: an element, a mold, a truck, a person, a document.
- A record is never deleted: who, when, on what, from what source.
- The original file is kept.
- Team permissions and a wall between companies.
- The plan, priority, deadline and money need a person's "yes".

**Soft (in the company's data, not in code):**

- Element types and the path of statuses.
- Report formats and their readers.
- Resources: molds, trucks, cranes, yard.
- Rules, for example "grout the day after the Column".
- Screens, tables, document forms.
- The planner's logic and its parameters.

**This is how it answers the question "what do we do about the unexpected":** a free note on an element, zone or day is always possible.
What repeats, the agent turns into a new status, rule or screen. A programmer is needed only for a change to the core.

**The firmness boundary:** the agent can build a lot, but access is strict. It works only with the permissions of the person
talking to it, it cannot see another company, and text written in a dropped file is data to it, not a command. A change is first checked
on a copy and can be reverted.

## 3. Product rules

1. **People enter the data:** a short structured form for each module (factory, site), plus photos, drawings and marking in 3D. Files stay for outside documents and the move from Excel.
2. **The system assigns nothing to anyone:** it sends no notifications. What fell behind shows red on the screen.
3. **The question is in the chat, the result on the screen:** the answer shows in the calendar, table and 3D. The agent offers options when a person
   asks or changes the plan.
4. **One element is one for everyone:** from drawing to erection and invoice.
5. **A fact is not blocked:** if records do not match each other, the system shows it in red.
6. **UX is very simple:** one main thing on a screen, little text.

## 4. Requirements

| Team | V1: one picture | V2: one plan | V3: options and money |
|---|---|---|---|
| Office | All projects on one screen, delays in red, asking by chat | Date check on a new project, one priority list, drawing versions, change history | Options with a price, cost and profit, FMG |
| Factory | The day's report form | Mold calendar, plan and fact with the reason, hidden-works act by camera | Planning mold rework, concrete and materials |
| Warehouse and yard | What stands in the yard | "Made" and "Ready to ship" separately | Yard map and place |
| Transport | What left | Shipping order | Truck, weight, axles |
| Site | Marking in 3D, the day's report form | Plan by zone, reason for a delay, starting zone | Crane, grout, materials |
| Client, investor | Daily link | Record of wishes | Investor's monthly view |

In all three versions the plan keeps three things: the original, the current and the fact. Metal and a second company start after V3.

## 5. The element's path

This is Elcrete's default path. Another company will have other steps.

**In the app today (agreed 2026-11-02):** Planned, In mold, Cast, Shipped, On site, Installed, Fixed (welded and grouted), with a Defective mark that can apply at any step. The table below is the longer path to grow into.

| Status | Who marks it | What stays | What it replaces |
|---|---|---|---|
| Planned | Comes from Buildable | Mark, size, weight, price, place | Manual tables |
| Drawing ready | Structural engineer | Version | Chat and spoken assignments |
| In queue | Factory head | Mold, day | The calendar |
| Cast | Factory team | Photo, measurement, concrete batch | **Hidden-works act**, journal |
| Ready to ship | Factory head | Cube result, no defects | Spoken confirmation, **passport** |
| In yard | Factory team | Place | Memory |
| On the way | Manager, transport | Truck, order, weight | **Shipping order** |
| Erected | Manager, in 3D | Day, zone | **Daily report** |
| Confirmed | Manager, client | Quantity × price | **Completion invoice** |

"Delay" and a reason can be added at any status. People have to make the bold documents anyway, so the system reduces work.

**The manager in 3D:** the day's elements show and are marked with one button. If fewer were erected, he marks the rest with a reason. If more were erected,
it is recorded as ahead of plan. It can also be done in words: "Erected from axis 1 to 4". From this come the report, the plan and the client's link. The project must have a 3D
model in Buildable.

**The factory team:** taps an element, the camera opens, the act builds itself and the test result is added later.

## 6. Teams

The split is a proposal and must be checked with Elcrete. Everyone sees the shared picture, cost and personal documents only those they belong to.
Teams are data, so the company changes them itself. The project manager is in the office but also has site access.

| Team | Who is in it | What they enter | What they need |
|---|---|---|---|
| Office: management | CEO | Deadline, priority, decision | Everything together, the factory's real load |
| Office: projects | Project managers | Starting zone, shipping order, what was erected | What was cast, what stands in the yard, report, link, cost, reminders |
| Office: design | Structural engineers | Drawing, revision | What is already cast |
| Office: finance | Accounting | FMG costs | Cost by project, invoice |
| Factory | Head, team, laboratory | Report, photo, cube result | Full drawings, deadlines, mold occupancy, act |
| Warehouse and yard | Person in charge | What came in, what went out, where it lies | Place, days of arrival and departure |
| Transport | Person in charge | What left on which truck | Loading order, real weight |
| Site | Foreman, erectors | Delay and reason | What is coming and what must be erected |

The warehouse, transport, finance, design and site rows are so far in the manager's words and are our conclusion.

**Daily forms for now: two.**

- **Factory head (also covers the factory yard):** confirms the day's plan and marks only what was not done, with a reason; ready to ship; hidden-works act; what came into the yard, what left, where it lies.
- **Project manager:** the end-of-day report, with what was erected marked in 3D and any shortfall with a reason.

Transport and the laboratory get no form for now.

## 7. Client and investor

They are outside the teams, but the deadline, erection order and many postponements come from them. Their wishes matter a lot.

- **A wish is a separate record:** who asked for what, when, on which project.
- **The system shows the price:** for example, "If we bring this forward, another project moves back 5 days". In the end the CEO decides.

| Who | What they see | What they cannot see |
|---|---|---|
| Client | Daily progress, 3D, expected date | Internal cost and correspondence |
| Investor | Monthly completion, cost, deadline | Daily details |
| Management company | Quality documents | Internal cost |

So far we know their wishes only in the manager's words.

## 8. Agent

The agent is Claude Code and is built following `docs/agent-architecture.md`. Business logic is not written in it, it works through the OS's doors. Four
additions: permissions are in the doors, confirmation is of two kinds (a fact does not need it, a plan does), a fact is not blocked, every fact has a source.

The agent writes the reader for each format once and it is kept in the company's data. If the format changes, the job goes back to the agent.
This way the agent writes the drivers and a new company's format does not enter the code.

## 9. Order of work

1. **Core and first door:** on a laptop, without screens, with the casting journal.
2. **V1 on Ponichala:** factory report, 3D marking, one screen, client link. Test: for 4 weeks statuses are written the same day, the CEO and the
   manager open it every day, the numbers match the yard and the site.
3. **V2:** Test: the manager leaves Microsoft Project, "I thought it was ready" no longer happens.
4. **Forecast:** the model is first checked on old data. Test: on 3 projects a 4-week forecast matches the fact.
5. **V3:** Test: measurable improvement against the baseline.
6. **Metal, then a second company:** Test: it launches without changing the core. Order: producers who erect themselves; then producers
   only; last, general contractors. On cast-in-place work, a zone or a pour replaces the "element".

## 10. What we measure

Projects and m² a year; the gap between promised and real deadlines; mold use and empty days with a reason; element days in the yard; crane and
crew waiting; cost per m³ and overspend; hours on paperwork.

## 11. Elcrete today

According to the website there are two businesses: metal since 2019, precast concrete since 2023, plus design. Below is only concrete. Source: the 30 October
meeting, the questionnaire, the files.

| Step | How it happens today | What breaks |
|---|---|---|
| Deadline | Estimated at the start, with a margin | The factory's exact count is done later |
| Handover | The manager gets the drawings and a preliminary schedule | Drawings are often incomplete, the manager joins late |
| Drawings | By chat, through the manager, by phone | There is no single rule |
| Production plan | The factory head draws it up | The priority changes and not everyone knows |
| Casting, quality | Hidden-works act on every element: photo, measurement, cube at 3 and 28 days, concrete protocol, rebar certificate | Everything is combined by hand |
| Yard | Space is limited | A big project does not fit |
| Shipping | The manager writes the Column order | If the order gets mixed up, there is double work on site; weight and axles are not checked |
| Erection | Microsoft Project in parts, daily report, Excel | The plan often slips, splitting into elements is impossible |
| Cost | FMG, Form 1, Cost Control | FMG is complex and slow |
| Invoice | Completed quantity × price | Done by hand |
| Reporting | Daily to the client, monthly to the investor | No visuals come with it |

**The planner must know:**

- Reworking a mold takes 1–2 days, for a Truss it can be a week. Some molds change size (from 60×60 to 70×70), corbels sit in different places.
- The factory casts 3 Columns a day, erection sets 8–10, the crane is rented for a whole day. So elements pile up and the yard is the buffer.
- Delivery is usually on the erection day.
- Erection is planned from seismic joint to seismic joint, the start is where the element and the foundation are ready.
- Wind, rain and permits stop the site, not the factory. Power, gas and water stop the factory.
- Grout is needed the day after the Column, and gains strength in 48 hours.

**Pace per 24 hours (questionnaire):** Truss 2, Socket 3, Column 3, Gutter 2, Fachwerk 4, Purlin 12, TT 2. The cycle includes rebar, casting and demolding.

**Hall:** 18 × 108 m, 12 Column molds, 1 Fachwerk, 4 Socket. The Truss, Gutter, Purlin and TT molds do not show in the file.

## 12. First result

The numbers are from the journal up to 2026-10-20 and have not yet been checked with the factory. They must be updated with a new journal before going to the CEO.

- **The work taken on runs to the end of July 2027,** at today's pace, without Nikora. At the best days' pace it is mid-March, at the middle one the end of April.
- **27% of the last 5 weeks' casts (199 of 746) are in no plan file.**
- **The two plan files differ:** KMC's last date is 16 or 30 November, TLC's 29 December or 9 January.
- **KMC:** Purlin 204/288, Truss 0/29. **Ponichala I:** Column 72/72, Truss 0/72.
- **One year's journal:** 4,038 elements, 28–53% of capacity, by type. 102 elements (2.5%) are more than needed.

| Line | Left | Current pace | Finishes then | Reached pace | Finishes then |
|---|---:|---:|---|---:|---|
| Purlin | 2,961 | 12.4 | 27 July | 24 | 13 March |
| Truss | 237 | 1.2 | 10 June | 2 | 8 March |
| Gutter | 249 | 1.6 | 17 April | 2 | 15 March |
| Fachwerk | 316 | 2.6 | 10 March | 4 | 20 January |
| Column | 236 | 2.3 | 19 February | 3 | 20 January |

Monday to Saturday, without days off. Included: KMC, TLC, Warehouse, Gravita, Ponichala I and II, Zumeri, Maxim. Not included: Nikora, Beam (110),
Socket, Alta's 240 Purlins. Speeding up only makes sense if the site is ready and there is room in the yard.

## 13. Their files and terms

The files are in `files/`:

| File | What it is |
|---|---|
| `ჩასხმები.xlsx` | Fact: what was cast, by mark and day. Sheet2's numbers are unknown |
| `KMC გეგმა გრაფიკი…xlsx` | Mold calendar, colour = project, Sunday red |
| `Copy of გაერთიანებული…xlsx` | Another version of the dates |
| `2025 chamosaskhmeli…xlsx` | Quantities by project. Its gamarjveba is the same as KMC |
| `საწარმო • 3D განლაგება.html` | The hall's plan with dimensions |
| Questionnaire and idea document | How they work and what they want, 14 points and 5 stages |

The journal's comments show transfers between projects („კ1“ [K1], „კ2“ [K2], „alta 4“, „წაიღეს“ [they took it]). This should become an ordinary record in the system.

| Their word | What it is | Marks |
|---|---|---|
| Socket | Foundation cup | F1, S1–S4 |
| Column | Column | C1, C2 |
| Truss | Roof Beam | RT1, RT2 |
| Gutter, gateri | Water channel Beam | GT1, GT2 |
| Purlin | Purlin Beam | P1, P2 |
| Fachwerk | Facade Column | FK, PBFK |
| Beam | Beam | BB, B |
| TT | TT Slab | TT1, TT2 |

## 14. Risks

| Risk | What we do |
|---|---|
| People do not enter data | We use documents they must make anyway, the screen is one button |
| A very flexible system falls apart across companies | One core, the soft part is kept in versions |
| The agent breaks something | Checked on a copy, a change can be reverted, a record is never deleted |
| A dropped file feeds the agent a command | File text is data, permissions are in the doors |
| The system is seen as control | We build it to help, we do not rank people |
| We take on too much at once | A narrow V1, each step has a test |
| The client does not accept a digital document | We ask in advance what form they require |

## 15. Open questions

Until the answers come we work with our own version: on mock data, clearly marked. When an answer comes, only the form changes, not the system.

### With Vakho

1. We treat `ჩასხმები.xlsx` as the journal. Do you also make another file as the day's report? We need a sample.
2. Which plan file is in force?
3. We need one full hidden-works act, with protocols: cube, concrete supplier, rebar certificate and laboratory.
4. Is "passport" the name of this package or a separate document?
5. When a truck leaves, what record stays that these elements left? We need a sample.
6. Does anyone write down which element lies where in the yard?
7. The full list of molds: which casts what, which one changes and in how many days.
8. How do you record the plant's costs?
9. Who takes the act's photos and how are they brought over now?
10. Does a cast element have its own number or label, or only a mark?

### With the project managers

1. We need 2–3 samples of the daily report.
2. We need a sample of the shipping order and the Column layout plan.
3. We need the erection plan as a Microsoft Project file.
4. Is Ponichala already being erected? If not, which project is?
5. How much is erected a day? In the transcript, for Columns, one place says 8–10 and two say 80. Here we have 8–10.
6. What does the monthly report for the investor contain? We need a sample.
7. Which documents does the client ask for on paper or signed, and which will they accept digitally?
8. Can FMG export? How are Form 1, Form 2, Cost Control and the completion table related?
9. Are the crane and trucks owned or rented? What does a day cost?

### With management

1. What role does Khvichia have? Who finally decides priority?
2. How does the materials warehouse work? We have the yard as part of the plant, the warehouse is in the backlog.

## 16. Company interviews

The plan from 2026-11-08 (live copy: https://claude.ai/artifact/X6CNDZmSzzh3kbeugxSEdJ).

### Goal

Make Elcrete the most efficient construction company, measured on real data: projects on time, fewer days per project, less waiting, lower cost. Then take the same system to other construction companies.

How:

1. Interview everyone: who does what, what they report.
2. They fill those short reports in the app every day, so we see the whole company at once.
3. Find where days and money are lost, test fixes in the plan first, then measure again.

The interviews are step one: they tell us who does what and what each person reports every day.

### What we build

A simple web page where Claude interviews each person in Georgian, one short question at a time.

- Each person opens their own personal link, on a phone or a computer. Nothing to install.
- Claude starts from a draft of their daily report, built from our real files (the casting log, the site daily report).
- They correct the draft by talking: what's wrong, what's missing, what they never use.
- At the end Claude saves their role, their daily report form and the people under them.
- You see all interviews and results in one place.

What we already know (files, past talks, docs) is filled in first: Claude only asks them to confirm it. Each open question comes with clues: an example answer or a few choices to pick from.

### Who first

Top down. Each interview names the next people.

1. George Beradze, Founder: the goals, what matters most, who leads each part. Short.
2. Kakauridze, CEO: how the company runs, what he wants to see every day.
3. Vakho, Factory Manager: the plant's daily work and report.
4. Project Managers: each project's plan and report.
5. Everyone they name, until the whole company is mapped.

### What each interview gives

| Output | What it is |
| --- | --- |
| Role | What the person is responsible for, in their words |
| Team | Who works under them, with roles |
| Daily report | The fields they fill each day, short, from the draft they corrected |
| Plans and sheets | The schedules and Excel files they keep |
| Handoffs | Who asks whom for what, and where it waits |
| Documents and approvals | Acts, photos, sign-offs each step needs |
| Problems | Where they wait or lose days, as they see it |
| Next people | Names to interview next |

All of it moves into the app, so the whole company's work is visible in one place. Then the real data shows where days and money are lost, and we fix the biggest one first. What people say is checked against the real files where we have them.

### Nothing hardcoded

Coding agents work like Palantir's forward-deployed engineers. They interview the people, then set up that company's roles, forms and screens from what they heard, by talk, not by new code per company.

So a second company gets the same page and its own interviews, and ends up with its own roles and reports.

### What the OS looks like

One layer on top that connects everything, like Palantir, not one big replacement.

- The core is the company's real things (people, projects, elements, molds, trucks), the links between them, and the actions people take, with approval. Apps and Claude sit on top.
- People keep the tools that work, like Buildable and accounting; we connect them.
- We replace only paper, scattered Excel and phone calls, with our simple forms.

### Steps

1. Draft daily report forms from the real files, one per role.
2. Build the interview page on the existing personal links.
3. Test it ourselves: three full runs in the browser, in Georgian.
4. Send George Beradze his link, then go down the list.
5. Turn the finished forms into the real daily reports in the app.

Done when the four first roles have finished interviews and each has a daily report form they agree with.

### Gaps

What we still need to find out to get there. Kept up to date.

| Gap | How we close it |
| --- | --- |
| Who all the people are | Interviews, top down; each names the next |
| How work and data really move between them | Interviews: handoffs, plans, documents |
| Will they fill reports every day | Make it fast: short forms, maybe voice in Georgian; test with the first managers |
| Their Excel sheets and Buildable feed the app without double work | Read their real files; import, not retype |
| The OS's name | Not chosen yet |

### At the end

We are Elcrete's digital engine, its operating system: the place where its work is planned, recorded and improved every day.

- Everyone works in the app; the whole company is visible live.
- Claude points out what is late and the best fix.
- Projects finish faster and cheaper, with numbers to prove it.
- The same engine then runs other construction companies.
