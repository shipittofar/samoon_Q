# Samoon: Strategic Product Vision and Development Roadmap

> Status: strategy reference, written 2026-12-18.
> Evidence comes from two repositories: the frontend `samoon_Q` (594 commits, branch `my-new-branch`) and the backend `SamoonBackend` (135 commits, branch `server-env-settings`, last commit 2026-12-18).
> **Nothing in sections 5–11 exists yet unless the text says so.** Future capabilities are proposals.
> Companion document: [SAMOON_FUTURE_TECHNICAL_ARCHITECTURE.md](SAMOON_FUTURE_TECHNICAL_ARCHITECTURE.md).

---

## 1. Executive Summary

**What Samoon is today:** a working, multi-tenant hospitality and service-business platform. It has a Django 6 / DRF / Channels backend with 23 domain apps and about 1,900 backend test functions. The frontend is Next.js 15 / React 19, with Persian, English and Arabic message catalogues. It covers discovery, menus, ordering, reservations with floor plans, appointments, kitchen display, staff and RBAC, reviews, loyalty, wallet and settlement, analytics, and AI menu import from photos and voice.

**The main gap today is deployment, not features.** A large share of recent work (roughly 30 feature batches since early December 2026) is committed and pushed but **not deployed**, and several batches need database migrations. Samoon has no production user validation for most of its features yet.

**What Samoon should become:** an inclusive platform for intelligent business operations and accessible physical places. It would connect business data (orders, bookings, staff), environmental data (occupancy, noise, light, equipment status) and accessibility data (structured, verified and live), with AI as the layer that analyses and explains all three.

**The strategy:**
1. **Deploy and prove the current product first** (Phase 1). Start foundational accessibility (WCAG 2.2 AA) and internationalization fixes now, because both are cheap now and expensive later.
2. **Build AI business intelligence on data Samoon already collects** (Phase 2). The existing AI provider router and daily analytics tables are a real foundation for this.
3. **Add IoT as monitoring only**, through a separate ingestion path and time-series storage, starting with off-the-shelf sensors (Phase 3).
4. **Make accessibility a data product**: structured, source-labelled and verifiable accessibility information, with routing built on the existing `Floor` / `Area` floor-plan models (Phase 4).
5. **Combine the three** only after each one is producing reliable data (Phase 5).

The Django monolith stays the core. Only two components are likely to justify running separately, and only once load proves it: **telemetry ingestion** and **analytics/time-series storage**.

---

## 2. Current Product Assessment

### 2.1 Repository facts

| Area | Evidence |
|---|---|
| Backend stack | `requirements.txt`: Django 6.0.5, DRF 3.17, simplejwt, drf-spectacular, Channels 4.3 + channels_redis, Daphne, Celery 5.4, Redis, psycopg 3, boto3 + django-storages, Pillow, `anthropic` 2.18, pypdfium2, openpyxl |
| Database | **PostgreSQL** (`SmartRestaurant/settings.py`, `ENGINE: django.db.backends.postgresql`). MySQL is not used. |
| Tenancy model | Shared database and shared schema; data is separated by a tenant/branch foreign key on each row (`tenants/models/tenant.py`). There is no schema-per-tenant. |
| Time | `TIME_ZONE='UTC'`; every branch has a `time_zone` field (default `"UTC"`), and the code has a `BUSINESS_TIME_ZONE` fallback (default `Asia/Tehran`). |
| Money | Each branch has a `currency` field (default `IRT`), plus a `currencies` app with 2 models. |
| Country | Each branch has an ISO `country_code`; AI providers are routed per country (`ai/router.py: providers_for(country_code)`). |
| Realtime | `core/ws/` (consumers, groups, publisher, routing) using Channels and Redis. |
| Background jobs | 17 Celery Beat jobs in `CELERY_BEAT_SCHEDULE`: orphan uploads, settlement, wallet top-up expiry and health, unaccepted orders, reservation and appointment reminders and closing, analytics (recent and monthly), discover facts, loyalty expiry, recovery of stuck menu imports, daily cleanup. |
| Frontend | Next.js 15 App Router, Zustand and React Query, `src/i18n` with `fa.json`, `en.json`, `ar.json`, Playwright and Vitest (327 test files), Sentry configured. |
| Deployment | Docker Compose with Nginx; `deploy/` has install, backend-up (clones the backend branch), SSL (Let's Encrypt) and verify scripts. |

### 2.2 Backend apps (model count / test functions)

| App | Models | Tests | Responsibility |
|---|---:|---:|---|
| tenants | 7 | 417 | Tenant, Owner, branch/place, working hours, QR codes, business requests |
| access | 8 | 254 | Roles, permissions, staff memberships, permission overrides, **permission audit** |
| menu | 11 | 217 | Categories, items, options, pictures, presets, imports |
| accounts | 5 | 152 | Users, OTP auth |
| orders | 5 | 135 | Orders, kitchen queue and timing |
| reservations | 3 | 80 | Bookings, waitlist |
| platform_settings | 3 | 71 | Superuser-managed settings |
| addresses | 2 | 66 | Customer addresses |
| uploads | 1 | 64 | File uploads, orphan cleanup |
| core | 1 | 54 | Middleware, cache, CSRF, WebSockets |
| floorplans | 4 | 54 | `FloorPlan`, `Shape`, **`Floor`**, **`Area`** |
| website_builder | 2 | 39 | **Locked** behind a feature flag |
| wallet | 4 | 35 | Customer wallet and top-ups |
| reviews | 4 | 25 | Reviews and photos |
| currencies | 2 | 22 | Currency list and rates |
| appointments | 4 | 20 | Salon and clinic bookings |
| notifications | 3 | 20 | Push (FCM) and email (SMTP); SMS provider not chosen |
| day_route | 3 | 17 | Multi-stop outing planner and alerts |
| analytics | 2 | 13 | `BranchDayStats`, `ItemDayStats` (precomputed daily totals) |
| loyalty | 5 | 13 | Clubs, points, expiry |
| settlement | 5 | 13 | Payouts and commission |
| ai | 1 | 9 | `AIProvider`, provider router, encrypted keys |
| superadmin | 0 | 9 | Platform operator tools |

Counts are approximate (`grep` for model classes and `def test_`).

### 2.3 Implementation status by capability

Status labels: **IT** = implemented and tested · **IU** = implemented, light tests · **ND** = implemented, not deployed · **P** = partial · **PL** = planned · **F** = proposed future.

| Capability | Status | Evidence / note |
|---|---|---|
| Tenancy, branches, RBAC | IT | `tenants` 417 tests, `access` 254 tests, permission audit model |
| Menu management, CSV import, presets | IT | `menu` 217 tests |
| AI menu import (photo, voice, PDF) | IU, ND | `ai/` 9 tests; the cause of the GapGPT provider failure is not confirmed |
| Default menu picture bank | ND | Needs migration `menu 0028` |
| Ordering, staff orders, KDS | IT, ND | `orders` 135 tests; KDS needs migrations `orders 0015` and `tenants 0027` |
| Reservations, floor plans phases 0–7 | IT, ND | Migrations up to `reservations 0006` and `floorplans 0002` pending |
| Appointments | IU, ND | 20 tests |
| Loyalty | IU, ND | 13 tests |
| Reviews | IU, ND | 25 tests |
| Day route and route alerts | IU, ND | 17 tests; Beat restart required |
| Analytics (daily totals, 1–12 month periods) | IU, ND | 13 tests; descriptive only, no forecasting |
| Wallet and settlement | IU | Real-money paths with light tests: high risk |
| Notifications: push and email | P | Built; server keys not configured |
| Notifications: SMS OTP | PL | Provider not chosen |
| Customer CRM tabs | P | Hidden in production until they have a backend |
| Business notification matrix | P | Saved in the UI; no effect in the backend yet |
| Website builder | P (locked) | `LOCKED_FEATURES` / `WEBSITE_BUILDER_LOCKED` |
| Digital accessibility | P | ARIA or `role=` in 324 of 567 `.tsx` files; reduced-motion handling in only 8 files; no WCAG audit has been done |
| Structured physical accessibility data | F | No model |
| IoT, devices, telemetry | F | No code |
| AI business assistant, forecasting | F | No code |
| GDPR tooling (export, deletion, consent) | F / P | Privacy page exists; no data-export or erasure workflow found |

### 2.4 Technical debt and limits that matter for the vision

- **Deployment backlog:** many unapplied migrations across apps. This is the main operational risk.
- **Frontend debt register:** `TECHNICAL_DEBT.md` lists 18 open items, including C-01 "No Route Authentication Middleware" (critical; check whether it is still current).
- **Repository documentation drift:** `ARCHITECTURE.md` still says "single-tenant"; the code is multi-tenant. Update it.
- **Light test coverage** in wallet, settlement, loyalty, analytics and AI compared with how important they are.
- **Iran-specific defaults** (`IRT`, `Asia/Tehran`, OTP via SMS, Jalali calendar). These are configurable fields, which is good, but defaults and flows should become country-driven.
- **Analytics is relational and daily.** That is fine for business stats but unsuitable for high-frequency sensor data.
- **Accessibility is ad hoc,** not enforced by the design system. The existing lint and test practice (for example the `samoon/ltr-values` lint rule and the card-table test) shows how to fix that.

### 2.5 Abstractions the future can reuse

| Existing piece | Future use |
|---|---|
| `Tenant` → branch (`country_code`, `time_zone`, `currency`) | Root of ownership for devices, sites and accessibility data |
| `floorplans.Floor` / `Area` / `Shape` | Starting point for building zones, sensor placement and indoor routing |
| `ai.router` (per-country, multi-provider, fallback, encrypted keys) | Gateway for all future AI features |
| `analytics.BranchDayStats` / `ItemDayStats` | Feature store for forecasting |
| Celery `heavy` queue and Beat | Model training, aggregation, alert evaluation |
| Channels `core/ws` publisher | Live dashboards and alerts |
| `access` RBAC and permission audit | Device and accessibility-data permissions, audit trail |
| Module flags and `LOCKED_FEATURES` | Roll out IoT and accessibility modules per tenant |
| `day_route` and route alerts | Accessibility-aware outing planner |

---

## 3. Product Vision and Positioning

**Vision:** *an inclusive platform, powered by AI and IoT, for intelligent business operations and accessible physical places.*

**Positioning in plain words:** Samoon helps a venue run better and helps every visitor, including disabled people and people with sensory or mobility needs, know in advance whether the place will work for them, and get there.

**Why this combination is defensible:**
- Business SaaS competitors such as POS and booking tools don't have environmental or accessibility data.
- Accessibility directories don't have live operational data or a commercial relationship with the venue.
- IoT building platforms don't reach customers.

Samoon already sits between the venue and the customer, so it is the natural place to join these three.

**Principles:**
1. Accessibility is a requirement, not a feature.
2. Monitoring, not control, of physical equipment.
3. Aggregate, non-identifying data by default.
4. Persian-first, never Iran-only.
5. Evolve the monolith; separate components only when the data justifies it.

---

## 4. Core Product Domains

```mermaid
flowchart LR
  subgraph Today["Exists today"]
    BO[Business operations<br/>menu · orders · KDS · bookings · staff]
    CX[Customer marketplace<br/>discover · order · book · review · loyalty]
    AI0[AI menu import]
  end
  subgraph Future["Proposed"]
    AI[AI intelligence layer]
    IOT[IoT & environment]
    A11Y[Accessibility & inclusion]
  end
  BO --> AI
  CX --> AI
  AI0 --> AI
  IOT --> AI
  A11Y --> CX
  IOT --> A11Y
  AI --> A11Y
```

| Domain | Today | Direction |
|---|---|---|
| Business operations | Strong, broad | Stabilize, deploy, deepen inventory and staffing |
| Customer experience | Strong, broad | Accessibility-first redesign of shared components |
| AI | One feature (menu import) with good infrastructure | Business intelligence, assistant, then environmental and accessibility intelligence |
| IoT | None | Monitoring platform for third-party sensors |
| Accessibility | Partial digital work | WCAG 2.2 AA, structured venue data, accessibility-aware routing |

---

## 5. AI Development Strategy

### 5.1 Existing AI (implemented)
- **Menu import from photo, PDF or voice:** `ai/engines/anthropic_engine.py`, `ai/engines/openai_compatible.py` (for providers such as GapGPT), `ai/router.py` (per-country provider order with fallback, `NoProviderAnswered`), transcription, `ai/secrets.py` (Fernet-encrypted keys), and superuser provider management through the API. Runs on the Celery heavy queue, with a recovery job for stuck imports.
- **Rule-based "suggestions"** such as default pictures and suggested reservation requests. These are not machine-learning models.

### 5.2 Proposed AI opportunities

Ratings: V = value, C = complexity, Pr = privacy sensitivity; each rated L, M or H. "Phase" refers to section 11.

| Opportunity | V | Data needed | Integrations | C | Pr | Depends on | Phase |
|---|---|---|---|---|---|---|---|
| Natural-language sales and performance summaries | H | `BranchDayStats`, `ItemDayStats`, orders | Existing `ai.router` | L | L | Deployed analytics | 2 |
| Report generation (PDF/Excel) | M | Analytics | openpyxl (already a dependency) | L | L | Same | 2 |
| Business assistant (Q&A over tenant data, tool-calling, read-only first) | H | Analytics, orders, reservations, menu | LLM tool use | M | M | Permission-scoped query layer | 2 |
| Demand forecasting by item, hour and branch | H | 3–6+ months of orders | Statistical models first (seasonal baselines), ML later | M | L | Enough history | 2 |
| Reservation no-show and peak prediction | M | Reservations, waitlist | — | M | M | Phase 1 data | 2 |
| Menu engineering (margin × popularity, recommendations) | M | Item costs (**not collected yet**), sales | — | M | L | Item cost field | 2 |
| Operational anomaly detection (KDS delays, order spikes) | M | Order and KDS timing (exists) | — | M | L | KDS deployed | 2 |
| Staffing recommendations | M | Forecasts plus shift data (**not collected**) | — | H | M | Shift model | 2–5 |
| Inventory forecasting | M | Stock data (**not collected**) | — | H | L | Inventory module | 5 |
| Occupancy and congestion prediction | H | Sensor telemetry plus bookings | IoT pipeline | M | L (aggregate) | Phase 3 | 3–5 |
| Environmental anomaly detection | M | Telemetry | — | M | L | Phase 3 | 3 |
| Accessibility-aware place matching | H | Structured accessibility data | — | M | **H** | Phase 4 data and consent | 4 |
| Natural-language accessibility help (voice or text) | H | Same plus routing | Speech-to-text (transcription exists) | M | H | Phase 4 | 4 |
| Combined business, environment and accessibility recommendations | H | Everything | — | H | M | Phases 2–4 | 5 |

### 5.3 AI rules
- All model calls go through `ai.router` (one gateway: cost, logging, country routing, provider fallback).
- The assistant starts **read-only**. Any write action needs explicit human confirmation and is recorded in the audit log.
- Tenant data never crosses tenants in prompts. Platform-wide benchmarks use aggregated, anonymised data only.
- Predictions show their confidence and the data they are based on. No black-box decisions about people.
- Prefer simple statistical baselines before training custom models.

---

## 6. IoT and Smart Environment Strategy

**Position:** Samoon is a **device-agnostic monitoring and analytics platform**. It does not manufacture sensors. It may offer a reference "Samoon kit" built from commercial parts later.

**Sensor types, in priority order:**
1. Occupancy: people-counting beams, PIR, CO₂ as a proxy, mmWave radar. All non-imaging.
2. Sound level (dBA only, never audio recording) and ambient light (lux).
3. Comfort: temperature, humidity, CO₂.
4. Equipment status: elevator and escalator running or stopped, door cycles, fault flags, read only through authorized interfaces (the building management system, the manufacturer's API, or isolated vibration and current sensors that do not connect to the controller).
5. Kitchen equipment usage (fridge temperature, power use). This links to KDS and food safety.

**Architecture summary** (detailed in the companion document):

```mermaid
flowchart LR
  S1[Off-the-shelf sensor] -->|MQTT/TLS| GW[Edge gateway<br/>buffer + sign]
  S2[Samoon reference kit] -->|MQTT/TLS| GW
  S3[3rd-party cloud<br/>e.g. vendor API] -->|Webhook/HTTPS| ING
  GW -->|MQTT/TLS or HTTPS batch| ING[Ingestion service]
  ING --> TS[(Time-series store)]
  ING --> Q[Event stream / Redis]
  Q --> AL[Alert evaluator - Celery]
  Q --> WS[Channels live dashboard]
  TS --> AN[Aggregates → Django analytics]
  DJ[Django: device registry,<br/>tenants, sites, RBAC] --- ING
```

**Required capabilities:** device registration and claim codes; credentials per device (X.509 or per-device token); links from device to tenant to site to zone; sensor metadata and calibration history; ingestion with idempotent message IDs; local buffering on the gateway with replay (store-and-forward, so a disconnection never silently loses data); time-series retention tiers; health tracking (last seen, battery, signal strength); signed firmware and configuration; alert rules.

**Safety boundary:** Samoon will **never** send commands to elevators, escalators or any safety-certified controller. Integration is read-only, through interfaces the building owner or maintainer has authorized. Equipment status shown to customers is labelled "reported status", never a guarantee.

---

## 7. Accessibility and Inclusion Strategy

### 7.1 Digital accessibility (start in Phase 1)
- Target: **WCAG 2.2 AA** for the customer site and the console.
- Enforce it in shared components rather than page by page: buttons, dialogs (focus trap and return), forms (labels, `aria-describedby` errors), tabs, drop-downs, the map with list alternatives, cards and tables.
- Automate it, the same way the existing card-table test and the `samoon/ltr-values` lint rule work: add `eslint-plugin-jsx-a11y` and axe checks in Playwright for key flows (menu, order, reservation, login).
- Global `prefers-reduced-motion` handling (currently found in only 8 files), visible focus, text scaling to 200%, touch targets of at least 24×24 px (WCAG 2.2 minimum; 44 px preferred), and colour contrast tokens.
- Screen-reader checks in Persian (RTL) and English: NVDA on Windows, TalkBack on Android, VoiceOver on iOS.
- Write accessible-menu content: dish descriptions, allergens, dietary tags as text rather than icons only, and alt text for pictures (AI can draft it; the owner confirms).

### 7.2 Structured physical accessibility data (Phase 4, data model proposed)
Attributes such as step-free entrance, ramp, doorway width, elevator, accessible toilet, accessible seating, parking, hearing loop, quiet hours, assistance-animal policy, and floor or area coverage.

Every attribute carries a **source** and a **verification status**:

| Source | Meaning |
|---|---|
| `business_declared` | Entered by the venue |
| `verified_audit` | Checked by Samoon, a partner or a certified auditor, with a date |
| `sensor_status` | Live operational status, e.g. "elevator reported running" |
| `user_reported` | Visitor report, moderated, with time decay |

**Rule:** sensor data is never proof of accessibility. It only reports the *current status* of a feature already declared or verified.

### 7.3 Accessibility-aware navigation (Phase 4)
- Outdoor: hand off to an external routing provider with wheelchair profiles where available (OpenStreetMap-based routers such as OpenRouteService support this).
- Indoor: a graph built from `Floor` / `Area` plus new edges (doors, ramps, elevators, stairs). Edges are filtered by the user's needs and by the live status of elevators.
- Extend `day_route` to plan step-free outings and to warn about temporary disruptions.
- Needs are a **set of independent preferences** (avoid stairs, needs elevator, prefers quiet, prefers low light, avoids crowds, needs seating), not one "disabled" profile.

### 7.4 Sensory and environmental information
Public, aggregate indicators such as "usually quiet 14:00–17:00", "currently busy" or "bright lighting". They are shown as ranges and trends with the time of the last update, never as medical advice.

### 7.5 Privacy of accessibility preferences
Preferences can reveal health information (special-category data under GDPR Art. 9). They are therefore **stored on the device by default**, synced only with explicit opt-in consent, never shared with venues without the user's action, and never used for advertising.

---

## 8. Unified Data Architecture

### 8.1 Conceptual model (future entities marked ✱)

```mermaid
erDiagram
  TENANT ||--o{ BRANCH : owns
  BRANCH ||--o{ FLOOR : has
  FLOOR ||--o{ AREA : contains
  BRANCH ||--o| SITE_LINK : "located in ✱"
  SITE ||--o{ BUILDING : "✱"
  BUILDING ||--o{ FLOOR : "✱ shared floors"
  AREA ||--o{ DEVICE_PLACEMENT : "✱"
  DEVICE ||--o{ DEVICE_PLACEMENT : "✱"
  DEVICE ||--o{ SENSOR : "✱"
  SENSOR ||--o{ MEASUREMENT : "✱ time-series"
  SENSOR ||--o{ CALIBRATION : "✱"
  AREA ||--o{ ENV_EVENT : "✱ alerts"
  BRANCH ||--o{ ACCESS_FEATURE : "✱"
  AREA ||--o{ ACCESS_FEATURE : "✱"
  ACCESS_FEATURE ||--o{ ACCESS_EVIDENCE : "✱ source+verification"
  ACCESS_FEATURE }o--o| SENSOR : "✱ live status"
  BRANCH ||--o{ ORDER : has
  BRANCH ||--o{ RESERVATION : has
  BRANCH ||--o{ BRANCH_DAY_STATS : has
  AREA ||--o{ AREA_HOUR_STATS : "✱ aggregated telemetry"
```

`SITE` and `BUILDING` are needed because a shopping mall or medical building contains many tenants. Elevators and corridors belong to the building, not to one business.

### 8.2 Monolith vs. separate components

| Component | Where | Why |
|---|---|---|
| Tenants, RBAC, menu, orders, bookings, loyalty, reviews | **Monolith** | Transactional, strongly related data |
| Device registry, sites, zones, accessibility data, alert rules | **Monolith** (new apps `devices`, `sites`, `accessibility`) | Needs tenant/RBAC joins; low write volume |
| AI gateway (`ai.router`) | **Monolith** | Already there; keep one gateway |
| Analytics aggregates | **Monolith + Celery** | Already works at this scale |
| Telemetry ingestion | **Separate service when justified** (MQTT broker plus a small worker) | High-frequency writes must not hit Django request workers |
| Raw time-series | **TimescaleDB extension on PostgreSQL first**; a dedicated store only if needed | Same database technology, less operational load |
| Analytics warehouse | Later (Phase 5), if cross-tenant analytics need it | Avoid premature infrastructure |

### 8.3 Event-driven where it pays off
Domain events (`order.created`, `reservation.seated`, `device.offline`, `measurement.threshold_crossed`, `access_feature.status_changed`) go out through a small in-process event bus that hands work to Celery or Channels. The frontend `ROADMAP.md` already plans this (P1B.5, "Domain Event Contract Readiness"). Introduce an external broker such as Kafka only if more than one service needs to consume events.

---

## 9. Internationalization Strategy

**Already in place:** `fa`, `en` and `ar` catalogues (`src/i18n/language-registry.ts`); `country_code`, `time_zone` and `currency` per branch; a currencies app; AI routing per country; a branch-clock rule (times shown in the branch's zone, never the device's).

**Needed before entering Estonia or the EU:**
- Add `et` (Estonian) and confirm `en` coverage. Plan for `ru`, since Estonia has a large Russian-speaking population.
- Choose the calendar per locale: Jalali for `fa`, Gregorian elsewhere. Don't key it on language alone; make it a user and tenant setting.
- Country profiles: default currency (EUR), tax model (VAT rates per item category), receipt rules, legal pages, OTP and sign-in methods (email, passkeys, Smart-ID or Mobile-ID as options), and payment providers (Stripe, Montonio, Maksekeskus). These are adapters per country.
- Replace the `IRT` and `Asia/Tehran` defaults with defaults derived from the tenant's country.
- Number, date and address formats through `Intl`. Address schemas per country.
- Translations of accessibility vocabulary (use standard terms, e.g. from EN 17210, the EU standard for accessibility of the built environment).
- Data residency: host EU tenants in the EU.

---

## 10. Privacy and Security Strategy

*Technical recommendations, not legal advice. A formal GDPR assessment by qualified counsel is required before EU launch.*

| Topic | Current | Recommendation |
|---|---|---|
| Tenant isolation | Foreign key on each row, with scoping in querysets | Add a mandatory tenant-scoped manager and tests that try cross-tenant access; consider PostgreSQL row-level security for IoT tables |
| RBAC | `access` app with roles, overrides and a permission audit | Extend to device, accessibility and AI-assistant permissions |
| Audit log | Permission audit exists | A general audit log of sensitive actions (exports, deletions, assistant actions, device changes) |
| Encryption | HTTPS via Nginx and Let's Encrypt; Fernet for AI keys | Encryption at rest for the database and object storage; a key-management plan |
| Data subject rights | Not found | Self-service data export and erasure; retention jobs (Celery Beat already used for cleanup) |
| Consent | Not found | A consent registry for marketing, accessibility profile sync and analytics cookies |
| Minimisation | — | Store aggregates, not individuals, for occupancy; no video, biometrics or MAC-address tracking |
| Devices | — | Unique credentials per device, rotation, revocation, signed firmware, no default passwords (EU Cyber Resilience Act / ETSI EN 303 645) |
| Accessibility preferences | — | Treat as special-category data; on the device by default; explicit consent; never sold |
| AI | Keys encrypted | Data processing agreements with providers; EU-region providers for EU tenants; no training on tenant data; transparency obligations under the EU AI Act for chat assistants |

---

## 11. Five-Phase Development Roadmap

No dates are given on purpose. Each phase ends when its acceptance criteria are met.

### Phase 1: Stabilize, deploy and validate the existing platform

| Item | Detail |
|---|---|
| Business objective | Real tenants using Samoon daily; proof that the product fits the market |
| User value | Everything already built becomes usable |
| Features | Deploy the backlog (migrations in menu, orders, tenants, reservations, floorplans, access and more); configure FCM and SMTP keys; choose an SMS provider; fix and confirm the GapGPT provider issue; finish the CRM backend or remove the hidden tabs; connect the notification matrix to the backend |
| Foundational accessibility | Accessibility rules in shared components, the jsx-a11y lint plugin, axe in Playwright, global reduced-motion handling, focus states, a contrast audit |
| Foundational i18n | Defaults by country, a calendar setting, Estonian catalogue scaffolding |
| Technical | A staging environment matching production; migration rehearsal; backups and restore drill; Sentry alerting; more tests for wallet and settlement; update `ARCHITECTURE.md` |
| Dependencies | Server access, provider keys |
| Architecture changes | None structural |
| Data | Start keeping clean order, reservation and KDS history (the fuel for Phase 2) |
| Security and privacy | Pen-test the auth and tenant boundary; data export and erasure endpoints; retention policies |
| Risks | Migration failures on live data; money bugs in wallet and settlement |
| Complexity | Medium |
| Acceptance criteria | All pushed features deployed; zero pending migrations; key flows pass axe with no serious violations; documented restore |
| Success indicators | Active tenants; weekly active businesses; orders and bookings per week; crash-free sessions; P95 API latency |

### Phase 2: AI-powered business intelligence

| Item | Detail |
|---|---|
| Business objective | A paid "Insights" tier; tenants keep using Samoon because it is useful |
| User value | Owners get answers and recommendations, not just charts |
| Features | Natural-language weekly summary; read-only business assistant; demand forecast by item and hour; KDS and order anomaly alerts; reservation peak and no-show prediction; report export; menu engineering once item cost is collected |
| Technical | A tool layer over analytics that respects permissions; prompt templates; evaluation set; cost metering per tenant within `ai.router` |
| Dependencies | Phase 1 data (ideally 3+ months); deployed analytics |
| Architecture changes | New `insights` app; LLM tool-calling; forecasting jobs on the heavy queue |
| Data | Item cost, optional shift schedule |
| Security and privacy | Assistant scoped by tenant and role; audit log of every answer's data access; no cross-tenant prompts |
| Risks | Hallucinated numbers, so answers must quote computed figures from tools, never free-generated text; AI cost |
| Complexity | Medium |
| Acceptance criteria | The assistant answers a benchmark of real owner questions with ≥95% numerical correctness; the forecast beats a naive baseline by a stated margin |
| Success indicators | Weekly assistant users; insight-to-action rate; Insights tier conversion; forecast error (MAPE) |

### Phase 3: IoT and smart-environment infrastructure

| Item | Detail |
|---|---|
| Business objective | Pilot with 2–5 venues; establish the sensor-data asset |
| User value | Venues see live occupancy, noise and comfort; customers see "how busy is it now" |
| Features | Device registry and claiming; support for 2–3 commercial sensor models plus one gateway; live dashboard; history; threshold alerts; device health; public "busy now / usually quiet" indicators |
| Technical | MQTT broker (e.g. Mosquitto or EMQX); ingestion worker; TimescaleDB; gateway store-and-forward; idempotent ingestion |
| Dependencies | `sites`/zones model linked to `floorplans`; hardware partners |
| Architecture changes | New apps `devices`, `sites`, `telemetry`; the ingestion service runs as a separate process |
| Data | Measurements, calibration, placements |
| Security and privacy | Per-device credentials, TLS, firmware signing; only non-imaging occupancy sensors |
| Risks | Hardware logistics, connectivity, calibration drift; venues reluctant to install |
| Complexity | High |
| Acceptance criteria | ≥99% of measurements delivered across a 24-hour network outage (gateway replay); alerts reach staff in under 60 seconds; a device can be revoked in one action |
| Success indicators | Devices online %; data completeness %; pilot venues renewing |

### Phase 4: Accessibility and inclusive intelligence

| Item | Detail |
|---|---|
| Business objective | A distinct, mission-driven product position; a route into public-sector and EU-funded partnerships |
| User value | Disabled people and others with specific needs can decide and plan visits independently |
| Features | Venue accessibility editor; verification workflow; user reports with moderation; filters in Discover by needs; accessible-menu standard; indoor step-free routing on floor plans; elevator status from Phase 3; voice-assisted search |
| Technical | `accessibility` app; routing graph; an external outdoor routing provider |
| Dependencies | Phase 1 WCAG foundation; Phase 3 status data (optional) |
| Architecture changes | New apps; extensions to `day_route` |
| Data | Accessibility features with evidence; preference sets stored on the device |
| Security and privacy | Special-category data controls; consent |
| Risks | Wrong data harming users, so source labels and freshness are mandatory; low venue participation |
| Complexity | Medium–High |
| Acceptance criteria | Co-design testing with disabled users and organisations; full WCAG 2.2 AA conformance report |
| Success indicators | % of venues with verified data; accessibility searches; user-reported accuracy; task-completion rate in usability tests |

### Phase 5: Intelligent connected environments

| Item | Detail |
|---|---|
| Business objective | A platform for multi-tenant buildings (malls, hospitals, campuses) |
| User value | Predictions and recommendations that combine sales, occupancy and accessibility |
| Features | Congestion forecasting; staffing tied to predicted occupancy; equipment maintenance indicators; automated workflows with human approval; building-level dashboards; partner APIs |
| Technical | Analytics warehouse if needed; open API and webhooks; standards such as BACnet/Modbus through gateways and Brick schema metadata |
| Dependencies | Phases 2–4 producing reliable data |
| Risks | Scope creep; integration cost |
| Complexity | High |
| Acceptance criteria | At least one building-level customer in production |
| Success indicators | Revenue per site; prediction accuracy; number of automated actions approved by staff |

### 11.1 Prioritised feature list

1. Deploy the backlog and zero pending migrations
2. Provider keys (FCM, SMTP, SMS)
3. WCAG foundation in shared components with automated checks
4. Data export, erasure and retention
5. Country profiles (currency, calendar, tax) and Estonian locale scaffolding
6. Weekly AI summary (the cheapest visible AI win)
7. Read-only business assistant
8. Demand forecast
9. Accessibility data model and editor (can start in parallel with 6–8, since it needs no IoT)
10. Device registry and ingestion pilot
11. Public occupancy indicators
12. Indoor accessible routing
13. Combined intelligence

---

## 12. Technical Dependencies

```mermaid
flowchart TD
  P1[Phase 1 deploy + data] --> P2[AI BI]
  P1 --> A11yF[WCAG foundation]
  A11yF --> P4[Accessibility intelligence]
  P1 --> SITES[Sites/zones model]
  SITES --> P3[IoT]
  SITES --> P4
  P3 -->|live status optional| P4
  P2 --> P5[Connected environments]
  P3 --> P5
  P4 --> P5
```

## 13. Major Risks and Mitigation

| Risk | Impact | Mitigation |
|---|---|---|
| Deployment backlog keeps growing | Features never validated | Freeze new features until Phase 1 is done; rehearse migrations on staging |
| Spreading effort across too many domains | Nothing finished | Strict phase gates; IoT starts only after Phase 1 succeeds |
| Wrong accessibility information | Harm to users, reputation | Source and verification labels, freshness dates, reporting button |
| Privacy breach or cross-tenant leak | Legal and trust damage | Isolation tests, row-level security for new tables, audit log, external pen-test |
| AI states wrong numbers | Bad decisions | Numbers come from tools; evaluation set; show sources |
| Hardware dependency | Delays | Off-the-shelf sensors first; vendor-agnostic adapters |
| Safety-critical equipment | Liability | Read-only, authorized interfaces only; written in contracts |
| Iran-specific infrastructure (payments, SMS, sanctions on providers) | Blocks EU expansion | Payment and SMS adapters per country; separate EU hosting |
| Small team | Throughput | Reuse the stack; avoid microservices; buy rather than build for brokers and routing |

## 14. Business and Product Opportunities
- **Tiered SaaS:** Core (operations), Insights (AI), Environment (IoT add-on per device and month), Inclusive (accessibility verification badge).
- **Marketplace commission** (already modelled in settlement).
- **Accessibility verification service** for venues and municipalities, with a public "verified accessible" badge.
- **Aggregated, anonymised venue intelligence** for city planners and tourism boards.
- **EU alignment:** the European Accessibility Act (in force since June 2025) drives demand for accessible digital services. Smart-city and inclusion grants and programmes are a fit. Estonia's digital ecosystem suits piloting.

## 15. Suggested Success Metrics

| Layer | Metrics |
|---|---|
| Business | Paying tenants, MRR, churn, net revenue retention, ARPU per tier |
| Product | Weekly active businesses, orders and bookings per tenant, feature adoption |
| AI | Assistant weekly users, answer accuracy, forecast MAPE, AI cost per tenant |
| IoT | Devices online, data completeness, alert latency, false-alert rate |
| Accessibility | WCAG violations (axe) per release, % of venues with verified data, task success in usability tests with disabled users |
| Reliability | Uptime, P95 latency, deployment frequency, change failure rate |
| Trust | Data-subject requests handled within SLA, security incidents |

## 16. Recommended Immediate Next Steps
1. Write a deployment runbook and deploy the entire pushed backlog to staging, then production.
2. Configure FCM and SMTP; choose an SMS provider; confirm the GapGPT failure cause.
3. Add `eslint-plugin-jsx-a11y`, axe Playwright tests and global reduced-motion handling; fix the shared components.
4. Replace hardcoded `IRT` and `Asia/Tehran` defaults with country-profile defaults; add a calendar setting.
5. Build data export and erasure endpoints plus retention jobs.
6. Update `ARCHITECTURE.md` (multi-tenant reality) and refresh `TECHNICAL_DEBT.md`.
7. Write an architecture decision record for: TimescaleDB, MQTT broker choice, `sites` model, and the accessibility evidence model. Decide these now; build them later.
8. Prepare the Startup Visa evidence: this roadmap, test counts, a deployed demo and pilot letters of intent.

**Decide now:** tenant-scoped base manager; country-profile pattern; accessibility evidence model shape; AI only through `ai.router`; monitoring-only IoT policy.
**Postpone deliberately:** a separate analytics warehouse, Kafka, microservices, custom hardware, mobile native apps, automated control actions.

## 17. Current vs Future Capabilities Matrix

| Capability | Today | Future phase |
|---|---|---|
| Multi-tenant business management | ✅ Implemented and tested | 1 (deploy) |
| Digital menu, ordering, KDS | ✅ Implemented, partly not deployed | 1 |
| Reservations and floor plans | ✅ Implemented, not deployed | 1 |
| Appointments, loyalty, reviews, day route | ✅ Implemented, lightly tested, not deployed | 1 |
| Wallet and settlement | ✅ Implemented, lightly tested | 1 (more tests) |
| Analytics (descriptive) | ✅ Implemented, not deployed | 1 |
| AI menu import | ✅ Implemented, provider issue open | 1 |
| Push and email notifications | 🟡 Built, keys missing | 1 |
| SMS OTP | ⬜ Planned | 1 |
| WCAG 2.2 AA | 🟡 Partial | 1 → 4 |
| GDPR tooling | ⬜ Not found | 1 |
| Multi-country (EUR, Estonian, VAT) | 🟡 Fields exist | 1 → 2 |
| AI summaries and assistant | ⬜ Proposed | 2 |
| Forecasting and anomaly detection | ⬜ Proposed | 2 |
| Device registry and telemetry | ⬜ Proposed | 3 |
| Occupancy, noise and light indicators | ⬜ Proposed | 3 |
| Elevator and escalator status (read-only) | ⬜ Proposed | 3 |
| Structured accessibility data | ⬜ Proposed | 4 |
| Accessible indoor and outdoor routing | ⬜ Proposed (floor-plan base exists) | 4 |
| Combined intelligence and building platform | ⬜ Proposed | 5 |
| Website builder | 🔒 Locked | Later |
