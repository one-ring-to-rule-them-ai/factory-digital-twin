# Palantir go-to-market, deployment model and economics (research notes, as of 2026-11-04)

Scope note: the latest reported quarter is Q3 2026 (quarter ended 2026-09-30, reported 2026-11-02). Older data is dated inline. Some primary pages (earnings call transcripts on Benzinga, Motley Fool, GuruFocus; nabeelqu.co) could not be fetched (403/404/429), so some call commentary rests on secondary summaries. Those items are flagged.

## 1. Forward-deployed engineers (Delta/Echo): what they do, why, evolution, "consulting" critique, copycats

### Takeaway
Palantir pairs a technical builder (Delta, the forward deployed software engineer) and a business and organizational operator (Echo, the deployment strategist) inside the customer, building many workflows for one customer on a shared platform, while a separate product org ("Dev") builds reusable capabilities for many customers. The model works economically only on large contracts with a real platform underneath. Since 2024 it has been widely copied (FDE job listings up more than 800% in Jan-Sep 2025), and investors such as a16z warn that most copies turn into services businesses.

### Cited Findings
- Role split: a Delta (forward deployed software engineer) configures and builds on the platform for one customer ("many capabilities for one customer"), while a Dev builds reusable product ("one capability for many customers"). The Echo (deployment strategist) handles organizational navigation. The Echo/Delta boundary blurs in practice. — [FDE Academy, Delta vs Echo](https://fde.academy/blog/palantir-deployment-strategist-vs-forward-deployed-engineer); [FDE Academy, history](https://fde.academy/blog/how-palantir-invented-the-forward-deployed-engineer-model) (secondary or recruiting blogs, so treat as descriptive, not authoritative)
- Shyam Sankar (joined 2006 as employee #13, now CTO) is credited with creating the FDE model. — [Gold House profile](https://goldhouse.org/people/shyam-sankar/)
- Origin: the model emerged in the early 2010s (secondary accounts), because intelligence-agency customers could not disclose their needs through normal product discovery. Commercial teams were reportedly organized like military units, with COs leading Deltas and Echoes. — [FDE Academy](https://fde.academy/blog/how-palantir-invented-the-forward-deployed-engineer-model); [apoorv03, "Palantir: The Founder Foundry"](https://hn.jakechampion.name/reader/https://apoorv03.com/p/palantir-the-founder-foundry) (ex-employee account)
- Sankar (TBPN podcast, date unclear, probably 2025) said: "It's become fashionable, actually, for lots of companies to start hiring FDEs... they don't really understand it. It's just mimetic." He also said "multiple teams internally at Palantir [are] building AI FDEs." He framed success as solving tangible problems, not selling licenses. — [OfficeChai](https://officechai.com/ai/teams-at-palantir-are-deploying-ai-forward-deployed-engineers-says-cto/)
- Economics critique from the inside: former Palantir CFO Colin Anderson (TBPN, Aug 2025) said the FDE model only makes financial sense at seven-figure contract sizes. Smaller implementations are "lighting equity on fire," because world-class engineers plus equity dilution are expensive overhead and "you have to be a capital allocator" to run it. (One headline frames the failure case as "$20K contracts"; that figure is unverified.) — [TBPN digest, 2025-08-25](https://tbpn-digest.vercel.app/story/2025-08-25/former-palantir-cfo-colin-anderson-on-scaling-finance-defense-tech-and-the-forward-deployed-model); [Benzinga via iTiger](https://www.itiger.com/news/2562678177)
- "Consulting" critique: quant investor Benn Eifert argued Palantir "is, and always has been, a consulting company where a large team of engineers come onsite and do manual labour and hard-coded kludges." This was part of a July 2026 software-vs-services debate. — [madrimasd, July 2026](https://ecosystem.madrimasd.org/news/note/software-vs-services-debate-resurfaces-over-palantir-s-model-july-2026)
- Ex-employee view: FDE work is "mostly deploying other people's code of varying quality and trying to shoehorn it into a place to solve a problem." Business Insider (ex-program lead) says companies often confuse FDEs with sales engineers. — reported in [search summary of FDE commentary](https://shivanathd.substack.com/p/the-difference-between-a-forward) (secondary)
- Counter-evidence that it is not "just consulting" today: GAAP gross margin was 83% in Q3 2026 (82% Q3 2025), and 85% for the nine months of 2026 (81% prior year). That is a software-like margin, though FDE costs partly sit in S&M (see below). — [Palantir 10-Q Q3 2026](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm)
- a16z (Marc Andrusko, "The Palantirization of Everything," 2026-01-16):
  - Palantir is a "category of one": a real integrated platform, elite embedded engineers and mission-critical work at the same time. Most copycats have at most one or two of these and become "expensive services businesses with software valuations."
  - Palantir's early customers faced "nothing works" problems. Mid-market buyers optimizing a few percent cannot justify months of on-site engineering.
  - Advice to copy: treat forward deployment as scaffolding, time-box deployments, cap engineering per dollar of ARR, convert bespoke code into reusable templates; build on strong primitives (data model, permissions, workflow engine) and prefer configuration over custom code; keep FDEs tied to product, not in a separate professional-services unit; be honest about margins.
  - Advice to avoid: customizing by default, copying the aesthetic without the platform, using FDE in low-stakes fragmented markets where bottoms-up PLG fits better.
  - Test questions: Where is the platform boundary? How many engineer-months from contract to production? What does year-3 margin look like? What breaks at 50 customers? How do you decide not to customize?
  - Benchmarks cited: early enterprise deals of $1M+; SaaS benchmark of 80%+ gross margin and 150% NDR.
  — [a16z](https://www.a16z.news/p/the-palantirization-of-everything)
- Copying trend: FT analysis says monthly FDE job listings rose more than 800% between Jan and Sep 2025. OpenAI set up an FDE team in early 2024 and planned roughly 50 FDEs in 2025 (per its EMEA FDE head). Anthropic expected its applied AI team, which includes FDEs, to grow about 5x by end of 2025. Anthropic postings list roughly $200K-$320K (US). — [eWeek](https://www.eweek.com/news/openai-anthropic-cohere-ai-hiring/); [PYMNTS](https://www.pymnts.com/?p=3546498); [Storyboard18](https://www.storyboard18.com/digital/openai-anthropic-hire-engineers-who-can-code-and-communicate-with-customers-83622.htm)

### Inferences
- The model evolved from "engineers do the build" (2010s, with bespoke work later folded back into Foundry) toward "the platform plus AIP does more of the build, FDEs plus bootcamps sell it" (2023+). Sankar's "AI FDE" remarks suggest the next step is automating part of the FDE work itself.
- For a small construction startup, the transferable lesson is the Dev/Delta split and the rule that FDE output must flow back into the product. The non-transferable part is the economics: Palantir's ex-CFO says the model needs seven-figure contracts.

### Gaps
- No Palantir-disclosed FDE headcount, FDE cost per customer, or share of FDE cost in COGS vs S&M was found.
- nabeelqu.co "Reflections on Palantir" (2024, a key ex-employee essay on FDEs and productization) was rate-limited and not read.
- No primary transcript of the Anderson TBPN interview was found.

## 2. AIP bootcamps (since 2023): format, sales-cycle impact, conversion

### Takeaway
Bootcamps (launched with AIP in 2023) replaced Palantir's 1-3 month free pilots with 1-5 day hands-on sessions on the customer's own data. Management credits them with sharp deal-cycle compression and a jump in US commercial customer acquisition, but has disclosed only anecdotes and participation counts, not a formal conversion rate.

### Cited Findings
- Q3 2023 call: bootcamps "deliver real workflows on actual customer data in five days or less versus our traditional pilots, which generally take one to three months." — [Motley Fool Q3 2023 transcript](https://www.fool.com/earnings/call-transcripts/2023/11/02/palantir-technologies-pltr-q3-2023-earnings-call-t/)
- Q4 2023: a cable TV provider went from cold LinkedIn outreach to a 5-day bootcamp to an enterprise agreement of nearly $3M within one quarter. US commercial new customer count rose 22% sequentially in Q4 2023, versus 12% in Q3 and 4% in Q2. — [Barchart Q4 2023 transcript](https://www.barchart.com/story/news/23861373/palantir-technologies-pltr-q4-2023-earnings-call-transcript)
- Q1 2024: more than 915 organizations had attended bootcamps to date. A utility signed a seven-figure deal 5 days after its bootcamp. Another customer signed a paid engagement after day 1 of a multi-day bootcamp and converted to a seven-figure deal 3 weeks later. Management cited "substantial deal cycle compression." — [Motley Fool Q1 2024 transcript](https://www.fool.com/earnings/call-transcripts/2024/05/06/palantir-technologies-pltr-q1-2024-earnings-call-t/)
- In 2024 Karp also admitted Palantir was "not flawlessly executing on our sales motion." — [IO Fund / Forbes, 2024-07-18](https://io-fund.com/cloud-technology/cybersecurity/palantirs-stock-is-priced-for-perfection)
- Palantir's filings (10-Q Q2 2025 and Q3 2026) say: "We conduct pilots and bootcamps with customers, generally at our own expense and without a guarantee of future returns." The filings list "pilots such as AIP bootcamps" among distribution channels, alongside direct sales, cloud and channel partnerships, and JVs. — [10-Q Q2 2025](https://www.sec.gov/Archives/edgar/data/1321655/000132165525000106/pltr-20250630.htm); [10-Q Q3 2026](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm)
- A circulating "~75% bootcamp conversion rate" claim does not trace to any Palantir disclosure. Treat it as unverified. — [Fool, 2024](https://www.fool.com/earnings/call-transcripts/2024/05/06/palantir-technologies-pltr-q1-2024-earnings-call-t/) (no such figure found in primary sources)

### Inferences
- The bootcamp is effectively a free, time-boxed, on-your-data proof of value. It moves the "wow" moment into the first week and lets a seller close in the same quarter. A construction startup can copy this cheaply: a 1-3 day workshop on the customer's own drawings, schedules or BIM.
- Palantir bears the bootcamp cost itself. This shows up in S&M ($396.7M in Q3 2026, versus $274.6M a year earlier).

### Gaps
- No official bootcamp conversion rate, cost per bootcamp, or bootcamp count after 2024 was found.

## 3. Pricing, contract structure and reported economics (10-K/10-Q, earnings, through Q3 2026)

### Takeaway
Palantir sells large, multi-year enterprise contracts (one to five years, often terminable for convenience) to a relatively small number of customers, about 1,090 TTM as of Q3 2026. Revenue is heavily concentrated in expanding accounts: top 20 customers average $146M TTM. US commercial is the growth engine: +148% YoY in Q3 2026, and for the first time larger than US government. NDR was 165%.

### Cited Findings
**Q3 2026 (quarter ended 2026-09-30)**
- Revenue $2.313B, +96% YoY, +20% QoQ. US revenue $1.937B (+119%). US commercial $984M (+148% YoY, +29% QoQ). US government $953M (+96%). — [Q3 2026 press release (8-K)](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000045/a2026q3ex991pressrelease.htm)
- US commercial exceeded US government revenue for the first time. — [Investing.com, Q3 2026 slides](https://www.investing.com/news/company-news/palantir-q3-2026-slides-commercial-revenue-tops-government-for-first-time-93CH-4993174)
- Deals closed in Q3 2026: 212 of at least $1M, 107 of at least $5M, 64 of at least $10M. TCV $2.918B (+6% YoY). US commercial TCV $1.463B (+11% YoY, down from $2.132B in Q2 2026). — [Q3 2026 press release](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000045/a2026q3ex991pressrelease.htm); Q2 comparison from [search summary / indmoney](https://www.indmoney.com/blog/us-stocks/palantir-stock-q3-earnings-analysis-why-pltr-fell)
- US commercial remaining deal value (RDV) $6.517B (+79% YoY, +4% QoQ). — [Q3 2026 press release](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000045/a2026q3ex991pressrelease.htm)
- RPO $4.9B. About 44% is expected to be recognized within 12 months, 37% in months 13-36, and the rest later. — [10-Q Q3 2026](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm) (one secondary source says +88% YoY)
- Net dollar retention 165%, up 800 bps QoQ. — [Investing.com](https://www.investing.com/news/company-news/palantir-q3-2026-slides-commercial-revenue-tops-government-for-first-time-93CH-4993174)
- Customers (TTM): 1,090 total (versus 911 a year earlier, +20%), of which 904 commercial (+22%). — [10-Q Q3 2026](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm); [Investing.com](https://www.investing.com/news/company-news/palantir-q3-2026-slides-commercial-revenue-tops-government-for-first-time-93CH-4993174). US commercial customer count 686 (+29% YoY, +5% QoQ) — single secondary source (search summary of CNBC/GuruFocus coverage), not verified in the filing.
- Top 20 customers averaged $146M revenue TTM (versus $83M a year earlier, +76%). — [10-Q Q3 2026](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm)
- Implied average revenue per customer: about $7.9B TTM over 1,090 customers, so roughly $7M+. This is my calculation from quarterly revenue (Q4 2025 $1.407B plus Q1-Q3 2026); Q1/Q2 2026 revenue was not individually verified.
- No single customer was more than 10% of revenue. One customer ("Customer I") was 27% of accounts receivable. — [10-Q Q3 2026](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm)
- Margins: GAAP gross margin 83% (Q3 2026). Adjusted operating margin 62%. GAAP operating margin 47%. Adjusted FCF margin 53%. Rule of 40 score 158%. S&M $396.7M in Q3 (17% of revenue). SBC $318.9M. Cash $10.4B, no debt. — [10-Q](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm); [press release](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000045/a2026q3ex991pressrelease.htm); [Investing.com](https://www.investing.com/news/company-news/palantir-q3-2026-slides-commercial-revenue-tops-government-for-first-time-93CH-4993174)
- Guidance for FY2026 (raised Nov 2026): revenue $8.530-8.534B (~91% growth). US commercial above $3.559B (at least 143%). Adjusted FCF $4.8-5.0B. — [Q3 2026 press release](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000045/a2026q3ex991pressrelease.htm)
- Contract terms: "We generally offer contract terms of one to five years in length." "Many of our customer contracts contain termination for convenience provisions," many with less than 12 months' notice. Customers are managed "at the account level, not by industry or sector." — [10-Q Q3 2026](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm)

**FY2025 / Q4 2025 (reported 2026-02-02)**
- FY2025 revenue $4.475B (+56%). US commercial $1.465B (+109%). US government $1.855B (+55%). — [Q4 2025 release](https://www.sec.gov/Archives/edgar/data/1321655/000132165526000004/a2025q4ex991earningsrelease.htm)
- Q4 2025: revenue $1.407B (+70%). US commercial $507M (+137%). TCV $4.262B (+138%). US commercial TCV $1.344B. 180/84/61 deals of at least $1M/$5M/$10M. US commercial RDV $4.38B (+145%). Rule of 40 127%. Adjusted operating margin 57% (FY 50%). Customer count +34% YoY. — [Q4 2025 release](https://www.sec.gov/Archives/edgar/data/1321655/000132165526000004/a2025q4ex991earningsrelease.htm)
- Top 20 customers averaged $93.9M TTM at 2025-12-31 (+45% from $64.6M). — [FY2025 Annual report (ARS)](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000021/fy2025palantirars.pdf) (via search excerpt). Customers: 954 at end of 2025 versus 711 at end of 2024 — [secondary, Panabee](https://www.panabee.com/news/palantir-earnings-2025-annual)
- Contribution margin (revenue minus cost of revenue and S&M, excluding SBC) was 64% in Q2 2025 (versus 61% in Q2 2024). — secondary summary of 10-Q, [Fintool](https://fintool.com/app/research/companies/PLTR/earnings/Q2%202025)

**Historical baseline (2020 S-1)**
- 125 customers as of H1 2020, after 17 years. Average revenue per customer $5.6M (2019). Top 20 customers averaged $24.8M (2019) and had been customers for 6.6 years on average. Top 3 customers were 28% of 2019 revenue (33% in 2018). Contribution margin 21% (2019), 48% (H1 2020), 55% (Q2 2020). — [TechCrunch, 2020-08-21](https://techcrunch.com/2020/08/21/leaked-palantir-s-1-shows-company-has-125-customers-after-17-years/); [S-1](https://www.sec.gov/Archives/edgar/data/1321655/000119312520230013/d904406ds1.htm)
- The S-1 frames customer lifecycle as three phases: Acquire (short, often unpaid pilots, heavy investment, negative contribution), Expand (more use cases, still investing), and Scale (large deployments, high contribution margin, low incremental cost). Existing customers expanding "has resulted in a limited number of customers accounting for a substantial portion of our revenue." — [S-1](https://www.sec.gov/Archives/edgar/data/1321655/000119312520230013/d904406ds1.htm) (phase-level margin numbers not re-verified in this session)

### Inferences
- Growth decomposition: customer count is growing about 20% while top-20 revenue is growing 76% and NDR is 165%. Most growth comes from expansion inside existing large accounts, not from logo count.
- The Q3 2026 deceleration in TCV (+6%) and US commercial TCV (+11%) while revenue grows 96% suggests revenue is being recognized from earlier large bookings. This is worth watching as a sign of bookings lumpiness; the stock fell about 3-4% after the report.
- Termination-for-convenience clauses mean multi-year "TCV" is softer than it looks. Palantir's moat is entrenchment, not contract lock-in.

### Gaps
- Palantir does not publish list prices. Pricing is negotiated per account; no reliable public price list for Foundry or AIP was found.
- The 686 US commercial customer figure and the Q2 2026 US commercial TCV of $2.132B were not verified in primary filings.
- Exact acquire/expand/scale contribution-margin percentages from the S-1 were not re-checked.

## 4. Time to value: historical vs now

### Takeaway
Historically Palantir took months to show value (1-3 month pilots) and years to reach scale (top-20 customers had an average tenure of 6.6 years in 2019). Since 2023, bootcamps put a working workflow on customer data in 1-5 days, and some deals close days to weeks later.

### Cited Findings
- Traditional pilots "generally take one to three months"; bootcamps take "five days or less" (Q3 2023). — [Fool Q3 2023](https://www.fool.com/earnings/call-transcripts/2023/11/02/palantir-technologies-pltr-q3-2023-earnings-call-t/)
- Seven-figure deal 5 days after a bootcamp; paid engagement after day 1, then seven figures 3 weeks later (Q1 2024). — [Fool Q1 2024](https://www.fool.com/earnings/call-transcripts/2024/05/06/palantir-technologies-pltr-q1-2024-earnings-call-t/)
- Cold outreach to enterprise agreement (~$3M) within one quarter (Q4 2023). — [Barchart Q4 2023](https://www.barchart.com/story/news/23861373/palantir-technologies-pltr-q4-2023-earnings-call-transcript)
- 2019 top-20 customers had an average tenure of 6.6 years. — [S-1 via Crunchbase/TechCrunch](https://techcrunch.com/2020/08/21/leaked-palantir-s-1-shows-company-has-125-customers-after-17-years/)
- Construction-relevant outcome cited by Palantir in Q3 2026 materials: McCarthy (US general contractor) saving 30,000 drafting hours annually. Other examples: L3Harris 95% cost reduction (preliminary), Tampa General Hospital. — [Investing.com, Q3 2026 slides](https://www.investing.com/news/company-news/palantir-q3-2026-slides-commercial-revenue-tops-government-for-first-time-93CH-4993174)

### Inferences
- What changed is not that FDEs got faster. AIP (LLMs on top of the ontology), plus a pre-built platform, made a credible demo on real data possible in days. The bootcamp is how that speed gets sold.

### Gaps
- No disclosed average time from contract to production, or from bootcamp to first production use case.

## 5. Land and expand via the ontology

### Takeaway
Palantir lands with one high-value use case, then the ontology (a shared semantic model of the customer's objects, such as orders, assets or plants) makes each additional use case cheaper. Expansion revenue dominates: NDR 165%, top-20 averages growing 76% YoY.

### Cited Findings
- 10-Q: growth of top-20 average revenue to $146M "reflects expanding relationships with existing customers." — [10-Q Q3 2026](https://www.sec.gov/Archives/edgar/data/0001321655/000132165526000048/pltr-20260930.htm)
- S-1 (2020): existing customers expanding led to a limited number of customers accounting for a substantial portion of revenue. — [S-1](https://www.sec.gov/Archives/edgar/data/1321655/000119312520230013/d904406ds1.htm)
- NDR 165% (Q3 2026). — [Investing.com](https://www.investing.com/news/company-news/palantir-q3-2026-slides-commercial-revenue-tops-government-for-first-time-93CH-4993174)
- a16z credits "platform-first design built on reusable primitives, opinionated workflows" and high switching costs as what made Palantir's FDE work compound instead of staying bespoke. — [a16z](https://www.a16z.news/p/the-palantirization-of-everything)
- Palantir argues that embedding engineers on site is by design and drives durable expansion once Foundry, Gotham or AIP is entrenched. — [madrimasd](https://ecosystem.madrimasd.org/news/note/software-vs-services-debate-resurfaces-over-palantir-s-model-july-2026)

### Inferences
- For a construction OS, the analog is a shared project or element model, where the first workflow (for example, schedule-to-3D status) seeds the object model that later workflows (procurement, QA, site logistics) reuse. The expansion economics depend on that shared model being real, not per-customer custom code.

### Gaps
- No public per-use-case pricing or disclosed number of use cases per customer.

## 6. Mid-market and small customers

### Takeaway
Palantir has historically been weak with small companies, because the FDE-heavy model needs seven-figure contracts (Anderson). Its attempts to go down-market were small: Foundry for Builders (2021) for startups, and more recently partner-led delivery. Its customer count (about 1,090) remains tiny relative to its revenue.

### Cited Findings
- Foundry for Builders launched July 2021. It offered subscription access to managed Foundry for early-stage companies, initially Palantir-alumni startups. The first cohort was 5 companies (including Chapter, Hence AI, Adyton, Gecko Robotics), and a second cohort of 10 was added in October 2021. Bloomberg framed it as "a break with strategy." — [BusinessWire, 2021-07-20](https://www.businesswire.com/news/home/20210720005346/en/Palantir-Introduces-Foundry-for-Builders); [BusinessWire, 2021-10-06](https://www.businesswire.com/news/home/20211006005995/en/Palantir-Introduces-Second-Cohort-of-Foundry-for-Builders-Start-Ups); [Bloomberg](https://www.bloombergquint.com/markets/palantir-chases-startup-customers-in-break-with-strategy)
- Ex-CFO Anderson: FDE economics only work at seven-figure contract sizes; small deals are "lighting equity on fire." — [TBPN digest](https://tbpn-digest.vercel.app/story/2025-08-25/former-palantir-cfo-colin-anderson-on-scaling-finance-defense-tech-and-the-forward-deployed-model)
- a16z: mid-market buyers improving workflows by a few percent cannot justify months of on-site engineering, and fragmented low-stakes markets fit PLG better. — [a16z](https://www.a16z.news/p/the-palantirization-of-everything)

### Inferences
- Palantir's answer to the mid-market is not its own FDEs but partners (Accenture, Deloitte, PwC) and bootcamps that compress the acquire phase. For a startup selling to mid-size contractors, a bespoke FDE-heavy motion is the part least worth copying.

### Gaps
- Current status of Foundry for Builders (after 2022) is unknown; no 2025-2026 coverage was found.
- Palantir's 2021-2022 SPAC investments in startups that also became customers (a known down-market push, later criticized) were not sourced in this session.
- No breakdown of the customer base by company size.

## 7. Partnerships (cloud, consultancies)

### Takeaway
Palantir increasingly uses system integrators to add delivery capacity (Accenture with more than 2,000 Palantir-skilled staff, Deloitte, PwC, Booz Allen) and hyperscalers for hosting and classified environments (Microsoft Azure Government up to Top Secret, AWS). Partnerships are delivery and co-sell alliances, not resale.

### Cited Findings
- Accenture (Dec 2025): expanded global partnership. Launched the Accenture Palantir Business Group, with Accenture as a "preferred global partner for enterprise reinvention." It is supported by Palantir FDEs and more than 2,000 Palantir-skilled Accenture professionals. Earlier, Accenture Federal Services committed to train 1,000 staff on Palantir platforms. — [BusinessWire, 2025-12-16](https://www.businesswire.com/news/home/20251216150307/en/Accenture-and-Palantir-Expand-Global-Strategic-Partnership-to-Drive-AI-Reinvention); [Ground News](https://ground.news/article/palantir-and-accenture-federal-services-join-forces-to-help-federal-government-agencies-reinvent-operations-with-ai)
- Deloitte (2025): partnership including an "Enterprise Operating System." Booz Allen partnered with Palantir in late 2024. PwC offers Foundry and AIP implementation services. — [Wired via ANU mailing list](https://mailman.anu.edu.au/pipermail/link/2025-August/042297.html); [BD Emerson](https://www.bdemerson.com/article/palantir-implementation-partners) (partner with commercial interest)
- Cognizant: healthcare AI partnership announced around Q4 2025 results. — [Rallies.ai](https://rallies.ai/news/palantir-reports-70-q4-growth-and-links-with-cognizant-for-healthcare-ai)
- Microsoft (Aug 2024): Foundry, Gotham, Apollo and AIP deployed in Azure Government, Azure Government Secret (IL6) and Top Secret clouds, with Azure OpenAI in classified environments. — [BusinessWire, 2024-08-08](https://www.businesswire.com/news/home/20240808291968/en/Palantir-and-Microsoft-Partner-to-Deliver-Enhanced-Analytics-and-AI-Services-to-Classified-Networks-for-Critical-National-Security-Operations)
- AWS: Palantir runs on AWS. Foundry integrates with SageMaker, and AWS lists Foundry for Manufacturing as a partner solution. — [AFSC report, Apr 2026](https://afsc.org/sites/default/files/2026-04/palantir-tech-ecosystem-final.pdf) (advocacy group; facts consistent with vendor listings)
- 10-Q: distribution via "direct sales, cloud and channel partnerships, joint ventures, and pilots such as AIP bootcamps." — [10-Q Q2 2025 excerpt](https://www.sec.gov/Archives/edgar/data/1321655/000132165525000106/pltr-20250630.htm)

### Inferences
- Bringing in the SIs at scale (2025) is a sign Palantir's own FDE capacity is a bottleneck for growth. The commentary that revenue is "capped by the elasticity of the FDE workforce" points the same way. A startup should design for partner-deliverable configuration early.

### Gaps
- No disclosed share of revenue sourced or delivered by partners.
- No revenue figures for cloud-marketplace sales.
