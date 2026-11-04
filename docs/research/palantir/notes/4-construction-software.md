# Construction and Precast Software Landscape (as of Nov 2026)

Scope: what a "construction operating system" for a design-factory-site precast company (like Elcrete, Georgia) would compete with or connect to. Research done 2026-11-04. Many sources are vendor pages or trade blogs; that is flagged where it matters. Items marked [older] are from before 2025.

## 1. General construction platforms: data model, factory-to-site connection, AI (2025-2026)

### Takeaway
The big platforms are document-, workflow- and model-centric (RFIs, submittals, drawings, BIM files in a common data environment). They are consolidating fast and adding agentic AI layers on top. None of them models the precast factory (molds, pallets, casting, curing, yard stock) as first-class data. The factory sits in separate precast CAD, MES and ERP tools that are linked mostly by file exports.

### Cited Findings
**Procore**
- Pricing is quote-based, set by Annual Construction Volume (ACV), with unlimited users. Third-party estimates for mid-size contractors ($50M-$200M volume) are about $30K-$80K per year, with 5-14% increases reported at renewal. These are not Procore figures. — [OneCrew](https://www.getonecrew.com/post/procore-pricing); [Projul](https://projul.com/blog/procore-pricing-analysis-2026/); [Costbench](https://www.costbench.com/software/construction-management/procore/hidden-costs/)
- 2025 revenue was $1.323B (+14% YoY). Tooey Courtemanche stepped down as CEO in Nov 2025 and Ajei Gopal succeeded him. — [Bricks & Bytes, Apr 2026](https://bricks-bytes.com/technology/palantir-construction-procore-erp-replacement/)
- Procore bought Datagrid, an AEC agentic-AI and data-connectivity platform, in Jan 2026. Datagrid stays platform-agnostic, with integrations to ACC, Hilti and Trimble, and is sold to non-Procore customers too. Datagrid's CEO Thiago da Costa now leads Procore's AI and data strategy. — [Procore press](https://www.procore.com/press/procore-acquires-datagrid); [ENR](https://www.enr.com/articles/62387-procore-acquires-construction-agentic-ai-platform-datagrid); [Construction Dive](https://www.constructiondive.com/news/procore-acquires-datagrid-vertical-ai-firm/810120/)
- Procore's AI layer is "Procore Helix": Procore Assist (chat) and Agent Builder (no-code). Its 2026 "Digital Coworker" tiers are a Starter pack of 5 agents (Deep Search, Submittal Review, RFI, Daily Log, Contract Review), Pro with about 20 agents, and Enterprise with Agent Studio. Procore also agreed on 29 Jul 2026 to buy DroneDeploy, reportedly for $845M cash; closing status is unconfirmed. — [Bricks & Bytes](https://bricks-bytes.com/ai/procore-is-closing-the-loop-dronedeploy-digital-coworkers-and-the-price-question/); [Verdantix](https://www.verdantix.com/client-portal/blog/construction-software-consolidation-heats-up-in-2026--procore-acquires-datagrid-as-hexagon-launches-multivista)

**Autodesk**
- Autodesk Construction Cloud (Build/Docs/BIM 360 lineage) has been folded into Autodesk Forma, which Autodesk calls an "AI-native end-to-end industry cloud for AECO." — [Autodesk blog](https://www.autodesk.com/blogs/construction/autodesk-construction-cloud-is-now-forma/); [ENR](https://www.enr.com/articles/61362-autodesk-folds-construction-cloud-into-forma-will-release-geometry-based-ai-assistants)
- Autodesk Assistant for construction is out of beta. It searches specs, RFIs, issues, submittals, meetings, change orders and schedules. At AU 2026 (Sept) Autodesk previewed multi-agent assistants, Drawing Change Analysis, Drawing Compliance, and geometry-trained AI assistants (Revit first). — [Autodesk blog](https://www.autodesk.com/blogs/construction/meet-autodesk-assistant-ai-native-intelligence-in-forma/); [Architosh AU2026](https://architosh.com/2026/09/au2026-autodesk-expands-forma-and-leverages-ai/); [PRNewswire](https://www.prnewswire.com/news-releases/autodesk-advances-agentic-ai-in-its-three-industry-clouds-302877889.html)
- Precast link: IDAT sells a bidirectional RevitPrecastLink between Revit and its precast CAD/ERP. — [IDAT](https://www.idat.de/en/unterbereiche/cad-bim); [AU class handout, Revit/Cloud/ERP workflow for precast](https://static.au-uw2-prd.autodesk.com/Class_Handout_FAB323036_Reinhard_Lackner.pdf)

**Trimble (Tekla, Connect, Viewpoint, Trimble Construction One)**
- Trimble's agentic AI platform is a set of core services and security frameworks, open to partners and customers. A Viewpoint Finance Assistant and Accubid Assistant were announced for early 2026 (shipping not confirmed). An AI Smart Assistant in Accubid Anywhere was announced on 30 Jun 2026. — [AEC Magazine](https://aecmag.com/news/trimble-builds-ai-strategy-around-agentic-ai-platform/); [Geo Week News](https://www.geoweeknews.com/articles/trimble-unveils-its-agentic-ai-strategy-a-force-multiplier-for-productivity/)
- Trimble agreed to buy Document Crunch (AI contract and risk review) on 2 Apr 2026 for Trimble Construction One. — [Trimble press](https://news.trimble.com/2026-04-02-Trimble-to-Acquire-Document-Crunch-to-Add-AI-Powered-Risk-Management-and-Document-Compliance-to-Trimble-Construction-One-Project-Delivery-Ecosystem); [ENR](https://www.enr.com/articles/62770-trimble-acquires-document-crunch-plans-to-integrate-agentic-ai-contract-review)
- Viewpoint ERP costs $100K-$400K in the first year according to Vendr procurement data, as cited by Bricks & Bytes. Sage 300 CRE costs $47K-$132K over 3 years (TCO) for the mid-market. — [Bricks & Bytes](https://bricks-bytes.com/technology/palantir-construction-procore-erp-replacement/)
- Tekla PowerFab is a steel fabrication ERP (estimating, nesting, purchasing, inventory, production tracking, shipping), with an API. It is not a precast yard or erection tool. — [Tekla PowerFab 2025](https://support.tekla.com/tekla-2025/tekla-powerfab); [P2 Programs integration](https://developer.tekla.com/p2-programs-integrated-their-barcode-software-tekla-powerfab)

**Bentley and Nemetschek**
- Bentley's AI is built around iTwin: iTwin-native "Plus" apps such as OpenSite+, and Bentley Copilot, which rolls out in OpenRoads/OpenRail in early 2026. iTwin Capture is now combined with Cesium ion. The focus is infrastructure and civil. — [AEC Magazine](https://aecmag.com/features/bentley-systems-shapes-its-ai-future/)
- Nemetschek dTwin is a SaaS digital twin for facility/operations data, meant to eventually span all Nemetschek brands. That strategy source is from 2023 [older]; I found no 2026 AI detail. Nemetschek also owns Allplan, which includes the precast tools Planbar and Tim (see section 2). — [Schnitger 2023](https://schnitgercorp.com/2023/11/09/nemetschek-goes-all-in-on-dtwins/amp/); [dTwin](https://www.nemetschek-dtwin.com/)

**Palantir as a horizontal entrant**
- "Palantir for Construction" launched as a formal offering in 2026. It uses an ontology over contracts, resources and costs (Foundry + AIP). The flagship case is Thomas Cavanagh Construction, a Canadian civil contractor with about 350 staff and about $120M revenue. It started with BI in 2023 and by 2025 had moved its ERP out of daily operations, replacing it with "Total Operations Management" on Foundry. It claims "97% of employees use Foundry every day." Typical Palantir first-year commercial ACV is in the low single-digit $M (author's estimate). — [Palantir](https://www.palantir.com/offerings/construction/); [Bricks & Bytes, Apr 2026](https://bricks-bytes.com/technology/palantir-construction-procore-erp-replacement/)

### Inferences
- The 2025-2026 incumbent pattern is to own the CDE/workflow record, then buy AI agents (Datagrid, Document Crunch) and reality capture (DroneDeploy). Each wants to be the single "data layer," but their object models are documents, issues and BIM files, not physical precast elements with production and logistics state.
- A design-factory-site precast company would mainly treat these as places to connect to (clients and GCs use them), not as places to run its factory.
- Palantir's Cavanagh case is the clearest evidence that a mid-size (about $120M) contractor will move off ERP onto an ontology-based operating layer. It is also a sign that Palantir pricing is out of reach for a Caucasus-sized firm.

### Gaps
- No verified per-seat or tiered pricing for Autodesk Forma/ACC, Trimble Connect, Aconex or Bentley SYNCHRO. I did not research Oracle Aconex/Primavera 2026 AI features or Bluebeam's AI features in this pass.
- I found no 2026 documentation on how Forma or Procore model off-site fabricated elements.

## 2. Precast-specific software: CAD to MES/ERP to yard to erection

### Takeaway
Precast has a mature but fragmented, mostly German/Finnish stack. Precast CAD (Tekla, Allplan Planbar, IDAT CCAD, Revit + plugins) exports machine and production data (Unitechnik, PXML) to plant MES/ERP (RIB, IDAT, Elematic Plant Control, Progress ebos, Allplan Tim). Separate niche tools handle QR/RFID yard and site tracking. Integration is file-based and one-way at each step. Site erection status rarely flows back into the factory plan.

### Cited Findings
**Data formats (the "glue")**
- Unitechnik is the most common export format for precast and mesh geometry plus production data. It is aimed at panels and slabs made in pallet circulation, and at reinforcement meshes. PXML is the main format from Tekla to Progress factory software (ebos, erpbos, ProFit, AviCAD). Tekla also exports to UXML and to ELiPLAN, an ERP from machinery maker Elematic. — [Tekla Structures 2026 docs](https://support.tekla.com/doc/tekla-structures/2026/int_concrete_prefabrication)
- Allplan's NC Generator (2025-1) outputs Unitechnik or PXML. — [Allplan help](https://help.allplan.com/Allplan/2025-1/1033/Allplan/53586_1.htm)

**Design and detailing**
- Tekla Structures for precast extracts all production data, including rebar, directly from the model, and has a planning tool for production tables. Tekla webinars list ERP connections to SAP, Elematic and RIB SAA. — [Tekla docs](https://support.tekla.com/doc/tekla-structures/2026/int_concrete_prefabrication); [Construsoft](https://nordics.construsoft.com/blog/accelerating-precast-concrete-manufacturing-workflows-with-bim-and-digital-collaboration)
- Allplan merged with Precast Software Engineering (Planbar, Tim) in 2020-21 [older]. Planbar is precast CAD on the Allplan platform. Tim/Tim|work does rule-based quality checks plus production, transport and assembly planning, and feeds ERP, MES and BIM project rooms. Connectors are MES-Connect, ERP-Connect and MWS-Connect (mesh welding). — [Nemetschek 2022](https://www.nemetschek.com/en/news-media/allplans-productivity-boost-precast-projects-introducing-planbar-and-tim-2022); [Allplan Precast](https://www.allplan.com/us_en/products/allplan-precast/); [Architosh 2020](https://architosh.com/2020/12/allplan-and-precast-software-engineering-merge-companies/)
- Elematic ELiSLAB 2.0 handles hollow-core and solid slab design calculations. — [Elematic](https://www.elematic.com/concrete-issues/elislab-driving-efficiency-and-sustainability-in-precast-design/)

**MES / ERP / production planning**
- IDAT-ERP is a browser-based precast ERP built on Asseco's APplus standard. It covers production planning, CRM, sales and project management, and pairs with IDAT's CCAD precast CAD. — [IDAT](https://www.idat.de/en/precast_software/precast-concrete-erp-software/)
- RIB One Prefab (formerly iTWO Smart Production) is a cloud platform covering sales, planning, prefab engineering, production and logistics on a central database. Modules: RIB PPS (planning and scheduling "from procurement to installation"), RIB MES (pallet nesting across projects), and iTWO ICS (robot/machine control). Case study: Stubbe's Precast moved from Excel to iTWO MES across wetcast and hollowcore (vendor-published). RIB is moving its messaging to "RIB 4.0". — [RIB One Prefab](https://www.rib-software.com/en/rib-4-0); [Stubbe's case](https://www.rib-software.com/en/case-studies/stubbes); [RIB brochure](https://www.rib-software.com/pdf/en/rib-one-prefab-brochure.pdf)
- Elematic Plant Control is an MES with automatic production planning, work follow-up and QC. Storage yard and logistics modules are add-ons, and it imports panel design from Tekla. It is now sold as a subscription. Elematic Fleet View/Uptime/Insights provide machine monitoring and maintenance, and Elematic EDGE is its highest-automation plant concept. It works best on Elematic lines, especially hollow-core. — [Elematic Plant Control](https://www.elematic.com/concrete-issues/data-driven-productivity-how-elematic-plant-control-transforms-precast-operations/); [Elematic wall MES](https://www.elematic.com/blogs/5-things-to-consider-when-digitalizing-wall-manufacturing-execution/); [Elematic automation](https://www.elematic.com/efficiency-from-automation/); [CastLogic comparison (vendor)](https://intrasyncindustrial.com/compare.html)

**Yard, delivery and element tracking (QR/RFID/GPS)**
- Protrak Precast (Prorigo) assigns each element a QR code or ID and tracks status from casting through storage, dispatch and site. Field teams scan and update on mobile, and stockyard load planning supports just-in-time delivery. — [Protrak element tracking](https://www.protrak.ai/solutions/precast/element-tracking); [Protrak precast](https://www.protrak.ai/solutions/precast)
- Precast Studio offers QR scanning with GPS logging and a map view, plus a delivery/load-sheet module. Idencia Aiden does item-level RFID and GPS across yards and plants. TracerPlus/ClearStream RFID was used for yard location at Phoenix Precast. — [Precast Studio](https://precaststudio.com/); [Idencia](https://www.idencia.com/); [TracerPlus case](https://ptshome.com/concrete-evidence-that-tracerplus-is-the-mobile-barcode-rfid-software-for-you/)
- I found no evidence that Tekla PowerFab handles precast yard or erection tracking (it is steel-oriented). — [Tekla PowerFab](https://support.tekla.com/tekla-2025/tekla-powerfab)

### Inferences
- The typical precast chain is: precast CAD → Unitechnik/PXML → MES (pallets, molds, robots) → ERP (orders, invoicing) → separate yard/QR tool → GC's Procore/ACC on site. Each arrow is a lossy file hand-off, often owned by a different vendor. The element as a persistent object with design, production, yard, transport, erection and invoice state does not exist across the chain. That is the clearest opening for a "construction OS."
- These vendors are machinery-tied (Elematic, Progress, Weckenmann) or German-mid-market (IDAT, RIB, Allplan) and priced for automated circulation plants. A mid-size producer with conventional tables and molds (typical in the Caucasus) is underserved.
- A new OS should read and write Unitechnik/PXML and IFC, not replace detailing CAD.

### Gaps
- I did not find primary 2025-2026 information on Unitechnik's own MES products (Unitechnik Systems GmbH is also a control-system vendor, from background knowledge, not verified here), Sacome, Progress Group ebos (beyond the Tekla docs), Weckenmann WAvision, StruMIS, or StruSoft precast tools.
- No public pricing for any precast MES/ERP.
- I found no independent reviews comparing precast MES vendors.

## 3. Digital twin and construction AI startups; industrialized construction lessons

### Takeaway
Funding and consolidation are concentrated in reality-capture progress tracking (Buildots, OpenSpace + Disperse, Doxel), AI scheduling (ALICE, nPlan) and document/agent AI (Trunk Tools, Datagrid, Document Crunch). Nearly all of it is site-side for large GCs and megaprojects. The industrialized-construction failures (Katerra, Veev, Factory_OS) were mainly about capital, focus and order pipeline, not missing software.

### Cited Findings
- Buildots raised $130M (Sept 2026), with a company-reported total of $297M, about 16 months after a $45M Series D in May 2025. It is pitching itself as an AI "control tower" for megaprojects. Buildots Field (workforce, safety, logistics) was announced in Jul 2026 for GA in Q4 2026, built from its Oct 2025 Genda acquisition. — [WOWTALE](https://en.wowtale.net/2026/09/16/235127/); [Runtime Wire](https://runtimewire.com/article/buildots-raises-130m-construction-ai-megaprojects)
- OpenSpace acquired Disperse (progress tracking via imagery plus human verification) in Oct/Nov 2025 and sells Progress Tracking as an add-on. Total raised is about $200M (CB Insights). — [Teardown](https://www.teardown.ai/companies/openspace); [CB Insights](https://www.cbinsights.com/company/openspace/financials)
- Doxel uses LiDAR/robotics to compare site captures against BIM. I found no 2026 funding news for Doxel or Track3D. — [Nomic comparison (competitor)](https://www.nomic.ai/compare/buildots-alternatives)
- ALICE Technologies: Alice Plan (2D visual scheduling, Apr 2025), Alice Optimize (simulation from P6/MSP), Alice Model (BIM-based schedule generation). Users include Zachry and NGE. The "800x faster scenarios" claim is the vendor's. — [ALICE 2025 review](https://blog.alicetechnologies.com/alices-2025-annual-review); [Construction Dive PR](https://www.constructiondive.com/press-release/20250422-alice-technologies-launches-new-visual-planning-product-alice-plan-1)
- nPlan does deep-learning schedule risk forecasting trained on more than 750,000 past schedules (self-reported). It also offers Schedule Studio. A $16M Series B (Oct 2025) appears on one aggregator only and is unverified. — [nPlan](https://www.nplan.io/blog-posts/why-we-built-schedule-studio)
- Trunk Tools raised a $40M Series B in Jul 2025 led by Insight Partners, at a $325M valuation. Total raised is about $60-70M (sources differ). — [The SaaS News](https://www.thesaasnews.com/news/trunk-tools-raises-40-million-in-series-b/); [Crunchbase News](https://news.crunchbase.com/venture/carpenter-founder-ai-construction-startup-trunk-tools-buchner/)
- Katerra raised more than $2B in about 6 years, acquired more than 45 companies, and filed for bankruptcy in June 2021 [older]. Diagnoses: acquisitions outran integration into one operating model, and a lack of focus, including distraction by software/IoT development. Some analysts argue vertical integration itself was not the cause. — [Architect Magazine](https://www.architectmagazine.com/technology/katerras-2-billion-legacy_o/); [Bricks & Bytes three diagnoses](https://bricks-bytes.com/startups/katerra-what-went-wrong-three-diagnoses/); [ADL Ventures](https://www.adlventures.com/blogs/katerra-key-learnings-for-building-a-healthier-prefab-industry-through-collaboration)
- Veev raised about $600M and shut down in late 2023 after a last-minute funding cancellation, having pivoted from high-rise to low-rise homes [older]. — [The Real Deal](https://therealdeal.com/national/2023/11/27/modular-building-startup-veev-is-shutting-down/)
- Factory_OS was renamed Harbinger in May 2024. In Feb 2026 it issued WARN notices for its Vallejo factory (280 staff), citing lack of new business and loss of capital, with possible full closure by end of June 2026. Final status is unconfirmed. — [Vallejo Sun](https://www.vallejosun.com/vallejo-modular-home-manufacturer-to-close-laying-off-all-employees/); [Offsite Straight Talk, Jun 2026](https://offsite-straighttalk.blogspot.com/2026/06/is-harbinger-modulars-warn-filing.html)

### Inferences
- The startup money targets GC site visibility, not producer-side factory-to-site loops. Progress-tracking tools infer status from images against BIM. A precast producer that owns the element and scans it at each stage can get ground truth more cheaply.
- The lesson from Katerra and Veev for an OS builder: start inside one already-operating integrated firm (like Elcrete), prove value on one loop (e.g., element status from factory to erection), and avoid building factories or acquisitions on software promises.

### Gaps
- I found no reliable 2025-2026 data on Avvir, Cupix, Versatile, Kojo or Briq. I did not verify their tech stacks.
- I found no published analysis of Katerra's actual internal software stack (its "Apollo" platform is not covered in the sources found).

## 4. Is there a "Palantir for construction"?

### Takeaway
Palantir itself now sells "Palantir for Construction" (2026). Startups position as the "intelligence/decision layer" over existing tools: Slate (decision intelligence over schedules and Autodesk data), Datagrid (now Procore), Trunk Tools (AI agents over documents), Document Crunch (now Trimble). The incumbents are buying these layers, so independent "Palantir-like" startups are being absorbed.

### Cited Findings
- Palantir for Construction is an ontology-based Foundry/AIP offering. Thomas Cavanagh Construction calls Foundry "our operating system." In 2021 Palantir ran "Foundry for Builders," licensing Foundry to startups such as KatalystDI (construction supply-chain data) [older]. — [Palantir](https://www.palantir.com/offerings/construction/); [Bricks & Bytes](https://bricks-bytes.com/technology/palantir-construction-procore-erp-replacement/); [BusinessWire 2021](https://www.businesswire.com/news/home/20210720005346/en/Palantir-Introduces-Foundry-for-Builders)
- Slate Technologies: Slate Decision Assistant (generative and predictive AI over schedules, with a claimed construction-specific LLM) and Slate Project Intelligence (connects to Autodesk data). Customers include Skanska and, in 2026, UK Realty in Mumbai. The CEO says the tool mostly advises today. — [ForConstructionPros](https://www.forconstructionpros.com/home/article/22908455/slate-decision-assistant-construction-ai-points-tech-at-the-schedule); [AEC Magazine](https://aecmag.com/ai/slate-applies-ai-in-construction-with-skanska/); [Realty Today](https://therealtytoday.com/news/technology/uk-realty-becomes-first-maharashtra-developer-to-deploy-slate-technologies-ai-powered-construction-intelligence-platform)
- Datagrid (acquired by Procore in Jan 2026) and Document Crunch (acquired by Trimble in Apr 2026) were both cross-system AI layers. — [Procore](https://www.procore.com/press/procore-acquires-datagrid); [Trimble](https://news.trimble.com/2026-04-02-Trimble-to-Acquire-Document-Crunch-to-Add-AI-Powered-Risk-Management-and-Document-Compliance-to-Trimble-Construction-One-Project-Delivery-Ecosystem)

### Inferences
- "Palantir for construction" positioning today means an AI and ontology layer over other systems' data. A precast OS would differ by owning the operational record of physical elements (design to factory to site), not only reading other systems. That is closer to what Cavanagh did with Foundry than to what Slate or Datagrid do.

### Gaps
- No startup found that explicitly uses the "Palantir for construction" tagline. I did not research Pyramid or other names suggested in the brief.

## 5. Adoption barriers and known statistics

### Takeaway
The standard statistics are old but widely cited. Construction labor productivity grew about 1% a year versus 3.6% for manufacturing (McKinsey 2017). Bad data cost about $1.85T globally in 2020 (Autodesk/FMI 2021). Fragmentation, a project-based workforce and weak frontline digital tools are the named barriers.

### Cited Findings
- McKinsey Global Institute (2017) [older]: construction labor productivity grew about 1% a year over two decades, versus 2.8% for the world economy and 3.6% for manufacturing. Industry fragmentation, informality and contract/risk mismatches are named causes. Firms under $1M revenue are half as productive as those over $10M. There are particular gaps in digital tools for stakeholder interaction and the frontline workforce. Only 50% of survey respondents had a standard design library. Productivity could rise up to 50-60% with seven levers. — [McKinsey](https://www.mckinsey.com/industries/operations/our-insights/reinventing-construction-through-a-productivity-revolution)
- Autodesk/FMI "Harnessing the Data Advantage in Construction" (2021, survey of more than 3,900 professionals) [older]: bad data cost an estimated $1.85T globally in 2020. For a $1B-revenue contractor the cost is $165M, including about $7.1M of avoidable rework. 30% of respondents said more than half of their project data is "bad." Only 36% had taken steps to fix bad data. Bad data caused 14% of all rework (some Autodesk pages say 16%). — [Autodesk blog](https://www.autodesk.com/blogs/construction/autodesk-fmi-study-global-construction-industry-data-strategies/); [FMI](https://fmicorp.com/insights/quick-reads/harnessing-the-data-advantage-in-engineering-and-construction); [Construction Equipment](https://www.constructionequipment.com/home/news/10759024/study-bad-data-may-have-cost-construction-industry-185-trillion)
  - Conflict: secondary sources give the global rework figure as "$88.69 million" or "$88.7 billion." Given the $1.85T total and the $7.1M per $1B contractor, the billion figure is the plausible one. Verify against the PDF.
- Trimble's 2026 Industry Outlook lists agentic AI, mainstream reality capture and "Common Data Environments are non-negotiable" among its trends (vendor view). — [Trimble 2026 survey](https://www.trimble.com/en/blog/trimble/article/future-construction-technology-trends-contractor-survey)

### Inferences
- For a precast producer, the "bad data" cost concentrates at hand-offs: design revisions not reaching the mold, yard stock not matching the erection sequence, delivered elements not reconciled to invoices. These are the hand-offs the section 2 stack leaves file-based.
- Field adoption is the known killer. Tools that rely on scans or photos crews already take (QR at the truck, a photo at erection) fit better than tools that need form filling.

### Gaps
- No 2024-2026 refresh of the McKinsey or FMI numbers was found. I did not research IT-budget-as-%-of-revenue statistics.

## 6. Market size: construction software and precast

### Takeaway
Analyst estimates vary widely by definition. Construction software is about $7-12B (2025) growing about 9-10% a year. Precast concrete is about $120-160B (2025) growing about 6% a year. These are paid market-research press-release numbers, not audited figures.

### Cited Findings
- Construction software in 2025: $6.80B (SNS Insider) to about $10.4-10.8B (Coherent MI, other reports). Construction management software is $10.8B (Polaris) to $11.72B (Fortune BI). Scheduling software is about $1.44B. — [GlobeNewswire/SNS](https://www.globenewswire.com/news-release/2025/11/21/3192842/0/en/Construction-Software-Market-Set-for-Robust-Growth-to-USD-14-35-Billion-by-2033-Owing-to-Increasing-Project-Complexity-and-Rising-Digital-Adoption-Report-by-SNS-Insider.html); [Coherent MI](https://www.coherentmi.com/industry-reports/construction-software-market/market-size); [Polaris](https://www.polarismarketresearch.com/press-releases/construction-management-software-market); [GlobeNewswire scheduling](https://www.globenewswire.com/news-release/2025/10/22/3170911/0/en/Construction-Schedule-Software-Market-Report-2025-Digital-Tools-Drive-Rapid-Growth-Reaching-US-2-09-Billion-by-2029.html)
- Precast concrete in 2025: $140.0B (IMARC) and $160.53B (Fortune BI, to $278B by 2034 at a 6.3% CAGR). — [IMARC](https://www.imarcgroup.com/global-precast-concrete-market); [Fortune BI](https://www.fortunebusinessinsights.com/betonfertigteilmarkt-103301)
- Procore revenue alone was $1.323B in 2025, which suggests the low-end software market estimates undercount. — [Bricks & Bytes](https://bricks-bytes.com/technology/palantir-construction-procore-erp-replacement/)

### Inferences
- Precast-specific software (MES/ERP/CAD) is a small niche inside that total. It is probably a few hundred million dollars, but no source quantifies it, so this is an unverified inference.

### Gaps
- No credible size for the precast software segment.
- No Eastern Europe / Caucasus market data for precast or construction software.

## 7. Eastern Europe / Caucasus relevance

### Takeaway
I found no documented precast plant in Georgia, Armenia or Azerbaijan using Tekla, Elematic, RIB or IDAT. Elematic is marketing into Ukraine (KyivBuild, Feb 2026). The region appears served by the same European vendors via distributors, with no local precast OS.

### Cited Findings
- Elematic listed KyivBuild 2026 (Kyiv, 18-20 Feb 2026) among its events. — [Elematic](https://www.elematic.com/)
- Elematic supplied what was described as the world's largest precast plant to Iraq ($54M deal) [older], showing the regional reach of Finnish machinery-plus-software packages. — [Concrete Products](https://concreteproducts.com/?p=4724); [Agg Business](https://www.aggbusiness.com/elematic-to-supply-worlds-biggest-precast-concrete-plant-to-iraq/)

### Inferences
- A Georgian design-factory-site firm likely runs Tekla or Revit (or AutoCAD) for design, Excel or 1C-type accounting for ERP, and messaging apps for site coordination. That is a hypothesis, not verified; it fits the RIB Stubbe's "planning in Excel" starting point.

### Gaps
- No local-language (Georgian/Russian/Ukrainian) search was done. Distributor lists for Tekla and Allplan in the Caucasus were not checked. Elcrete's own stack is unknown from these sources.
