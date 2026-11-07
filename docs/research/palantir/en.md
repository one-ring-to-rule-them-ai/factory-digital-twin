# How Palantir works

2026-11-07 · English version, based on [report.md](report.md) and [notes/](notes/)

Palantir sells a governed decision layer, not data storage. Data from every source system is mapped into an Ontology of real-world objects, and people and AI agents change those objects only through typed, permissioned, logged Actions.

## What Palantir is

Palantir sells three platforms that it describes together as an "enterprise operating system" ([Architecture Center](https://www.palantir.com/docs/foundry/architecture-center/overview)). "Operating system" is Palantir's own marketing language.

- **Foundry**: the data operations platform. It covers data management, logic authoring, the Ontology, analytics and workflow apps. The core ideas in this document live here.
- **AIP**: the generative AI platform, built on top of the Ontology and the developer toolchain.
- **Apollo**: the continuous delivery platform underneath both. It deploys Palantir software to cloud, on-premises and air-gapped environments.
- **Gotham**: the older platform for government and intelligence work (investigations, link analysis, geospatial). Foundry generalised Gotham's object model for commercial operations. The research treats Gotham only as background and did not verify it.

The problem Palantir frames has three parts. Data is siloed across ERP, MES, IoT and spreadsheets. Analytics tools stop at insight. The people who act cannot write their decisions back into a shared model. Foundry's answer is to integrate the data, map it to business objects, and let users change those objects only through governed, logged actions.

**Scale, Q3 2026:**

| Metric | Value |
| --- | --- |
| Quarterly revenue | $2.313B, +96% YoY |
| US commercial revenue | $984M, +148% YoY, now above US government |
| Customers (TTM) | 1,090, +20% |
| Top-20 average revenue (TTM) | $146M, +76% |
| Net dollar retention | 165% |
| GAAP gross margin | 83% |
| US commercial TCV | $1.463B, down from about $2.13B in Q2 |

Sources: [press release](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000045/a2026q3ex991pressrelease.htm); [10-Q](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm).

The growth came late. In 2020, after 17 years, Palantir had **125 customers**. The top three made up 28% of revenue, and the top 20 had been customers for an average of 6.6 years ([TechCrunch on the S-1](https://techcrunch.com/2020/08/21/leaked-palantir-s-1-shows-company-has-125-customers-after-17-years/)).

## Architecture at a glance

Foundry is four layers stacked on each other, with security running through all of them and Apollo delivering the whole stack.

```
Applications and AIP   (Workshop, Quiver, Vertex, Dynamic Scheduling, AIP, OSDK)
        ↑ object sets              ↓ actions
Ontology               (object types, links, interfaces, actions, functions, writeback, log)
        ↑ versioned datasets
Pipelines              (Pipeline Builder, Code Repositories, builds, schedules, lineage, branches)
        ↑ synced raw data
Data Connection        (batch, streaming, file and CDC syncs; on-prem agents; virtual tables)

Security runs through every layer: roles grant, markings restrict through lineage.
Apollo delivers the whole stack to cloud, on-prem and air-gapped sites.
```

Source data rises through syncs and pipelines into Ontology objects; apps and AI read object sets and write back only through actions. The sections below follow the layers bottom up.

## Data integration

Every deployment starts by pulling the customer's systems into one place. **Data Connection** syncs sources into versioned datasets without replacing them ([data integration docs](https://www.palantir.com/docs/foundry/data-integration/overview/)). A large customer can have dozens of sources: L3Harris linked 33 ERPs.

The docs cover these building blocks:

- **Sources and syncs**: batch, streaming and file-based syncs.
- **Change data capture (CDC)**: only rows changed since the last sync are pulled.
- **Virtual tables**: data stays in an external warehouse such as Snowflake and is read in place.
- **Iceberg tables**: with transactions, branching, snapshots and retention.
- **Agents**: on-premises runtimes that reach systems behind the customer's firewall and push data out, so no inbound connection is needed. A dedicated page compares a "Foundry worker" with an "agent worker".
- **Exports, webhooks and listeners**: data and decisions flow back to source systems, for example an approved order written back to the ERP.

Third-party coverage claims more than 200 connectors. That count is unverified.

The key design choice is that **legacy systems stay**. The customer replaces nothing on day one and sees its own data in one place within days, which lowers the risk of adoption compared with an ERP migration.

## Pipelines, versioning, lineage and branching

Foundry is pipeline-centric. Synced data is cleaned and joined by transforms, and builds and schedules materialise the outputs.

- **Pipeline Builder** is the low-code authoring tool. It supports branches, including fallback branches.
- **Code Repositories** is the code tool (Python, SQL, Java). A dedicated docs page compares the two.
- Python functions can run as a sidecar container inside Pipeline Builder ([Functions overview](https://www.palantir.com/docs/foundry/functions/overview/)).
- Core concepts listed in the docs: datasets, streams, branching, builds, schedules, health checks, views, and incremental pipelines.

**Versioning.** Background knowledge, not verified in this research because the Datasets and Builds pages returned only navigation: datasets are versioned through transactions of type SNAPSHOT, APPEND, UPDATE and DELETE, and a dataset's current view is computed from its transaction history. Builds run jobs from job specs and record input and output transaction versions. That makes lineage exact and lets incremental transforms process only new transactions.

**Lineage.** The Data Lineage app is a graph of how every dataset is derived. From it a team can explore lineage, build datasets, manage schedules, view the build timeline, find out-of-date datasets (upstream changed, this one not rebuilt yet) and roll a pipeline back.

**Global Branching** (formerly "Foundry Branching") lets one change span several applications on a single branch ([Global Branching](https://www.palantir.com/docs/foundry/foundry-branching/overview/)). For example, a team can change a Pipeline Builder output's logic and schema, see the change in Ontology Manager on the same branch, and update the object type to match. Actions run on a branch do not write back to `main`. Reviewers follow each resource's approval policy, and changes merge into `main` after approval. Global Branching complements release management, which promotes changes across dev, test and prod environments.

The lesson for construction: version every imported model or schedule (an IFC drop, a P6 export, a plant's Excel) as an immutable transaction with lineage to the derived objects. "What changed between revisions" and rollback then come for free.

## The Ontology

The Ontology is "an operational layer for the organization". It sits on top of datasets, virtual tables and models, and connects them to their real-world counterparts, from physical assets such as equipment to concepts such as orders or transactions. Palantir calls it a "digital twin of the organization", with the stated goal to "facilitate better decision-making in an organization at scale" ([Ontology overview](https://www.palantir.com/docs/foundry/ontology/overview/)). In Palantir's words, it "integrates an enterprise's data, logic, action, and security policies into an intuitive representation that both humans and AI agents can wield".

It has two halves:

- **Semantic elements** describe what exists: objects, properties and links.
- **Kinetic elements** describe what can be done: actions, functions and dynamic security.

### Object types, properties and links

An **object type** (Order, Machine, Plant) is built by mapping a datasource onto it: each row becomes an object and each column a property. The mapping adds metadata and governance beyond a schema. A **link type** connects object types (an order belongs to a customer, a machine stands in a plant). **Search Around** traverses links, for example "all orders running on stopped machines, and their customers".

An **interface** is "an Ontology type that describes the shape of an object type and its capabilities". It gives polymorphism: Wall, Slab and Module could all implement an "Installable" interface with a status and a planned date, and an app built on the interface works with all three.

### Storage: Object Storage v2

Object Storage v1 (Phonograph) is legacy and "will be unavailable after June 30, 2026". Object Storage v2 was built "from first principles" with indexing and querying split so each scales horizontally. It adds incremental indexing (on by default), low-latency streaming indexing and multi-datasource object types for finer permissions ([object backend](https://www.palantir.com/docs/foundry/object-backend/overview/)).

| Service | Role |
| --- | --- |
| Object Data Funnel | Orchestrates writes into the Ontology from datasets, restricted views, streams and Action edits |
| Object Set Service (OSS) | Serves reads: search, filter, aggregate, load. Object sets can be static or dynamic, temporary (under 24 hours) or permanent |
| Actions service | Applies user edits to the object databases and can produce an action log "for analyzing decisions" |

Documented limits: tens of billions of objects per object type, 10,000 objects edited per action by default, 2,000 properties per object type, and a Search Around default limit of 100,000 objects.

### Writeback: edits never touch the source

When a user changes an object, the edit is stored in the object type's **writeback dataset**, beside the source-synced data. The source table stays untouched. The object shows both: source data with user edits as an overlay. So it is always clear what came from a system and what a person changed, and the action log records who decided what and when.

## Actions: the only write path

In the Ontology, objects are not edited directly. Every change goes through an **action type**: "the definition of a set of changes or edits to objects, property values, and links" that a user takes at once, applied as a single transaction. Changes are "committed to the Ontology when the user takes the action", and the latest data, including edits, is kept in the writeback dataset ([action types](https://www.palantir.com/docs/foundry/action-types/overview/)). Action types "capture input from operators or orchestrate decision processes that connect to existing systems".

An action type has five parts:

1. **Parameters**: the typed form the user fills in.
2. **Submission criteria**: conditions that decide whether the action can be submitted.
3. **Edits**: the objects, properties and links changed, all in one transaction.
4. **Side effects**: notifications and webhooks to other systems.
5. **Action log**: a record of who took which action, when, and with what parameters.

Actions can also be **function-backed**: a function computes the edits, while the action still provides the form, the criteria and the log.

### Submission criteria

Submission criteria (formerly "validations") are built from conditions ([submission criteria](https://www.palantir.com/docs/foundry/action-types/submission-criteria/)):

- Condition templates: **Current user**, **Parameter**, and **Execution context**.
- Conditions combine through nested logical operators: all, any, none.
- Operators include is, is not, matches, less than, includes, includes any, each is.
- Each root-level condition has a failure message, shown in Object Explorer, Workshop or Quiver next to the button.
- Criteria are "independent from the permissions that govern whether a user can edit the action type itself".
- Execution context can detect whether the action runs inside an Ontology Scenario, so agents can get looser criteria inside a fork.
- The docs warn against NOT conditions on group, marking or organisation membership, because scoped tokens may lack the attribute.

### Closing the loop

In mechanical terms, a decision is an action: a typed parameter form, plus submission criteria, plus a transactional edit, plus side effects (a webhook to the source system or a notification). The edit lands in the writeback dataset, Funnel re-indexes it, and the action log records who decided what and when. That log can become training and evaluation data and feed back into pipelines.

### A worked example

Machine 3 in a plant fails at 10:00.

1. The shift lead opens Machine 3 on a tablet and takes "Send to repair", entering the reason (hydraulics) and the duration (4 hours).
2. Submission criteria check that the user is in the shift-leads group and that the duration is above zero. Both pass.
3. In one transaction the machine's status becomes "In repair", a new Repair Record object is created, and it is linked to the machine.
4. Side effects fire: the mechanic gets a notification and a webhook opens a work order in the ERP.
5. The action log records the user, 10:04, Machine 3, hydraulics, 4 hours.
6. The scheduling app sees Machine 3 is down for the day and proposes a schedule fix. That fix is a separate action that needs approval.

Every screen, in the office and on the floor, now shows the same state because all of them read the same objects. (This example is illustrative, built from the documented mechanics.)

## Functions, OSDK and MCP

**Functions** hold business logic of "arbitrary complexity" ([Functions overview](https://www.palantir.com/docs/foundry/functions/overview/)). They are server-side code in TypeScript (v1, v2) and Python with "first-class support for authoring logic based on the Ontology": reading properties, traversing links and making edits. Staged writes are available in TypeScript v2 and Python. One function can be reused in many places:

- Workshop variables and function-backed table columns;
- chart aggregations and Quiver metrics;
- function-backed actions and Slate backends;
- external functions that call outside systems, and LLM streaming;
- query functions published through an API gateway.

The **Ontology SDK (OSDK)** generates typed Python, Java and TypeScript clients from an ontology. Developers query objects, apply actions, and call functions and AIP Logic, with permissions scoped per developer application ([developer toolchain](https://www.palantir.com/docs/foundry/dev-toolchain/overview/)).

**Ontology MCP**, in Developer Console, exposes an application's ontology resources as MCP tools for external agents. **Palantir MCP** lets AI IDEs and agents build applications on the platform. (Surfaced via search; exact wording not fetched.) Third-party reports describe a July 2026 update with agent templates for Claude, OpenAI and Google using injected scoped credentials; these are unconfirmed.

## Applications on the Ontology

All the applications are front ends over the same Ontology: object sets in, actions out. A status changed in one app is visible in every other app at once.

| App | Purpose |
| --- | --- |
| Object Explorer, Object Views | Search and inspect objects |
| Workshop | Low-code app builder: widgets bound to object sets and variables |
| Slate | HTML/JS-flexible app builder |
| Quiver | Object and time-series analysis |
| Map | Geospatial app |
| Vertex | System graphs and model-driven what-if analysis |
| Dynamic Scheduling | Gantt and program scheduling that write through actions |
| Machinery | Process mining from logs |

The Workshop, Slate, Quiver and Map descriptions are background knowledge; their pages were not fetched.

### Dynamic Scheduling

Dynamic Scheduling is for "scheduling and resource allocation workflows that reflect the real-world complexities" of an organisation, with manufacturing production planning as a listed use ([Dynamic Scheduling](https://palantir.com/docs/foundry/dynamic-scheduling/scheduling-overview/)). It rests on three principles: model resources in the Ontology, capture constraints, and model interdependencies.

- The **Scheduling Gantt Chart** widget shows schedules and constraints, supports drag-and-drop edits, finds scheduling recommendations and executes Ontology actions.
- Related concepts: validation rules, **Suggestion Functions** (the solver) and Search Functions.
- The **Program Scheduling** widget shows programs, projects and tasks over time with dependencies, and helps "identify blockers that may impact downstream deliverables".

This maps closely onto construction: tasks as schedulable objects, crews and cranes as resources, validation rules as constraints, a suggestion function as the solver, and drag-and-drop that calls an action.

### Vertex

Vertex lets users "visualize and quantify cause and effect across the digital twin" through curated system graphs ([Vertex](https://palantir.com/docs/foundry/vertex/scenarios-overview/)). A scenario on the graph "evaluates actions along with one or more modeled inputs and computes the output value". Models are jobs with defined inputs and outputs. The recommended pattern is to wrap a model in a function, then use it in a function-backed action that Vertex can run.

### Machinery

Machinery mines processes from logs, shows states and transitions, and defines metrics to find bottlenecks. Use cases include procure-to-pay, order-to-cash and claims. It needs admin enablement, and a "Machinery Express" app can bootstrap a Workshop module. The Korean docs say it is still in development and not on all accounts ([Machinery](https://palantir.com/docs/foundry/process-mining/overview)).

## Ontology Scenarios

Ontology Scenarios (beta, enrolment via Support) are each an "isolated fork of your Ontology" ([Ontology Scenarios](https://www.palantir.com/docs/foundry/ontology/overview-ontology-scenario/)). They replace the legacy Workshop scenarios, where "no additional development is expected".

- Actions and functions run against the fork, and reads reflect the scenario's state.
- Forks auto-rebase on main or the global branch every 10 minutes and can be compared side by side.
- Approved edits merge to main through a **merge action** whose submission criteria control who can merge.
- Agents can get more permissive criteria inside a scenario through the execution-context check.
- AIP Logic needs staged writes enabled to run in a scenario.
- Default lifespan is 31 days.
- Forks are not data versioning or historical snapshots: they explore futures, they do not store the past.

Scenarios plus merge-via-action is a clean template for plan drafts that a supervisor approves.

## Security and governance

There are two layers ([markings](https://www.palantir.com/docs/foundry/security/markings/)).

- **Roles** are discretionary and grant access on Projects (viewer, editor, owner).
- **Markings** are mandatory and restrict access. "A user must be a member of all markings applied to a resource to access it." Even an Owner cannot remove a marking without the Expand Access permission. Markings "should not provision" access; that comes from roles.

Markings follow the data:

- they flow down the file hierarchy;
- derived datasets inherit upstream "data markings" through lineage;
- changes take effect downstream immediately.

So if a subcontractor's pricing is marked, every view derived from it inherits the restriction automatically. **Scoped sessions** let users choose a subset of their markings for a session.

Finer controls: **restricted views** give row-level security and **property security markings** give column-level security. Funnel indexes from restricted views, and multi-datasource object types allow more granular permissions. Global Branching has branch security and approval policies, and Apollo ties approvals to SAML groups and tracks every change request.

Not found in fetched pages: purpose-based access controls (Palantir's "purpose" or checkpoints features), and the detail of restricted views and property markings.

## AIP: AI uses the same actions as people

AIP grounds LLMs by giving them Ontology **tools** rather than raw data. They query object sets, call functions, and propose or apply actions, with each tool optionally requiring user confirmation and edits optionally staged for review. AIP builder tools enable "production-ready AI-powered workflows, agents, and functions on top of the Ontology and developer toolchain" ([AIP overview](https://www.palantir.com/docs/foundry/aip/overview/)). Naming changed in 2025-26: AIP Agent Studio became **AIP Chatbot Studio**, and AIP Agents became AIP Chatbots.

### AIP Logic

AIP Logic is "a no-code development environment for building, testing, and releasing functions powered by LLMs" ([AIP Logic](https://www.palantir.com/docs/foundry/logic/overview/)). Inputs are objects or strings; outputs are objects, strings or Ontology edits. Edits "can be automatically applied or staged for human review" (staged writes), and Logic functions can be automated.

### Chatbot Studio tools

| Tool | What it does |
| --- | --- |
| Action | An Ontology edit, "configured to run automatically or to run after confirmation from the user" |
| Object query | "Filtering, aggregation, inspection, and traversal of links for configured objects" |
| Function | Calls any Foundry function, including AIP Logic, with optional version pinning |
| Update application variable | Changes a variable in the host app, such as a filter |
| Command | Triggers operations in other Palantir apps |
| Request clarification | Pauses and asks the user |
| Ontology semantic search (legacy) | Vector property search; the docs recommend "Ontology context" instead |

Source: [Chatbot Studio tools](https://palantir.com/docs/foundry/agent-studio/tools). Two tool-calling modes exist. Prompted tool calling works with all tools and models, one tool at a time. Native tool calling is faster and runs tools in parallel, but only on a subset of models and only for action, object query, function and app-variable tools. Chatbots can also take an object set passed from Workshop as context, for example a filtered set of tickets.

### The read-control warning

In AIP Logic, read-time controls filter what the model can read, but they "do not extend to the model's output or any Ontology edits it composes". Markings or classification-based access control are needed downstream. In practice, permissions must be enforced at the point of writing: in the action's criteria and in markings.

### Evals

The AIP Evals results analyzer "categorizes failing test cases by root cause and suggests targeted prompt edits". AIP also claims "detailed audit trails, explanations, and evaluations of model decisions" (a high-level vendor claim). The Evals page itself, AIP Assist, Threads, Automate and the model catalogue were not detailed in fetched pages.

"Ontology as the API for AI" in practice means the LLM never writes to tables. It calls the same typed actions humans use, with the same submission criteria, inside scenarios when it is exploring, and merging to main is a separately permissioned action.

## Apollo: continuous delivery

Apollo is "an extensible, scalable platform for managing and deploying software" across "connected and disconnected, air-gapped environments", with built-in controls for FedRAMP, IL5 and IL6 ([Apollo](https://www.palantir.com/docs/apollo/core/introduction/)).

- **Constraints:** product developers declare cross-service dependencies and supported schema versions; environment owners declare their own, such as maintenance windows. Apollo checks all of them before applying a change.
- **Pull-based release channels:** RELEASE, CANARY, STABLE. Environments subscribe to a channel, and releases are promoted when their criteria are met.
- **Governance:** approvals tied to SAML groups, every change request tracked.
- **Monitoring:** monitors ship with the software and work with Datadog and Prometheus.
- The docs also cover a Spoke Control Plane, Products/Releases/Versions and Kubernetes setup; the hub-and-spoke details were not fetched.

A small team does not need Apollo. The transferable idea is declarative release constraints plus per-site release channels, which matters for offline job sites.

## What is distinctive vs Snowflake and Databricks

Snowflake and Databricks stop at governed tables, compute, BI and ML. Foundry adds a first-class object, link and action layer with transactional writeback, decision logging, scenario forks and AI tools bound to the same permissions. Low-code app tools have actions but lack lineage-aware data integration and mandatory security propagation. The differentiators:

1. Typed actions with criteria as the only write path.
2. Edits stored as an overlay on source-synced data (the writeback dataset) and logged.
3. Branch and scenario forks of both data and model.
4. Lineage-propagated permissions.
5. AI using the same action API as people.

A warehouse can store all of this, but none of it is a built-in primitive there. Palantir also offers virtual tables over external warehouses, which suggests it often complements them rather than replacing them. No primary Palantir document directly comparing itself to Snowflake or Databricks was retrieved; for a critical view see [Lokad's review](https://www.lokad.com/review-of-palantir-com), written by a competitor.

## How Palantir sells

The delivery model pairs two roles inside the customer ([FDE Academy](https://fde.academy/blog/palantir-deployment-strategist-vs-forward-deployed-engineer)):

- A **Delta** (forward-deployed engineer) builds "many capabilities for one customer".
- An **Echo** (deployment strategist) handles the organisation and finds out what people actually need.
- A separate product team builds "one capability for many customers".

Since 2023 the selling motion has been the **AIP bootcamp**. Bootcamps "deliver real workflows on actual customer data in five days or less versus our traditional pilots, which generally take one to three months" ([Q3 2023 call](https://www.fool.com/earnings/call-transcripts/2023/11/02/palantir-technologies-pltr-q3-2023-earnings-call-t/)). Palantir runs them "generally at our own expense and without a guarantee of future returns" ([10-Q Q3 2026](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm)). Management's anecdotes:

- A cable provider went from cold LinkedIn outreach to a deal of nearly $3M within one quarter ([Q4 2023 call](https://www.barchart.com/story/news/23861373/palantir-technologies-pltr-q4-2023-earnings-call-transcript)).
- A utility signed a seven-figure deal five days after its bootcamp ([Q1 2024 call](https://www.fool.com/earnings/call-transcripts/2024/05/06/palantir-technologies-pltr-q1-2024-earnings-call-t/)).

The often-repeated "75% conversion" figure does not appear in any Palantir disclosure.

The economics come from expansion, not new logos. The S-1 describes three phases: **Acquire** (unpaid pilots, negative contribution margin), **Expand**, then **Scale** ([S-1](https://www.sec.gov/Archives/edgar/data/1321655/000119312520230013/d904406ds1.htm)). Contracts run one to five years, and many can be terminated for convenience with less than 12 months' notice. The lock-in is entrenchment in daily work, not contract terms.

Critics question how far down-market this goes. Former CFO Colin Anderson says forward deployment only makes sense at seven-figure contract sizes and "lights equity on fire" on small deals ([TBPN digest](https://tbpn-digest.vercel.app/story/2025-08-25/former-palantir-cfo-colin-anderson-on-scaling-finance-defense-tech-and-the-forward-deployed-model)). a16z's "Palantirization of Everything" calls Palantir a "category of one" and says most imitators end up as "expensive services businesses with software valuations" ([a16z](https://www.a16z.news/p/the-palantirization-of-everything)). Its advice: treat forward deployment as scaffolding, time-box deployments, cap engineering effort per dollar of ARR, turn custom code into templates, and prefer configuration. Its test questions: how many engineer-months from contract to production, and what breaks at 50 customers.

Palantir's own small-company product, Foundry for Builders (2021), stayed a cohort of 15 startups. It now reaches the mid-market through Accenture (more than 2,000 Palantir-skilled staff), Deloitte and PwC, which suggests its own engineer capacity limits growth.

## Wins and failures

Palantir's strongest industrial evidence is in supply chain and production decisions made many times a day on top of messy ERP data. Every figure below was **self-reported by the customer on a Palantir stage or in Palantir material**; none has been audited.

| Customer | What | Reported result |
| --- | --- | --- |
| Tyson (food) | 20 use cases in two years | $200M saved; truck load fill 46% to 87% |
| General Mills (food) | Supply chain decisions | \~$40K a day, \~$14M a year, on part of the network |
| Hexion (chemicals) | Operations | CEO credits a $300M EBITDA improvement over three years |
| L3Harris (defence) | 33 ERPs linked | Glass shortage found in 10 minutes vs "3 months and 30 people" |
| Elmet (tungsten) | Contract two weeks from first contact | Four people built 10 apps across two divisions in 2 months |
| Airbus | A350 production-ramp bottlenecks | Became the Airbus-branded product Skywise, renewed Feb 2026 |
| Thomas Cavanagh (civil, \~350 staff, \~$120M revenue) | Took ERP out of daily operations | 97% of employees use Foundry daily |
| McCarthy (general contractor, June 2026) | "Pulse" AI suite for superintendents and PMs | Q3 2026 slides cite 30,000 drafting hours a year saved |

The winning pattern is narrower than "digital twin of the company": one recurring decision with a daily money measure, on top of fragmented systems, with a C-level sponsor, often ending as a product the customer brands as its own.

Construction is thin and recent. Beyond McCarthy and Cavanagh, Jacobs uses Foundry in water infrastructure and PG&E used it for wildfire shutoffs. Searches found nothing at Holcim, Heidelberg Materials, CEMEX, Fluor, Bechtel or Skanska. Palantir's marketed "Construction Ontology" is weighted to the back office: three-way match, change orders, dispatch, equipment use ([Palantir for Construction](https://www.palantir.com/offerings/construction/)). Turner, the largest US contractor, chose a company-wide OpenAI partnership instead.

The failures share one cause:

- **2016:** Coca-Cola, American Express and Nasdaq left, over prices that "can exceed $1 million per month", doubts about lasting value, and friction with young engineers ([Bloomberg](https://www.bloomberg.com/news/articles/2016-05-06/palantir-struggles-to-retain-clients-and-staff-buzzfeed-reports)).
- **Home Depot** dropped a \~$5M-a-year contract after two years ([CNBC](https://www.cnbc.com/2017/02/24/palantir-dumped-by-key-cybersecurity-client-home-depot.html)).
- **NHS Federated Data Platform (£330M):** at the end of 2024 fewer than a quarter of trusts were actively using it. Leeds said it "would lose functionality rather than gain it"; Greater Manchester said no FDP product exceeded its local capability ([The Register](https://www.theregister.com/2025/05/16/nhs_hospitals_palantir/)). Adoption was then pushed by KPMG and central mandate.
- **Q3 2026:** US commercial TCV fell from a record $2.13B to $1.46B, with enterprises "often signing short-term trials" ([TechCrunch](https://techcrunch.com/2026/11/03/hiding-inside-palantirs-skyrocketing-quarter-is-a-foreboding-signal)).

Value must be proven again and again. When that proof depends on engineers' time, customers feel it as a services bill, and a central platform loses to local tools people already rely on.

## What it means for Construction OS

Construction OS already copies much of Palantir's design in small form:

| Palantir | Construction OS today |
| --- | --- |
| Object types and links | Project, Element (from Buildable: mark, weight, erection place, `restsOn`), mold, day reports, documents |
| Actions with criteria | About 38 `pourline` doors and `actions.ts`, shared by buttons and agent; event whitelist, zod schemas, `maySet` rules |
| Writeback and action log | Append-only `events(id, at, t, type, data, who, why)`; state is a pure fold; undo is an event |
| Scenarios | `grafikPlan(state,{with})`, `grafik-whatif`, one open draft at a time |
| AIP with confirmation | Agent limited to `pourline <door>` calls; changing doors send an approval card; plan changes are drafts |
| Markings and roles | PR #7: plant, site and owner roles checked on the server |
| Dynamic Scheduling | Daily capacity planner, catch-up, flow simulation of molds, yard, trucks and crane minutes |

Four gaps matter:

1. **The soft layer is not soft.** Statuses, types and paces are TypeScript constants. Until they are versioned, branchable data, a second company means a code fork.
2. **Facts lack sources.** Element facts carry `who` and `why`, not the file or form they came from. Lineage should answer "where did this number come from".
3. **Scenarios are a single draft that holds facts back.** Many named forks that rebase, compare side by side and merge by a permissioned action are the better shape.
4. **Permissions are only in an open PR**, and the server still sends the whole plant's data to every role. Restrictions must follow the data, as markings do.

**Sales:** copy the bootcamp, not the forward-deployed team. A one- to three-day session that turns a prospect's last year of Excel into a 3D replay is a proof on real data that costs almost nothing. At Elcrete the repo's analysis found 4,038 elements cast in a year, 28-53% capacity use by type, and 27% of the last five weeks' casts in no plan file.

**Positioning:** not "Palantir for construction", but the operating record of every precast element, from design through mold, yard, truck, crane and invoice.

**Risks:** the services trap, the NHS pattern (forms added beside Excel instead of replacing it), dependence on one customer, value that must be re-proven, and permissions that must live in the doors on the server. The test that matters: can a second precast producer be onboarded by configuring data, with no new code.

## Sources

Primary sources are linked inline. The research behind this document, with gaps and unverified claims marked, is in `docs/research/palantir/report.md` and `notes/1-5` (PR #9). Many Palantir docs pages returned only navigation text when fetched, so statements marked as background knowledge should be treated as hypotheses.

Key Palantir pages: [Architecture Center](https://www.palantir.com/docs/foundry/architecture-center/overview) · [Ontology](https://www.palantir.com/docs/foundry/ontology/overview/) · [Action types](https://www.palantir.com/docs/foundry/action-types/overview/) · [Submission criteria](https://www.palantir.com/docs/foundry/action-types/submission-criteria/) · [Object backend](https://www.palantir.com/docs/foundry/object-backend/overview/) · [Data integration](https://www.palantir.com/docs/foundry/data-integration/overview/) · [Global Branching](https://www.palantir.com/docs/foundry/foundry-branching/overview/) · [Functions](https://www.palantir.com/docs/foundry/functions/overview/) · [Ontology Scenarios](https://www.palantir.com/docs/foundry/ontology/overview-ontology-scenario/) · [Dynamic Scheduling](https://palantir.com/docs/foundry/dynamic-scheduling/scheduling-overview/) · [Markings](https://www.palantir.com/docs/foundry/security/markings/) · [AIP Logic](https://www.palantir.com/docs/foundry/logic/overview/) · [Chatbot Studio tools](https://palantir.com/docs/foundry/agent-studio/tools) · [Apollo](https://www.palantir.com/docs/apollo/core/introduction/)
