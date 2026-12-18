# Samoon: Future Technical Architecture

> Companion to [SAMOON_STRATEGIC_PRODUCT_VISION_AND_ROADMAP.md](SAMOON_STRATEGIC_PRODUCT_VISION_AND_ROADMAP.md).
> **Everything here is a proposal** unless it is marked *(exists)*. The intent is to extend the current Django 6 + PostgreSQL + Celery + Channels backend (`SamoonBackend`) and the Next.js frontend (`samoon_Q`), not to replace them.

---

## 1. Target System Overview

```mermaid
flowchart TB
  subgraph Clients
    WEB[Next.js web - customer + console]
    KDS[Kitchen screens]
    PUB[Public API / partners ✱]
  end
  subgraph Edge
    GW[Edge gateways ✱]
    DEV[Sensors ✱]
  end
  NGINX[Nginx]
  subgraph Core["Django monolith (exists, extended)"]
    API[DRF API]
    WSO[Channels WS]
    APPS[tenants · access · menu · orders · reservations · floorplans · analytics · ai ...]
    NEW[devices ✱ · sites ✱ · accessibility ✱ · insights ✱ · privacy ✱]
  end
  subgraph Async
    CEL[Celery default + heavy]
    BEAT[Celery Beat]
  end
  subgraph Telemetry["Telemetry path ✱ (separate processes)"]
    MQ[MQTT broker]
    ING[Ingestion worker]
  end
  PG[(PostgreSQL)]
  TSDB[(TimescaleDB hypertables ✱)]
  RD[(Redis)]
  S3[(Object storage)]
  LLM[AI providers via ai.router]

  WEB --> NGINX --> API
  WEB --> NGINX --> WSO
  KDS --> WSO
  PUB --> NGINX
  DEV --> GW --> MQ --> ING
  ING --> TSDB
  ING --> RD
  API --> PG
  API --> S3
  CEL --> PG
  CEL --> TSDB
  CEL --> LLM
  RD --> WSO
  APPS --- NEW
```

✱ = proposed. TimescaleDB is a PostgreSQL extension, so it can run in the existing database server at first.

---

## 2. AI Architecture

### 2.1 Existing *(exists)*
- `ai/models.py: AIProvider`: kind, URL, encrypted key, country routing, transcription capability.
- `ai/router.py`: `providers_for(country_code)`, `run(...)` with an image and JSON-schema contract, fallback until one provider answers (`NoProviderAnswered` if none does), `transcribe(...)`.
- `ai/engines/`: `anthropic_engine.py`, `openai_compatible.py`, `base.py`.
- `ai/secrets.py`: Fernet encryption of keys.

### 2.2 Proposed extensions
```mermaid
flowchart LR
  UI[Console assistant panel] --> IAPI[insights API]
  IAPI --> ORCH[Assistant orchestrator]
  ORCH -->|tool calls| TOOLS[Read-only tools<br/>sales_by_period · top_items · kds_delays · bookings_forecast]
  TOOLS --> PERM[access RBAC check + tenant scope]
  PERM --> DATA[(analytics tables / ORM)]
  ORCH --> ROUTER[ai.router - text/tool mode ✱]
  ROUTER --> P1[Provider A]
  ROUTER --> P2[Provider B]
  ORCH --> AUD[AI audit log ✱]
```

- Add a **text and tool-calling mode** to `ai.router`, next to the existing image→JSON mode.
- Add **usage metering**: an `AIUsage` record (tenant, feature, provider, tokens, cost) for billing and limits.
- Each **tool** is a Python function that receives `(user, tenant, params)`, checks permissions, and returns numbers. The model writes the explanation only. It never invents figures.
- **Forecasting** lives in a new `insights` app as Celery heavy jobs. Start with seasonal baselines (day of week × hour, with holidays from the Jalali or Gregorian calendar of the tenant's country). Store results in `ItemForecast(branch, item, ts_bucket, yhat, lo, hi)`.
- **Evaluation:** a fixed set of questions with expected answers per release, run in CI against a seeded SQLite or PostgreSQL fixture (the backend test pattern already supports this).

---

## 3. Sites, Zones and the Physical Model

The `floorplans` app *(exists)* has `FloorPlan`, `Shape`, `Floor` and `Area`, all owned by a branch. Proposal:

```mermaid
erDiagram
  SITE ||--o{ BUILDING : has
  BUILDING ||--o{ BUILDING_LEVEL : has
  BUILDING_LEVEL ||--o{ ZONE : contains
  BRANCH }o--o| BUILDING : "located in"
  FLOOR }o--o| BUILDING_LEVEL : "maps to"
  AREA }o--o| ZONE : "maps to"
  ZONE ||--o{ ROUTE_NODE : has
  ROUTE_NODE ||--o{ ROUTE_EDGE : from
  ROUTE_EDGE }o--o| ACCESS_FEATURE : "e.g. elevator, ramp, stairs"
```

- `sites.Site` (address, geo-point, country, time zone, operator tenant or none).
- `sites.Building`, `sites.BuildingLevel`, `sites.Zone` (polygon or reference to an `Area`).
- A single business needs none of this. Its existing `Floor` / `Area` stay valid. `Site` is optional and used only when several tenants share infrastructure.
- Shared assets (a mall elevator) belong to the **site operator**, and their status is shared read-only with linked branches.

---

## 4. IoT Architecture

### 4.1 Data model (new `devices` and `telemetry` apps)

| Entity | Key fields |
|---|---|
| `DeviceModel` | manufacturer, model, protocol (`mqtt`, `http`, `vendor_cloud`), capabilities |
| `Device` | serial, owner tenant, site, status (`unclaimed`, `active`, `suspended`, `revoked`), firmware version, last_seen_at, battery, signal strength |
| `DeviceCredential` | type (`x509`, `token`), fingerprint or hash, issued_at, expires_at, revoked_at |
| `DevicePlacement` | device, zone or area, valid_from, valid_to (keeps history when a device moves) |
| `Sensor` | device, kind (`occupancy`, `sound_dba`, `lux`, `temp`, `humidity`, `co2`, `equipment_state`), unit, sample interval |
| `Calibration` | sensor, offset, factor, method, performed_at, by |
| `Measurement` *(hypertable)* | time, sensor_id, tenant_id, value, quality flag, message_id (unique) |
| `AlertRule` | scope (sensor, zone or site), condition, window, severity, recipients |
| `EnvEvent` | rule, opened_at, closed_at, acknowledged_by |
| `AreaHourStats` | zone/area, hour, avg/max occupancy, p50/p90 dBA, avg lux (continuous aggregate) |

### 4.2 Ingestion flow

```mermaid
sequenceDiagram
  participant S as Sensor
  participant G as Gateway
  participant B as MQTT broker
  participant W as Ingestion worker
  participant T as TimescaleDB
  participant R as Redis
  participant C as Celery alert evaluator
  participant UI as Console (Channels)
  S->>G: reading
  G->>G: append to local disk queue (store-and-forward)
  G->>B: publish samoon/{tenant}/{device}/telemetry (QoS 1, TLS, msg_id)
  B->>W: deliver
  W->>W: authenticate topic ↔ device credential, validate schema, apply calibration
  W->>T: INSERT ... ON CONFLICT (message_id) DO NOTHING
  W->>R: publish latest value
  W-->>B: ack
  G->>G: delete acked messages from queue
  R->>UI: live update
  R->>C: threshold check
  C->>UI: alert + notification (FCM/email)
```

- **No silent loss:** the gateway deletes a message only after the broker acknowledges it (QoS 1). The worker acknowledges only after the database insert. A unique `message_id` makes replays safe. Gaps are detected (missing sequence numbers) and recorded as data-quality events.
- **Third-party clouds:** a webhook endpoint per vendor (`/api/iot/ingest/{vendor}`) with HMAC signature verification, mapped through an adapter into the same internal measurement format.
- **HTTPS batch upload** for devices without MQTT: `POST` a signed batch of up to N readings.

### 4.3 Provisioning
1. The device ships with a factory identity (serial plus key, or a certificate).
2. A venue admin enters a **claim code** in the console. The device moves from `unclaimed` to the tenant.
3. The backend issues operational credentials. The gateway receives its topic permissions (the broker ACL allows only `samoon/{tenant}/{device}/#`).
4. Revocation removes the credential and the broker ACL immediately.

### 4.4 Device health, firmware and configuration
- A heartbeat every N minutes. A Celery Beat job marks a device `offline` after K missed heartbeats and raises `device.offline`.
- Configuration (sample rates, thresholds) is pulled by the device from a signed config document, with a version number.
- Firmware: Samoon only tracks versions and, for its own reference kit, publishes **signed** images. The device verifies the signature before installing. Updates roll out in stages.

### 4.5 Retention

| Data | Retention (default, configurable per tenant) |
|---|---|
| Raw measurements | 30–90 days |
| Hourly aggregates | 2 years |
| Daily aggregates | Indefinite, or as long as the contract lasts |
| Alerts and events | 2 years |

TimescaleDB retention policies and continuous aggregates handle this. A Celery Beat job checks the policies.

### 4.6 Safety boundary for elevators and escalators
- Only **read** interfaces: the building management system (BACnet/Modbus read-only through the gateway), the manufacturer's remote-monitoring API, or a non-intrusive sensor (vibration or current clamp) that does not connect to the controller.
- No write functions exist in code for equipment devices. The capability is simply not modelled.
- Any status derived from a sensor is labelled "reported" with a timestamp. Stale readings (older than X minutes) show "status unknown".

### 4.7 When to separate the ingestion service
Start with the ingestion worker as a separate **process** in the same repository (a Django management command or a lightweight Python service that shares the models). Move it to its own deployment and repository only when telemetry volume or release cadence make that necessary.

---

## 5. Accessibility Data Architecture (new `accessibility` app)

| Entity | Key fields |
|---|---|
| `AccessFeatureType` | code (`step_free_entrance`, `elevator`, `accessible_wc`, `door_width`, `hearing_loop`, `quiet_hours` ...), value type, unit, i18n labels, mapping to a standard (e.g. EN 17210 or the OSM `wheelchair=*` tags) |
| `AccessFeature` | branch, area or zone (optional), type, value, `current_status` |
| `AccessEvidence` | feature, source (`business_declared`, `verified_audit`, `sensor_status`, `user_reported`), verified_by, verified_at, photo, expires_at |
| `AccessDisruption` | feature, reason, starts_at, ends_at, source |
| `UserReport` | feature, reporter (optional), text, moderation status |

**Display rule:** the strongest valid evidence wins (audit > business > user). Sensor evidence only changes `current_status`, never whether a feature exists. Every value is shown with its source and date.

**Preference sets:** stored on the device (browser storage or the app) by default:
```json
{ "avoid_stairs": true, "needs_elevator": true, "prefers_quiet": true, "max_crowd": "medium" }
```
They are synced to the server only with explicit consent. They are never sent to venues.

**Routing:** build the graph from `ROUTE_NODE` and `ROUTE_EDGE`, with edge attributes (`stairs`, `ramp_gradient`, `elevator_feature_id`, `width_cm`). Filter edges by preferences and live status, then run Dijkstra or A*. Outdoor legs go to an external router with a wheelchair profile.

---

## 6. Privacy Engineering (new `privacy` app)
- `DataExportRequest` and `ErasureRequest` with Celery jobs that walk a **registry** listing, per app, how to export and erase or anonymise its data.
- `ConsentRecord` (user, purpose, version, given_at, withdrawn_at).
- `AuditEvent` (actor, tenant, action, object, ip, at). Generalises the existing `access` permission audit.
- Tenant isolation: a `TenantScopedManager` that must be used by default, plus a test suite that tries cross-tenant reads on every endpoint. PostgreSQL row-level security for `telemetry` and `accessibility` tables.
- Occupancy data is stored only as counts per zone. No identifiers such as MAC addresses, faces or phone IDs.

---

## 7. Internationalization Architecture
- `CountryProfile` (code, default currency, default time zone, calendar, VAT rules, OTP method, payment adapters, legal-page set, data region).
- When a tenant is created, defaults come from its country profile instead of the hardcoded `IRT` and `Asia/Tehran`.
- Frontend: add a `calendar` setting separate from `locale`; read the text direction from the language registry *(exists)*; add `et`, and optionally `ru`.
- Payment and SMS adapters share one interface, with one implementation per provider and selection by country.

---

## 8. Integration Surface
- **Public API** (versioned `/api/v2/public/`) with OAuth2 client credentials for partners: venue info, accessibility features, live occupancy indicators.
- **Webhooks** out: `order.*`, `reservation.*`, `env_event.*`, `access_feature.status_changed`.
- **Standards:** OpenAPI (drf-spectacular already exists); Brick schema metadata for building data; OSM tag mapping for accessibility; MQTT 3.1.1/5.

---

## 9. Architecture Decision Records to Write Now

| ADR | Proposed decision |
|---|---|
| 001 Time-series store | TimescaleDB on the existing PostgreSQL |
| 002 Telemetry protocol | MQTT over TLS as primary; HTTPS batch and vendor webhooks as secondary |
| 003 Broker | Managed or self-hosted Mosquitto or EMQX; choose after a pilot load test |
| 004 Monitoring-only IoT | No control actions on safety-critical equipment |
| 005 Accessibility evidence model | Source + verification + expiry on every attribute |
| 006 AI gateway | All AI calls go through `ai.router`; tools return numbers |
| 007 Tenant scoping | Mandatory scoped manager; row-level security on new high-volume tables |
| 008 Country profiles | Defaults per country; no hardcoded Iran values |

## 10. Explicitly Postponed
Kafka or other event brokers, microservices beyond telemetry ingestion, a separate data warehouse, custom hardware manufacturing, native mobile apps, autonomous control actions, cross-tenant ML training.
