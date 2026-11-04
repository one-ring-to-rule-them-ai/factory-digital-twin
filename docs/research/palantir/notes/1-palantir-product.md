# Palantir Product Architecture (Foundry, Ontology, AIP, Apollo; Gotham for contrast)

Research date: 2026-11-04. Primary source: palantir.com/docs. Many docs pages returned only navigation text when fetched, so some sub-topics (dataset transaction types, restricted views, Workshop/Quiver/Slate internals) could not be verified this session. Those are listed under Gaps. Statements marked "background knowledge" come from prior familiarity and were NOT re-verified; treat them as hypotheses to check.

## 1. What problem Foundry solves and how Palantir describes it

### Takeaway
Palantir pitches Foundry, with AIP and Apollo on top, as an "enterprise operating system". Its core idea is a semantic and operational layer (the Ontology) over integrated data, so that decisions, not just analytics, are made and recorded in one governed system. "Operating system" is Palantir's own marketing language.

### Cited Findings
- Palantir runs three platforms. Foundry is the core "Data Operations" platform, AIP the generative AI platform, and Apollo the continuous delivery platform underneath both. Together they are "designed to function as an enterprise operating system." — [Palantir Architecture Center](https://www.palantir.com/docs/foundry/architecture-center/overview)
- The Ontology "integrates an enterprise's data, logic, action, and security policies into an intuitive representation that both humans and AI agents can wield" (Palantir's own wording, via the architecture docs as surfaced in search). — [Palantir Architecture Center](https://www.palantir.com/docs/foundry/architecture-center/overview)
- The FY2025 10-K describes Foundry as "our foundational data operations platform, which provides the core capabilities for data management, logic authoring, systemic mapping development through Palantir Ontology ('Ontology'), analytics, and workflow development." This is a secondhand quote; check it on EDGAR (CIK 1321655). — [bdemerson summary](https://www.bdemerson.com/article/what-does-palantir-do)
- The 10-K describes Apollo as "our continuous delivery platform, enabling the orchestration of upgrades of services and assets every day to manage the underlying infrastructure that hosts our other platforms" (secondhand quote). — [bdemerson summary](https://www.bdemerson.com/article/what-does-palantir-do)
- The Ontology is "an operational layer for the organization." It sits on top of datasets, virtual tables, and models and connects them to real-world counterparts, from physical assets like equipment to concepts like orders or transactions. Palantir also calls it a "digital twin of the organization." Its stated goal is to "facilitate better decision-making in an organization at scale." — [Ontology overview](https://www.palantir.com/docs/foundry/ontology/overview/)
- Marketing tagline: "the Ontology-Powered Operating System for the Modern Enterprise" (marketing claim). — [bdemerson summary](https://www.bdemerson.com/article/what-does-palantir-do)
- An independent, critical analysis exists from Lokad, a supply-chain software vendor and therefore a competitor. It frames the Ontology as representing business entities so that apps work with business concepts rather than raw tables. — [Lokad review](https://www.lokad.com/review-of-palantir-com)

### Inferences
- The problem framing has three parts: (a) data is siloed across ERP, MES, IoT, and spreadsheets; (b) analytics tools stop at insight; (c) the people who act cannot write decisions back into a shared model. Foundry's answer is to integrate data, map it to business objects, and let users change those objects only through governed "actions" that are logged. For a construction OS, the analogous objects are the element, task, crew, delivery, and inspection. The design implies that the product's unit is the decision taken on an object, not the dashboard.
- Gotham (contrast, background knowledge, not verified this session) is Palantir's older government and intelligence platform. It is built around investigations, link analysis, and geospatial work over an object/graph model. Foundry generalised that object model for commercial operations and added data-pipeline tooling.

### Gaps
- I could not fetch the Palantir blog posts ("Connecting AI to decisions with the Palantir Ontology", blog.palantir.com returned 403). The verbatim "data, logic, action" and "closing the loop" framing is therefore not quoted from primary text here.
- The S-1 (2020) language was not retrieved.

## 2. Data integration: connectors, pipelines, datasets, versioning, branching, lineage, incremental builds

### Takeaway
Foundry is pipeline-centric. Data Connection syncs data from sources into versioned datasets. Pipeline Builder (low-code) and Code Repositories (code) define transforms. Builds and schedules materialise outputs. Data Lineage gives a graph view for building, scheduling, and rolling back. All of it can be developed on branches.

### Cited Findings
- The Data Connection docs cover Sources, Syncs (batch, streaming, file-based), Exports, Webhooks, Listeners, and Agents, including a "Foundry worker vs. agent worker" page. Agents are on-prem runtimes that reach systems behind firewalls. — [Data integration docs index](https://www.palantir.com/docs/foundry/data-integration/overview/)
- Core concepts in the docs: Datasets, Streams, Branching, Builds, Schedules, Health checks, Virtual tables, Change data capture (CDC), Views, Iceberg tables (with transactions, branching, snapshots, retention), and Incremental pipelines. — [Data integration docs index](https://www.palantir.com/docs/foundry/data-integration/overview/)
- Pipeline Builder and Code Repositories are parallel authoring tools. A dedicated "Considerations: Pipeline Builder and Code Repositories" page compares them. Pipeline Builder supports branches, including "Fallback branches". — [Data integration docs index](https://www.palantir.com/docs/foundry/data-integration/overview/); [Builds docs nav](https://www.palantir.com/docs/foundry/data-integration/builds/)
- Data Lineage pages: "Explore data lineage", "Build datasets", "Manage schedules", "Roll back a pipeline", "View build timeline", "Understand out-of-date datasets". — [Builds docs nav](https://www.palantir.com/docs/foundry/data-integration/builds/)
- Python functions can run as a sidecar container in Pipeline Builder. — [Functions overview](https://www.palantir.com/docs/foundry/functions/overview/)
- Global Branching (formerly "Foundry Branching") lets you "make modifications across multiple applications on a single branch." For example, you can change a Pipeline Builder output dataset's logic and schema, see the change in Ontology Manager on the same branch, and update the object type to match. Actions on a branch do not write back to `main`. Reviewers follow "each resource's approval policy", and changes merge into `main` after approval. Global Branching complements release management, which promotes changes across dev, test, and prod environments. — [Global Branching overview](https://www.palantir.com/docs/foundry/foundry-branching/overview/)
- Third-party coverage claims 200+ connectors (unverified count). — [bdemerson summary](https://www.bdemerson.com/article/what-does-palantir-do)

### Inferences
- Background knowledge, not verified this session: Foundry datasets are versioned through transactions of type SNAPSHOT, APPEND, UPDATE, and DELETE. A dataset's current "view" is computed from its transaction history. Builds run jobs from job specs and record input and output transaction versions, which makes lineage exact and lets incremental transforms process only new transactions. Dataset branches resemble git branches, and fallback branches let a branch read `main` inputs when no branch version exists.
- Lesson for construction: version every imported model or schedule (an IFC drop, a P6 export) as an immutable transaction with lineage to derived objects. Then "what changed between revisions" and rollback come for free.

### Gaps
- The Datasets and Builds docs pages returned only navigation, so transaction semantics, staleness rules, and incremental mechanics are not primary-cited here.
- The Pipeline Builder vs. Code Repositories comparison page itself was not fetched.

## 3. The Ontology: objects, properties, links, actions, functions, interfaces, storage, writeback, closing the loop

### Takeaway
The Ontology has semantic parts (object types, properties, link types, interfaces) backed by datasets, and kinetic parts (actions, functions, dynamic security) that let people change data under governance. Object Storage v2 separates indexing (Funnel) from querying (Object Set Service), and the Actions service applies edits. User edits persist alongside source data, and every action can be logged as a decision record.

### Cited Findings
- Object types, properties, and link types define organisational semantics, built by mapping datasources into objects. This adds metadata and governance beyond a schema. Action types "capture input from operators or orchestrate decision processes that connect to existing systems." Functions hold business logic of "arbitrary complexity". An interface is "an Ontology type that describes the shape of an object type and its capabilities," and enables polymorphism. — [Ontology overview](https://www.palantir.com/docs/foundry/ontology/overview/)
- Semantic elements are objects, properties, and links. Kinetic elements are actions, functions, and dynamic security. — [Ontology overview](https://www.palantir.com/docs/foundry/ontology/overview/)
- An action type is "the definition of a set of changes or edits to objects, property values, and links" that a user can take at once, applied as a single transaction. Changes are "committed to the Ontology when the user takes the action," and the latest data, including edits, is kept in the object type's writeback dataset. Side effects include notifications and webhooks. There are also function-backed actions and an action log. — [Action types overview](https://www.palantir.com/docs/foundry/action-types/overview/)
- Submission criteria (formerly "validations") are conditions that decide whether an action can be submitted. They are built from conditions (templates: Current user, Parameter, Execution context) combined by nested logical operators (all, any, none). Operators include is, is not, matches, less than, includes, includes any, each is, and so on. Each root-level condition has a failure message that is shown in Object Explorer, Workshop, or Quiver. Criteria are "independent from the permissions that govern whether a user can edit the action type itself." The docs warn against NOT conditions on group, marking, or organisation membership, because scoped tokens may lack the attribute. Execution context can detect whether the action runs inside an Ontology Scenario. — [Submission criteria](https://www.palantir.com/docs/foundry/action-types/submission-criteria/)
- Object Storage v1 (Phonograph) is legacy: "will be unavailable after June 30, 2026", with migration via the Upgrade Assistant. Object Storage v2 was built "from first principles" with indexing and querying split so they scale horizontally. It adds incremental indexing (on by default), low-latency streaming indexing, and multi-datasource object types for more granular permissions. — [Object backend overview](https://www.palantir.com/docs/foundry/object-backend/overview/)
- Object Storage v2 services:
  - Object Data Funnel "orchestrat[es] data writes into the Ontology" from datasets, restricted views, streams, and Action edits.
  - Object Set Service (OSS) is "the service responsible for serving reads" (search, filter, aggregate, load). Object sets can be static or dynamic, and temporary (expiring within 24 hours) or permanent.
  - The Actions service "is responsible for applying user edits to object databases" and can produce an action log "for analyzing decisions."

  — [Object backend overview](https://www.palantir.com/docs/foundry/object-backend/overview/)
- v2 limits:
  - "tens of billions of objects" per object type
  - 10,000 objects edited per Action by default
  - 2,000 properties per object type
  - Search Around default limit of 100,000 objects

  — [Object backend overview](https://www.palantir.com/docs/foundry/object-backend/overview/)
- Functions are server-side logic in TypeScript (v1, v2) and Python with "first-class support for authoring logic based on the Ontology": reading properties, traversing links, and making edits. Staged writes are available in TS v2 and Python. Uses include Workshop variables, function-backed table columns, chart aggregations, function-backed actions, Slate backends, Quiver metrics, external functions calling outside systems, LLM streaming, and query functions published through an API gateway. — [Functions overview](https://www.palantir.com/docs/foundry/functions/overview/)
- The Ontology SDK (OSDK) generates typed Python, Java, and TypeScript clients from an ontology to query objects, apply actions, and call functions and AIP Logic, with permissions scoped per developer application. — [Developer toolchain overview](https://www.palantir.com/docs/foundry/dev-toolchain/overview/); [Application reference](https://www.palantir.com/docs/foundry/getting-started/application-reference)

### Inferences
- "Closing the loop" in mechanical terms: a decision is an Action, meaning a typed parameter form plus submission criteria plus a transactional edit plus side effects (a webhook to the source system or a notification). The edit lands in the writeback dataset, Funnel re-indexes it, and the action log records who decided what and when. That log becomes training and eval data and feeds back into pipelines.
- For a construction OS, define "set element status", "record correction", and "approve assembly plan" as typed actions with criteria. Do not allow free-form edits. Keep an action log per element.
- Interfaces are a good fit for heterogeneous building elements: Wall, Slab, and Module could all implement an "Installable" interface with status and planned date.

### Gaps
- The Rules, Parameters, and Action log sub-pages were not fetched.
- Webhook writeback to external systems (transactional vs. side-effect webhooks) is not verified here.

## 4. Operational apps: Workshop, Slate, Quiver, Object Explorer, Vertex, Map, Machinery, Dynamic Scheduling, scenarios

### Takeaway
All the apps are front ends over the same Ontology, with object sets in and Actions out. Vertex adds system graphs and model-driven what-if analysis. Ontology Scenarios (beta) are now the general sandbox mechanism and replace the legacy Workshop scenarios. Dynamic Scheduling provides Gantt and Program Scheduling widgets inside Workshop that write through Actions.

### Cited Findings
- The Ontology is integrated into user-facing tools such as Object Views, Object Explorer, Quiver, and Workshop. — [Ontology overview](https://www.palantir.com/docs/foundry/ontology/overview/)
- Vertex lets you "visualize and quantify cause and effect across the digital twin" using curated system graphs. A scenario configured against the system graph "evaluates actions along with one or more modeled inputs and computes the output value." Models are jobs with defined inputs and outputs. The recommended pattern is to wrap a model in a function, then use that function in a function-backed Action that Vertex can run. — [Vertex scenarios overview](https://palantir.com/docs/foundry/vertex/scenarios-overview/); [Vertex getting started](https://palantir.com/docs/foundry/vertex/scenarios-getting-started/)
- Workshop scenarios are legacy ("no additional development is expected"). A Workshop scenario is a fork of Ontology data created by applying actions, optionally using functions on models. — [Workshop scenarios](https://www.palantir.com/docs/foundry/workshop/scenarios-overview)
- Ontology Scenarios (Beta, enrollment via Support) are each an "isolated fork of your Ontology."
  - Actions and functions run against the fork, with reads reflecting scenario state.
  - Forks auto-rebase on main or the global branch every 10 minutes and can be compared side by side.
  - Approved edits merge to main via a merge action whose submission criteria control who can merge.
  - Agents can get more permissive criteria inside a scenario through the execution-context check.
  - AIP Logic needs staged writes enabled to run in a scenario.
  - Forks are not data versioning or historical snapshots.
  - Default lifespan is 31 days.

  — [Ontology scenarios](https://www.palantir.com/docs/foundry/ontology/overview-ontology-scenario/)
- Dynamic scheduling is for "scheduling and resource allocation workflows that reflect the real-world complexities" of an organisation. It rests on three principles: model resources in the Ontology, capture constraints, and model interdependencies. The Scheduling Gantt Chart widget visualises schedules and constraints, supports drag-and-drop edits, finds scheduling recommendations, and executes Ontology Actions. Related concepts are validation rules, Suggestion Functions, and Search Functions. The Program Scheduling widget shows programs, projects, and tasks chronologically with dependencies, and helps "identify blockers that may impact downstream deliverables." Example uses include manufacturing production planning. — [Dynamic scheduling overview](https://palantir.com/docs/foundry/dynamic-scheduling/scheduling-overview/)
- Machinery (process mining) supports mining processes from logs, visualising states and transitions, and defining metrics to find bottlenecks. Use cases include P2P, O2C, and claims. It requires admin enablement, and a "Machinery Express" app can bootstrap a Workshop module. The Korean docs say it is still under development and not available on all accounts. — [Machinery overview](https://palantir.com/docs/foundry/process-mining/overview); [Feb 2025 announcements](https://palantir.com/docs/foundry/announcements/2025-02/)

### Inferences
- Dynamic Scheduling's model maps closely onto construction: tasks as schedulable objects, crews and cranes as resources, validation rules as constraints, a suggestion function as the solver, and drag-and-drop that calls an Action. Ontology Scenarios plus merge-via-action is a clean template for "site assembly plan drafts" that a supervisor approves.
- Background knowledge, not verified this session: Workshop is the low-code app builder (widgets bound to object sets and variables). Slate is the HTML/JS-flexible app builder. Quiver handles object and time-series analysis. Map is the geospatial app.

### Gaps
- The Workshop, Slate, Quiver, and Map pages were not fetched, so their descriptions are background knowledge only.

## 5. Security and governance

### Takeaway
There are two layers. Discretionary roles on Projects grant access. Mandatory markings restrict it, propagate down folders and through data lineage, and cannot be removed even by owners. Changes are branch-reviewed and approval-gated. AIP read controls do not automatically constrain model outputs.

### Cited Findings
- "A user must be a member of all markings applied to a resource to access it." Roles are discretionary and markings mandatory, and even an Owner cannot remove a marking without Expand Access permission. Markings flow down the file hierarchy, and derived datasets inherit upstream "data markings." Changes take effect downstream immediately. Markings "should not provision" access, which comes from roles. Scoped sessions let users choose a subset of markings for a session. — [Markings](https://www.palantir.com/docs/foundry/security/markings/)
- Restricted views (row-level) and property security markings (column-level) exist as separate docs pages. Funnel indexes from restricted views, and multi-datasource object types enable more granular permissions. — [Markings](https://www.palantir.com/docs/foundry/security/markings/); [Object backend overview](https://www.palantir.com/docs/foundry/object-backend/overview/)
- Global Branching has branch security and resource protection or approval policies. — [Global Branching overview](https://www.palantir.com/docs/foundry/foundry-branching/overview/)
- In AIP Logic, read-time controls filter what the model can read, but they "do not extend to the model's output or any Ontology edits it composes." Markings or classification-based access control are needed downstream. — [AIP Logic overview](https://www.palantir.com/docs/foundry/logic/overview/)
- AIP offers "access controls, encryption, and auditing," plus "detailed audit trails, explanations, and evaluations of model decisions" (high-level vendor claim). — [AIP overview](https://www.palantir.com/docs/foundry/aip/overview/)
- Apollo tracks all change requests for audit and ties approvals to SAML groups. — [Apollo intro](https://www.palantir.com/docs/apollo/core/introduction/)

### Inferences
- Lineage-propagating restrictions are a key lesson. If a subcontractor's pricing is marked, every derived view inherits the restriction automatically.

### Gaps
- Purpose-based access controls (Palantir's "purpose" or checkpoints features) were not found in fetched pages.
- Details of restricted views and property markings are not primary-cited.

## 6. AIP: Logic, Agent/Chatbot Studio, grounding, tools with approval, evals, Assist, "Ontology as API for AI"

### Takeaway
AIP grounds LLMs by giving them Ontology tools rather than raw data. They query object sets, call functions, and propose or apply Actions, with each tool optionally requiring user confirmation and edits optionally staged for review. The same Ontology is exposed externally through OSDK and an Ontology MCP server. Naming changed in 2025–26: AIP Agent Studio became **AIP Chatbot Studio**, and AIP Agents became AIP Chatbots.

### Cited Findings
- AIP builder tools enable "production-ready AI-powered workflows, agents, and functions on top of the Ontology and developer toolchain." AIP Chatbot Studio is "formerly known as AIP Agent Studio." AIP Evals is listed as a builder tool. — [AIP overview](https://www.palantir.com/docs/foundry/aip/overview/)
- Chatbot Studio tool types:
  - **Action**: an Ontology edit, "configured to run automatically or to run after confirmation from the user."
  - **Object query**: "filtering, aggregation, inspection, and traversal of links for configured objects."
  - **Function**: "call any Foundry function," including AIP Logic, with optional version pinning.
  - **Update application variable**
  - **Command**: triggers operations in other Palantir apps.
  - **Request clarification**: pauses and asks the user.
  - **(Legacy) Ontology semantic search**: vector property. The docs recommend "Ontology context" instead.
  - Tool calling modes:
    - Prompted tool calling works with all tools and models, one tool at a time.
    - Native tool calling is faster and runs tools in parallel, but only on a subset of models and only for action, object query, function, and app-variable tools.

  — [Chatbot Studio tools](https://palantir.com/docs/foundry/agent-studio/tools)
- Chatbots can take an object set passed from the Workshop app as context, for example a filtered set of tickets. A community reply describes function-backed retrieval context. — [Chatbot Studio overview](https://www.palantir.com/docs/foundry/agent-studio/overview); [Community forum](https://community.palantir.com/t/getting-started-with-aip-agents-need-examples-and-tutorials-in-agent-studio/2633)
- AIP Logic is "a no-code development environment for building, testing, and releasing functions powered by LLMs." Its inputs are objects or strings, and its outputs are objects or strings or Ontology edits. Edits "can be automatically applied or staged for human review" (staged writes). Logic functions can be automated. An AIP Evals results analyzer "categorizes failing test cases by root cause and suggests targeted prompt edits." — [AIP Logic overview](https://www.palantir.com/docs/foundry/logic/overview/)
- Ontology MCP (in Developer Console) exposes an application's ontology resources as MCP tools for external agents. Palantir MCP lets AI IDEs and agents build applications on the platform. — [Developer toolchain overview](https://www.palantir.com/docs/foundry/dev-toolchain/overview/) (surfaced via search; exact wording not fetched)
- Third-party reports describe a July 2026 update adding agent templates for Claude, OpenAI, and Google with injected scoped credentials. These reports are unconfirmed and come from secondary sources. — [besthub](https://www.besthub.dev/articles/how-palantir-unifies-claude-openai-and-google-agents-on-a-shared-ontology-e3d42d4c3800)

### Inferences
- "Ontology as the API for AI" in practice means the LLM never writes to tables. It calls the same typed Actions humans use, with the same submission criteria, inside scenarios when it is exploring. Merge to main is a separately permissioned action. A construction OS can copy this directly: agents propose status changes or schedule edits as staged actions in a sandbox, and a human merges them.

### Gaps
- AIP Assist (the in-platform help copilot), AIP Threads, AIP Automate, and the model catalog were not detailed in fetched pages.
- The AIP Evals page itself was not fetched.

## 7. Apollo: continuous deployment

### Takeaway
Apollo is a pull-based, constraint-checked continuous delivery system that deploys Palantir software (and customer software) across cloud, on-prem, and air-gapped environments, with release channels and auditable change management.

### Cited Findings
- Apollo is "an extensible, scalable platform for managing and deploying software." It orchestrates changes across "connected and disconnected, air-gapped environments," with built-in controls for FedRAMP, IL5, and IL6.
  - Product developers declare constraints such as cross-service dependencies and supported schema versions.
  - Environment owners declare their own constraints, such as maintenance windows.
  - Apollo checks all constraints before applying changes.
  - Release model is pull-based through Release Channels (RELEASE, CANARY, STABLE): environments subscribe to a channel, and releases are promoted when the criteria are met.
  - Approvals are tied to SAML groups, and all change requests are tracked.
  - Monitors are bundled with software and work with DataDog and Prometheus.
  - The docs also cover a Spoke Control Plane, connecting Spoke environments, Products/Releases/Versions, and Kubernetes setup.

  — [Apollo introduction](https://www.palantir.com/docs/apollo/core/introduction/)

### Inferences
- A small team does not need Apollo. The transferable idea is declarative release constraints plus per-site release channels, which matters for offline job-site deployments.

### Gaps
- The hub/spoke architecture details were not fetched.

## 8. What is distinctive vs. warehouses/lakehouses and low-code apps

### Takeaway
Snowflake and Databricks stop at governed tables, compute, and BI or ML. Foundry adds a first-class object, link, and action layer with transactional writeback, decision logging, scenario forks, and AI tools bound to the same permissions. Low-code tools have actions but lack lineage-aware data integration and mandatory security propagation.

### Cited Findings
- Palantir positions the Ontology as integrating "data, logic, action, and security" for humans and agents (vendor framing). — [Palantir Architecture Center](https://www.palantir.com/docs/foundry/architecture-center/overview)
- Kinetic elements (actions, functions, dynamic security) are explicitly distinguished from semantic modelling. — [Ontology overview](https://www.palantir.com/docs/foundry/ontology/overview/)
- Critical third-party perspective: [Lokad review](https://www.lokad.com/review-of-palantir-com) (not fetched in full; Lokad is a competitor).

### Inferences
- The differentiators that matter for a small team:
  1. Typed actions with criteria as the only write path.
  2. Edits stored as an overlay on source-synced data (the writeback dataset) and logged.
  3. Branch and scenario forks of both data and model.
  4. Lineage-propagated permissions.
  5. AI using the same action API.

  Warehouses can store all of this, but none of it is a built-in primitive there.

### Gaps
- No primary Palantir document directly comparing itself to Snowflake or Databricks was retrieved. Note that Palantir also offers virtual tables over external warehouses (listed in docs), which suggests a complementary rather than replacement posture.
