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
running stack. What is implemented today:

- **One structured JSON access-log line per request** with `request_id`, `method`, `path`,
  `status`, `duration_ms` — not just process start/stop. An inbound `X-Request-Id` is reused
  (only when it matches `[A-Za-z0-9._-]{1,128}`), otherwise a UUID is generated,
  and it is echoed on the response. Go: `adapter/http/middleware.go`. Node: `nestjs-pino`
  (`platform/logger`). Rust: `adapter/http/request_log.rs`, a hand-rolled axum middleware that
  also puts `request_id` on a `request` span so handler logs carry it (`span.request_id`) and
  that skips `/healthz`, `/readyz`, `/metrics`. Never logs the `Authorization` header, a raw
  JWT, or a PII/payment body.
- **Kong stamps every request with an `X-Request-Id`** (global `correlation-id` plugin,
  generator `uuid`, reuses an inbound value, echoed downstream, exposed through CORS), so the id
  the client sees is the id in every service's log line for that request.
- **Consumers log per message with the event identity.** Go consumers add `event_id` + the
  domain id (`LogFields`) and the offset; the Rust consumer (`booking-service`) runs each
  message under a `consume` span carrying `group`, `topic`, `partition`, `offset`, `event_id`
  (the Debezium `event_id` header) and `aggregate_id` (the Kafka key).
- **Prometheus `/metrics` on all five services**: RED — `http_requests_total` /
  `http_requests_duration_seconds` labeled `method`/`path`/`status` with the same names and
  labels on every stack (Go: `prometheus/client_golang`; Rust: `metrics` +
  `metrics-exporter-prometheus`, with a hand-rolled middleware rather than `axum-prometheus`;
  Node: the Prometheus client) —
  plus `db_pool_*` gauges and the invariant gauges `bookings_oversold_seats`,
  `bookings_stuck_pending` and `bookings_open_for_cancelled_events` (`booking-service`),
  `seat_reservations_stuck_held` (`event-service`), and `email_notifications_overdue` (pending more
  than 15 minutes past due) and `email_notifications_failed` (`user-service`, dashboard panels, no
  alert).
- **`kafka-exporter` and `blackbox-exporter`** report consumer-group lag, DLQ offsets and each
  Debezium connector's status. Prometheus + Grafana OSS run in the dev `docker-compose.yml` (config
  under `monitoring/`) with the provisioned "Service RED Metrics" dashboard and eleven Grafana alert
  rules (`monitoring/grafana/provisioning/alerting/`: 5xx and p95 on the booking and login routes,
  DB pool saturation, new dead letters, consumer lag, oversold seats, stuck pending bookings, stuck
  seat holds, open bookings of cancelled events not draining, repeating booking reaper errors,
  Debezium connector down). Kong doesn't
  front either; they're reached directly on their own host ports (`${PROMETHEUS_HOST_PORT:-9090}`,
  `${GRAFANA_HOST_PORT:-3000}`). Compose publishes every port on `127.0.0.1` (`HOST_BIND_IP`, and
  `KONG_PROXY_BIND_IP` for the proxy) and does not publish the Kong admin API; keep both rules for
  any new service.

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

Implemented so far (reference these when wiring a new step): `user-service` emits two events on
`aggregate_type = "user"` → the `user.events` topic — `UserCreated` on the
`RegisterUserUseCase` transaction (which also inserts the users row) and `UserLoggedIn` on the
`LoginUserUseCase` transaction (a second, read-write txn after the credential check) — each
written+deleted via the repository `write_outbox` on that same transaction before the use case
commits; the Debezium `user-service-outbox` connector tails the WAL and routes both to
`user.events`. `analytics-service` consumes `user.events` with **two** consumer groups —
`analytics-service-UserCreated` (`RecordUserRegistrationUseCase` → `user_registrations`) and
`analytics-service-UserLoggedIn` (`RecordUserLoginUseCase` → `user_logins`) — each on its own
single transaction doing the `processed_events` check before projecting its read-model row.
Because one topic now carries two event types, each consumer **acks-and-skips** the other
group's `event_type` (guard on the header; a missing header is dead-lettered) rather than dead-lettering it; only poison of its
*own* type, permanent failures, and retry-exhausted messages go to `user.events.dlq`. Both Go
services (`event-service`, `analytics-service`) follow the usecase-owns-the-transaction shape
with the `Repository` port in `internal/platform/port/`.

`product-service` is the second publisher and the first Node consumer: it writes `ProductOrderPlaced` /
`ProductOrderCancelled` (`aggregate_type = "product_order"`, key `booking_id`) in the same transaction as the
order and stock change, and reacts to `BookingConfirmed` / `BookingCancelled` (monotonic `booking_refs`, so
`cancelled` always wins). analytics-service consumes the two order events with one group per event type and
a commutative upsert, so either arrival order converges.

The membership-discount saga (`docs/sagas/membership-discount.md`): `booking-service` records a `pending` discount
on a held booking and publishes `StarRedemptionRequested` on `booking.events`; `user-service` (the only writer of star
balances) decides it in one transaction and answers `StarsRedeemed` or `StarRedemptionRejected` on `membership.events`
(`aggregate_type = "membership"`, key `booking_id`, routed by the existing `user-service-outbox` connector, topic and DLQ
created in `kafka-init`). Its compensation is `StarRedemptionWithdrawn` or `BookingCancelled`, which refund the stars
once; the request id is the event id, and a request that arrives after its withdrawal or the booking's end deducts
nothing. The user-service consumer's one group handles four `booking.events` types, so the per-booking order of the
partition holds. booking-service consumes the two answers in groups `booking-service-StarsRedeemed` and
`booking-service-StarRedemptionRejected` (`KAFKA_MEMBERSHIP_EVENTS_TOPIC`) and applies or rejects the discount.

The event-reschedule emails (`docs/sagas/event-reschedule-emails.md`): `user-service` consumes `EventRescheduled` and
`EventCancelled` from `event.events` (`KAFKA_EVENT_EVENTS_TOPIC`, one group, `user-service-event-events`) and queues or
withdraws rows in `email_notifications`; it shares a per-event advisory lock with earning and revoking stars.
event-service publishes `EventRescheduled` when an edit moves the dates of an on-sale or paused event; replaying a
dead-lettered reschedule is not ordered against later ones.

The event-cancellation saga (`docs/sagas/event-cancellation.md`): an event is `draft`, `on_sale`, `paused` or
`cancelled`; only `on_sale` takes reservations, and every status change is recorded in `event_changes` in its
transaction. An admin cancels an on-sale or paused event that has not ended with a reason (1 to 500 characters), for
good; `event-service` writes `EventCancelled` (`aggregate_type = "event"`, key `ticketed_event_id`, topic
`event.events`) in that transaction. `booking-service` (group `booking-service-EventCancelled`) records the closure,
refuses new bookings and confirmations for the event, and its reaper cancels the open bookings one per transaction with
reason `event_cancelled`.

The seat-reservation saga (`docs/sagas/seat-reservation.md`): `booking-service` publishes
`BookingRequested` → `event-service` reserves the seat and publishes
`SeatReserved`/`SeatReservationFailed` → `booking-service` holds the booking for 10 minutes or
compensates (cancels) it; the owner's confirm publishes `BookingConfirmed`, and a cancel or an
expired hold publishes `BookingCancelled`.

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
   `status: ready-for-agent` issue, up to three at a time, after showing the list it will fix.

Labels come from `scripts/setup-labels.sh`. The building-block skills below still work directly.

### Per-ticket environments (parallel tickets, isolated runtime)

Every ticket (an epic task, an epic's integration, an issue) that needs a running stack gets its
own environment from `scripts/ticket-env.py` (the `ticket-env` skill): a separate Compose project
`tkt-<env>` rendered from `docker-compose.yml` and built from the ticket's worktree, with its own
Postgres per service, Kafka, JWT key pair, admin id (in every `*_ADMIN_USER_IDS`), host ports
(slot `n` adds `30000 + 100·n`), memory limits and a copy of the mounted config. It holds only the
dependency closure of the services the ticket names (`scripts/ticket-env.json`: `booking` brings
`event`, `product` brings `booking`, `web` brings `user` and `event`; Kafka Connect only with an
outbox publisher; monitoring only on request); `add` / `remove` change that set later.
State lives in the main checkout's git-ignored `.ticket-envs/`.

- **A new service, port, connector or mount in `docker-compose.yml` goes into
  `scripts/ticket-env.json` in the same PR.** The tool refuses to render anything that would be
  shared with the host or another ticket, and `scripts/test_ticket_env.py` (CI: `ticket-env.yml`)
  checks every selection.
- Ids: `<epic-id>-t<k>`, `<epic-id>-epic`, `issue-<n>`. The spec names the services: an
  `Environment` line per task in `tasks.md`, and in the triage and plan comments of an issue.
- Lifecycle: the implementer runs `up` when a runtime check needs it and `stop` when done; the
  verifier runs `up --fresh`, so it proves the change on clean data; the orchestrator runs `down`
  after the merge and leaves it stopped, data kept, on `needs-human` or a hand-over. `gc` before each
  wave or run stops idle ones and removes those whose branch is gone from origin.
- Evidence: `status` (readiness, connectors, dead letters, consumer lag; exit 1 on a problem),
  `logs --grep <request or booking id>` across services, `token` for API calls. The verifier answers
  `INCOMPLETE` when a check that needs the environment did not run, and nothing merges on that.
- At most `TICKET_ENV_MAX` (default 3, the implementer cap) run at once. An agent touches only
  its own environment; `ticket-env-guard.sh` blocks plain `docker compose up`/`down` and
  `docker … prune` from a worktree.
- Unit, contract, integration and component tiers need no environment (Testcontainers already
  isolates them); the e2e tier, sagas across services, requests through Kong and the web
  Playwright flow do. `connect-init` reads its connector list from `CONNECTORS` (default: all four).

### Skills (`.claude/skills/`, invoked as `/name`)

| Skill | Use for |
|---|---|
| `epic` | Epic → spec (requirements, sequence diagrams, task plan) on a draft epic PR; run again to revise |
| `epic-run` | Approve the spec and let agents build, verify, review and merge it; run again to resume |
| `epic-status` | Read-only progress of one epic, or a list of all of them |
| `pr-writeup` | A PR description built from the diff and check output: diagram, evidence, review, risk |
| `sequence-diagrams` | Loaded by agents: diagram conventions the checker understands |
| `testing` | Loaded by agents: which test tier a change needs, where it lives, the rules for each |
| `ticket-env` | Loaded by agents: one isolated Compose stack per ticket with only the services it needs; up, env, add, remove, stop, down, gc |
| `new-go-service` / `new-rust-service` | Scaffold a new service in Clean Architecture, with pooling, health, graceful shutdown, request-ID logging, OTel tracing, `/metrics`, and the migrations runner wired in |
| `issue-triage` | Triage one issue or the backlog: type, duplicates, definition of ready, files, size, risk, status label, one triage comment |
| `issue` | One issue to one reviewed PR: plan comment, reproduce-first fix by the implementer, verifier and reviewers, merge on green if low risk |
| `issues` | Triage the backlog, then fix every `status: ready-for-agent` issue, three at a time, with one report |
| `new-go-api-endpoint` / `new-rust-api-endpoint` | Wire one operation through the layers: a REST endpoint (`http:`), a saga step (`publish:` / `consume:`), or both |
| `new-migration` | Author a timestamped SQL migration, expand/contract-safe, indexed, reversible |
| `add-caching` | Cache-aside Redis behind a `domain` port on a hot read path — TTL+jitter, fail-open, per-user keys, invalidation |
| `add-resilience` | Timeout + capped retry-with-jitter + circuit breaker + bulkhead on an outbound `domain` port |
| `add-observability` | Retrofit request-ID logs + OTel traces + `traceparent` across the outbox→Kafka→consumer hop + RED/consumer metrics |
| `scalability-review` | Read-only audit: statelessness, pool sizing, N+1, missing caching/metrics, tx scope, shutdown |
| `review-concurrency` | Read-only audit: race conditions, oversell/double-booking, tx ownership |

### Subagents (`.claude/agents/`, invoked via the Agent tool or by name)

| Agent | Use for |
|---|---|
| `implementer` | Builds one epic task or one issue in its own worktree (a bug is reproduced with a failing test first), runs the checks, opens its PR, fixes review findings |
| `verifier` | Runs build, lint, test and diagram checks for a task or a whole epic and reports pass/fail/skipped; never edits |
| `code-reviewer` | Read-only: a task PR against its Done-when criteria, requirements, CLAUDE.md conventions, test value, scope and PR honesty |
| `diagram-conformance-reviewer` | Read-only: sequence diagrams vs code in both directions, with a step-by-step evidence table |
| `spec-reviewer` | Read-only: epic.md / design.md / tasks.md coverage and consistency before the user reviews |
| `concurrency-reviewer` / `scalability-reviewer` | Read-only: the `review-concurrency` / `scalability-review` checklists as agents, so they run in parallel on a task |
| `security-reviewer` | Read-only: injection, secrets, JWT trust boundary, IDOR, unsafe consumers, log/trace leakage, Kong footguns |
| `api-contract-reviewer` | Read-only, whole-repo: HTTP routes vs `kong.yml` (path, method, port, auth, rate-limit plausibility) |
| `saga-consistency-reviewer` | Read-only, whole-repo: the choreography graph — orphan events, missing topics/DLQs/connectors, missing compensations, non-idempotent consumers, partition-wedge risk, stuck sagas |
| `migration-reviewer` | Read-only: migration files for rolling-deploy safety — lock-heavy DDL, breaking changes without expand/contract, `CONCURRENTLY` in a txn, missing indexes |
| `api-doc-sync` | Writer: keeps `docs/openapi/*.yaml`, the Postman collection, and `docs/curl-examples.md` in sync with handler code (code wins) |
| `unit-test-writer` | Writer (rules in the `testing` skill): unit tests next to the code — `domain` rules with no mocks, use cases against a mocked `Repository` and a fake transaction; few and high-value |
| `component-test-writer` | Writer (rules in the `testing` skill): component tests in `tests/` — one service in-process over real HTTP and Postgres with Kafka stubbed, or its compiled binary as a child process with real Postgres and Kafka |
| `integration-test-writer` | Writer (rules in the `testing` skill): integration tests in `tests/` for the adapters that wrap an external component — the Postgres repository and the Kafka consumer + dead-letter adapter against Testcontainers, the payment/email HTTP adapters against an in-process stub server |

`api-doc-sync` documents the HTTP surface only; the Kafka contract is the
`docs/sagas/` artifact, checked by `saga-consistency-reviewer`. `api-contract-reviewer`
checks code against `kong.yml`, not against the API docs — the two don't overlap.

`/new-*-api-endpoint` bootstraps `swaggo`/`utoipa` on a service's first endpoint (live
Swagger UI at `/swagger/` for Go, `/swagger-ui` for Rust). `api-doc-sync` still generates
from source, not by curling that live endpoint — ask before changing that.

Tests follow github.com/buixuankhai1204/testing-in-microservices: six types, **unit tests next
to the code and one file per other type in the service's `tests/` folder** (`integration_repository`,
`integration_kafka`, `component_in_process`, `component_out_of_process`, `contract_consumer`,
`e2e`, with shared helpers in `tests/common`; `booking-service` adds `integration_seat_lock` for
its Redis adapter).

| Type | Real | Faked | Run |
|---|---|---|---|
| Unit | the code under test | its collaborators: mocked `Repository` (gomock / mockall), fake transaction | `go test ./...` / `cargo test` |
| Integration | our adapter + a real Postgres / Kafka started with Testcontainers | nothing else (the payment/email HTTP adapters use an in-process stub server) | `-tags integration` / `--ignored` |
| Component, in-process | the wiring over real HTTP and a real Postgres (throwaway DB per test) | Kafka: events go straight to the code the consumer calls | `-tags component` / `--ignored` |
| Component, out-of-process | the compiled binary, real Postgres and Kafka | the other services (the test produces their events) | `-tags component` / `--ignored` |
| Contract | our event parsing / outbound HTTP client | the other side, as Pact messages or interactions (pacts committed in `pacts/`) | `-tags contract` / `cargo test` |
| E2E | the running stack through Kong | nothing | `-tags e2e` / `--ignored`, with `E2E_BASE_URL`; suites that create events also need `E2E_EVENT_ADMIN_USER_ID`, the user and analytics suites `E2E_USER_ADMIN_USER_ID` / `E2E_ANALYTICS_ADMIN_USER_ID`, (listed in the stack's `EVENT_ADMIN_USER_IDS`); suites that sign an admin token need `E2E_JWT_PRIVATE_KEY_FILE`, a copy of the stack's private key (`docker compose cp user-service:/run/jwt-private/jwt-private.pem <file>`) |

`scripts/run-tests.sh [unit|integration|component|contract|e2e] [analytics|event|booking|user|all]`
runs a tier for one or all services. Docker tiers start their own containers, or reuse
`TEST_DATABASE_URL` / `TEST_KAFKA_BROKERS`. Generated gomock files are git-ignored: run
`go generate ./internal/usecase/` before the Go unit tests. The Go contract tests need the Pact
FFI library (`pact-go install -d ~/.pact/lib`, then `CGO_LDFLAGS="-L$HOME/.pact/lib"`). The only
production change testing asks for is the `Transactor` port; do not restructure a service for a
test. `WriteOutbox` deletes the row it inserts, so component tests read published events through
a test-only trigger that copies each outbox row into an `outbox_tap` table. Use
`unit-test-writer` after a `domain` or use-case change, `integration-test-writer` after changing
a repository, a Kafka consumer adapter or an outbound HTTP gateway, and `component-test-writer`
after changing a handler or consumer wiring.

Stress tests are a separate, manual thing: `scripts/run-stress.sh [--direct] [--keep-rate-limits]
<smoke|contention|soak>` runs the k6 scenarios in `tests/stress/` against the running compose
stack (see `docs/stress-testing.md`). For the run it lifts Kong's per-route rate limits by mounting
a sed-rewritten copy of `kong/kong.yml` (never edit the real one) and restores them on exit; the
seat-contention and soak scenarios assert the saga invariants (no oversold or double-confirmed
seat, nothing stuck `pending`, held seats released) rather than only latency.

A consumer adapter must never commit past a message it has not fully resolved. A handler
failure — in practice a failed dead-letter write — retries **the same message in place**; it
does not move on to the next one (a later commit would silently commit past it and lose it).
An empty payload is poison and goes to the DLQ like any other undeserializable message.

Two rules govern those tests. **If a domain test is hard to write, the domain code is the
problem** — refactor it (no mocks, no time-freezing crates) rather than work around it: a
domain method whose result is derived from the clock (a schedule, a deadline, a backoff)
takes `now` as a parameter and `usecase` passes `Utc::now()` / `time.Now().UTC()`, while pure
audit stamps and a UUID minted in the constructor stay as they are. And **write only
high-value tests** — logic that is easy to get wrong and hard to see by hand (arithmetic,
boundaries, scheduling, idempotency, a bug just found), not plain state changes, single-`if`
guards, field-copying constructors, constants or mappings. Keep each suite about the size
of the reference project's — merge same-shape tests into one scenario.

### Hooks (`.claude/settings.json` + `.claude/hooks/`)

- `pre-commit-check.sh` (`PreToolUse` on `Bash`) — only acts on a `git commit`. Lints/formats
  the Go, Rust and TypeScript services with staged changes (`gofmt`/`go vet`,
  `cargo fmt --check`/`cargo clippy -- -D warnings`, and for a staged `.ts`/`package.json`
  `npm run lint` + `format:check` + `typecheck`), scoped to each service's own
  `go.mod`/`Cargo.toml`/`package.json`; blocks the commit (exit 2) on failure. Missing toolchains
  (or an uninstalled `node_modules`) are skipped, not failed.
- `ticket-env-guard.sh` (`PreToolUse` on `Bash`) — only in a worktree under `.claude/worktrees/`.
  Blocks `docker compose up/down/start/stop/restart/rm/kill/create/run/build` outside the ticket's own
  compose file, and every `docker … prune`, so one ticket cannot touch the user's stack or another
  ticket's data.
- `clean-architecture-check.sh` (`PostToolUse` on `Write`/`Edit`) — for a file under a
  service's `domain/`, `platform/port/`, `usecase/`, `adapter/http/`, `adapter/repository/`,
  `adapter/cache/`, or `adapter/messaging/`, greps for imports that break the dependency rule
  (`domain/` importing a driver/framework or `platform/port`; `platform/port/` importing
  `usecase/`/`adapter/`; `usecase/` importing `adapter/`; `adapter/http/` or
  `adapter/cache/` reaching into `adapter/repository/`); for TypeScript it also forbids
  `@nestjs/*`/`typeorm`/`pg` in `domain/`, a value-import of `typeorm`/`pg` in `platform/port/`,
  and anything but `@nestjs/common` in `usecase/`. `cmd/main.go` / `main.rs` / the Nest modules
  (the composition root) are exempt.
- `migration-safety-check.sh` (`PostToolUse` on `Write`/`Edit`) — for a just-written
  `services/*/migrations/*.sql` (or a TypeORM `services/*/src/migrations/*.ts`, `down()` ignored), flags the grep-obvious rolling-deploy hazards (`ADD COLUMN
  … NOT NULL` with no `DEFAULT`, `DROP COLUMN`, `ALTER COLUMN … TYPE`, `RENAME`,
  `ADD CONSTRAINT` without `NOT VALID`, `CONCURRENTLY` without the `-- +migrate
  NoTransaction` marker) with the expand/contract fix. `migration-reviewer` covers the rest.
- `diagram-lint.sh` (`PostToolUse` on `Write`/`Edit`) — for a Markdown file with a Mermaid
  block, runs `scripts/check-diagrams.py --lint` (declared participants, no Mermaid keyword as an
  id, balanced `alt`/`end`) and surfaces problems with exit 2.

`settings.json` also denies reading `.env` and `.jwt/`, force-pushes, pushes to `main`, and
`gh pr merge --admin`. `scripts/pr-risk.py` is the merge-risk policy the issue flow applies (paths
and size of the final diff, always run from `main`'s copy).

`PostToolUse` hooks can't undo the write, but exit 2 surfaces the issue to Claude in the same
turn. All five only gate actions Claude takes inside a Claude Code session — not edits or
commits made directly in a terminal; a real `.git/hooks/pre-commit` would be needed for that
and hasn't been added.

`verifier`, `code-reviewer`, `security-reviewer` and `concurrency-reviewer` run on Haiku (`model: haiku`
in their definitions) to keep usage down; the other agents keep their own setting.

There is deliberately no "service builder" subagent — the scaffold skills already cover
guided generation with the repo's conventions as context.

## Recommended Claude Code workflow for this repo

`docs/development-workflow.md` is the full SDLC. Anything bigger than one PR goes through the
epic workflow above: `/epic`, the user's review of the draft epic PR, `/epic-run`. The built-in
Claude Code features it leans on:

- **Worktrees** — every epic, task and review runs in `.claude/worktrees/`; the user's checkout
  is never switched. Rust builds share the main checkout's `target` folder (`CARGO_TARGET_DIR`)
  so parallel worktrees do not fill the disk.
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
