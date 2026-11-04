# Borrow Palantir's ontology, skip its economics

Palantir's core technical idea is a shared model of a company's real things (the Ontology), where every change goes through a typed, logged "action" that people and AI agents use in the same way. That idea fits a precast design-factory-site company almost exactly. Construction OS already copies much of it in small form: an append-only event log, whitelisted "doors" that the UI and the Claude agent both call, drafts for plan changes, and a per-element record built from Buildable's 3D design. Palantir's commercial model does not transfer. It depends on contracts of seven figures and up, embedded elite engineers, and growth from expanding a few very large accounts (top 20 customers average **$146M a year**). By its former CFO's own account, that model "lights equity on fire" on small deals. Palantir has barely entered construction. It has one large general contractor (McCarthy, June 2026), a mid-size civil contractor (Thomas Cavanagh), and an engineering partner (Jacobs). Its construction offering is weighted toward the back office. The construction incumbents (Procore, Autodesk, Trimble) are document- and BIM-centric and are buying AI layers. The precast-specific vendors (Tekla, Allplan, IDAT, RIB, Elematic) connect design, MES and yard through one-way file hand-offs. No one holds a persistent record of each physical element from drawing to erection to invoice, and that is the opening for Construction OS. The lessons for Construction OS:

- **Product:** make the "soft layer" real data with versions, and give every fact its source.
- **Sales:** sell with a short proof-of-value on the customer's own spreadsheets, not with embedded engineers.
- **Positioning:** present it as the operating record for precast producers, not as "Palantir for construction".
- **Risks:** the services trap, adoption that is mandated instead of wanted, and a long dependence on one customer.

## Palantir works by making every decision a typed, logged edit to a shared model

Palantir sells three platforms that it describes together as an "enterprise operating system":

- **Foundry** for data operations
- **AIP** for generative AI
- **Apollo** for continuous delivery under both ([Palantir Architecture Center](https://www.palantir.com/docs/foundry/architecture-center/overview))

Gotham is the older platform for government and intelligence work (investigations, link analysis, maps). The notes treat it only as background and did not verify it. Foundry generalised Gotham's object model for commercial operations.

Foundry's lower layer is pipelines. Data Connection syncs sources in batches, streams or files, including through on-premises agents behind firewalls. Transforms are written in Pipeline Builder (low-code) or Code Repositories (code). Builds, schedules and a lineage graph let teams rebuild, find out-of-date data and roll back. Global Branching lets one change span a pipeline, its schema and the ontology object type on a branch that is reviewed before merging ([data integration docs](https://www.palantir.com/docs/foundry/data-integration/overview/); [Global Branching](https://www.palantir.com/docs/foundry/foundry-branching/overview/)).

The distinctive layer sits above the pipelines. The **Ontology** maps datasets onto object types, properties and links: equipment, orders, plants. Palantir calls it "a digital twin of the organization" ([Ontology overview](https://www.palantir.com/docs/foundry/ontology/overview/)). Its "kinetic" half matters most. An **action type** is a defined set of edits applied as one transaction. Submission criteria built from user, parameter and context conditions decide whether it can run, and each failure shows a message. Edits are kept in a writeback dataset beside the source data, side effects such as webhooks and notifications fire, and an action log records every decision ([action types](https://www.palantir.com/docs/foundry/action-types/overview/); [submission criteria](https://www.palantir.com/docs/foundry/action-types/submission-criteria/)). Object Storage v2 splits indexing (Funnel) from reads (Object Set Service). It supports tens of billions of objects per type and, by default, 10,000 objects edited per action ([object backend](https://www.palantir.com/docs/foundry/object-backend/overview/)).

All the applications are front ends over the same objects and actions: Workshop, Quiver, Vertex for cause-and-effect what-ifs, and Dynamic Scheduling. Dynamic Scheduling is the closest analogue to a precast planner. It models resources and constraints in the Ontology, and its Gantt widget supports drag-and-drop, offers suggestions from a solver function, and commits through actions. Palantir lists manufacturing production planning as a use case ([Dynamic Scheduling](https://palantir.com/docs/foundry/dynamic-scheduling/scheduling-overview/)). **Ontology Scenarios** (beta) are isolated forks of the ontology. Actions run against the fork, which rebases automatically every 10 minutes and can be compared side by side. A merge action with its own permissions brings approved edits back to the main data ([Ontology Scenarios](https://www.palantir.com/docs/foundry/ontology/overview-ontology-scenario/)).

Security has two layers. Roles grant access. Mandatory **markings** restrict it, and they pass down to every derived dataset, so a restriction follows the data through the lineage ([markings](https://www.palantir.com/docs/foundry/security/markings/)).

AIP is the same design applied to AI. Agents (renamed "AIP Chatbots" in Chatbot Studio) do not get tables. They get tools: object queries, functions, and actions that can be "configured to run automatically or to run after confirmation from the user" ([Chatbot Studio tools](https://palantir.com/docs/foundry/agent-studio/tools)). AIP Logic can apply edits directly or stage them for human review, and AIP Evals groups failing test cases by root cause ([AIP Logic](https://www.palantir.com/docs/foundry/logic/overview/)). Palantir warns that read controls "do not extend to the model's output or any Ontology edits it composes", so permissions must also be enforced at the point of writing. Apollo is a pull-based delivery system that checks constraints before each change. It ships through release channels to cloud, on-premises and air-gapped sites, and records every change for audit ([Apollo](https://www.palantir.com/docs/apollo/core/introduction/)).

In short, Snowflake or Databricks stop at governed tables. Foundry's real product is the decision written back. It is typed, checked, logged, testable on a fork, and used in the same way by humans and LLMs.

## Palantir earns its money by entrenching itself in a few very large accounts

The delivery model pairs two roles inside the customer. A **Delta** (forward-deployed engineer) builds "many capabilities for one customer". An **Echo** (deployment strategist) handles the organisation. A separate product team builds "one capability for many customers" ([FDE Academy](https://fde.academy/blog/palantir-deployment-strategist-vs-forward-deployed-engineer)). Since 2023 the selling motion has been the **AIP bootcamp**. Bootcamps "deliver real workflows on actual customer data in five days or less versus our traditional pilots, which generally take one to three months" ([Q3 2023 call](https://www.fool.com/earnings/call-transcripts/2023/11/02/palantir-technologies-pltr-q3-2023-earnings-call-t/)). Management's anecdotes:

- A cable provider went from cold LinkedIn outreach to a deal of nearly $3M within one quarter ([Q4 2023 call](https://www.barchart.com/story/news/23861373/palantir-technologies-pltr-q4-2023-earnings-call-transcript)).
- A utility signed a seven-figure deal five days after its bootcamp ([Q1 2024 call](https://www.fool.com/earnings/call-transcripts/2024/05/06/palantir-technologies-pltr-q1-2024-earnings-call-t/)).

Palantir runs bootcamps "generally at our own expense and without a guarantee of future returns" ([10-Q Q3 2026](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm)). The often-repeated "75% conversion" figure does not appear in any Palantir disclosure.

The economics come from expansion, not from adding customers:

| Metric (Q3 2026) | Value |
|---|---|
| Quarterly revenue | **$2.313B**, +96% YoY |
| US commercial revenue | $984M, +148% YoY, now above US government |
| Customers (TTM) | 1,090, +20% |
| Top-20 average revenue (TTM) | **$146M**, +76% |
| Net dollar retention | 165% |
| GAAP gross margin | 83% |
| US commercial TCV | $1.463B, down from about $2.13B in Q2 |

Sources: [press release](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000045/a2026q3ex991pressrelease.htm); [10-Q](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm); [Investing.com](https://www.investing.com/news/company-news/palantir-q3-2026-slides-commercial-revenue-tops-government-for-first-time-93CH-4993174).

Contracts run one to five years, and many can be terminated for convenience with less than 12 months' notice. The lock-in is entrenchment, not contract terms. The history shows how long this took. In 2020, after 17 years, Palantir had **125 customers**, the top three made up 28% of revenue, and the top 20 had been customers for an average of 6.6 years ([TechCrunch on the S-1](https://techcrunch.com/2020/08/21/leaked-palantir-s-1-shows-company-has-125-customers-after-17-years/)). The S-1 describes three phases: Acquire (unpaid pilots, negative contribution margin), Expand, then Scale ([S-1](https://www.sec.gov/Archives/edgar/data/1321655/000119312520230013/d904406ds1.htm)).

Critics question how far down-market this model can go. Former CFO Colin Anderson says forward deployment only makes sense at seven-figure contract sizes ([TBPN digest](https://tbpn-digest.vercel.app/story/2025-08-25/former-palantir-cfo-colin-anderson-on-scaling-finance-defense-tech-and-the-forward-deployed-model)). a16z's "Palantirization of Everything" calls Palantir a "category of one", because it combines a real platform, elite embedded engineers and mission-critical problems. Most imitators end up as "expensive services businesses with software valuations." a16z advises:

- treat forward deployment as scaffolding;
- time-box deployments and cap engineering effort per dollar of ARR;
- turn custom code into templates, and prefer configuration over custom code.

It also suggests test questions: how many engineer-months from contract to production, and what breaks at 50 customers ([a16z](https://www.a16z.news/p/the-palantirization-of-everything)).

Palantir's own small-company product, Foundry for Builders (2021), stayed a cohort programme of 15 startups ([BusinessWire](https://www.businesswire.com/news/home/20210720005346/en/Palantir-Introduces-Foundry-for-Builders)). It now reaches the mid-market through Accenture (more than 2,000 Palantir-skilled staff), Deloitte and PwC ([BusinessWire](https://www.businesswire.com/news/home/20251216150307/en/Accenture-and-Palantir-Expand-Global-Strategic-Partnership-to-Drive-AI-Reinvention)). That partner route suggests its own engineer capacity limits growth.

## Industrial wins cluster in daily decisions, construction is barely touched, and failures share one cause

Palantir's strongest industrial evidence is in supply chain and production decisions made many times a day on top of messy ERP data. Every figure below was **self-reported by the customer on a Palantir stage or in Palantir material**, and none has been audited:

- Tyson reports **$200M saved across 20 use cases in two years**, with truck load fill rising from 46% to 87% ([Palantir F&B](https://www.palantir.com/offerings/food-and-beverage/)).
- General Mills says it saves "about $40k dollars a day, which is about $14M annually", on "only part of our network" ([AIPCon impact study](https://www.palantir.com/assets/xrfr7uokpv1b/1aLBn65y83vdytjpXJKZcO/16989b788b34cb677f6d763d56a72349/Building_an_Intelligent_AI-Driven_Supply_Chain_at_General_Mills_-_AIPCon_March_-24_Impact_Study.pdf)).
- Hexion's CEO credits Palantir with helping drive a **$300M EBITDA improvement over three years**.
- L3Harris linked **33 ERPs** and found a glass shortage in 10 minutes instead of "3 months and 30 people".
- At Elmet Group, a tungsten maker, a **four-person team built 10 apps across two divisions in 2 months** after a contract signed two weeks from first contact ([AIPCon 11 transcript](https://www.investing.com/news/transcripts/palantir-at-aipcon-11-ai-shifts-from-talk-to-operations-93CH-4896825)).
- Airbus Skywise began as a fix for A350 production-ramp bottlenecks and became an Airbus-branded product. It was renewed in February 2026 ([Airbus 2017](https://airbus.com/en/newsroom/press-releases/2017-06-airbus-launches-skywise-aviations-open-data-platform)).

The winning pattern is narrower than "digital twin of the company". It is one recurring decision with a daily money measure, sitting on top of fragmented systems. It has a C-level or chief digital officer sponsor, and it often ends up as a product the customer brands as its own.

Construction is thin and recent. **McCarthy Building Companies** signed a multiyear, multimillion-dollar deal in June 2026 to build "Pulse", an AI operations suite for superintendents and project managers. McCarthy is organising its internal tech team around embedded Palantir engineers. No results were reported ([BusinessWire](https://www.businesswire.com/news/home/20260604988849/en/McCarthy-and-Palantir-Announce-Strategic-Partnership-to-Bring-AI-to-the); [Construction Dive](https://constructiondive.com/news/mccarthy-palantir-artificial-intelligence-ai-partnership/822517)). Palantir's Q3 2026 slides cite McCarthy saving 30,000 drafting hours a year ([Investing.com](https://www.investing.com/news/company-news/palantir-q3-2026-slides-commercial-revenue-tops-government-for-first-time-93CH-4993174)), a figure that remains self-reported.

The more relevant case is **Thomas Cavanagh Construction**, a Canadian civil contractor with about 350 staff and about $120M in revenue. It started with BI in 2023 and by 2025 had taken its ERP out of daily operations, replacing it with "Total Operations Management" on Foundry. It claims 97% of employees use Foundry daily ([Palantir for Construction](https://www.palantir.com/offerings/construction/); [Bricks & Bytes](https://bricks-bytes.com/technology/palantir-construction-procore-erp-replacement/)). Cavanagh shows that a mid-size builder will move its daily operations onto an object-and-action layer.

Other construction-adjacent work is limited. Jacobs uses Foundry in water infrastructure, with a vendor-claimed 20% power saving at an unnamed plant ([Jacobs](https://www.jacobs.com/newsroom/press-release/jacobs-and-palantir-expand-partnership)). PG&E used it for wildfire shutoff decisions ([BusinessWire](https://businesswire.com/news/home/20210119005164/en/Palantir-Providing-Technology-to-Enhance-Safety-and-Reliability-of-Electric-Grid-in-California)). Searches found nothing at Holcim, Heidelberg Materials, CEMEX, Fluor, Bechtel or Skanska. Palantir's marketed "Construction Ontology" is weighted toward the back office: three-way match, change orders, dispatch, equipment use. The largest US contractor, Turner, chose a company-wide OpenAI partnership instead, asking whether paying a platform vendor beats building in-house. No source explains why Palantir has stayed out of construction. Likely reasons are fragmentation, project-based teams, data split across owner, contractor, subcontractor and supplier, and thin margins, but this is inference.

The failures follow one pattern. In 2016, Coca-Cola, American Express and Nasdaq left. The reported reasons were prices that "can exceed $1 million per month", doubts about lasting value, and friction with young engineers ([Bloomberg](https://www.bloomberg.com/news/articles/2016-05-06/palantir-struggles-to-retain-clients-and-staff-buzzfeed-reports)). Home Depot dropped a contract of about $5M a year after two years ([CNBC](https://www.cnbc.com/2017/02/24/palantir-dumped-by-key-cybersecurity-client-home-depot.html)). The NHS Federated Data Platform (£330M) is the clearest warning for anyone building "an OS for an industry". At the end of 2024, fewer than a quarter of trusts were actively using it. Leeds said it "would lose functionality rather than gain it". Greater Manchester said no FDP product exceeded its local capability ([The Register](https://www.theregister.com/2025/05/16/nhs_hospitals_palantir/)). Adoption was then pushed by KPMG and central mandate. In Q3 2026, US commercial TCV fell from a record $2.13B to $1.46B, with enterprises "often signing short-term trials" ([TechCrunch](https://techcrunch.com/2026/11/03/hiding-inside-palantirs-skyrocketing-quarter-is-a-foreboding-signal)). The common cause is that value must be proven again and again. When that proof depends on engineers' time, customers feel it as a services bill, and a central platform loses to local tools people already rely on.

## Comparable software owns documents and machines, but not the element's life

The large platforms model documents, workflows and BIM files, and they are consolidating around AI agents:

- **Procore** ($1.323B revenue in 2025) bought Datagrid in January 2026. It sells "Digital Coworker" agent packs and agreed to buy DroneDeploy ([Procore](https://www.procore.com/press/procore-acquires-datagrid); [Bricks & Bytes](https://bricks-bytes.com/ai/procore-is-closing-the-loop-dronedeploy-digital-coworkers-and-the-price-question/)). Mid-size contractors pay roughly $30K-$80K a year, a third-party estimate ([Projul](https://projul.com/blog/procore-pricing-analysis-2026/)).
- **Autodesk** folded Construction Cloud into Forma, an "AI-native" AECO cloud, and is previewing assistants trained on geometry ([Autodesk](https://www.autodesk.com/blogs/construction/autodesk-construction-cloud-is-now-forma/)).
- **Trimble** bought Document Crunch for Trimble Construction One ([Trimble](https://news.trimble.com/2026-04-02-Trimble-to-Acquire-Document-Crunch-to-Add-AI-Powered-Risk-Management-and-Document-Compliance-to-Trimble-Construction-One-Project-Delivery-Ecosystem)).

None of them treats a precast factory's molds, casts, curing and yard stock as first-class data. For a design-factory-site producer, these are systems its clients use and that it should connect to, not the place it runs its plant.

Precast has its own mature but fragmented stack, mostly German and Finnish:

- **Detailing:** Tekla Structures and Allplan Planbar export production data in Unitechnik or PXML ([Tekla 2026 docs](https://support.tekla.com/doc/tekla-structures/2026/int_concrete_prefabrication)).
- **ERP:** IDAT-ERP is browser-based, built on APplus, and linked to Revit through RevitPrecastLink ([IDAT](https://www.idat.de/en/precast_software/precast-concrete-erp-software/)).
- **Planning and MES:** RIB One Prefab includes PPS planning "from procurement to installation" and an MES for pallet nesting. Its showcase customer is Stubbe's, which moved off Excel ([RIB](https://www.rib-software.com/en/case-studies/stubbes)). Elematic Plant Control is an MES with yard modules sold as add-ons, and works best on Elematic lines ([Elematic](https://www.elematic.com/concrete-issues/data-driven-productivity-how-elematic-plant-control-transforms-precast-operations/)). Allplan Tim plans production, transport and assembly.
- **Yard and site tracking:** separate QR and RFID tools such as Protrak, Precast Studio and Idencia ([Protrak](https://www.protrak.ai/solutions/precast/element-tracking)). Tekla PowerFab is a steel fabrication ERP, not a precast yard tool.

The chain runs from CAD, to a file export, to the MES, the ERP, a QR tool, and finally the contractor's Procore. Each step is a lossy, mostly one-way hand-off, often owned by a different vendor, and erection status rarely flows back to the factory plan. These vendors price for automated circulation plants. A mid-size plant with conventional tables and molds, typical in the Caucasus, is underserved. The notes found no documented Georgian, Armenian or Azerbaijani precast plant running Tekla, Elematic, RIB or IDAT, but they did not search in local languages.

Startup funding goes to visibility on contractor sites, not to producer-side loops:

- **Reality capture:** Buildots raised $130M in September 2026 for megaproject "control towers" ([Runtime Wire](https://runtimewire.com/article/buildots-raises-130m-construction-ai-megaprojects)), and OpenSpace absorbed Disperse.
- **Scheduling:** ALICE and nPlan.
- **Document agents:** Trunk Tools ($40M Series B at a $325M valuation) ([The SaaS News](https://www.thesaasnews.com/news/trunk-tools-raises-40-million-in-series-b/)).

Independent "intelligence layer" startups keep being absorbed by incumbents: Datagrid went to Procore and Document Crunch to Trimble. The industrialised-construction failures, Katerra (more than $2B raised, bankrupt in 2021), Veev and Factory_OS/Harbinger, were failures of capital, focus and order pipeline, not of software ([Architect Magazine](https://www.architectmagazine.com/technology/katerras-2-billion-legacy_o/); [Vallejo Sun](https://www.vallejosun.com/vallejo-modular-home-manufacturer-to-close-laying-off-all-employees/)). Image-based progress tracking infers status by comparing photos against BIM. A producer that owns the element and scans it at each step gets ground truth more cheaply.

## Construction OS is already a small Foundry, with four gaps that matter

Construction OS aims to be "an operating system for a construction company". Each team reports on short forms tied to "one element … for everyone: from drawing to erection and invoice", and "the digital twin is the result" ([product.md §1, §3](../../product.md)). Elcrete's starting point is Palantir's classic one, at village scale. The casting journal (the record of what was actually cast), the mold calendar, a dated schedule and a counts file are kept by hand in separate files. One file counts by type, another holds dates by type, and only two projects appear in both. Names are spelled two ways and dates are stored as text. Erection is planned in Microsoft Project in groups, and drawings travel by chat ([docs/README.md, PR #8](../../README.md); [product.md §11](../../product.md)). The repo's analysis of a year's journal found:

- **4,038 elements cast**, using 28-53% of capacity by type;
- **27% of the last five weeks' casts (199 of 746) in no plan file**;
- the two plan files disagreeing on KMC's end date (16 or 30 November);
- a backlog that runs to July 2027 at the current pace ([product.md §12](../../product.md)).

These are the "nothing is connected" problems Palantir's best cases start from, and they are Elcrete's equivalent of a daily money measure.

The code already maps closely onto Foundry's ideas:

| Palantir | Construction OS today |
|---|---|
| Object types and links | Project, Element (from Buildable: mark, weight, erection place, `restsOn`), mold, day reports, documents; one passport links to many elements |
| Actions with criteria | About 38 `pourline` doors and `actions.ts`, shared by buttons and agent; event whitelist, zod schemas, `maySet` side rules; "the future cannot be written" |
| Writeback and action log | Append-only `events(id, at, t, type, data, who, why)`; state is a pure fold; undo is an event |
| Scenarios | `grafikPlan(state,{with})`, `grafik-whatif`, one open draft at a time |
| AIP with confirmation | Claude Code limited to plain `pourline <door>` calls; changing doors send an approval card; plan changes are always drafts |
| Markings and roles | PR #7: plant, site and owner roles checked on the server; agent acts with the user's key |
| Dynamic Scheduling | Daily capacity planner, catch-up, flow simulation of molds, yard, trucks and crane minutes |

Sources: [store.ts](../../../server/company/store.ts); [elements.ts](../../../src/grafik/elements.ts); [agent.ts](../../../server/agent.ts); [ARCHITECTURE.md](../../ARCHITECTURE.md).

On domain depth, Construction OS is ahead of anything Palantir would build for Elcrete. It has a real 3D element graph from Buildable with drawings kept per revision, simulation of erection order under support dependencies, a Georgian field UI with one-tap day close and one-button 3D marking, and export back to Elcrete's own Excel format.

Four gaps separate the vision from the code, and Palantir's design shows why each matters.

**First, the "soft layer" is not soft.** product.md says statuses, types, rules and paces are company data that the agent changes by conversation ([product.md §2](../../product.md)). In code they are TypeScript constants, for example `STATUS = { planned: 0 … fixed: 6 }`, and paces live in `realPlant.ts`. Foundry's ontology is a versioned, branchable schema. Until ours is too, "a second company without changing the core" is a code fork.

**Second, facts lack sources.** product.md says "every fact has a source", but element facts carry `who` and `why`, not a reference to the file or form they came from. Foundry's lineage makes "where did this number come from" a built-in answer. For hidden-works acts, passports and invoices, that answer is the product.

**Third, scenarios are a single draft that holds facts back** ("While a draft is open, facts wait"). Ontology Scenarios show the better shape: many named forks that keep rebasing, compared side by side, merged by a permissioned action.

**Fourth, permissions are only in an open PR, and the server still sends the whole plant's data to every role.** Palantir's markings pass restrictions down to derived views. Ours must do the same before any client or investor link exists, because product.md promises the client never sees internal cost ([product.md §7](../../product.md)).

There are also smaller gaps: no company wall between tenants, no measured agent eval set (only e2e scripts), and the agent runs on the machine's own Claude login.

## Lessons: copy the primitives, invert the sales motion

**Product.** Make the ontology explicit data: a versioned registry of element types, status paths, resources, rules and report formats, changed only through doors and reviewed on a copy, like Global Branching. This one step turns three product.md promises from aspirations into mechanisms:

- the agent edits the soft layer;
- a second company without a core change;
- cast-in-place, where a "zone or pour replaces the element".

Next, give every door a declared signature in one registry, the way Palantir's action types work:

- **parameters;**
- **submission criteria with failure messages;**
- **side effects**, such as the Excel export or a client link refresh;
- **whether it is a fact or a plan.** Facts are recorded and shown red on mismatch; plans are staged.

This keeps the "fact is never blocked" rule, which is a good inversion of Palantir's criteria for field data, while making plan changes checkable.

Add `source` (file id, form id, door call) to every element fact, and keep the original file. Replace the single draft with saved scenarios that can be compared and merged, because "another mold" or "bring this project forward 5 days" are exactly the questions the CEO is meant to price. Treat agent quality as Palantir treats AIP Evals: build a fixed set of real Elcrete conversations in Georgian, scored before every release and model switch, as agent-architecture.md already asks.

Reconsider two rules in light of the evidence:

- Palantir's actions have notifications as first-class side effects, and Elcrete's manager explicitly asked for a grout reminder. A narrow, rule-based reminder fits "nothing is assigned to anyone" better than an inbox does.
- Approval cards on every agent change slowed people down at Buildable ([agent-architecture.md](../../agent-architecture.md)), so facts should not need them.

**Positioning.** Do not call it "Palantir for construction". Palantir now owns that phrase with a formal offering, and incumbents have bought every startup that held a similar "intelligence layer over other tools" position. The defensible claim is different: **the operating record of every precast element, from design through mold, yard, truck, crane and invoice**, built from the 3D design and fed by the documents crews must produce anyway (hidden-works act, passport, shipping order, daily report). This is what Cavanagh did with Foundry at roughly $120M revenue, at a price and setup cost a Caucasus producer could never pay. It also lets Construction OS sit beside the vendors rather than against them. It should read and write Unitechnik, PXML and IFC, export to the contractor's Procore or Forma, and leave detailing to Tekla or Buildable.

**Go-to-market.** The founder at Elcrete is already a Delta and an Echo in one person: visiting the plant, reading the spreadsheets, encoding the real hall and paces. Palantir's lesson is the split with the product team. Every Elcrete-specific change should end up as configuration in the soft layer, never as a branch in code. Then track a16z's metric honestly: how many engineer-months from first contact until company two runs in production.

Copy the bootcamp, not the forward-deployed team. Construction OS can already import a producer's own casting journal and quantities files. A one- to three-day session that turns a prospect's last year of Excel into a 3D replay is a five-day proof on real data that costs almost nothing to run. The session would show capacity use, casts missing from any plan, conflicting end dates and a backlog forecast.

Land on one decision with a daily measure, as Palantir's best cases do: mold use, days elements sit in the yard, crane waiting, or the gap between promised and real deadlines. This suggests moving the client's own request, schedule and mold load, into V1 rather than V2. The sponsor's priority is what wins early adoption. Let the customer own the result, as Airbus owns Skywise and McCarthy owns Pulse, through a daily link to its own clients that carries Elcrete's brand. Expand through the shared element model: metal, then cast-in-place, then money (FMG/Cost Control). Each new workflow should be cheaper because the objects already exist. That is the source of Palantir's 165% net dollar retention.

**Risks.**

- **The services trap.** Without a real soft layer, each new producer becomes custom work, and the company turns into the "expensive services business" a16z describes.
- **The NHS pattern.** If the system adds forms on top of existing Excel instead of replacing them, people keep their local tools. The mitigations are in product.md already: documents people must produce anyway, Excel export, and "we do not rank people". Measure them with the planned four-week test of same-day statuses ([product.md §9, §14](../../product.md)).
- **Concentration.** Palantir needed 17 years to reach 125 customers, with its top three at 28% of revenue. A single-customer start is normal, but the product must not fit only Elcrete's habits. The unresolved mismatches between the client's sources and product.md show how easily that happens: the Nikora or Ponichala pilot, who decides priority, and purlin pace of 12 versus 24.
- **Value that must be re-proven.** Palantir's 2016 churn and its 2026 short trials show that customers keep asking what they still get. The forecast-matches-fact test on three projects should become a standing report, not a one-time milestone.
- **Focus.** Katerra's collapse argues against building factories, buying firms or chasing every module before one loop works.
- **Safety.** AIP's warning that read controls do not limit outputs applies directly. Permissions belong in the doors, server-side and per role, and text in a dropped file must stay data, never commands. product.md already states this rule, and PR #7 begins to enforce it.

## Conclusion

Palantir's lasting contribution is not forward-deployed engineers or a trillion-dollar narrative. It is a specific engineering stance: the unit of the product is a decision written back to a shared object model, governed the same way for humans and AI. Construction OS has already arrived at most of that design independently, through events, doors, drafts and approval cards. Its real risk is the reverse of Palantir's. Palantir had a general platform and had to buy domain depth with expensive people. Construction OS has deep precast domain logic and an element graph from Buildable, but its "platform" (the soft layer, lineage, scenarios, tenant walls) still lives in code. The next increments of value come less from new screens than from turning those constants into versioned data.

The market reading is just as specific. The gap Palantir, Procore and the precast vendors all leave open is the producer-owned life of each physical element across design, factory and site, priced for a plant that casts thousands of elements a year rather than for a contractor with a $10B portfolio. Palantir's limited move into construction confirms the gap more than it threatens it. Its model works for McCarthy and Cavanagh precisely because it cannot work for Elcrete. Company two is the test that matters: whether a second precast producer can be onboarded mainly by configuring data and running a bootcamp-style session on its own spreadsheets, with no new code.
