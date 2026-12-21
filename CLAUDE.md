# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

Four services exist besides `product-service`: `user-service` (Rust/axum — register, login, profile, list; publishes
`UserCreated` + `UserLoggedIn` through the outbox; consumes `booking.events` in group `user-service-booking-events` to
earn and revoke membership stars and to decide star redemptions, answering `StarsRedeemed` / `StarRedemptionRejected` on
`membership.events` through the outbox; consumes `event.events` in group `user-service-event-events` to queue an email to
each ticket holder of a rescheduled event and withdraw pending ones on a newer reschedule or a cancel; sends queued `email_notifications` through a `Mailer` port from a dispatcher loop
that claims up to `EMAIL_DISPATCH_BATCH` (20) due emails every `EMAIL_DISPATCH_INTERVAL` (30 s) under an
`EMAIL_CLAIM_LEASE_SECS` (600) lease, sends each outside any transaction, retries transient failures with backoff and
gives up after 10 attempts; with no SMTP configured the log-only mailer logs the id and kind and marks the email
`skipped`, and an address or body is never logged or stored in `last_error`), `event-service` (Go — events + seat reads,
paginated; reserves seats for the saga), `booking-service` (Rust/axum — creates a pending
booking, then holds or cancels it from `SeatReserved` / `SeatReservationFailed`, lets the owner
confirm a held one within 10 minutes, reaps stale pending ones and expired holds, lets the owner cancel, caps one user at 10 seats per event, and lets the admins in `BOOKING_ADMIN_USER_IDS` list and read any booking and summarise an event's bookings), and `analytics-service` (Go — consumes `user.events` into read models). Each has
its own `go.mod` / `Cargo.toml` — build/lint per service (`go build ./...` + `go vet` +
`gofmt` for Go; `cargo build` + `cargo clippy -- -D warnings` + `cargo fmt` for Rust). Every
lock file (`go.sum`, `Cargo.lock`, `package-lock.json`) is committed, and images build with
`cargo build --locked` and `npm ci`. The whole stack runs via `docker-compose.yml` (Kong, a
Postgres per service, single-node Kafka, Kafka Connect + Debezium). `booking-service` and
`event-service` together run the seat-reservation saga (`docs/sagas/seat-reservation.md`).

`product-service` (NestJS 12 / TypeORM 1.1 / Postgres, `services/product-service`) is the first
Node service: the food/drink/add-on catalog, per-event menu and stock, and product orders placed against
a confirmed booking (`docs/sagas/product-order.md`). It consumes `BookingConfirmed` / `BookingCancelled`
into a local `booking_refs` projection (one Nest Kafka consumer group,
`product-service-booking-events`, with manual commit, capped retry and a `booking.events.dlq`), and
publishes `ProductOrderPlaced` / `ProductOrderCancelled` through the outbox to `product_order.events`,
which analytics-service projects into `product_order_outcomes`. Build/lint per service with
`npm run build`, `npm run lint` (oxlint), `npm run format:check` (prettier) and `npm run typecheck`;
tests via `scripts/run-tests.sh [unit|integration|component] product`.

## Architecture (as defined by the gateway)

This is a ticket booking platform split into independent microservices, fronted by a single
Kong Gateway (`kong/kong.yml`, declarative config format `3.0`). The gateway is the source of
truth for how services are named, routed, and secured — check it before adding or renaming a
service.

Planned services, each expected to be its own deployable unit reachable at
`http://<service-name>:<port>` from the gateway:

| Service | Port | Routes | Auth / limits |
|---|---|---|---|
| `user-service` | 8081 | `/api/v1/auth` (60 req/min), `/api/v1/users` (100 req/min), `/api/v1/membership` (100 req/min) | `/api/v1/users` and `/api/v1/membership` require JWT (`exp` claim verified); a user reads only their own record, the list and other records need `USER_ADMIN_USER_IDS`; membership reads are always the caller's own |
| `event-service` | 8082 | `/api/v1/events` — `GET` public (1000 req/min), `POST` JWT (60 req/min); `/api/v1/admin/events` JWT (300 req/min); creating events and every admin route also gated in-service by `EVENT_ADMIN_USER_IDS` | JWT (`exp` claim verified) on writes and admin routes, signature re-checked in-service |
| `booking-service` | 8083 | `/api/v1/bookings` (300 req/min), `/api/v1/admin/bookings` (600 req/min) | JWT (`exp` claim verified); the admin routes are also gated in-service by `BOOKING_ADMIN_USER_IDS` |
| `analytics-service` | 8084 | `/api/v1/analytics` (60 req/min) | JWT (`exp` claim verified), signature re-checked in-service; admins only (`ANALYTICS_ADMIN_USER_IDS`) |
| `product-service` | 8086 | `/api/v1/products` — `GET` public (600 req/min), `POST`/`PUT` JWT (60 req/min), `GET .../events/{id}/inventory` JWT (60 req/min); admin writes and that list also gated in-service by `PRODUCT_ADMIN_USER_IDS`; `/api/v1/product-orders` (300 req/min) | JWT (`exp` claim verified) on writes, the inventory list and all orders |
| `web` | 8080 | `/` (1200 req/min) — the static web app | none |

All routes use `strip_path: false`, so each service must handle the full `/api/v1/...` prefix
itself rather than expecting it stripped.

JWTs are RS256. Only `user-service` holds the private key (`JWT_PRIVATE_KEY_FILE`); every
service that checks tokens, and Kong, get the public key (`JWT_PUBLIC_KEY_FILE`). Compose
creates the pair on first start (`jwt-keys`, `scripts/gen-jwt-keys.sh`) and `kong/start.sh`
puts the public key into `kong/kong.yml`. Never commit a key or bring back a shared secret.

Global plugins applied gateway-wide: `cors` (all origins, credentials off: the APIs take bearer
tokens, not cookies; turning credentials on requires an explicit origin list first) and per-route
`rate-limiting` (local policy, per-service limits as above). Every `rate-limiting` plugin sets
`limit_by: ip`: the `jwt` plugin maps all tokens to the one issuer consumer, so Kong's default
(count per consumer) would give every logged-in user a single shared counter. Behind a proxy,
set `KONG_TRUSTED_IPS` so Kong reads the client address from `KONG_REAL_IP_HEADER`.

The stated intent (see `README.md`) is a mixed-language implementation — Rust and Go across
the different services — rather than a single shared stack. When adding a service, confirm
which language it's meant to be in before scaffolding it, and keep its exposed port and route
prefix in sync with `kong/kong.yml`.

## Application architecture: Clean Architecture per service

Every service (Go or Rust) follows Clean Architecture, dependencies pointing inward only:

- `domain` — entities and business invariants (as methods on the entity), plus any *pure*
  outbound-gateway port (one that names no infra type, e.g. a `PasswordHasher`). No imports of
  any framework or driver (no `pgx`/`sqlx`, no `net/http`/`axum`). The `Repository` port does
  **not** live here — see `platform/port`.
- `platform/port` — the port interfaces/traits that name the DB transaction handle, the
  `Repository` above all: `internal/platform/port/` (Go, `package port`) / `src/platform/port.rs`
  (Rust). Allowed to import the driver *for the handle type only* (`pgx.Tx` / sqlx's connection)
  and `domain`; never `usecase`, `adapter`, or `cmd`. Every `Repository` method takes
  `ctx, tx pgx.Tx, …` (Go) / `tx: &mut Tx, …` (Rust, where `Tx` wraps the sqlx transaction and
  `tx.conn()` yields the `PgConnection`). It also holds the `Transactor` port (`Begin`/`BeginTx`
  in Go, `begin`/`begin_read_only` in Rust) that use cases open transactions through, so a
  unit test can hand a use case a fake transaction.
- `usecase` — orchestrates one business flow per type. Holds a `port.Transactor` (the
  `*pgxpool.Pool` in Go, a `PgTransactor` over the `PgPool` in Rust) and
  **owns the transaction boundary**: it opens one transaction per flow (read-only for reads,
  read-write for writes), threads that handle through every repository call, and commits. All
  non-DB work (entity construction, hashing, payload building) happens *before* `Begin` so a
  pooled connection is never pinned across CPU-bound work. Depends on `domain` + `platform/port`
  + `pgx`/`pgxpool` (or `sqlx`) for the handle; never imports `adapter`. Ports and the transactor are
  constructor-injected.
- `adapter/http` — controllers/handlers and DTOs, translate transport at the edge, depend on
  `usecase`'s public interface. A 5xx response carries a fixed message (`internal server
  error`); the underlying error, which can name tables, constraints or connections, is only
  logged.
- `adapter/repository/postgres` — implements the `platform/port` `Repository` against Postgres;
  the only layer allowed to import the DB driver's query APIs. Every method runs on the
  transaction handle the `usecase` passes in and **never opens or commits its own transaction**;
  it holds no pool. Still returns `domain.ErrNotFound` / `RepositoryError` unchanged.
- `cmd/main.go` (Go) / `main.rs` (Rust) — the composition root: the only place that wires
  concrete adapters into interfaces (the pool goes to each `usecase`, not to the repository)
  and owns the process lifecycle (server startup, graceful shutdown).

Use `/new-go-service` or `/new-rust-service` to scaffold a service in this shape; use
`/new-go-api-endpoint` / `/new-rust-api-endpoint` to add an operation to one afterward
(write the `docs/sagas/` design first for anything cross-service); `/new-migration` for a
schema change; `/add-caching`, `/add-resilience`, `/add-observability` to layer in those
concerns; and `/scalability-review` / `/review-concurrency` to audit one.

### Node/TypeScript variant (`product-service`)

Same layers and the same dependency rule, expressed for NestJS + TypeORM (ESM, so relative
imports end in `.js`):

- Ports in `src/platform/port/` are **abstract classes**, which double as Nest DI tokens
  (`{ provide: ProductRepository, useClass: PostgresProductRepository }` in a module). The
  transaction handle is `TxContext = EntityManager` (type-only import from `typeorm`), and the
  usecase opens the transaction through the `Transactor` port (`run(fn, { readOnly })`) rather than
  holding a pool; repositories take `(tx, …)` and never begin their own.
- `usecase/` may use `@Injectable()` from `@nestjs/common` for DI metadata and nothing else
  framework-, driver- or HTTP-shaped. `domain/` imports no `@nestjs/*`, `typeorm`, `pg`,
  `class-validator`, etc. Modules under `src/modules/` plus `main.ts`/`app.module.ts` are the
  composition root and are exempt from the layer check.
- TypeORM entity classes live in `adapter/repository/postgres/entities/` and are mapped
  explicitly to domain entities; specialised statements (atomic stock `UPDATE`, upserts) are raw
  SQL on the transaction's `EntityManager`.
- Migrations are TypeORM migration classes (`src/migrations/<timestamp>-<name>.ts`, SQL inside
  `up()`/`down()`), registered explicitly in the `DataSource`, applied at startup under a
  `pg_advisory_lock`, recorded in `schema_migrations`; the expand/contract rules above apply
  unchanged and `migration-safety-check.sh` scans these files (ignoring `down()`).
- Driver errors are translated once, in the `Transactor` adapter, into domain errors
  (`23505` ⇒ conflict, `23503` ⇒ not found, …); a consumer classifies transient vs permanent from
  `QueryFailedError.driverError.code` exactly as the SQLSTATE rule above says.
- Cross-cutting providers are registered through `APP_PIPE` / `APP_FILTER`; one global exception
  filter returns `{ "error": "<string>" }`, request metrics are a middleware (so guard/pipe
  rejections are counted), and access logs come from `nestjs-pino`.

### Endpoint conventions: entity IDs, response mapping, transactions, pagination

Four rules `/new-go-api-endpoint` and `/new-rust-api-endpoint` enforce on every endpoint they
add, not just the ones that happen to need them:

- **Entity IDs are UUID, never an auto-increment integer.** Go: `github.com/google/uuid`
  (`uuid.UUID` field, `uuid.New()` when an entity is created — in the `domain` constructor, not
  scattered in `usecase`). Rust: the `uuid` crate (`Uuid` field, `Uuid::new_v4()`). Postgres
  columns are `UUID` (`gen_random_uuid()`/`uuid_generate_v4()` default is fine, but the app
  still generates its own so a new entity has an ID before the first insert). Two reasons, not
  just convention: a sequential ID is guessable, which makes IDOR easier to exploit by
  enumeration (see `security-reviewer`); and every saga event already carries an
  `aggregate_id` (see the outbox section below) — UUID entity IDs and event `aggregate_id`s are
  then the same type end to end, no translation at the Kafka boundary.
- **The `adapter/http` layer converts `domain` → response DTO through one named function, not
  ad hoc field copying inline in the handler.** Go: a `ToBookingResponse(b *domain.Booking)
  BookingResponse`-style function next to the DTO. Rust: `impl From<&domain::Booking> for
  BookingResponse` (or an explicit `to_response(&self)` method) next to the DTO. Keeps the
  domain→wire mapping in one place instead of re-derived per handler, and gives
  `api-doc-sync`/tests one clear function to point at.
- **Every endpoint's database access runs inside one transaction, opened by the `usecase`**,
  not only the ones that happen to touch more than one table. The use case holds the pool and
  is the only layer that calls `Begin`/`Commit`/`Rollback`; a read endpoint opens a read-only
  transaction (a consistent snapshot across however many queries it runs), a write endpoint a
  normal read-write one — which is required anyway the moment a `publish:` saga step (see
  `/new-go-api-endpoint` / `/new-rust-api-endpoint`) adds an outbox insert next to the state
  write. The repository method takes the handle (`pgx.Tx` / `&mut PgConnection`) and never
  begins its own; non-DB work (hashing, entity construction) runs before `Begin`, not inside
  the transaction.
- **Every list endpoint is paginated with `limit`/`offset`, never an unbounded result set.** A
  shared `Pagination` domain type per service (not redefined per entity) validates
  `offset >= 0` and `limit >= 1`, defaults to `limit=20, offset=0` when absent, and clamps
  `limit` to a max of 100 rather than erroring on too large a value — an invalid (non-integer
  or negative) value is still a 400. The repository's list method returns the total match count
  alongside the page (one `COUNT(*)` alongside the `LIMIT`/`OFFSET` query, on the same
  read-only transaction the use case opened per the rule above, so the two can't disagree). The
  response is an envelope —
  `{ "data": [...], "pagination": { "limit", "offset", "total", "has_more" } }` — never a bare
  array, so a client can tell it's paginated without reading the docs.

### Schema migrations: zero-downtime, expand/contract

Migrations are timestamped SQL files under `services/<svc>/migrations/`, applied on startup
(Go: an embedded runner wrapping each file in one transaction + `schema_migrations`; Rust:
`sqlx::migrate!`). A deploy runs the new schema while old-version pods still serve, so a
migration must be safe for the **currently running** code:

- **Additive changes ship in one file** — a new table; a nullable column, or `NOT NULL` with
  a constant `DEFAULT`; a `CHECK`/`FK` added `NOT VALID` then `VALIDATE`d later; a new index.
- **Breaking changes are expand/contract across ≥2 deploys** — never `DROP`/`RENAME` a
  column/table, narrow a type, or add a validated constraint in the same migration as (or
  before) the code that stops depending on the old shape. Split: expand (add new, keep old) →
  backfill → switch code → contract (drop old).
- Index every FK column and every column a list endpoint filters/sorts on. `CREATE INDEX
  CONCURRENTLY` needs a `-- +migrate NoTransaction` first line and a runner that honours it.
- IDs are `UUID DEFAULT gen_random_uuid()`; money is integer minor units; enums are `TEXT` +
  `CHECK`. `outbox_events` has no `published_at`; `processed_events` is unique on the event id.

Author with `/new-migration`; `migration-reviewer` and the `migration-safety-check.sh` hook
enforce the above.

### Observability: request IDs, metrics and alerts (tracing is still target-state)

`docs/observability-runbook.md` is the day-to-day guide to using all of this to diagnose a
running stack. What is implemented today (details in `docs/claude-tooling.md`): a structured access-log line with
`request_id` per request (Kong sets `X-Request-Id`; never log `Authorization`, tokens or PII),
consumer logs with the event identity, RED metrics and invariant gauges on `/metrics` in all five
services, and Prometheus + Grafana with alerts in compose. Publish new ports on `127.0.0.1` only.

**Not implemented — do not describe these as done:**

- **OpenTelemetry tracing.** No service has an OTel SDK or exporter, compose has no collector
  or trace backend, and `outbox_events` has no `tracecontext` column. `/add-observability`
  describes the target (server span continuing `traceparent`, spans per use case and repo call,
  trace context carried outbox → Debezium → Kafka → consumer).
- **A request id across the Kafka hop.** The id stops at the service that wrote the outbox row;
  follow a saga by `aggregate_id` / `event_id`, not by request id.
- **Log aggregation.** Logs are per-container `docker logs`; there is no Loki or ELK.
- **Consumer processed / retried / dead-lettered counters.** Lag and DLQ offsets come from
  `kafka-exporter`, not from the consumers.

## Cross-service communication: choreography saga over Kafka

Cross-service state changes (e.g. a booking needing a seat reserved in `event-service`) go
through **Kafka**, not synchronous HTTP calls between services — Kong only fronts the
synchronous, client-facing REST routes in the table above; it plays no role in
service-to-service messaging.

The saga style is **choreography**: there is no central coordinator service. Each service
publishes events about its own state changes and independently reacts to events from other
services, including compensating its own earlier step on a downstream failure. Adding or
changing a saga step should never require teaching one service the full sequence — only what
it does when it observes a given event.

**Delivery semantics: at-least-once, made effectively-once by the consumer.** Every hop here
is at-least-once. Publish can duplicate — Debezium re-emits an `outbox_events` insert whose
Kafka offset wasn't committed before the connector restarted. Consume can duplicate — the
offset is committed only *after* the side effect commits, so a consumer crash in between
redelivers. This repo does **not** use Kafka's transactional/EOS producer or end-to-end
exactly-once — there is no producer on the publish path at all (CDC only). Instead the
idempotent consumer below dedupes on the unique event `id`, so applying a duplicate is a
no-op and the net effect is exactly-once *processing*. That is the right trade for saga steps
where a duplicate is harmful but absorbable and a lost event is not (seat decrement /
oversell, booking confirmation). At-most-once (fire-and-forget, loss tolerated) has no place
on the outbox path: if a future step genuinely wants it (best-effort metrics or
notifications), that is a *direct* Kafka producer call outside any DB transaction, explicitly
documented as lossy — not an `outbox_events` row.

Three supporting patterns are required, not optional, for any publish/consume code:

- **Transactional outbox (CDC)** — an event is written to an `outbox_events` table in the
  *same* DB transaction as the state change it describes — the one transaction the `usecase`
  opened for that flow, which it passes to both the state-write repo method and the
  `WriteOutbox` repo method before committing. This avoids the dual-write problem (DB commit
  and Kafka publish can't be made atomic any other way without 2PC). Publishing is
  **log-tailing CDC, not an in-process relay**: a Debezium PostgreSQL connector on Kafka
  Connect reads the WAL via a logical replication slot and publishes each insert through the
  **Outbox Event Router SMT** — sub-second latency, near-zero query load on the write DB,
  scaling independently of the write path. Table shape: `id, aggregate_id, aggregate_type,
  event_type, payload JSONB, created_at` (no `published_at` — nothing stamps rows; plus an
  optional nullable `tracecontext TEXT` once `/add-observability` has run). The SMT maps
  `aggregate_id` → Kafka message key (so a partition preserves per-aggregate order),
  `aggregate_type` → topic **`<aggregate_type>.events`**, `event_type`/`id` (and
  `tracecontext` → `traceparent`) → headers, `payload` → the message value (unwrapped). The connector is set `skipped.operations=u,d,t`
  (inserts only), so a service writes the row and **deletes it again in the same transaction**
  to keep the table empty — the WAL still carries the insert. Connector defs live in
  `debezium/`, registered by the `connect-init` one-shot in `docker-compose`. `connect-init`
  waits for the `outbox-ready` one-shot, which polls each publishing service's Postgres
  (`OUTBOX_DATABASES`) until that service's own startup migrations have created `outbox_events`:
  a connector started earlier finds no table, fails with "No table filters found" and never
  retries. So a publishing service must **not** `depends_on` `connect-init` (it would deadlock
  on its own migration), and a new publisher's database goes into `OUTBOX_DATABASES`.
- **Idempotent consumers** — Kafka delivers at-least-once. The consumer calls the use case
  (which owns the transaction); the use case checks a `processed_events` table (unique event
  ID) before applying an event, on the same transaction as the side effect.
- **Dead-letter handling** — a consume step must terminate *every* message, never wedge a
  partition. Classify the outcome: success / idempotent no-op → commit the offset; transient
  error (DB/broker blip) → do not commit, retry in-process with capped backoff up to
  `MAX_ATTEMPTS`; poison message (undeserializable) or permanent domain rejection → publish to
  the dead-letter topic `<topic>.dlq` then commit; retries exhausted → `<topic>.dlq` then
  commit, as a last resort. The budget must outlast a database restart or failover: the
  default is 20 attempts with backoff doubling from 250 ms to a 30 s cap (about six minutes
  of waiting). A consumer whose client evicts slow pollers (`rdkafka`'s
  `max.poll.interval.ms`) must allow for that whole budget, and the backoff must stop on
  shutdown without committing. DLQ records carry the original key, payload and headers plus
  diagnostic headers (`x-dlq-reason`, source topic/partition/offset), so
  `scripts/replay-dlq.sh` can replay one to its own handler; a message with no `event_type`
  header is poison. `<topic>.dlq` is created alongside
  `<topic>` in the topic-init / `docker-compose` step.
  - **The transient/permanent split is decided by the Postgres SQLSTATE, not by "is it a
    repository error."** A retry is only correct when the same input against the same DB
    state could succeed later — true for `40001`/`40P01` (serialization/deadlock),
    `55P03`/`55006` (lock/object busy), `53300` (too many connections), the `08xxx`
    connection-exception codes, and `57P01`/`57P02`/`57P03` (server shutting down/restarting).
    A constraint or data error (`23xxx` unique/FK/check/not-null, `22xxx` data exception) or a
    schema error (`42xxx` undefined table/column — a deploy bug) is deterministic: retrying
    just burns the backoff ladder before an inevitable DLQ with a misleading "max-retries"
    reason instead of the real one. Classify on the driver's error code (Go: `errors.As` to
    `*pgconn.PgError`, check `.Code`; Rust: `sqlx::Error::as_database_error().and_then(|d|
    d.code())`, carried on the repository error type alongside its message) — a repository
    error with **no** database code at all (pool-acquire timeout, broken connection) still
    defaults to transient, same as before this distinction existed.

Client libraries: `segmentio/kafka-go` for Go services, `rdkafka` for Rust services — for
**consumers**. The publish side is CDC (Debezium), so there is no producer client library on
the publish path.

**Design the saga before wiring it.** Before wiring any state change that spans services,
write `docs/sagas/<name>.md` with the event catalog
(name, `aggregate_type`, topic, delivery guarantee, payload), the happy path, **every**
failure sequence, the compensation map (a compensation is a new forward transaction, not a
rollback), the stuck-saga timeout/reaper policy, and the topic/connector infra delta. That
artifact is what `saga-consistency-reviewer` checks the implementation against. Skip it only
for a plain `http:` operation on one service. Inside an epic, `design.md` carries this design for
the user's review and one task writes it into `docs/sagas/<name>.md`.

Wiring each step is then `/new-go-api-endpoint` / `/new-rust-api-endpoint` — pass
`publish:<EventName>:<aggregate_type>` and/or `consume:<EventName>:<topic>` alongside (or
instead of) `http:<METHOD>:<path>`, once per participant step listed in the design.

Implemented sagas, to reference when wiring a new step (walkthroughs in
`docs/sagas/README.md`): user events and analytics, `seat-reservation.md`, `product-order.md`,
`membership-discount.md`, `event-cancellation.md`, `event-reschedule-emails.md`.

## Web app (`web/`)

A React single-page app (Vite, strict TypeScript) that talks to the services only through Kong.
It does not follow the services' Clean Architecture layers; it is organised by feature:

```text
web/src/
  app/          router, providers, layouts, guards, pages that combine features
  features/<name>/{api,components,model}/
  shared/       api client, session, ui primitives, lib
```

- **Import rule:** `app` imports anything, `features` import `shared` and their own folder,
  `shared` imports only `shared`. A page that needs two features composes them in `app/`.
  `npm run lint` enforces it (`web/scripts/boundaries.mjs`).
- **State:** data from an API lives in the query cache, never copied into component or global
  state; the session is the only global client state (toasts aside); everything else stays local.
- Import from the source module (no `index.ts` barrel files); keep feature code in its feature
  and move it to `shared/` only when a second feature needs it.
- **Checks:** in `web/`, `npm run lint` (oxlint + boundaries), `format:check` (prettier),
  `typecheck`, `test` (vitest), `build` and `check:bundle` (first-load JavaScript under
  180 kB gzip). `.github/workflows/web.yml` runs all of them on pull requests that touch `web/`.
- Tests follow the same rule as the services: few and high-value, next to the code.
- **End to end:** `scripts/run-web-e2e.sh` starts its own environment with `scripts/ticket-env.py`,
  seeds it through an admin it configures, runs the Playwright flow in `web/e2e/` and removes
  it (`E2E_KEEP_STACK=1` keeps it; `E2E_ENV=<env>` uses a ticket's environment and leaves it up).
- **Serving:** `npm run dev` proxies `/api` to Kong on `localhost:8000` (`API_PROXY_TARGET`
  overrides it). Compose builds `web/Dockerfile` (nginx) and Kong serves it on `/`, so the app
  and the API share one origin. Response headers, including the Content-Security-Policy, are in
  `web/nginx.conf.template`; a script from another origin or an inline script is blocked.
- **Admin screens:** tokens carry no role, so the app shows `/admin` to the ids in
  `WEB_ADMIN_USER_IDS`, served at runtime as `/config.json` (the dev server reads the same
  variable). The services stay the authority, each with its own list (`EVENT_ADMIN_USER_IDS`,
  `BOOKING_ADMIN_USER_IDS`, `PRODUCT_ADMIN_USER_IDS`, `USER_ADMIN_USER_IDS`,
  `ANALYTICS_ADMIN_USER_IDS`); every admin screen handles 403.
- **Keep `web-routes` matching on the path only.** Kong ranks a route with more match rules
  above a longer path, so adding `methods` to it would take requests from the API routes that
  match on the path alone.

## Claude Code tooling set up for this repo

All of it lives in `.claude/` (skills, agents, hooks, settings) — the zero-setup config anyone
who clones this repo gets. There is **no plugin mirror**; a new convention updates CLAUDE.md and
the affected skill(s)/agent(s), nothing else.

### The epic workflow (the default for anything bigger than one PR)

`docs/development-workflow.md` has the whole flow and its sequence diagram. In short:

1. `/epic <issue | description>` writes `docs/epics/<id>/epic.md` (EARS requirements),
   `design.md` (one sequence diagram per flow, checked against the code) and `tasks.md` (one PR
   per task, in dependency waves) on `epic/<id>`, has `spec-reviewer` cross-check them, and opens
   a **draft epic PR**. No code is written.
2. The user reviews the spec on that PR; `/epic <id>` revises it from the user's own comments.
3. **`/epic-run <id>` is the approval.** Nothing else approves (not a comment, label or issue).
   From there agents do the rest: an `implementer` per task in its own worktree with a PR into
   `epic/<id>`; an independent `verifier`, `code-reviewer`, `diagram-conformance-reviewer` and the
   task's domain reviewers; a fix loop capped at three rounds; squash-merge into `epic/<id>`;
   integration checks; then the epic PR to `main`, merged on green when the epic's
   `merge_policy` is `auto`. Anything stuck is labelled `needs-human` and reported.
Every task in `tasks.md` carries an **Evidence** line (API calls with status, screenshot names). The
implementer captures it, the verifier reruns it, and both task and epic PRs show it
(`.claude/skills/epic-run/evidence.md`); a task without its evidence does not merge.

4. `/epic-status [id]` shows where things stand; running `/epic-run <id>` again resumes.

Approved requirements and diagrams do not change without a new approval. Sequence diagrams are
claims about the code: `scripts/check-diagrams.py` verifies every HTTP route and Kafka event they
draw against the services (CI: `.github/workflows/diagrams.yml`, which also checks agent PR
descriptions), and `diagram-conformance-reviewer` checks transactions, locks, ordering and
failure branches. Conventions: the `sequence-diagrams` skill. An arrow not built yet carries
`(planned)`. PR descriptions follow the `pr-writeup` skill and `scripts/check-pr-body.py`.

Do not merge a draft epic PR by hand; if it happens, `/epic-run` fast-forwards `epic/<id>` to
`main` and opens a fresh epic PR for the build.

### The issue workflow (anything that fits in one PR)

1. Issues come in through the Bug, Feature or Chore templates (`status: needs-triage`).
2. `/issue-triage <n | all>` classifies, dedupes, checks the definition of ready, names the files,
   sizes and risks the issue, and sets one `status: …` label plus one `<!-- ai-triage -->` comment;
   too big goes to `/epic`, missing facts become one to three specific questions. The opt-in
   `.github/workflows/issue-triage.yml` (secret plus `AI_ISSUE_TRIAGE=true`) runs it on new issues.
3. `/issue <n>` (the user's command is the approval; a high-risk plan is confirmed in chat) posts a
   `<!-- ai-plan -->` comment, has the `implementer` reproduce a bug with a failing test and fix it
   on `issue/<n>-<slug>`, runs the same verifier, reviewers and capped fix loop as an epic task, and
   opens a PR into `main` that closes the issue.
4. Merge by risk of the final diff, from `scripts/pr-risk.py` as it is on `main`: **low** merges on
   green, **medium** and **high** wait for the user. `/issues` does steps 2–4 for every
   `status: ready-for-agent` issue, several at a time, after showing the list it will fix.

Labels come from `scripts/setup-labels.sh`. The building-block skills below still work directly.

### Per-ticket environments

Every ticket that needs a running stack gets its own with `scripts/ticket-env.py` (the `ticket-env`
skill); never touch another environment or the default stack. A new service, port, connector or
mount in `docker-compose.yml` goes into `scripts/ticket-env.json` in the same PR. Details:
`docs/claude-tooling.md`.

### Skills, subagents, hooks

Skills and agents describe themselves; the full tables, the hook list and the testing reference are
in `docs/claude-tooling.md`. `settings.json` denies reading `.env` and `.jwt/`, force-pushes, pushes
to `main` and `gh pr merge --admin`; hooks check lint on commit, the layer rule, migrations,
diagrams and the ticket-environment boundary.

Tests: six tiers (unit next to the code; integration, component in/out of process, contract, e2e in
`tests/`), run with `scripts/run-tests.sh <tier> <service>`; load the `testing` skill before writing
or reviewing them. Write only high-value tests, and if a domain test is hard to write, change the
domain code (take `now` as a parameter), never mock the clock. `go generate ./internal/usecase/`
runs before Go unit tests. A consumer adapter must never commit past a message it has not fully
resolved, and an empty payload is poison.

## Recommended Claude Code workflow for this repo

`docs/development-workflow.md` is the full SDLC. Anything bigger than one PR goes through the
epic workflow above: `/epic`, the user's review of the draft epic PR, `/epic-run`. The built-in
Claude Code features it leans on:

- **Worktrees** — `scripts/worktree.py seed` gives each one its own build caches and `gc` removes
  finished ones; every epic, task and review runs in `.claude/worktrees/`; the user's checkout
  is never switched.
  Each worktree builds in its own copy-on-write clone, never a shared `target`.
- **Context** — a long run is kept cheap by state on GitHub, small agent reports and a fresh session
  every few merges; `docs/context-management.md` has the standard, `scripts/epic-state.py` the state.
- **Subagents** — each role (implementer, verifier, reviewers) is a separate agent so nobody
  grades their own work; an implementer is resumed with SendMessage for fix rounds.
- **Extended thinking** (`/effort high`, or "ultrathink") — for the design step of an epic that
  crosses services (failure sequences and compensation order are the hard part) and for the
  seat-reservation locking strategy. `spec-reviewer` and `implementer` already run at high
  effort.
- **Plan mode** (`Shift+Tab`) — for single-PR work outside an epic, such as a `/new-*-api-endpoint`
  carrying `publish:` / `consume:`; an epic's approved spec takes its place.
- **Checkpoints** (`Esc` `Esc`, or `/rewind`) — back out of an exploratory change; they do not
  replace git and do not cover work done by background agents in worktrees.
