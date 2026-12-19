# Samoon: Strategic Product Vision and Roadmap

> **Document role:** this document explains *what* Samoon is and *why* each direction matters.
> - The *how* is in [SAMOON_FUTURE_TECHNICAL_ARCHITECTURE.md](SAMOON_FUTURE_TECHNICAL_ARCHITECTURE.md).
> - The *sequence of work* is in [SAMOON_MASTER_IMPLEMENTATION_ROADMAP.md](SAMOON_MASTER_IMPLEMENTATION_ROADMAP.md).
>
> **Revision 2, 2026-12-19.** This revision replaces revision 1 (commit `1a96b93`). Main changes: proprietary hardware is now a committed workstream; the business model is now discovery-only marketplace plus subscriptions; tourists and travellers are added as end users; Europe is the first hardware market.
>
> **Evidence base:**
> - Frontend repository `samoon_Q` (branch `my-new-branch`).
> - Backend repository `SamoonBackend` (branch `server-env-settings`, latest commit `bfc6930`).
>
> **Labels used throughout:**
> - **[Confirmed decision]** = decided by the project owner.
> - **[Recommendation]** = our proposal, still open.
> - **[Assumption]** = needs validation.
> - Anything not marked as existing is future work.

---

## 1. Executive Summary

**Samoon: an inclusive platform, powered by AI and IoT, for intelligent business operations and accessible physical environments.**

**Samoon today** is a multi-tenant business SaaS for hospitality and service businesses, and it is **more developed than a typical MVP**:
- Backend: Django 6, DRF, Channels, Celery and PostgreSQL, with 24 domain apps and about 1,900 backend test functions.
- Frontend: Next.js 15, with Persian, English and Arabic catalogues.
- Coverage: discovery, menus, ordering, KDS, reservations with floor plans, appointments, staff/RBAC, reviews, loyalty, analytics, promotions, and AI menu import.

**What Samoon is not yet:**
- **Deployed in its current form.** Many recent feature batches are pushed but not deployed, with database migrations pending.
- **Commercially validated.** There are no recorded paying customers, revenue, pilot results or letters of intent. This document does not claim any.
- **A hardware company.** Hardware maturity is **Concept**: there is no prototype or bill of materials.
- **Production-ready for phone sign-up.** Phone OTP codes are not sent; an administrator reads them in Django admin (`accounts/services/code_delivery.py`).

**Where Samoon is going.** Four pillars, joined by place discovery:
1. Business digitalization
2. AI and intelligent automation
3. Smart environment monitoring with **Samoon's own hardware**, starting with Samoon Hub and Samoon Sense
4. Accessibility and inclusion

These serve businesses, local residents, tourists and travellers, and people with disabilities or temporary limitations.

**Strategic order:**
1. Make the existing SaaS commercially ready and sell it to hospitality businesses: monthly and annual subscriptions, with a **discovery-only** marketplace.
2. Build AI business intelligence on data Samoon already collects.
3. Develop **Gen 1 hardware** (Hub and Sense) through gated engineering stages toward a European hospitality pilot. Feasibility work runs in parallel with steps 1–2.
4. Turn accessibility into structured, evidence-based data, with the foundations starting now.
5. Combine everything into connected intelligent environments.

---

## 2. Current Product Assessment (verified)

Status labels:
- **OP** = implemented and operational in code, with tests
- **CFG** = implemented, needs configuration or deployment
- **PART** = partial
- **PLAN** = planned, not implemented
- **FUT** = proposed future
- **LOCK** = deliberately locked

Detailed evidence, with file paths, is in the technical architecture document (§2).

### 2.1 Customer-facing platform

| Capability | Status | Note |
|---|---|---|
| Discovery: map and list, filters, ratings, hours | OP / CFG | Leaflet map (`react-leaflet`), `tenants.tasks.refresh_discover_facts`; recent map changes not deployed |
| Digital menu: pictures, categories, ingredients, dietary filter, translations | OP / CFG | `menu` app (11 models, about 217 tests); migrations `menu 0026–0028` pending |
| QR access to menu, table and reservation | OP / CFG | `tenants/models/qr_code.py` |
| Online, table and takeaway ordering | OP | `orders` app (about 135 tests) |
| Table reservations: branch choice, floor-plan table choice, special requests, ticket confirmation with QR | OP / CFG | `reservations`, `floorplans`; migrations up to `reservations 0006` pending |
| Appointments with staff or service choice | OP / CFG | `appointments` (about 20 tests) |
| Reviews with photos | OP / CFG | `reviews` |
| Loyalty club | OP / CFG | `loyalty` (about 13 tests) |
| Customer profile and history | OP / CFG | Real profile endpoint; CRM tabs hidden |
| Day route planner and route alerts | OP / CFG | `day_route`; needs migrations and a Beat restart |
| Promotions | CFG | `promotions` app added in `bfc6930`; migration `promotions 0001` pending |

### 2.2 Business management platform

| Capability | Status | Note |
|---|---|---|
| Business and branch management, hours, location | OP / CFG | `tenants` (about 417 tests) |
| Menu management, picture bank, CSV import and export | OP / CFG | `menu/api/views/branch_csv.py` |
| AI menu import from photo, PDF or voice | OP / CFG | `ai/` router and engines; one provider (GapGPT) has an unresolved failure |
| Order management | OP | |
| Kitchen display: queue, steps, dish timing, batch alerts | OP / CFG | Migrations `orders 0015`, `tenants 0027`, `access 0021` pending |
| Reservations: floor-plan editor, table QR, live floor, timeline, waitlist, statistics | OP / CFG | Phases 0–7 built, not deployed |
| Staff, roles, permissions, invitations, permission audit | OP / CFG | `access` (about 254 tests), `PermissionAudit` model |
| Customer relationship management | PART | Profile only; CRM tabs hidden until they have a backend |
| Analytics (daily totals, 1–12 month periods) | OP / CFG | `analytics` `BranchDayStats`, `ItemDayStats` |
| Push notifications (FCM) | CFG | `notifications/push.py`; server key missing |
| Email notifications and email OTP | CFG | Sent only when `EMAIL_HOST` is set |
| **SMS / phone OTP** | **PLAN** | No provider; codes are read by an admin |
| Notification preference matrix | PART | Saved in the UI; no backend effect |
| Superuser platform configuration | OP | `platform_settings`, `superadmin` |
| Wallet, settlement, commission | OP (code) | It exists, but under the new business model it is **not part of the initial revenue model** (§6.2) |
| **Website builder** | **LOCK** | `WEBSITE_BUILDER_LOCKED=True` (`SmartRestaurant/settings.py:125`). Not presented as a capability. |

### 2.3 AI, IoT, hardware, accessibility, internationalization

| Area | Verified state |
|---|---|
| AI | A per-country provider router with fallback, image + JSON-schema extraction, transcription, encrypted keys, heavy Celery queue. Cost tracking is only per image (`ai/models.py: cost_per_image`); there is **no token or usage ledger**. No assistant and no forecasting. |
| IoT software | None: no device, telemetry or ingestion code. |
| Hardware | **Concept.** No design files, prototype, BOM or supplier. |
| Accessibility (digital) | PART: ARIA or `role` attributes in about 324 of 567 `.tsx` files; reduced-motion handling in 8 files; no `jsx-a11y` lint, no axe tests, no WCAG audit. |
| Accessibility (physical data) | None. |
| Internationalization | PART: `fa`, `en`, `ar` catalogues; `country_code`, `time_zone`, `currency` per branch; but defaults are `IRT` and `Asia/Tehran`, and there are no VAT, EU payment or SMS adapters. |
| Privacy | PART: permission audit exists; no data export, erasure or consent workflow. |
| Commercial validation | **No evidence** of paying customers, revenue, pilots or LOIs. Pilots in Iran and Italy are **planned**. |

### 2.4 Corrections to revision 1

- "Custom hardware manufacturing" was listed as postponed. It is now a **committed workstream**, with Concept maturity.
- "Marketplace commission (already modelled in settlement)" was listed as a revenue source. The initial model is now **discovery-only**; the settlement and wallet code stays but is optional.
- `TECHNICAL_DEBT.md` C-01 ("no route authentication middleware") is **outdated**: `src/middleware.ts` now protects `/dashboard`, `/console`, `/platform-admin` and `/business`.
- SMS was described as "provider not chosen". More precisely, **phone OTP does not reach users at all**, which blocks phone-based production sign-up.
- The analytics test count and the existence of `promotions` were updated.

---

## 3. Product Identity and Positioning

**Definition [Confirmed decision]:** *Samoon — An Inclusive AI & IoT-Powered Platform for Intelligent Business Operations and Accessible Physical Environments.*

Samoon starts as a multi-tenant SaaS that digitizes hospitality and service businesses. Over time it connects:
- businesses
- customers and visitors
- physical environments
- Samoon devices
- AI intelligence
- accessibility information

**Samoon is not "a digital menu app" or "a restaurant POS."** The digital menu is the entry point, not the product.

### How the pillars reinforce each other

```mermaid
flowchart LR
  BD[1 Business digitalization<br/>menus · orders · bookings · staff] -->|operational data| AI[2 AI & automation]
  IOT[3 Environment monitoring<br/>Samoon Hub + Sense] -->|telemetry| AI
  IOT -->|live conditions| ACC[4 Accessibility & inclusion]
  BD -->|venue facts| ACC
  AI -->|insights, recommendations| BD
  AI -->|matching, explanation| ACC
  ACC --> DISC[5 Physical + digital discovery<br/>residents · tourists · people with disabilities]
  BD --> DISC
  IOT --> DISC
```

- **Digitalization** creates the business relationship and the data.
- **AI** turns that data into decisions; it is a reason to stay and pay more.
- **Hardware** adds facts no competitor's software has (how loud, bright or warm a place is), and it is a second revenue line.
- **Accessibility** gives visitors trustworthy information before they travel, and gives Samoon a mission-driven, defensible position.
- **Discovery** is where all of this reaches the end user.

---

## 4. Stakeholders

| Group | Examples | Pays? | Gets |
|---|---|---|---|
| **Business customers (initial focus: hospitality)** [Confirmed decision] | Restaurants, cafés, hotels, hospitality chains | Yes: subscription, hardware | Operations, AI insights, environment monitoring |
| Other service businesses | Clinics, salons, service providers | Yes | Appointments, operations |
| Facilities and institutions (later) | Commercial buildings, malls, campuses, hospitals | Yes: enterprise | Building-level monitoring, accessibility management |
| Public sector (later) | Municipalities, tourism boards | Yes: contracts or grants | Aggregate accessibility and environment insight |
| **End users (free)** | Local residents; **tourists and international travellers**; people new to a city; people with disabilities or temporary or permanent mobility, sensory or cognitive limitations | No | Discovery, conditions before visiting, accessibility information, planning |
| Beneficiaries | Everyone who avoids a wasted trip or an unsuitable venue | — | Independence, saved time |
| Data and technology partners | Hardware manufacturing partners, sensor and component suppliers, building operators, hospitality tech providers (POS, PMS), accessibility auditors and disability organisations, mapping and infrastructure data providers | Partner terms | Integration, co-selling, data exchange |

### Tourists and travellers
A visitor who has just arrived in a city should be able to use Samoon to:
- find suitable places in their own language
- see current conditions (busy, noisy, bright) and accessibility evidence
- book or order
- plan a day route that avoids wasted travel

This requires multilingual content (AI-translated menus already exist), currency display, and no forced local phone number for sign-up. That last point makes **email or passkey sign-up important**, because phone OTP depends on a local SMS provider.

---

## 5. Future Capabilities (what and why)

| Pillar | Capability | Why it matters | Phase |
|---|---|---|---|
| AI | Weekly natural-language summary; read-only business assistant; demand forecasting; KDS and order anomaly alerts; reservation peak prediction | Owners get answers, not charts; a paid tier | 2 |
| AI + IoT | Environmental pattern analysis; comparison between areas; anomaly detection; recommendations (correlation, never claimed as causation) | A unique insight nobody else has | 3–5 |
| IoT | Samoon Hub + Sense Gen 1: light, noise, temperature and humidity monitoring in hospitality spaces | New data, hardware revenue, venue stickiness | 3 |
| IoT (later) | Flow (occupancy), Facility (elevator and escalator status, read-only), Access (kiosks, beacons, NFC) | Crowd and accessibility status | 5 |
| Accessibility | WCAG 2.2 AA foundation | Legal pressure in the EU (European Accessibility Act) and better UX for all | 1 onward |
| Accessibility | Structured accessibility evidence, verification, accessibility-aware discovery and routing | Trustworthy pre-visit information | 4 |
| Discovery | Tourist-friendly multilingual discovery and day routes with conditions | Grows the end-user base, which drives B2B value | 1–4 |

---

## 6. Business Model [Confirmed decisions, with labelled hypotheses]

### 6.1 SaaS subscriptions
- **Monthly and annual** plans; annual at a discount [Assumption: the discount size needs testing].
- Value-based pricing. Levers: business type, number of branches, users, modules (reservations, KDS, loyalty, appointments), order and reservation volume, AI usage, IoT device count, analytics depth, enterprise needs (SSO, SLA, data residency).
- Illustrative packaging **[Assumption, not validated prices]**: *Starter* (menu, QR, discovery listing) → *Operations* (orders, KDS, reservations, staff) → *Insights* (AI) → *Enterprise*. Environment monitoring is an add-on priced per device.
- No price figures are given until willingness-to-pay research is done (Master roadmap WP C-04).

### 6.2 Marketplace: discovery-only
- Samoon helps customers find businesses. **There is no transaction commission and no marketplace payment processing in the initial model.**
- The existing `wallet` and `settlement` code (commission and payouts) stays in the codebase, switched off by default for new tenants. Whether existing tenants keep it is an open decision (Master roadmap S-13). Transaction fees are a **possible later expansion**, not a revenue source today.
- Consequence: B2C adoption is **not a prerequisite** for B2B sales. Each venue gets value from the SaaS on its own.

### 6.3 Accessibility: mixed model
- **Free and always open:** essential accessibility information, accessibility filters in discovery, accessibility of the customer apps, user reports.
- **Paid:** venue accessibility management tools, the verification service and badge, enterprise and municipal accessibility analytics, organisation-wide features.
- Essential accessibility information is **never** behind a paywall.

### 6.4 AI monetization
- **Available today:** AI menu import, included in plans [Recommendation: bound it by a fair-use quota per plan].
- **Future:** Insights tier (assistant, forecasting, advanced BI), usage-based credits beyond quota, enterprise AI. This requires a usage ledger, which doesn't exist yet.

### 6.5 Hardware and IoT monetization (modelled separately from software)

| Revenue line | Type |
|---|---|
| Direct hardware sales (Hub, Sense) | One-off; hardware margin |
| Hardware-as-a-Service / leasing | Recurring; capital-intensive for Samoon |
| Installation and commissioning | One-off service |
| Device monitoring subscription (per device per month) | Recurring software |
| Maintenance and extended warranty | Recurring service |
| Advanced environmental analytics | Recurring software (AI) |
| Enterprise deployments | Contract |

Hardware gross margin, unit cost, installation cost and support cost are **unknown**. No large-scale hardware revenue is assumed before prototypes, cost estimates and demonstrated demand.

---

## 7. Proprietary Hardware Strategy

**[Confirmed decision]** Samoon designs and develops its own hardware. Manufacturing is **hybrid**. **Current maturity: Concept.**

### 7.1 Product families (working names, not registered trademarks)

| Family | Purpose | Status |
|---|---|---|
| **Samoon Hub** (possibly Lite / Pro on one shared platform) | Gateway: Ethernet + Wi-Fi, durable local buffer, secure cloud link, device management, OTA updates | **Gen 1** |
| **Samoon Sense** | Environment sensing: lux, noise level (dBA, computed on the device, **no audio recording**), temperature, humidity. Later CO₂, VOC | **Gen 1** |
| Samoon Flow | Privacy-preserving occupancy, people counting, crowd density; no facial recognition | Future |
| Samoon Facility | Elevator and escalator status (**read-only, non-intrusive**), vibration, door contacts, BMS integration | Future |
| Samoon Access | Access points, QR/NFC devices, accessible kiosks, beacons, navigation aids | Future |

**Do not develop all five at once.** Hub + Sense come first; the other families are gated behind a successful Gen 1 pilot.

### 7.2 Gen 1 decisions [Confirmed decisions]

| Decision | Selection |
|---|---|
| First customer segment | Hospitality |
| First Sense capabilities | Light, noise, temperature, humidity combined |
| Hub connectivity | Ethernet + Wi-Fi |
| Physical interaction | Standalone; no display, no required controls |
| Development stage | Concept |
| Manufacturing | Hybrid |
| Market | Europe |

**The product:** Samoon Environment Monitoring System Gen 1 = **Sense + Hub + Samoon Cloud IoT integration + a business environment dashboard**, for indoor hospitality spaces (dining rooms, cafés, hotel receptions, waiting areas). It does continuous monitoring. It is **not** an autonomous building-control system.

**Preliminary engineering targets [Assumption, to be validated]:**
- lux ±10%
- temperature ±0.5 °C
- humidity ±3 %RH
- noise ±2 dBA after calibration under defined conditions
- continuous operation, with a 30-day engineering soak test
- at least 99% availability during controlled pilot periods

The full requirements are in the technical document, §5.

### 7.3 Hybrid manufacturing

| Samoon owns | Partners may provide |
|---|---|
| Product architecture and specifications; PCB and system design ownership; firmware; device identity and provisioning; security; cloud integration; calibration strategy; validation; final quality requirements; IP | PCB fabrication; SMT assembly; enclosures; selected components; contract manufacturing; volume assembly |

Partner management: supplier selection criteria, incoming and outgoing quality control, component traceability (lot and serial), IP protection (NDAs, design-file control, firmware signing keys never leave Samoon), and a second source for critical parts.

### 7.4 Hardware lifecycle with gates
Product definition and feasibility → component research and preliminary BOM → electrical architecture → engineering prototype → firmware and Hub software → integrated prototype → calibration and validation → reliability and environmental testing → design refinement → compliance assessment → pilot manufacturing → hospitality field pilot → commercial launch → scaling.

Every stage has a go/no-go gate; see the master roadmap §E.

---

## 8. AI Strategy

- **Existing and verified:** the AI menu import pipeline. `AIProvider` lets the superuser add and test providers per country. `ai/router.py` tries providers in order and falls back if one fails. There are image + JSON-schema extraction and transcription engines (Anthropic, OpenAI-compatible), Fernet-encrypted keys, and Celery heavy-queue processing with recovery of stuck imports.
- **Gaps:** no text or tool-calling mode, no usage or token ledger, no per-tenant AI quota, no evaluation suite.
- **Direction:** one AI gateway (extend `ai.router`) serving:
  1. **Business intelligence:** sales, menu performance, trends, bottlenecks, forecasting.
  2. **Environmental intelligence:** patterns, comparison between areas and times, anomalies, operator recommendations.
  3. **Assistant:** read-only tools (sales by period, top products, order and reservation statistics, KDS delays, environment trends, device health, alert history). It is scoped by tenant and role. **Numbers come from backend tools, never from the model.**
  4. **Combined AI + IoT:** for example, whether noise above a level coincides with shorter visits in a given area. These are always reported as **correlation, not causation**.
- **Safeguards:** prompt-injection defences (tool allow-lists, no tool chosen from user-supplied text, output validation), tenant and role checks inside every tool, no cross-tenant context, per-tenant cost caps, logging of every tool call.

---

## 9. Accessibility and Inclusion

**Principle:** accessibility is both a **current design rule** (Phase 1) and a **future product area** (Phase 4).

- **Digital:** target WCAG 2.2 AA. Covers screen readers in RTL and LTR, keyboard use, semantic HTML, contrast, text resizing, touch targets, clear validation, reduced motion and plain language. Voice assistance comes later. It is enforced in shared components and checked automatically.
- **Physical information:** step-free entrances, wheelchair routes, elevators, accessible toilets, door and corridor widths, seating, parking, hearing loops and more.
- **Environmental context:** Sense readings (noise, light, temperature, humidity) and later Flow (crowding) help people choose a place and a time. **These measurements never prove physical accessibility**, and they are never used to infer anyone's disability or health.
- **Evidence model:** every claim carries its source (business-declared, verified audit, sensor-derived status, user report), timestamp, scope, confidence, verification status, expiry, any conflicting reports, moderation state and history. The value shown is chosen by **freshness and context**, not a fixed ranking of sources. A recent, confirmed user report of a broken ramp can override an older audit.
- **Routing:** step-free routes, avoiding stairs, alternatives to elevators, lower-crowd routes, indoor navigation. Preferences are **stored on the device by default**; syncing them to the server requires explicit consent.

---

## 10. European Market Strategy

### 10.1 Market choice
- **Hardware market: Europe** [Confirmed decision].
- **First European location: Estonia / Tallinn** [Recommendation, needs validation].
  - Pros: digital-first administration, an English-friendly business environment, a startup ecosystem and Startup Visa route, EU single market access, and a hospitality and tourism sector of manageable size for pilots.
  - Cons: a small domestic market, so expansion to Finland, Latvia and Lithuania must be planned early.
- **Italy:** a planned pilot [Assumption]. It is a large hospitality market and a good second EU test of localization (Italian, VAT and fiscal receipt rules).
- **Iran:** planned pilots continue for the SaaS, where the product is already localized. Hardware for the EU and software for Iran have separate compliance, payment and hosting paths.

### 10.2 What must change for EU deployment
Country profiles (EUR, VAT, Gregorian calendar default, the EU time zones), Estonian, Italian and Russian languages, EU payment providers, an EU SMS or OTP provider plus email and passkey sign-in, **EU data residency**, GDPR processes, European Accessibility Act alignment for the customer-facing service, and hardware conformity work (CE marking under EMC/RED, RoHS, WEEE, and the Cyber Resilience Act as applicable). Details are in the technical document, §9–10.

**A product that can technically be deployed is not automatically legally or commercially ready.** Legal and conformity specialists are needed. See the master roadmap §H.

### 10.3 Hospitality go-to-market
1. Interview hospitality owners and managers in Tallinn (and Italy if the pilot goes ahead) about pains, current tools and willingness to pay.
2. Competitor map: POS and booking suites, QR-menu tools, environment sensor vendors, accessibility directories.
3. A value proposition for each segment: independent café, restaurant group, hotel.
4. Pilot proposals: a free or discounted SaaS pilot, then a **paid** pilot, then a subscription.
5. Hardware pilots only once Gen 1 passes its integration gate.
6. Local partners for installation and maintenance.

---

## 11. Validation Strategy

Three levels of evidence, recorded and never invented:

| Level | Evidence | Example target [Assumption] |
|---|---|---|
| 1 Product usage | Active venues, weekly orders and bookings, retention | Pilot venues using Samoon weekly for 8+ weeks |
| 2 Commercial intent | Interviews, letters of intent, conditional agreements | Documented LOIs from hospitality venues |
| 3 Revenue | Paid subscriptions, paid pilots, signed contracts | First paying EU venues |

Pilots planned in Iran and Italy count as level-1 evidence only once they actually run and produce recorded data.

---

## 12. Phased Roadmap (strategic view)

The phases overlap. Workstreams run in parallel and are joined by gates.

```mermaid
gantt
  dateFormat X
  axisFormat %s
  title Workstreams (relative months; planning windows, not deadlines)
  section SaaS
  P1 Foundation & commercial readiness :0, 6
  section AI
  P2 AI business intelligence          :4, 12
  section Hardware/IoT
  P3a Gen1 feasibility & design         :2, 8
  P3b Prototypes & validation           :8, 16
  P3c Compliance, pilot, launch         :14, 24
  section Accessibility
  WCAG foundation (part of P1)          :0, 6
  P4 Accessibility intelligence         :10, 20
  section Connected
  P5 Connected environments             :20, 30
```

| Phase | Focus | Exit gate (summary) |
|---|---|---|
| **1. Business SaaS foundation and commercial readiness** | Deploy the backlog, fix phone OTP, configure push and email, security and backups, internationalization groundwork, discovery-only marketplace, WCAG foundation, first paying segment, Gen 1 PRD draft | Everything pushed is deployed; first paid customers (level-3 evidence); no serious WCAG violations in key flows |
| **2. AI business intelligence** | Usage ledger and cost caps, summaries, read-only assistant, forecasting, anomaly alerts; environmental data once available | Assistant passes a numerical-accuracy benchmark; per-tenant AI cost under control |
| **3. Proprietary IoT and hardware** (committed) | Hub + Sense design, prototypes, telemetry pipeline, device management, calibration, reliability, compliance, hospitality pilot, first commercial units | Each hardware gate passed; pilot data completeness met; compliance path cleared |
| **4. Accessibility and inclusive intelligence** | Evidence model, verification, accessibility-aware discovery and routing, environmental context, business accessibility tools | Co-design testing with disabled users; a measurable share of venues with verified data |
| **5. Connected intelligent environments** | Combined SaaS, AI, IoT and accessibility; Flow and Facility families; enterprise, municipal and international expansion | First building-level or enterprise customer |

Detailed work packages, owners, effort and acceptance criteria are in the master roadmap.

---

## 13. Competitive Differentiation

| Competitor type | What they lack that Samoon combines |
|---|---|
| POS, booking and QR-menu SaaS | Environmental data, accessibility evidence, own hardware |
| Environment sensor vendors | Customer reach, business operations data, discovery |
| Accessibility directories | A live operational relationship with the venue, sensor status, business tools |
| Building IoT platforms | Hospitality focus, consumer discovery, affordable small-venue entry |

**Defensibility:** venue relationships, combined datasets, verified accessibility evidence, and integrated hardware and software. This holds only if the data is trustworthy, so provenance is mandatory everywhere.

---

## 14. Commercial and Strategic Risks

| Risk | Mitigation |
|---|---|
| Building more than can be sold (a large feature set, no paying customers) | Phase 1 commercial gate; freeze new features until the backlog is deployed |
| Hardware absorbs cash before demand is proven | Gated lifecycle; LOIs before pilot manufacturing; HaaS only with financing |
| Iran-centred infrastructure blocks the EU (payments, SMS, hosting, sanctions on providers) | Separate EU hosting and per-country adapters |
| Wrong accessibility information harms users | Evidence model, freshness, moderation |
| Privacy concerns about sensors | No audio recording, no cameras in Gen 1, aggregates only, transparent signage templates |
| Compliance costs and timelines for CE/RED/CRA are unknown | Early specialist assessment; prefer pre-certified radio modules [Recommendation] |
| A small team spread thin | Strict priorities; one hardware product family at a time |

---

## 15. Strategic Dependencies

- **EU SaaS sales** depend on: deployment, EU hosting, OTP without SMS (email or passkey), VAT and currency profiles.
- **AI tier** depends on: deployed analytics, a usage ledger, a few months of real data.
- **Hardware pilot** depends on: the integrated prototype, the telemetry pipeline, a calibration rig, a compliance pre-assessment, a pilot venue LOI.
- **Accessibility intelligence** depends on: the WCAG foundation, the evidence model, venue participation, partner auditors.
- **Connected environments** depend on: reliable data from Phases 2–4.

## 16. Long-term Scalability

- The platform stays a **modular Django monolith**, with clear app boundaries and separate processes only where load demands (telemetry ingestion).
- Country profiles make new markets a matter of configuration rather than a fork.
- One hardware platform with configuration variants avoids fragmentation.
- Partner APIs and webhooks let others build on Samoon's data, subject to consent and aggregation rules.

## 17. Current vs Future Capabilities Matrix

| Capability | Today | Phase |
|---|---|---|
| Multi-tenant SaaS, menus, ordering, KDS, reservations, floor plans, appointments, reviews, loyalty, day route, promotions | Built; much of it not deployed | 1 |
| Analytics (descriptive) | Built, not deployed | 1 |
| AI menu import | Built; one provider issue open | 1 |
| Push and email | Built; keys missing | 1 |
| Phone OTP via SMS | **Not delivered** | 1 |
| Discovery-only marketplace | Discovery built; commission code exists, to be switched off | 1 |
| Monthly and annual subscriptions, billing | Console `billing` route exists; plan billing not verified | 1 |
| WCAG 2.2 AA | Partial | 1 → 4 |
| GDPR export, erasure, consent | Missing | 1 |
| EU country profile (EUR, VAT, Estonian) | Fields exist; profile missing | 1 |
| AI assistant, forecasting, usage ledger | Missing | 2 |
| Samoon Hub + Sense Gen 1 | **Concept** | 3 |
| Device registry, telemetry, environment dashboard | Missing | 3 |
| Accessibility evidence, routing | Missing (floor-plan base exists) | 4 |
| Flow, Facility, Access families | Concept only | 5 |
| Website builder | Locked | Not scheduled |
