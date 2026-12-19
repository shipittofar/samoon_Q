# Samoon: Master Implementation Roadmap

> **Document role:** the central execution plan. It turns the strategy into work packages.
> - Strategy (what and why): [SAMOON_STRATEGIC_PRODUCT_VISION_AND_ROADMAP.md](SAMOON_STRATEGIC_PRODUCT_VISION_AND_ROADMAP.md)
> - Architecture (how): [SAMOON_FUTURE_TECHNICAL_ARCHITECTURE.md](SAMOON_FUTURE_TECHNICAL_ARCHITECTURE.md)
>
> **Version 1, 2026-12-19.**
>
> **Rules for this document:**
> - Nothing is marked done without evidence.
> - Effort figures are **estimates [Assumption]** for one experienced person in that role, excluding waiting time (supplier lead times, certification queues).
> - Timelines are planning windows, not deadlines.
> - Owners are **roles**. No people are named or assigned.

---

## A. Executive Overview

**Where Samoon stands.** The business SaaS is broad and well tested in code:
- 24 backend apps and about 1,900 backend tests.
- A Next.js 15 frontend with Persian, English and Arabic catalogues.

But it has three big gaps:
- **Deployment:** a large backlog of pushed but undeployed work, with many migrations pending.
- **Production configuration:** phone OTP is not delivered, and FCM and SMTP keys are missing.
- **Commercial evidence:** none recorded.

AI exists as one solid pipeline (menu import through a multi-provider router). IoT software doesn't exist. **Hardware is Concept.** Accessibility is partial. Internationalization has the right fields but Iran-specific defaults.

**Implemented:** see the strategic document §2 and the technical document §2.

**Not implemented:** SMS OTP, GDPR tooling, AI usage ledger and assistant, all IoT software, all hardware, structured accessibility data, EU country profile, EU region deployment.

**Immediate priorities:**
1. Deploy and harden what exists.
2. Make sign-up work without an Iranian SMS provider.
3. Start EU readiness and customer discovery.
4. Start the Gen 1 hardware PRD and feasibility work in parallel.

**Long-term destination:** an internationally deployable AI + IoT + accessibility platform with Samoon's own hardware. It starts with hospitality in Europe.

---

## B. Current-State Baseline (verified 2026-12-19)

| Dimension | Maturity | Evidence / gap |
|---|---|---|
| Software overall | Feature-rich, deployment-lagging | Commit history in both repositories vs the server deployment: many batches pushed but not deployed, with migrations such as `menu 0026–0028`, `reservations 0004–0006`, `orders 0015`, `promotions 0001` pending |
| Backend | Mature code, good tests in core apps | Django 6, PostgreSQL, 24 apps; thin tests in settlement, loyalty, analytics and ai (9–13 each) |
| Frontend | Mature | Next.js 15, 327 test files, `src/middleware.ts` route protection, Sentry config |
| Infrastructure | Docker Compose on a single server | web, nginx, postgres, redis, celery, celery-heavy, celery-beat; Let's Encrypt script exists, not run; no staging found; backup procedure not found |
| AI | One production-grade pipeline | `ai/router.py` fallback; no usage ledger, no tool mode, no evaluations |
| IoT readiness | None | `floorplans.Area` is a usable placement anchor |
| Hardware | **Concept** | No PRD, BOM, design or prototype |
| Accessibility | Partial | No lint or axe tooling; reduced motion in 8 files |
| Internationalization | Partial | fa/en/ar; `IRT` / `Asia/Tehran` defaults |
| Security | Good base | JWT, RBAC, permission audit, secure cookies; no mandatory tenant scoping; no pen-test record |
| Commercial validation | **None recorded** | Iran and Italy pilots planned |

---

## C. Work Breakdown Structure

**Workstream codes:**
- **S**: stabilization and SaaS
- **E**: EU readiness
- **A**: AI
- **F**: software and cloud for IoT
- **H**: hardware
- **X**: accessibility
- **C**: commercial
- **L**: legal and compliance
- **N**: connected and scaling

**Priority:** Crit / High / Med / Low.

**Effort:** PD = person-days, PW = person-weeks. All effort figures are [Assumption].

### C.1 Phase 1: Business SaaS foundation and commercial readiness

| ID | WS | Task | Description | Status | Prio | Depends | Deliverable | Acceptance | Owner | Effort | Risk |
|---|---|---|---|---|---|---|---|---|---|---|---|
| S-01 | S | Deployment inventory | List every undeployed commit (FE and BE) and every pending migration per app | Not started | Crit | — | Deployment manifest | Manifest matches `showmigrations` on the server | Backend lead | 2 PD | Missing items |
| S-02 | S | Staging environment | Production-like staging with a copy of anonymised data | Not found | Crit | S-01 | Staging URL | Full deploy runs on staging without errors | DevOps | 5 PD | Cost, data copy |
| S-03 | S | Backup and restore drill | Automated PostgreSQL and object-storage backups; tested restore | Not found | Crit | — | Runbook + successful restore log | Restore to empty server within the target time | DevOps | 3 PD | Silent backup failure |
| S-04 | S | Deploy backlog | Rehearse on staging, then production; restart Beat | Not started | Crit | S-02, S-03 | Production at current commits | 0 unapplied migrations; smoke tests pass | DevOps + Backend | 5 PD | Migration failure |
| S-05 | S | Run Let's Encrypt on server | Use the existing `deploy/ssl.sh` | Built, not run | Crit | S-04 | HTTPS live | A-grade TLS test | DevOps | 1 PD | — |
| S-06 | S | OTP delivery | Email OTP through SMTP now; `OtpProvider` interface; Iranian SMS provider; passkeys later | Phone OTP admin-only | Crit | S-04 | Users receive codes | 99% of OTPs delivered in a test batch | Backend | 8 PD | Provider sanctions/availability |
| S-07 | S | Push and email keys | Configure FCM and SMTP on the server | Keys missing | High | S-04 | Notifications live | Test push and email received | DevOps | 1 PD | — |
| S-08 | S | GapGPT failure root cause | Reproduce and fix or remove the provider | Cause unconfirmed | High | S-04 | Fix or decision | 20 test scans succeed on each configured provider | Backend/AI | 3 PD | — |
| S-09 | S | Tenant-scoped manager and isolation tests | Default scoped manager; cross-tenant test for every endpoint | Not present | Crit | — | Test suite in CI | 0 cross-tenant reads across all endpoints | Backend lead | 10 PD | Hidden leaks |
| S-10 | S | Tests for money, loyalty, analytics | Raise coverage of settlement, wallet, loyalty, analytics | Thin | High | — | Tests | Critical paths covered; reviewed list | Backend | 8 PD | — |
| S-11 | S | Observability | Sentry alerts (FE and BE), uptime monitor, Celery queue monitoring | Sentry configured (FE) | High | S-04 | Dashboards + alerts | Alert reaches on-call within 5 min | DevOps | 4 PD | Alert fatigue |
| S-12 | S | Finish or hide partial features | CRM tabs backend or keep hidden; connect the notification matrix to the backend | Partial | Med | S-04 | Decision + implementation | No UI control without a backend effect | Product + FE | 6 PD | — |
| S-13 | S | Discovery-only switch | Feature-flag marketplace commission and settlement off by default for new (EU) tenants; product decision needed for existing tenants, where commission also applies to staff-taken orders | Code exists | High | — | Flag + decision record | New tenants have no commission paths; existing tenants unchanged until decided | Product + Backend | 2 PD | Breaking existing payouts |
| S-14 | S | Subscription billing | Verify the console `billing` route; implement monthly and annual plans with module gating | Not verified | Crit | C-04 | Plans live | A test tenant upgrades/downgrades; invoices generated | Backend + FE | 15 PD | Payment provider per country |
| S-15 | S | Update repository docs | `ARCHITECTURE.md` (multi-tenant), `TECHNICAL_DEBT.md` (C-01 closed) | Outdated | Low | — | Updated docs | Reviewed | Tech lead | 1 PD | — |
| X-01 | X | Accessibility tooling | `eslint-plugin-jsx-a11y`, axe in Playwright for key flows | Missing | High | — | CI checks | CI fails on serious violations | Frontend | 3 PD | — |
| X-02 | X | Fix shared components | Dialogs, forms, buttons, tabs, map list alternative, focus, reduced motion, contrast tokens | Partial | High | X-01 | Updated components | axe: 0 serious/critical violations on menu, order, reservation, login, console home | Frontend | 15 PD | Regressions |
| X-03 | X | Screen-reader pass | NVDA, TalkBack, VoiceOver in fa and en | Not done | Med | X-02 | Report + fixes | Key flows completable with a screen reader | Accessibility specialist | 5 PD | — |
| C-01 | C | Segment definition | Independent café, restaurant, hotel, chain; Iran vs EU | Not started | High | — | Segment sheet | Approved | CPO | 3 PD | — |
| C-02 | C | Customer interviews | 15–25 hospitality interviews (Tallinn, Italy, Iran) | Not started | Crit | C-01 | Interview notes + synthesis | Interviews completed and recorded | CPO / Founder | 15 PD | Access to venues |
| C-03 | C | Competitor analysis | POS/booking, QR menu, sensor vendors, accessibility directories | Not started | High | — | Competitor matrix | Covers ≥15 competitors | Strategist | 5 PD | — |
| C-04 | C | Willingness-to-pay and pricing | Van Westendorp or similar; packaging test | Not started | Crit | C-02 | Pricing hypothesis v1 | Price points backed by interview data | Strategist | 5 PD | Small sample |
| C-05 | C | Pilot proposal template | SaaS pilot terms: free → paid → subscription | Not started | High | C-04 | Template | Legal review done | CPO + Legal | 3 PD | — |
| C-06 | C | First pilots and LOIs | Run the planned Iran and Italy SaaS pilots; collect LOIs | Planned | Crit | S-04, C-05 | Signed LOIs / pilot data | Recorded evidence (level 2) | Founder / Sales | ongoing | Low conversion |
| C-07 | C | First paid customers | Convert pilots | — | Crit | S-14, C-06 | Paid subscriptions | Level-3 evidence | Sales | ongoing | — |
| H-01 | H | Gen 1 PRD draft | See §E | Not started | High | C-02 (input) | PRD v0.9 | Reviewed by CTO + CPO | Hardware PM | 5 PD | — |

### C.2 European market readiness (parallel with Phase 1)

| ID | WS | Task | Description | Status | Prio | Depends | Deliverable | Acceptance | Owner | Effort | Risk |
|---|---|---|---|---|---|---|---|---|---|---|---|
| E-01 | E | `CountryProfile` | Currency, time zone, calendar, VAT, OTP, payment, legal pages, region | Missing | Crit | S-04 | Model + admin + defaults | An EE tenant created with EUR, Europe/Tallinn, Gregorian, VAT | Backend | 8 PD | — |
| E-02 | E | Calendar setting | Separate the calendar from the locale | Jalali tied to fa | High | E-01 | Setting | en/et users see Gregorian; fa users can choose | Frontend | 4 PD | — |
| E-03 | E | Locales | Add et and it (ru optional); complete the en fallback | fa/en/ar | High | — | Catalogues | Coverage check passes (`src/i18n/coverage.ts`) | Frontend + translators | 8 PD + translation | Quality |
| E-04 | E | VAT model | Rates per category and country; receipts | Missing | High | E-01 | VAT engine | Correct totals for EE and IT test cases | Backend | 8 PD | Fiscal rules (IT) |
| E-05 | E | EU payment adapter | Subscription billing via an EU provider | Missing | Crit | S-14 | Adapter | Test payment in sandbox | Backend | 8 PD | KYC timelines |
| E-06 | E | EU region deployment | Separate EU hosting for EU tenants; tenant region field | Missing | Crit | S-03, S-04 | EU stack | EU tenant data stored only in the EU | DevOps | 10 PD | Cost |
| E-07 | E | Sign-in without a local phone | Email OTP plus passkeys | Email partial | High | S-06 | Passkey login | A tourist can register with email/passkey | Backend + FE | 8 PD | — |
| L-01 | L | GDPR review | Records of processing, DPIA where needed, privacy policy, DPAs with processors | Not started | Crit | — | Legal pack | Signed off by qualified counsel | Legal (external) | external | Cost |
| L-02 | L | Export, erasure, consent | Privacy app (see technical document §11) | Missing | Crit | S-09 | Endpoints + jobs | A data-subject request completed end to end in the test | Backend | 10 PD | Missed data stores |
| L-03 | L | EU company and market-entry | Entity, Startup Visa track, banking, contracts | Not started | High | — | Decision memo | Professional advice obtained | Founder + advisors | external | Timeline |
| L-04 | L | European Accessibility Act check | Applicability to the consumer-facing service | Not started | Med | X-02 | Memo | Specialist opinion | Legal/accessibility | external | — |

### C.3 Phase 2: AI business intelligence

| ID | WS | Task | Description | Status | Prio | Depends | Deliverable | Acceptance | Owner | Effort | Risk |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A-01 | A | AI usage ledger | `AIUsage` + recording in `ai.router` | Only `cost_per_image` | Crit | S-04 | Ledger | 100% of AI calls recorded | Backend/AI | 4 PD | — |
| A-02 | A | Quotas and cost caps | Per tenant and plan; daily cap | Missing | High | A-01, S-14 | Enforcement | A call over the cap is refused gracefully | Backend | 4 PD | — |
| A-03 | A | Text/tool mode in router | Add a tool-calling interface to the engines | Missing | High | — | Router v2 | Works with ≥2 providers | AI engineer | 6 PD | Provider differences |
| A-04 | A | Read-only tools | sales_by_period, top_products, order_stats, reservation_stats, kds_delays | Missing | High | S-09 | Tool library | Unit tests incl. cross-tenant refusal | Backend | 8 PD | — |
| A-05 | A | Weekly summary | Generated digest per branch | Missing | High | A-03, A-04 | Feature | Numbers match tool output in 100% of samples | AI engineer | 5 PD | Hallucination |
| A-06 | A | Assistant | Console chat with tools, number validation, logging | Missing | High | A-05 | Feature | ≥95% numeric accuracy on an evaluation set of ≥50 real questions | AI engineer + FE | 15 PD | Prompt injection |
| A-07 | A | Evaluation suite | Seeded-data questions in CI | Missing | High | A-04 | CI job | Runs per release | AI engineer | 5 PD | — |
| A-08 | A | Forecasting v1 | Seasonal baseline per item and hour | Missing | Med | ≥3 months of data | Forecasts | Beats naive baseline MAPE by a stated margin | Data scientist | 10 PD | Data sparsity |
| A-09 | A | Anomaly alerts | KDS delays, order spikes | Missing | Med | S-04 | Alerts | False-alert rate below target in pilot | Data scientist | 6 PD | Alert fatigue |

### C.4 Phase 3: proprietary IoT and hardware (committed; gated)
Software and cloud packages (F-xx) are listed here. Hardware packages (H-xx) are detailed in §E.

| ID | WS | Task | Description | Status | Prio | Depends | Deliverable | Acceptance | Owner | Effort | Risk |
|---|---|---|---|---|---|---|---|---|---|---|---|
| F-01 | F | Ingestion protocol spec v1 | HTTPS batch, mTLS, idempotency key, ack format, error codes | Missing | Crit | H-04 | Spec | Reviewed by firmware + backend | IoT architect | 4 PD | — |
| F-02 | F | Hub simulator | Software Hub that replays outages, duplicates and bad payloads | Missing | High | F-01 | Simulator | Reproduces every failure scenario in technical doc §6.4 | Backend | 6 PD | — |
| F-03 | F | `devices` app | DeviceModel, Device, Credential, Placement, lifecycle, claim flow | Missing | Crit | S-09, F-01 | App + API | Claim/revoke end-to-end with the simulator | Backend | 12 PD | — |
| F-04 | F | `telemetry` app + ingestion process | Partitioned `Measurement`, rejects, ack after commit | Missing | Crit | F-03 | Service | 0 lost / 0 duplicated messages across 1,000 simulated outages | Backend | 12 PD | — |
| F-05 | F | Health and offline detection | Heartbeat, Beat job, health events | Missing | High | F-04 | Feature | Offline flagged within K minutes | Backend | 4 PD | — |
| F-06 | F | Aggregation and alerts | AreaHourStats, AlertRule, EnvEvent, notifications | Missing | High | F-04 | Feature | Alert delivered < 60 s after the threshold is crossed | Backend | 8 PD | — |
| F-07 | F | Environment dashboard | Live and historical per area on the floor plan | Missing | High | F-06 | Console page | Usable by pilot managers (task test) | Frontend | 12 PD | — |
| F-08 | F | Storage volume gate | Measure ingestion rate and query latency; decide whether TimescaleDB is needed | — | Med | F-04 + pilot data | Decision record | Decision backed by measurements | Backend lead | 2 PD | — |
| F-09 | F | Firmware release service | FirmwareRelease, signed images, staged rollout | Missing | High | H-12 | Service | Staged rollout + rollback demonstrated | Backend + firmware | 8 PD | Key handling |
| F-10 | F | Device PKI | Samoon CA, certificate issuing at manufacture, revocation | Missing | Crit | F-03 | PKI + runbook | Revoked device rejected immediately | Security engineer | 8 PD | Key compromise |
| A-10 | A | Environment tools for the assistant | environment_trends, device_health, alert_history | Missing | Med | F-06, A-06 | Tools | Same evaluation bar as A-06 | AI engineer | 5 PD | — |

### C.5 Phase 4: accessibility and inclusive intelligence

| ID | WS | Task | Description | Status | Prio | Depends | Deliverable | Acceptance | Owner | Effort | Risk |
|---|---|---|---|---|---|---|---|---|---|---|---|
| X-04 | X | Feature type catalogue | Attributes mapped to EN 17210 / OSM | Missing | High | — | Catalogue | Reviewed with disability organisations | Accessibility specialist | 5 PD | — |
| X-05 | X | Evidence model | AccessFeature, Evidence, Conflict, Disruption, Moderation | Missing | High | S-09, X-04 | App | Resolution logic tests (freshness, conflicts) | Backend | 12 PD | — |
| X-06 | X | Venue editor | Console UI to declare features, with photos | Missing | High | X-05 | UI | A venue completes the profile in < 20 min | Frontend | 8 PD | — |
| X-07 | X | Verification workflow | Auditor role, audit visits, expiry | Missing | Med | X-05 | Workflow | Audit recorded and shown with a date | Backend + FE | 8 PD | Auditor supply |
| X-08 | X | User reports and moderation | Report, moderate, decay | Missing | Med | X-05 | Feature | Moderation queue SLA met in pilot | Backend + FE | 8 PD | Abuse |
| X-09 | X | Accessibility discovery filters | Free filters in Discover; preferences stored locally | Missing | High | X-05 | Feature | Usability test with disabled users passes | Frontend | 6 PD | — |
| X-10 | X | Environmental context display | Sense conditions shown as conditions, never as accessibility | Missing | Med | F-06 | Feature | Wording reviewed | Frontend | 3 PD | Misinterpretation |
| X-11 | X | Indoor routing | Graph on Area/Zone, A*, disruptions | Missing | Med | X-05 | Feature | Correct step-free route in test venues | Backend | 15 PD | Data effort |
| X-12 | X | Co-design programme | Testing with disabled users and organisations | Missing | High | X-09 | Reports | ≥2 rounds completed | Accessibility specialist | ongoing | — |

### C.6 Phase 5: connected environments and scaling

| ID | WS | Task | Description | Prio | Depends | Deliverable | Acceptance | Owner |
|---|---|---|---|---|---|---|---|---|
| N-01 | N | Combined analytics | Environment × business correlations with sample sizes | Med | A-10, F-06 | Insight reports | Reviewed for no causal claims | Data scientist |
| N-02 | N | Sites/Buildings model | Multi-tenant buildings | Med | F-03 | App | A building with ≥2 tenants modelled | Backend |
| N-03 | H | Flow family feasibility | Privacy-preserving occupancy | Med | Gen 1 launch gate | Feasibility report | Gate review | Hardware lead |
| N-04 | H | Facility family feasibility | Read-only elevator/escalator status | Low | N-03 | Feasibility report | Safety review passed | Hardware lead |
| N-05 | N | Partner API and webhooks | Versioned public API | Med | S-09 | API | Partner integration live | Backend |
| N-06 | C | Expansion to the next country | Finland/Latvia/Lithuania or Italy commercial | Med | E-01..E-07 | Country launch | First paying customers there | Sales |

---

## D. Phase-by-Phase Execution Plan

| # | Stage | Main packages | Exit criteria |
|---|---|---|---|
| 1 | Immediate stabilization and audit | S-01..S-05, S-09, S-15 | Production at current commits; backups tested; isolation tests green |
| 2 | SaaS commercial readiness | S-06..S-08, S-10..S-14, X-01..X-03 | Sign-up works; billing works; WCAG key flows pass |
| 3 | European market readiness | E-01..E-07, L-01..L-04 | EU tenant can be created and billed in the EU region; legal pack signed off |
| 4 | AI foundation and BI | A-01..A-09 | Assistant evaluation ≥95%; cost per tenant tracked |
| 5 | Gen 1 hardware feasibility and design | H-01..H-09 | Architecture freeze gate passed |
| 6 | Hardware prototyping | H-10..H-14, F-01..F-05 | Integrated prototype gate passed |
| 7 | Hardware validation | H-15..H-18, F-06, F-07, F-10 | Reliability and calibration gate passed |
| 8 | Hospitality pilots | H-19..H-21 | Pilot completion gate passed |
| 9 | Commercial hardware launch | H-22..H-24 | Launch readiness gate passed |
| 10 | Accessibility intelligence | X-04..X-12 | Co-design validated; verified data coverage target met |
| 11 | Expanded IoT and connected environments | N-01..N-05 | First enterprise/building customer |
| 12 | International scaling | N-06 | Second EU country with paying customers |

**Resource-limited sequencing [Alternative]:** with a team of 2–3, run stages 1–3 first, then 4 and 5 together, and treat 10 as minimal (X-01..X-03 only) until after the hardware pilot.

---

## E. Hardware Execution Plan: Samoon Hub + Samoon Sense Gen 1

Current maturity: **Concept**. Every stage ends in a go/no-go gate (G).

| ID | Stage | Tangible output | Gate |
|---|---|---|---|
| H-01 | PRD draft | PRD v0.9 (use cases, environments, non-goals, targets) | — |
| H-02 | PRD approval | PRD v1.0 signed | **G1 PRD approved**: use cases validated by ≥5 hospitality interviews (C-02) |
| H-03 | Component research | Candidate list per function (light, T/RH, MEMS mic, MCU/SoC, Ethernet PHY, Wi-Fi module, secure element, flash) with datasheets | — |
| H-04 | Sense ↔ Hub link and power decision | Trade-off study (Wi-Fi / BLE / 802.15.4 / wired; mains / PoE / battery) | Decision recorded |
| H-05 | Preliminary BOM | Costed BOM at 100 / 1k units from distributor quotes | **G2 Cost feasibility**: target unit cost range acceptable vs pricing hypothesis (C-04) |
| H-06 | Supplier research | Shortlist of PCB fab, SMT, enclosure and contract manufacturers in or near the EU; NDAs | ≥2 candidates per category |
| H-07 | Electrical architecture | Block diagrams, power tree, interfaces | — |
| H-08 | Requirements freeze | Engineering requirements v1 (§5 of the technical document, with numbers) | **G3 Architecture freeze** |
| H-09 | Firmware/Hub software architecture | Queue design, OTA, secure boot, config | Reviewed with F-01 |
| H-10 | Engineering prototype (EVT-like) | Dev-board or first PCB build of Sense + Hub | Sensors read; data reaches the cloud |
| H-11 | PCB design | Schematics, layout, DFM review with the fabricator | DFM sign-off |
| H-12 | Firmware + Hub software | Sampling, acoustic dBA pipeline (no audio storage), queue, ack handling, OTA, health | Passes simulator scenarios |
| H-13 | Mechanical enclosure | CAD, thermal and acoustic design, 3D-printed prototypes | Thermal offset within target |
| H-14 | Integrated prototype | 5–10 units end-to-end with the Samoon Cloud | **G4 Integrated prototype**: 7-day bench run with no data loss under induced outages |
| H-15 | Calibration | Calibration rig: reference lux meter, Class 1/2 sound level meter + acoustic calibrator, reference T/RH chamber; per-unit procedure | Units within preliminary targets |
| H-16 | Reliability and environmental testing | 30-day soak; power cycling; temperature/humidity range; flash endurance | **G5 Reliability**: ≥99% availability and 0 silent loss over 30 days |
| H-17 | Security testing | Firmware review, penetration test of Hub, key handling audit | No open high/critical findings |
| H-18 | Compliance assessment | Pre-compliance EMC/RED scans; RoHS documentation; WEEE registration plan; CRA classification; GDPR note | **G6 Compliance path** confirmed by a test lab/specialist |
| H-19 | Design refinement (DVT-like) | Revised PCB/enclosure | Pre-compliance passed |
| H-20 | Pilot manufacturing | 20–50 units by partner with Samoon provisioning station; traceability | Yield and QC report |
| H-21 | Hospitality field pilot | 3–10 venues, 8–12 weeks; install guide; support | **G7 Pilot completion**: data completeness ≥99%, install time measured, venue feedback, ≥1 paid conversion intent |
| H-22 | Formal conformity and CE | Test reports, technical file, Declaration of Conformity | CE marking legally possible |
| H-23 | Production readiness (PVT-like) | Manufacturing agreement, QC plan, second sources, spares, RMA process | **G8 Launch readiness** |
| H-24 | Commercial launch and scaling | Sales packages (purchase / HaaS / lease), installation partners | First paid hardware deployments |

**Long-lead items [Assumption]:** compliance lab slots, secure element and module availability, enclosure tooling (only if injection moulding is chosen; prefer 3D printing or CNC for the pilot), and EU contract manufacturer onboarding.

---

## F. Software and Cloud Execution Plan

| Area | Packages |
|---|---|
| Current product stabilization | S-01..S-12 |
| API and integration | A-03, F-01, N-05 |
| Tenant isolation | S-09 (before F-03 and X-05) |
| Device registry and PKI | F-03, F-10 |
| IoT ingestion and data models | F-01, F-02, F-04, F-05, F-08 |
| Dashboard | F-06, F-07 |
| AI services | A-01..A-10 |
| Observability | S-11, plus ingestion metrics (queue depth, reject rate, duplicate rate) |
| Security | S-09, F-10, H-17, L-02, annual pen-test |
| Deployment | S-02, S-04, E-06 |
| Backup and recovery | S-03, extended to telemetry partitions |

---

## G. Commercial Execution Plan

| Step | Packages / actions | Output |
|---|---|---|
| Customer segmentation | C-01 | Segment sheet |
| Market research | C-02 | Interview synthesis |
| Competitor analysis | C-03 | Matrix |
| Value proposition | From C-02/C-03 | One page per segment |
| Subscription packaging | C-04, S-14 | Monthly/annual plans |
| Pricing validation | C-04, then pilot conversion data | Validated price points |
| Hardware pricing model | After H-05 and H-21: purchase vs HaaS vs lease, with unit economics formula (see §N) | Hardware price sheet |
| Pilot proposals | C-05 | Template |
| Letters of intent | C-06 | Signed LOIs |
| Sales process | Pipeline stages: lead → demo → pilot → paid | CRM pipeline |
| Customer onboarding | Onboarding checklist, menu import with AI, staff setup | Onboarding time measured |
| Installation and maintenance | Install guide, partner installers (EU), spare policy | Install SLA |
| Customer support | Help centre (fa/en/et/it), ticketing, support hours | Support SLA |

**B2C adoption is not a gate for B2B sales.**

---

## H. European Readiness and Compliance

| Item | Type | Package | Specialist needed |
|---|---|---|---|
| Company setup, Startup Visa, banking | Legal requirement (entity, immigration) | L-03 | Yes: corporate/immigration advisor |
| GDPR: legal basis, records, DPIA, DPAs, policy | Legal requirement | L-01, L-02 | Yes: privacy counsel |
| Data residency in the EU | Business practice (and contractual expectation) | E-06 | Advisable |
| CE marking: EMC Directive | Legal requirement for electronics | H-18, H-22 | Yes: test lab |
| RED (Radio Equipment Directive), including its cybersecurity delegated act | Legal requirement if Wi-Fi/BLE radios are present | H-18, H-22 | Yes: test lab / notified body if harmonised standards are not fully applied |
| LVD | Possibly, depending on supply voltage | H-18 | Yes |
| RoHS | Legal requirement | H-18 | Supplier declarations |
| WEEE | Legal requirement (producer registration per country) | H-18 | Yes: compliance scheme |
| Battery Regulation | Only if batteries are included | H-04, H-18 | If applicable |
| Cyber Resilience Act | Applies to products with digital elements as its obligations phase in; classification to confirm | H-17, H-18 | Yes |
| European Accessibility Act | Possibly, for consumer-facing services | L-04 | Yes |
| Localization (languages, VAT, receipts) | Legal (VAT/fiscal) and business practice | E-01..E-04 | Tax advisor for IT fiscal rules |
| Contracts: ToS, DPA, SLA, pilot agreements, hardware warranty | Legal requirement / practice | C-05, L-01 | Yes |

This table is not a legal determination. Applicability must be confirmed by qualified professionals.

---

## I. Dependencies and Critical Path

```mermaid
flowchart LR
  S01[S-01 inventory] --> S02[S-02 staging] --> S04[S-04 deploy]
  S03[S-03 backups] --> S04
  S04 --> S06[S-06 OTP] --> E07[E-07 passkeys]
  C01[C-01] --> C02[C-02 interviews] --> C04[C-04 pricing] --> S14[S-14 billing] --> E05[E-05 EU payments]
  S04 --> E01[E-01 CountryProfile] --> E04[E-04 VAT]
  S03 --> E06[E-06 EU region]
  C05[C-05] --> C06[C-06 pilots/LOIs] --> C07[C-07 paid]
  S14 --> C07
  S09[S-09 isolation] --> F03[F-03 devices]
  S09 --> X05[X-05 evidence]
  S09 --> A04[A-04 tools] --> A06[A-06 assistant]
  A01[A-01 ledger] --> A02[A-02 quotas]
  C02 --> H02[H-02 PRD G1] --> H05[H-05 BOM G2] --> H08[H-08 freeze G3]
  H04[H-04 link decision] --> F01[F-01 protocol] --> F03 --> F04[F-04 ingestion]
  H08 --> H14[H-14 integrated G4]
  F04 --> H14 --> H16[H-16 reliability G5] --> H18[H-18 compliance G6] --> H21[H-21 pilot G7] --> H23[H-23 launch G8]
  E06 --> H21
```

**Critical path (hardware revenue):** C-02 → H-02 → H-05 → H-08 → H-14 → H-16 → H-18 → H-21 → H-22/H-23.

**Critical path (SaaS revenue):** S-01 → S-02 → S-04 → S-06; C-02 → C-04 → S-14 → C-07.

**Parallel work:**
- The AI stream (A-01..A-07) runs alongside EU readiness.
- F-01..F-04 can be developed against the simulator before hardware exists.
- X-01..X-03 run anytime.

**Blockers:**
- S-09 blocks all new tenant-owned data apps.
- E-06 blocks EU pilots.
- The compliance lab blocks launch.

---

## J. Risk Register

| ID | Risk | Prob. | Impact | Mitigation | Early warning | Owner |
|---|---|---|---|---|---|---|
| R-01 | Deployment backlog causes a failed production migration | Med | High | Staging rehearsal, backups, reversible migrations | Staging errors | DevOps |
| R-02 | Cross-tenant data leak | Low–Med | Very high | S-09, row-level security, pen-test | Isolation test failures | Backend lead |
| R-03 | Phone OTP is unavailable in a market | High | High | Email + passkeys; per-country providers | Sign-up drop-off | Backend |
| R-04 | No paying customers despite features | Med | Very high | Phase 1 commercial gate; interviews first | Pilot conversion < target | CPO |
| R-05 | Hardware cash burn before demand | Med | High | Gates G1–G8; LOIs before H-20 | Gate slippage | CEO/CTO |
| R-06 | Unit cost too high for the market | Med | High | G2 cost gate; design-to-cost | BOM quotes | Hardware lead |
| R-07 | Thermal/acoustic accuracy misses targets | Med | Med | Early enclosure prototypes; calibration | H-13 measurements | Hardware engineer |
| R-08 | Compliance failure or delay (EMC/RED) | Med | High | Pre-certified radio modules; pre-compliance scans | Pre-scan margins | Compliance lead |
| R-09 | Supplier single source / shortage | Med | Med | Second sources; buffer stock for pilot | Lead-time increases | Supply chain |
| R-10 | IP leakage at manufacturer | Low | High | NDAs, split programming, keys only at Samoon | — | CTO |
| R-11 | Device key compromise | Low | Very high | HSM/offline signing, revocation, rotation | Anomalous device behaviour | Security engineer |
| R-12 | AI cost overrun or wrong answers | Med | Med | Ledger, caps, number validation, evaluations | Cost/tenant trend; evaluation drop | AI engineer |
| R-13 | Wrong accessibility information harms a user | Med | High | Evidence model, freshness, moderation, disclaimers | User reports of errors | Accessibility specialist |
| R-14 | Privacy backlash against sensors | Low–Med | Med | No audio/cameras; signage templates; transparency page | Venue/customer complaints | CPO |
| R-15 | Financing gap (hardware + EU entry) | Med | Very high | Staged budget; grants; paid pilots; HaaS only with financing | Runway < 6 months | CEO |
| R-16 | Sanctions or payment barriers between the Iranian and EU operations | Med | High | Separate entities, hosting and payment stacks | Provider refusals | CEO + Legal |
| R-17 | Team spread too thin | High | High | Strict priorities; resource-limited sequencing (§D) | Parallel work-in-progress growing | Program manager |

---

## K. Milestones and Decision Gates

None of these is complete today.

| Milestone | Evidence required |
|---|---|
| M1 Software commercial readiness | S-04, S-06, S-09, S-14, X-02 done; first paid tenant |
| M2 EU readiness | E-01..E-07, L-01, L-02 done |
| M3 AI capability validation | A-06 evaluation ≥95%; A-02 caps active |
| G1 PRD approved | H-02 |
| G2 Cost feasibility | H-05 |
| G3 Hardware architecture freeze | H-08 |
| G4 Integrated prototype | H-14 |
| G5 Reliability validation | H-16 |
| G6 Compliance path | H-18 |
| G7 Pilot completion | H-21 |
| G8 Commercial launch readiness | H-22, H-23 |
| M4 European expansion readiness | N-06 prerequisites met |

---

## L. Metrics and KPIs

Current values are unknown or not measured. Baselines are measured first, then targets are set. Targets below are [Assumption].

| Area | KPI | Baseline | Initial target |
|---|---|---|---|
| Software | Uptime | Measure after S-11 | ≥99.5% |
| | API 5xx rate | Measure | <0.5% |
| | Deployment success rate | Measure | ≥95% |
| | Error rate (Sentry events per session) | Measure | Trending down |
| | Tenant isolation tests | 0 exist | 100% of endpoints, 0 failures |
| AI | Task success rate (menu import) | Measure via A-01 | ≥90% |
| | Provider fallback rate | Measure | <10% |
| | Cost per task | Measure | Within plan margin |
| | Assistant evaluation accuracy | — | ≥95% |
| IoT | Measurement completeness | — | ≥99% |
| | Delivery success after outage | — | 100% (no silent loss) |
| | Device availability | — | ≥99% in pilot |
| | Duplicate rate before deduplication | — | Monitored |
| Hardware | Accuracy vs reference | — | Within preliminary targets |
| | Manufacturing yield | — | ≥95% at pilot run [Assumption] |
| | Defect / warranty rate | — | Measure |
| | Installation time | — | Measure in pilot |
| | Unit manufacturing cost | — | From H-05 |
| Business | Paying customers, MRR, ARR | 0 recorded | Set after C-04 |
| | CAC, retention, conversion, gross margin | Not measured | Set after the first cohort |
| | Pilot-to-paid conversion | — | Set after C-06 |
| Accessibility | Venues with verified data | 0 | Set in Phase 4 |
| | Data freshness (median evidence age) | — | Set in Phase 4 |
| | axe serious violations in key flows | Unknown | 0 |
| | Usability task success with disabled users | — | Set after X-12 round 1 |

---

## M. Timeline (planning windows)

| Window | Main work | Assumptions |
|---|---|---|
| 0–3 months | Stages 1–2 (stabilize, OTP, billing, WCAG foundation); C-01..C-05; H-01..H-04; E-01, E-03 start | 2–4 engineers; server access; interviewees reachable |
| 3–6 months | Stage 3 (EU readiness), A-01..A-05, H-05..H-09, F-01..F-02, first SaaS pilots | Legal advisors engaged; EU hosting budget |
| 6–12 months | A-06..A-09, H-10..H-15, F-03..F-07, first paid SaaS customers | A hardware engineer (in-house or contracted); prototype budget |
| 12–18 months | H-16..H-21 (reliability, compliance, pilot), X-04..X-09 | Lab slots; pilot venues signed |
| 18–24 months | H-22..H-24 (CE, production readiness, launch), X-10..X-12, N-01..N-02 | Manufacturing partner contracted; financing |
| 24+ months | Flow/Facility feasibility, expansion to the next country | Gen 1 traction |

**With fewer resources:** shift hardware stages one window later. Never skip a gate.

---

## N. Budget and Resource Framework

No reliable cost data exists yet. Use these formulas and collect quotations.

| Category | Estimation method | Quotations needed |
|---|---|---|
| Software development | Σ(PD per package) × loaded day rate per role | Day rates per role/location |
| Cloud infrastructure | (servers + database + storage + backup + egress) per region × months; telemetry storage ≈ rows/day × bytes/row × retention | EU hosting quotes |
| AI services | Tasks/month × average tokens or images × provider price, plus a 30% buffer | Provider price sheets |
| Hardware R&D | Engineering PD + dev kits + test equipment (reference meters, acoustic calibrator, climate chamber access) | Equipment and lab quotes |
| Prototype manufacturing | (PCB + assembly + components + enclosure) × units per build × number of builds | PCB/SMT/enclosure quotes for 10 / 50 units |
| Tooling | Only if moulding is chosen: mould cost; otherwise 3D print/CNC per unit | Enclosure supplier quotes |
| Certification | EMC + RED tests + technical file + possible notified-body fees, × iterations (plan ≥1 retest) | Test lab quotes |
| Pilot deployment | Units + installation hours + travel + support hours per venue | Installer rates |
| Production inventory | Units × unit cost + safety stock + minimum order quantities | Contract manufacturer quotes |
| Sales and marketing | Per-channel cost × planned volume | — |
| Legal and compliance | Counsel hours (GDPR, corporate, contracts), WEEE scheme fees | Law firm quotes |
| Maintenance and support | Support hours per customer per month × customers; RMA rate × unit cost | — |

**Hardware unit economics:**
gross margin per unit = price − (BOM + assembly + test/calibration + packaging + logistics + warranty reserve + installation if included).

**HaaS:**
monthly fee ≥ (unit cost + installation) / payback months + monitoring/support cost per month + cost of capital.

---

## O. Definition of Done per Phase

| Phase | Done when |
|---|---|
| 1 | Production is at current commits with 0 pending migrations; backups restored successfully; isolation tests green; OTP works without admin; billing live; axe shows 0 serious violations in key flows; ≥1 paying customer (level-3 evidence) |
| EU readiness | An EU tenant can be onboarded, billed in EUR with VAT, and stored in the EU region; GDPR pack signed off by counsel; export and erasure work |
| 2 | Usage ledger records 100% of AI calls; caps enforced; assistant ≥95% on the evaluation set; summary used weekly by pilot tenants |
| 3 | G1–G8 passed in order; pilot data completeness ≥99%; CE technical file complete; first paid hardware deployment |
| 4 | Evidence model live; free accessibility filters in Discover; ≥2 co-design rounds done; verified-data coverage target met |
| 5 | First building-level or enterprise customer in production; combined analytics reviewed for correct claims |

Stopping development work does **not** complete a phase. Only the criteria above do.

---

## P. Immediate Next Actions (in priority order)

| # | Action | Why | Input | Output | Depends | Done when |
|---|---|---|---|---|---|---|
| 1 | S-01 Deployment inventory | Nothing can be validated until it is deployed | Both repositories, server access | Manifest | — | Matches the server state |
| 2 | S-03 Backups and restore drill | Protects against migration disasters | Server access | Runbook + restore log | — | Restore succeeds |
| 3 | S-02 + S-04 Staging, then deploy the backlog | Unlocks every feature | 1, 2 | Production current | 1, 2 | 0 pending migrations |
| 4 | S-06 OTP delivery (email now, provider interface) | Users can't sign up by phone | SMTP credentials | Working sign-up | 3 | Codes reach users |
| 5 | S-07 FCM and SMTP keys | Notifications are already built | Keys | Live notifications | 3 | Test messages received |
| 6 | S-09 Tenant isolation suite | Must come before new data apps (IoT, accessibility) | Endpoint list | CI suite | — | 0 failures |
| 7 | C-01 + C-02 Segments and interviews | No commercial evidence exists | Venue contacts in Tallinn, Italy, Iran | Interview synthesis | — | Interviews recorded |
| 8 | X-01 Accessibility lint and axe | Cheap, prevents new debt | — | CI checks | — | CI enforces |
| 9 | E-01 `CountryProfile` design | Removes Iran-specific defaults before EU work | EE/IT requirements | Model design + ADR 009 | — | Reviewed |
| 10 | H-01 Gen 1 PRD draft | Starts the long hardware path without blocking software | Interview insights, this document | PRD v0.9 | — | Reviewed by CTO + CPO |
