# Samoon: Future Technical Architecture

> **Document role:** this document covers *how* Samoon is built today and *how* it should evolve.
> - Strategy (what and why): [SAMOON_STRATEGIC_PRODUCT_VISION_AND_ROADMAP.md](SAMOON_STRATEGIC_PRODUCT_VISION_AND_ROADMAP.md).
> - Execution sequence: [SAMOON_MASTER_IMPLEMENTATION_ROADMAP.md](SAMOON_MASTER_IMPLEMENTATION_ROADMAP.md).
>
> **Revision 2, 2026-12-19.** Added in this revision: proprietary Gen 1 hardware (Samoon Hub and Samoon Sense); application-level delivery acknowledgement; a PostgreSQL-first storage decision; EU compliance.
>
> **Labels used throughout:**
> - ✅ **Verified**: exists in the repositories.
> - 🟡 **Partial**.
> - 📐 **Planned architecture**: recommended for build.
> - 🔭 **Future proposal**.
>
> **Hardware maturity is Concept.** Nothing in §5–7 exists yet.

---

## 1. Architecture Principles

1. **Evolve the monolith.** The Django backend stays the system of record. A component runs as its own process only when load or isolation proves the need. Telemetry ingestion is the only foreseeable case.
2. **Add no infrastructure without a measured reason.** That means no Kafka, no separate time-series database and no microservices until the data volumes in §8 require them.
3. **Monitoring, not control.** Samoon never sends commands to safety-related equipment.
4. **Privacy by design.** No raw audio, no cameras in Gen 1, aggregate occupancy only.
5. **Every telemetry message is either durably stored or still waiting on the Hub.** Nothing is lost silently.
6. **One AI gateway, and numbers come from tools.**
7. **Country-driven defaults.** No Iran-specific value may be hardcoded.

---

## 2. Current Platform (verified)

### 2.1 Runtime topology ✅

From `SamoonBackend/docker-compose.yml`: services `web`, `nginx`, `postgres`, `redis`, `redisinsight`, `celery`, `celery-heavy`, `celery-beat`.
From the frontend `docker-compose.yml`: Next.js `app` and `nginx`.

```mermaid
flowchart LR
  B[Browser / KDS screen] --> N[Nginx + Let's Encrypt]
  N -->|/| FE[Next.js 15 app]
  N -->|/api /ws| WEB[Django 6 + DRF + Channels<br/>Daphne/Gunicorn]
  WEB --> PG[(PostgreSQL)]
  WEB --> R[(Redis: cache, channel layer, broker)]
  WEB --> S3[(Object storage via boto3/django-storages)]
  R --> C1[celery default]
  R --> C2[celery-heavy: AI scans, big jobs]
  BEAT[celery-beat: 17 schedules] --> R
  C2 --> AI[AI providers]
  WEB --> FCM[FCM push - needs key]
  WEB --> SMTP[SMTP - needs EMAIL_HOST]
```

### 2.2 Evidence table

| Area | Status | Evidence |
|---|---|---|
| Framework | ✅ | `requirements.txt`: Django 6.0.5, DRF 3.17.1, simplejwt 5.5.1, drf-spectacular, channels 4.3.2, daphne, celery 5.4, redis 5.0.8, psycopg 3.2.9, boto3, django-storages, anthropic 2.18, pypdfium2, openpyxl |
| Database | ✅ PostgreSQL | `SmartRestaurant/settings.py` `ENGINE: django.db.backends.postgresql`. MySQL is not used. |
| Apps | ✅ 24 | access, accounts, addresses, ai, analytics, appointments, core, currencies, day_route, floorplans, loyalty, menu, notifications, orders, platform_settings, promotions, reservations, reviews, settlement, superadmin, tenants, uploads, wallet, website_builder |
| Tests | ✅ about 1,900 `def test_` | Largest: tenants about 417, access about 254, menu about 217, accounts about 152, orders about 135. Weakest relative to risk: settlement 13, loyalty 13, analytics 13, ai 9 |
| Auth | ✅ | JWT (simplejwt, access token 45 min, `settings.py:645`), `DEFAULT_AUTHENTICATION_CLASSES`/`DEFAULT_PERMISSION_CLASSES` (`settings.py:293–301`), secure cookies (`settings.py:127`), WebSocket auth middleware (`core/middleware/websocket_auth.py`) |
| Route protection (frontend) | ✅ | `src/middleware.ts` protects `/dashboard`, `/console`, `/platform-admin`, `/business`. This makes `TECHNICAL_DEBT.md` C-01 out of date. |
| RBAC | ✅ | `access/models/{role,permission,membership,permission_override,permission_audit}.py`; `access/services/rbac_bll.py: resolve_tenant_context`; `access/selectors/permission_dal.py: get_active_membership` |
| Tenant isolation | 🟡 | Shared schema with tenant/branch foreign keys. Scoping is done in each view (52 `get_queryset` overrides) through the RBAC service. There is **no mandatory tenant-scoped base manager** and no row-level security. |
| OTP | 🟡 | `accounts/services/otp_bll.py` → `code_delivery.deliver_code`: email is sent if `EMAIL_HOST` is set; **phone codes are only stored and read by an admin** (no SMS provider). |
| Push | 🟡 | `notifications/push.py` needs `FCM_SERVICE_ACCOUNT_JSON`/`_FILE`; `PushDevice` model |
| Realtime | ✅ | `core/ws/{consumers,groups,publisher,routing}.py` |
| Background jobs | ✅ | `CELERY_BEAT_SCHEDULE` with 17 entries (uploads, settlement, wallet, orders, reservations, appointments, analytics, discover facts, loyalty, menu import recovery, cleanup) |
| Analytics | ✅ | `analytics/models.py: BranchDayStats, ItemDayStats` |
| Physical model | ✅ | `floorplans/models.py: FloorPlan, Shape, Floor, Area` |
| Maps | ✅ | Frontend `leaflet` + `react-leaflet` |
| CSV / Excel | ✅ | `menu/api/views/branch_csv.py`, `settlement/services.py` |
| Locked features | ✅ | `WEBSITE_BUILDER_LOCKED` (`settings.py:125`) ↔ frontend `src/config/locked-features.ts` |
| i18n | 🟡 | Frontend `src/i18n/locales/{fa,en,ar}.json`; backend `TIME_ZONE='UTC'`, `BUSINESS_TIME_ZONE` default `Asia/Tehran`; branch `country_code`, `time_zone` (default `UTC`), `currency` (default `IRT`) in `tenants/models/place.py` |
| Privacy tooling | ❌ | No export, erasure or consent code found |
| Frontend mock mode | ✅ | `src/config/mock-data.ts`. Useful for demos, but a risk if left on in production. |

### 2.3 Technical debt relevant to the future

| Item | Severity | Note |
|---|---|---|
| Undeployed backlog with many pending migrations | Critical | Rehearse on staging first |
| Phone OTP not delivered | Critical (for production) | Needs an SMS provider per country, and email/passkey as alternatives |
| No mandatory tenant scoping | High | Must be fixed before IoT and accessibility tables are added |
| Thin tests on money, AI and analytics | High | |
| No AI usage ledger | Medium | Blocks AI monetization |
| `ARCHITECTURE.md` says "single-tenant" | Low | Documentation drift |

---

## 3. Target Architecture Overview 📐/🔭

```mermaid
flowchart TB
  subgraph Venue["Venue (hospitality)"]
    SENSE1[Samoon Sense] -->|local link| HUB[Samoon Hub<br/>durable queue]
    SENSE2[Samoon Sense] --> HUB
  end
  HUB -->|HTTPS batch, mTLS<br/>app-level ACK| ING
  subgraph Cloud["Samoon Cloud"]
    ING[Telemetry ingestion<br/>separate process] --> PG[(PostgreSQL<br/>partitioned measurements)]
    ING --> R[(Redis)]
    R --> WS[Channels live dashboard]
    R --> ALERT[Celery alert evaluator]
    DJ[Django monolith<br/>devices · sites · accessibility · insights · privacy]
    DJ --- PG
    AGG[Celery aggregation → AreaHourStats] --> PG
    INS[insights: assistant + forecasting] --> GW[ai.router gateway]
  end
  FE[Next.js: console · environment dashboard · discovery] --> DJ
  FE --> WS
```

---

## 4. AI Architecture

### 4.1 Verified ✅
- `ai/models.py: AIProvider`: kind, URL, Fernet-encrypted key, country routing, transcription flag, `cost_per_image`.
- `ai/router.py`: `providers_for(country_code)`, `run(images, instructions, schema, max_output_tokens)` with fallback in order (`NoProviderAnswered` if none answers), `transcribe(...)`.
- `ai/engines/{base,anthropic_engine,openai_compatible}.py`; `ai/secrets.py`; superuser API (`ai/api.py`: list, edit, test providers, providers per country).
- Celery heavy queue; `menu.tasks.recover_stuck_menu_imports`.

### 4.2 Planned 📐
| Addition | Purpose |
|---|---|
| Text and tool-calling mode in `ai.router` | Assistant and summaries |
| `AIUsage` ledger (tenant, feature, provider, tokens or images, cost, latency, outcome) | Billing, quotas, fallback-rate KPI |
| Quotas per tenant and plan, plus a hard cost cap per day | Cost control |
| `insights` app: tools, prompts, forecasts | Business intelligence |
| Evaluation suite run in CI on seeded data | Quality gate |

### 4.3 Assistant design 📐
```mermaid
sequenceDiagram
  participant U as Manager
  participant API as insights API
  participant O as Orchestrator
  participant M as Model via ai.router
  participant T as Tool (Python)
  U->>API: "Why were Tuesday sales low?"
  API->>O: user, tenant, role
  O->>M: question + allowed tool schemas only
  M-->>O: call sales_by_period(branch, range)
  O->>T: execute with (user, tenant) → RBAC check
  T-->>O: numbers (from ORM / analytics)
  O->>M: tool result
  M-->>O: explanation that cites tool numbers
  O->>O: validate: every number in answer appears in tool output
  O-->>U: answer + sources
  O->>O: log AIUsage + tool calls
```

**Tools:**
- available from the start: `sales_by_period`, `top_products`, `order_stats`, `reservation_stats`, `kds_delays`
- added with IoT: `environment_trends`, `device_health`, `alert_history`

All tools are read-only.

**Safeguards:**
- Tenant id comes from the session, never from the model.
- Tool allow-list per role.
- User text and retrieved text are treated as data, never as instructions.
- No write tools in the first version.
- Output check that every number in the answer appears in tool output.
- Rate limits and cost caps.
- No cross-tenant context.
- EU tenants are routed to EU-hosted providers where available.

### 4.4 Combined AI + IoT 🔭
Hourly aggregates (`AreaHourStats`) are joined with `BranchDayStats` and order and reservation data per area and hour. The output is descriptive comparisons and correlations, always labelled as such, with sample sizes shown. No causal claims are made without a designed experiment.

---

## 5. Gen 1 Hardware: Samoon Hub and Samoon Sense 🔭 (Concept)

### 5.1 Preliminary PRD

| Item | Requirement |
|---|---|
| Use | Continuous indoor environment monitoring in hospitality spaces |
| Users | Venue owner and manager (dashboard), Samoon installer, Samoon support |
| Interaction | Standalone; no display; no required controls. A status LED and a recessed reset or pairing button are recommendations, not decided. |
| Non-goals | Building control; audio recording; speech processing; people identification |
| Market | EU |

### 5.2 Sense requirements

| ID | Requirement | Preliminary target [Assumption] |
|---|---|---|
| S-1 | Ambient light (lux) | ±10% |
| S-2 | Sound level, A-weighted (LAeq over the interval, LAmax, optionally LA10/LA90), **computed on the device** | ±2 dBA after calibration under defined conditions |
| S-3 | Temperature | ±0.5 °C |
| S-4 | Relative humidity | ±3 %RH |
| S-5 | Periodic sampling, configurable (e.g. 1 s internal, reported every 60 s) | — |
| S-6 | Timestamp per reading (synchronized clock, see §6.6) | — |
| S-7 | Unique message id `(device_id, boot_id, seq)` | — |
| S-8 | Calibration coefficients stored on the device and in the cloud, with version | — |
| S-9 | Self-diagnostics: sensor read errors, out-of-range values, microphone stuck or saturated | — |
| S-10 | **Privacy:** no raw audio leaves the acoustic subsystem's processing buffer; no audio storage; no speech or speaker features | Verified by firmware review and test |
| S-11 | Standalone enclosure; vents for temperature and humidity accuracy (heat from the electronics must be isolated); acoustic port | — |

### 5.3 Hub requirements

| ID | Requirement |
|---|---|
| H-1 | Ethernet + Wi-Fi; automatic failover |
| H-2 | **Persistent local queue** on flash, surviving power loss, with capacity for at least N days of all attached Sense devices [Assumption: N = 7 to be confirmed] |
| H-3 | Sense device management: pairing, inventory, configuration push |
| H-4 | Payload validation before queueing (schema, ranges) |
| H-5 | Secure cloud connection: mTLS with a unique device certificate |
| H-6 | Automatic retries with exponential backoff and jitter |
| H-7 | **Application-level acknowledgement:** a message is deleted only after the cloud confirms a durable commit (§6.3) |
| H-8 | Health reporting: uptime, queue depth, storage use, link status, RSSI, firmware version, Sense status |
| H-9 | Remote configuration, signed and versioned |
| H-10 | Secure OTA: signed images, A/B partitions, rollback on failed boot |
| H-11 | Secure boot; credentials stored in a secure element or protected storage |
| H-12 | Lite/Pro variants on **one** PCB and firmware platform, differing only in configuration [Recommendation] |

### 5.4 Unresolved hardware decisions

| Decision | Options (candidates, need engineering evaluation) |
|---|---|
| Sense ↔ Hub link | Wi-Fi (Sense joins the venue network or the Hub's own access point); BLE; IEEE 802.15.4/Thread; wired (RS-485 or PoE) |
| Sense power | Mains/USB-C; PoE; battery. A battery affects the noise duty cycle and brings in the EU Battery Regulation. |
| Hub compute | Microcontroller class (e.g. ESP32-family with Ethernet) vs Linux single-board class (e.g. i.MX / Raspberry Pi Compute Module class) |
| Candidate sensors | Light: e.g. VEML7700 / OPT3001 class. Temperature and humidity: e.g. SHT4x class. Microphone: MEMS PDM/I²S microphone of known sensitivity with on-device A-weighting filter |
| Radio certification | A pre-certified radio module (recommended, simplifies the RED assessment) vs a discrete design |

**All component names above are candidates only.** Nothing is selected, costed or certified.

---

## 6. IoT Communication and Reliability

### 6.1 Protocol decision 📐
- **Gen 1 telemetry upload: HTTPS batch POST with mutual TLS** [Recommendation].
  - Reason: the HTTP response is a natural application-level acknowledgement, sent after the database commits.
  - It needs no broker to operate in the pilot, and it passes through venue firewalls easily.
- **MQTT** (TLS, per-device ACL) is kept as an option for downlink configuration and real-time push, decided at the Hub architecture freeze.
- **If MQTT is used for uplink:** a PUBACK only means the broker received the message. The Hub must still wait for an application ack on `samoon/{device}/ack`, which the ingestion service publishes after the commit.

### 6.2 End-to-end path
Sense → Hub (validate, persist) → mTLS → ingestion (authenticate, validate, deduplicate) → PostgreSQL commit → ack → Redis (live) → aggregation → dashboard, AI and consumer indicators.

### 6.3 Delivery protocol 📐
```mermaid
sequenceDiagram
  participant S as Sense
  participant H as Hub (flash queue)
  participant I as Ingestion
  participant DB as PostgreSQL
  S->>H: reading {dev, boot, seq, ts, values}
  H->>H: validate + fsync to queue
  loop until queue empty
    H->>I: POST /iot/v1/batch [≤500 msgs] (mTLS)
    I->>I: verify cert ↔ device, schema, ranges, clock sanity
    I->>DB: INSERT ... ON CONFLICT (device_id, boot_id, seq) DO NOTHING; COMMIT
    I-->>H: 200 {committed:[ids], rejected:[{id, reason}]}
    H->>H: delete committed + rejected (rejected → local dead-letter log, reported in health)
  end
```

Delivery semantics:
- **At least once** from the Hub, **exactly once in storage** through the idempotency key.
- **Rejected** messages (invalid payloads) are stored in a cloud `TelemetryReject` table with the reason, so they are visible rather than silently dropped.

### 6.4 Failure scenarios

| Scenario | Behaviour |
|---|---|
| Internet outage | Hub queues; health shows "offline since"; replay in order on reconnect; the cloud marks the gap as *pending*, not *missing*, until the Hub is overdue beyond a threshold |
| Wi-Fi failure | Fail over to Ethernet (and back); a link event is logged |
| Ethernet failure | Fail over to Wi-Fi |
| Cloud outage | Same as an internet outage; the ingestion service returns 503 and the Hub backs off |
| Hub power loss | The queue is on flash, written with fsync before the Sense message is accepted; on boot, `boot_id` increments so sequence numbers stay unique |
| Delayed ack / timeout | The Hub resends; the database ignores the duplicate; the ack returns the already-committed ids |
| Duplicate telemetry | Removed by the `(device_id, boot_id, seq)` unique constraint; the duplicate rate is a KPI |
| Invalid payload | Rejected with a reason; counted; repeated rejections raise a device-health alert |
| Storage exhaustion on the Hub | Above a high-water mark, downsample (keep per-minute aggregates, drop per-second detail), emit a critical health event, and never block new aggregate data. The oldest raw data is dropped first and the drop is **recorded and reported** |
| Clock wrong | Messages with timestamps far from server time are flagged with quality `clock_suspect`, not dropped |

### 6.5 Heartbeat and data quality
- Hub heartbeat every 60 s (piggybacked on batches). Offline after K missed heartbeats (Celery Beat).
- Each measurement has a `quality` value: `ok`, `calibration_expired`, `clock_suspect`, `sensor_fault`, `backfilled`.

### 6.6 Time synchronization
- The Hub uses NTP (with a fallback server list) and gives time to Sense devices.
- Every batch carries the Hub's clock; ingestion computes the offset and records it.

---

## 7. Device Management, Provisioning and Security 📐

### 7.1 Data model (new apps `devices`, `telemetry`, `sites`)

| Entity | Key fields |
|---|---|
| `DeviceModel` | family (hub, sense), hardware revision, capabilities, supported firmware range |
| `Device` | serial, model, owner tenant, site, status (`manufactured` → `unclaimed` → `active` → `suspended` / `revoked` / `retired`), firmware version, last_seen_at |
| `DeviceCredential` | certificate fingerprint, issued_at, expires_at, revoked_at |
| `GatewayLink` | Sense ↔ Hub pairing history |
| `DevicePlacement` | device, area or zone, height, mounting notes, valid_from/valid_to |
| `Sensor` | device, kind (lux, sound_laeq, sound_lamax, temp, rh), unit, interval |
| `Calibration` | sensor, coefficients, reference instrument, conditions, performed_at, by, valid_until |
| `Measurement` | time, sensor, tenant, value, quality, `(device_id, boot_id, seq)` unique |
| `TelemetryReject` | raw payload hash, reason, received_at |
| `AlertRule` / `EnvEvent` | condition over window, severity, recipients / opened, acknowledged, closed |
| `FirmwareRelease` | version, signature, channel (dev/pilot/stable), rollout percentage |
| `AreaHourStats` | area, hour, LAeq avg/max, lux avg, temperature and humidity avg, completeness % |

Physical hierarchy: `Site → Building → BuildingLevel → Zone` 🔭 (needed for multi-tenant buildings). For a single venue, the existing ✅ `floorplans.Floor/Area` is enough: `DevicePlacement` points to `Area`.

### 7.2 Provisioning
1. **At manufacture** (Samoon station at the contract manufacturer): generate the key in the secure element, have Samoon's CA sign the certificate, record the serial and certificate in `Device` (`manufactured`), and do the factory calibration record for Sense.
2. **Install:** the installer scans the device QR (serial + claim code) in the console; the device becomes `unclaimed` → `active` for that tenant; its placement on the floor plan is set.
3. **Revoke:** the certificate is revoked, ingestion refuses the device at once, and the event is audit-logged.

### 7.3 Security (cybersecurity by design)
Secure boot · signed firmware (signing keys held only by Samoon, in an HSM or offline) · unique credentials per device and no default passwords · TLS 1.2+ / mTLS · encrypted storage of secrets · OTA with rollback · minimal exposed services (no open inbound ports on the Hub) · SBOM per release · vulnerability disclosure policy and handling process · defined support period · security logging. These align with ETSI EN 303 645 and the Cyber Resilience Act; applicability is to be confirmed by a specialist.

---

## 8. Data Storage Decision

**Gen 1 volume estimate [Assumption]:**
- One Sense reports 5 values per minute, which is 7,200 rows per day.
- Pilot: 10 venues × 3 Sense = about 216k rows per day, about 79M rows per year.
- Early commercial: 200 venues × 3 = about 4.3M rows per day.

**Decision 📐:** start with **plain PostgreSQL**, using declarative **monthly range partitioning** on `Measurement`, a BRIN index on time, a B-tree index on `(sensor_id, time)`, Celery-built hourly aggregates, and retention by dropping old partitions. This is adequate for the pilot and early commercial volume, and it adds no new component, backup method or hosting dependency.

**Reassess** at a gate (roadmap WP F-08) if:
- ingestion exceeds about 2–5M rows per day,
- aggregate queries exceed their latency targets, or
- storage cost grows too large.

The first candidate then is the **TimescaleDB extension**. It is still PostgreSQL, but it needs a hosting provider that supports it. Running it on the same server is an operational choice that needs a backup test.

**Retention [Recommendation, configurable]:** raw data 90 days; hourly 2 years; daily for the life of the contract; rejects 30 days.

---

## 9. Accessibility Data Architecture 🔭

| Entity | Fields |
|---|---|
| `AccessFeatureType` | code, value type, unit, i18n labels, mapping to standards (EN 17210, OSM `wheelchair=*`) |
| `AccessFeature` | branch, optional area or zone, type, current value, current status |
| `AccessEvidence` | feature, source (`business_declared`, `verified_audit`, `sensor_status`, `user_report`), value, scope, observed_at, confidence, verification status, verifier, expires_at, attachments |
| `AccessConflict` | feature, evidence ids, status (open / resolved), resolution note |
| `AccessDisruption` | feature, reason, from/to, source |
| `ModerationAction` | evidence, moderator, action, at |

**Resolution logic:**
- Score each piece of evidence as base trust by source × freshness decay × scope match.
- Recent negative reports (for example, "lift out of service") can override older positive evidence until it is reverified.
- Conflicts are shown to users ("reported differently on ⟨date⟩"), not hidden.
- Sensor evidence can only change the *operational status* of an existing feature.
- **Environmental readings (Sense) are shown as conditions, never as accessibility evidence.**

**Routing:** a node and edge graph built on `Area` / `Zone` (doors, ramps, lifts, stairs, with widths and gradients). Edges are filtered by the user's preference set and live disruptions, then searched with A*. Outdoor legs go to an external router with wheelchair profiles.

**Preferences:** stored locally by default; synced only with explicit consent (`ConsentRecord`); never shared with venues; never used for marketing.

---

## 10. Internationalization and EU Deployment 📐

| Hardcoded or Iran-specific today | Change |
|---|---|
| `currency` default `IRT` | Default from `CountryProfile` (EUR for EE/IT) |
| `BUSINESS_TIME_ZONE` default `Asia/Tehran` | From the branch's `time_zone`, which is required at creation |
| Jalali calendar in the UI | A `calendar` setting per user and tenant, separate from the locale |
| Phone OTP via an (absent) Iranian SMS | An `OtpProvider` interface per country; email OTP and passkeys (WebAuthn) as first-class options |
| Payments (wallet top-ups) | A `PaymentProvider` adapter per country (EU candidates: Stripe, Montonio, Maksekeskus); subscription billing is separate from the marketplace |
| No VAT model | VAT rate per item category and country; VAT-inclusive display rules |
| Single deployment | **EU region deployment** for EU tenants (separate database and storage); the tenant's region is recorded |
| Locales fa / en / ar | Add et, it, ru; the fallback chain must be complete |

`CountryProfile`: code, currency, time zone(s), calendar, VAT rules, OTP providers, payment providers, legal page set, data region, default language(s).

---

## 11. Privacy and Security Architecture 📐

| Control | Design |
|---|---|
| Tenant isolation | `TenantScopedManager` as the default manager on tenant-owned models; a CI test that calls every endpoint with a token from another tenant; PostgreSQL row-level security on `telemetry` and `accessibility` tables |
| RBAC | Extend `access` with `devices.view/manage`, `environment.view`, `insights.use`, `accessibility.manage` |
| Audit | A general `AuditEvent` (actor, tenant, action, object, ip, at), extending the existing `PermissionAudit` |
| Export and erasure | A per-app registry of exporter/anonymiser functions; Celery jobs; deadlines tracked |
| Consent | `ConsentRecord` (purpose, version, given/withdrawn) |
| Encryption | TLS everywhere; encryption at rest for the database volume and object storage; Fernet for application secrets (✅ already used for AI keys) |
| Device data | Environmental measurements are generally not personal data. Noise-level metrics without audio are low risk. Records that combine location and time with an identified user would become personal data, so keep them separate. |
| Security testing | Annual external penetration test; dependency scanning; SBOM; firmware security review before the pilot |

*These are technical recommendations, not legal determinations.*

---

## 12. Technical Dependencies

```mermaid
flowchart TD
  DEP[Deploy backlog + staging] --> SCOPE[Tenant-scoped manager + isolation tests]
  SCOPE --> DEV[devices / telemetry apps]
  SCOPE --> ACC[accessibility app]
  DEP --> LEDGER[AI usage ledger] --> ASSIST[Assistant]
  HWARCH[Hub architecture freeze] --> PROTO[Ingestion protocol v1]
  PROTO --> DEV
  DEV --> DASH[Environment dashboard]
  CAL[Calibration rig + method] --> PILOT[Hardware pilot]
  DASH --> PILOT
  EU[EU region + CountryProfile] --> PILOT
```

## 13. Technical Risks

| Risk | Mitigation |
|---|---|
| Temperature reads high because of electronics heat inside the enclosure | Thermal design, sensor placement, compensation during calibration |
| Noise accuracy (microphone tolerance, enclosure acoustics) | Calibration against a Class 1 or 2 reference sound level meter and calibrator; calibration per unit or per batch |
| Flash wear from the queue | Wear-levelled filesystem; write batching; endurance calculation |
| Sense ↔ Hub link unreliable in busy venues | Evaluate in a real venue during the engineering prototype stage |
| Migration failures on deployment | Staging rehearsal; backups; reversible migrations |
| Cross-tenant data leak | Mandatory scoping, tests, row-level security |
| AI cost overruns | Ledger, quotas, caps |

## 14. Implementation Priorities (technical)

1. Deploy the backlog; staging; backups and restore drill.
2. OTP delivery (email now; per-country SMS; passkeys).
3. Tenant-scoped manager and isolation test suite.
4. `CountryProfile` and EU region readiness.
5. AI usage ledger, then the assistant.
6. Ingestion protocol v1 spec; `devices`/`telemetry` apps against a **software Hub simulator**, before any hardware exists.
7. Environment dashboard on simulated data.
8. Accessibility evidence model.

## 15. Architecture Decision Records

| ADR | Decision | Status |
|---|---|---|
| 001 | Telemetry storage: PostgreSQL partitions first; TimescaleDB only at the volume gate | Recommended |
| 002 | Gen 1 uplink: HTTPS batch with mTLS and an application ack; MQTT optional | Recommended; confirm at Hub freeze |
| 003 | Ack after durable commit; idempotency key `(device, boot, seq)` | Recommended |
| 004 | Monitoring only; no control of safety-related equipment | **Confirmed principle** |
| 005 | No raw audio; acoustic metrics computed on the device | **Confirmed** (Gen 1 requirement) |
| 006 | Accessibility evidence with freshness- and context-based resolution | Recommended |
| 007 | All AI through `ai.router`; numbers from tools | Recommended |
| 008 | Mandatory tenant scoping; row-level security on new high-volume tables | Recommended |
| 009 | `CountryProfile` defaults; no hardcoded Iran values | Recommended |
| 010 | One Hub hardware platform for Lite and Pro | Recommended |

## 16. Explicitly Postponed (technical)
Kafka or another event bus, microservices beyond telemetry ingestion, a separate data warehouse, native mobile apps, autonomous control actions, cross-tenant model training, and development of the Flow, Facility and Access families before the Gen 1 pilot gate.
