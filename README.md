# Ticket Booking Platform

A ticket booking system split into independent microservices — mixed Rust and Go on
purpose, each service in Clean Architecture, fronted by a single Kong Gateway, with
cross-service state changes flowing through a Kafka choreography saga instead of
synchronous service-to-service calls.

| Service | Language | Port | Owns |
|---|---|---|---|
| [`user-service`](services/user-service) | Rust / axum | 8081 | register, login, profile, list — publishes `UserCreated` / `UserLoggedIn` |
| [`event-service`](services/event-service) | Go | 8082 | events, seat layouts, performers — paginated reads |
| [`booking-service`](services/booking-service) | Rust / axum | 8083 | create, list, get, confirm and cancel bookings (10-minute seat hold, 10 seats per user per event) — publishes `BookingRequested`, drives the seat-reservation saga |
| [`analytics-service`](services/analytics-service) | Go | 8084 | consumes saga events into read models |
| [`web`](web) | TypeScript / React | 8080 | the web app, served by Kong at <http://localhost:8000> |

Every cross-service route above is also declared in [`kong/kong.yml`](kong/kong.yml) —
that file is the source of truth for paths, ports, JWT requirements, and rate limits.
Check it before adding or renaming a route.

## Architecture

```mermaid
flowchart TB
    client([Client])
    client -->|"http://localhost:8000"| kong["Kong Gateway<br/>proxy :8000"]

    kong -->|"/api/v1/auth<br/>/api/v1/users<br/>JWT on /users"| us["user-service<br/>Rust · axum · :8081"]
    kong -->|"/api/v1/events<br/>GET public · POST admin JWT"| es["event-service<br/>Go · :8082"]
    kong -->|"/api/v1/bookings<br/>JWT required"| bs["booking-service<br/>Rust · axum · :8083"]
    kong -->|"/api/v1/analytics<br/>JWT required"| as["analytics-service<br/>Go · :8084"]

    us --> pgu[("postgres-user")]
    es --> pge[("postgres-event")]
    bs --> pgb[("postgres-booking")]
    as --> pga[("postgres-analytics")]

    bs -.-> breaper[["booking reaper<br/>ticker · cancels stale pending"]]
    es -.-> sreaper[["seat hold monitor<br/>ticker · reports stale holds"]]
    breaper --> pgb
    breaper -->|outbox| connect
    sreaper --> pge

    us -->|outbox| connect
    es -->|outbox| connect
    bs -->|outbox| connect
    connect["Kafka Connect<br/>(Debezium CDC)"] --> kafka[("Kafka")]

    kafka --> es
    kafka --> bs
    kafka --> as

    classDef go fill:#00ADD8,color:#0b1d26,stroke:#00747f
    classDef rust fill:#DEA584,color:#3d1f00,stroke:#a85d2e
    classDef infra fill:#eef1f5,color:#1a1a1a,stroke:#9aa5b1
    classDef reaper fill:#fff4e0,color:#5a3d00,stroke:#c98a2e,stroke-dasharray:4 3
    class es,as go
    class us,bs rust
    class kong,pgu,pge,pgb,pga,connect,kafka infra
    class breaper,sreaper reaper
```

Two timed background loops run inside their own service process (not OS cron) and
watch for a saga stuck non-terminal: `booking-service` cancels a booking left
`pending` past `BOOKING_PENDING_TIMEOUT` (emitting `BookingCancelled`), and
`event-service` reports a seat hold left `held` past `SEAT_HOLD_TIMEOUT` on
`/metrics` and in a WARN log. It never releases the seats itself, because the
booking may already be confirmed.

**Two independent transport layers, on purpose:**

- **Synchronous / client-facing** — Kong routes REST requests straight to a service.
  `strip_path: false` everywhere, so each service handles its own full `/api/v1/...`
  prefix rather than expecting Kong to strip it.
- **Asynchronous / service-to-service** — a **choreography saga** over Kafka. There is
  no central orchestrator; each service reacts to events from others and publishes
  events about its own state changes. Kong plays no role here.

### How an event actually gets published — the transactional outbox

A service never calls a Kafka producer directly. Instead:

1. The use case writes the domain event to that service's own `outbox_events` table,
   in the **same Postgres transaction** as the state change it describes (e.g. the
   `users` insert on registration). This is what makes "commit the change" and
   "announce it" atomic without two-phase commit against Kafka.
2. The row is inserted **and deleted again in that same transaction** — the insert
   still lands in the WAL (which is all Debezium needs), so the table itself stays
   empty.
3. A **Debezium PostgreSQL connector**, running on Kafka Connect, tails that WAL via
   a logical replication slot and publishes each captured insert through the
   **Outbox Event Router SMT** — routing `aggregate_type` → topic
   (`<aggregate_type>.events`) and `aggregate_id` → the Kafka message key, so every
   event about one aggregate (one user, one booking) lands on the same partition and
   stays in order.
4. Consumers make processing **effectively-once** — each event is deduped by its id
   before it's applied (delivery is at-least-once) — and dead-letter poison or
   permanently-failing messages to `<topic>.dlq` rather than wedging the partition.

See [`CLAUDE.md`](CLAUDE.md) for the full write-up of this pattern and
[`docs/sagas/seat-reservation.md`](docs/sagas/seat-reservation.md) for the
booking↔event seat-reservation saga's event catalog, failure sequences, and
compensation map.

## Prerequisites

- Docker and Docker Compose
- For running a service outside its container: Go 1.22+ (`event-service`,
  `analytics-service`) or Rust 1.75+ (`user-service`, `booking-service`)

## Network exposure

Compose publishes every port on `127.0.0.1` only, because Kafka, Kafka Connect,
Prometheus and the service ports have no authentication and the databases and Grafana
use default passwords. The Kong admin API is not published at all; it listens inside the
Kong container.

> [!WARNING]
> The default logins are only safe while nobody else can reach these ports. Widening
> `HOST_BIND_IP` puts them on the network:
>
> - Each Postgres password defaults to its user name (`USER_DB_PASSWORD`,
>   `ANALYTICS_DB_PASSWORD`, `EVENT_DB_PASSWORD`, `BOOKING_DB_PASSWORD`,
>   `PRODUCT_DB_PASSWORD`) and Grafana is `admin` / `admin` (`GRAFANA_ADMIN_PASSWORD`).
>   Change them before the first start. Both keep the password in their volume, so on an
>   existing stack change it inside Postgres or Grafana, or recreate the volume.
> - The Debezium connector files in `debezium/` repeat the database passwords. Change
>   them too, or the events stop being published.
> - Kafka, Kafka Connect, Prometheus and the service ports have no authentication, so no
>   password protects them: whoever reaches them can read data, forge events or add
>   connectors. Restrict them with a firewall.

- `KONG_PROXY_BIND_IP=0.0.0.0` exposes the gateway to the network.
- `HOST_BIND_IP` does the same for everything else. Leave it unset on any network you do
  not fully trust, and change the default passwords first.

Run `scripts/check-default-passwords.sh` before starting a stack with either address widened: it
reads `.env` and exits non-zero, naming each password still at its default.

## Quick start

```bash
cp .env.example .env
docker compose up -d --build
```

This brings up four Postgres instances (each with its own volume), the Kafka
broker, a one-shot job that creates the saga topics (`kafka-init`), Kafka Connect,
the services (each migrates its own schema, including `outbox_events`, on startup),
a one-shot job that waits for those tables (`outbox-ready`), a one-shot job that
then registers the four Debezium connectors (`connect-init`), and Kong.

Check everything is healthy:

```bash
docker compose ps
```

Every service exposes `GET /healthz` (liveness) and `GET /readyz` (readiness,
checks its DB pool) — both outside the `/api/v1` prefix and unauthenticated.

## Try it through the gateway

```bash
# Register, then log in
curl -s -X POST http://localhost:8000/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"correct horse battery staple"}'

TOKEN=$(curl -s -X POST http://localhost:8000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"correct horse battery staple"}' | jq -r .token)

# Browse events (public, no auth)
curl -s http://localhost:8000/api/v1/events | jq

# Create an event (admin only, see below)
curl -s -X POST http://localhost:8000/api/v1/events \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"Demo","venue":"Arena","starts_at":"2031-06-01T19:00:00Z","ends_at":"2031-06-01T22:00:00Z",
       "layout":{"sections":[{"name":"A","rows":2,"seats_per_row":5,"price_minor":5000}]}}'

# Create a booking (JWT required)
curl -s -X POST http://localhost:8000/api/v1/bookings \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"seat_ids":["<a seat uuid from the events response>"]}'

# Once the booking is "held", confirm it within 10 minutes
curl -s -X POST http://localhost:8000/api/v1/bookings/<booking id>/confirm \
  -H "Authorization: Bearer <token>"

# Cancel your booking and free its seats
curl -s -X POST http://localhost:8000/api/v1/bookings/<booking id>/cancel \
  -H "Authorization: Bearer $TOKEN"
```

`/api/v1/users` and `/api/v1/bookings` require the `Authorization: Bearer <token>`
header — Kong's `jwt` plugin verifies the `exp` claim before the request ever
reaches the service. A user can read only their own record under `/api/v1/users`;
the user list and all of `/api/v1/analytics` are limited to admins.

Creating an event is limited to admins. Print your user id (the token's `sub`), put
it in `EVENT_ADMIN_USER_IDS` in `.env` (comma-separated for more than one), and
recreate event-service with `docker compose up -d event-service`:

```bash
echo "$TOKEN" | cut -d. -f2 | tr '_-' '/+' | jq -rR '. + "==" | @base64d | fromjson | .sub'
```

### Watching the saga

```bash
# Confirm the Debezium connectors came up
curl -s http://localhost:8083/connectors/user-service-outbox/status | jq '.connector.state'
curl -s http://localhost:8083/connectors/booking-service-outbox/status | jq '.connector.state'

# Tail a topic directly
docker compose exec kafka kafka-console-consumer.sh \
  --bootstrap-server localhost:9092 --topic user.events --from-beginning \
  --property print.headers=true
```

## Interactive API docs

The Go services serve live Swagger UI directly (generated by `swag`, committed
under each service's `docs/`):

- event-service: http://localhost:8082/swagger/
- analytics-service: http://localhost:8084/swagger/

`docs/openapi/`, a Postman collection, and `docs/curl-examples.md` at the repo root
are kept in sync with the handlers by the `api-doc-sync` tooling — see
[Claude Code tooling](#claude-code-tooling-for-this-repo) below.

## Configuration

Copy [`.env.example`](.env.example) to `.env` and adjust as needed — `docker compose`
reads it automatically. Every value has a sane local default baked into
`docker-compose.yml`, so `docker compose up` works even with no `.env` at all. Two
settings that must stay in sync:

- `JWT_ISSUER` — the issuer `user-service` puts in tokens must match the consumer
  `key` in `kong/kong.yml`, or Kong rejects every token on JWT-protected routes.

### Token signing keys

Tokens are signed with RS256. On first start the `jwt-keys` one-shot creates a key pair
in two volumes. Only `user-service` mounts the private key; the other services and Kong
get the public key (`kong/start.sh` puts it into `kong/kong.yml`). Nothing secret is
committed.

To replace the keys, remove the stack's containers, delete both volumes and start again.
Every token issued before that stops working.

```bash
docker compose down
```

```bash
docker volume rm ticket-microservice-golang_jwt_private_key ticket-microservice-golang_jwt_public_key
```

`EVENT_ADMIN_USER_IDS`, `PRODUCT_ADMIN_USER_IDS`, `USER_ADMIN_USER_IDS` and
`ANALYTICS_ADMIN_USER_IDS` list the user ids allowed to create events, to manage the
product catalog, to list and read other users, and to read analytics. All are empty
by default, so nobody can until you set them.

Gateway rate limits are counted per client address. If a proxy or load balancer sits in
front of Kong, set `KONG_TRUSTED_IPS` to its addresses, and `KONG_REAL_IP_HEADER` to the
header it sets, or every client will count as the proxy.

## Running a single service outside Docker

Point it at its own Postgres (Docker still runs the databases + Kafka):

Create a local key pair once (needs `openssl`):

```bash
scripts/gen-jwt-keys.sh .jwt .jwt
```

```bash
docker compose up -d postgres-event
cd services/event-service
DATABASE_URL=postgres://event_service:event_service@localhost:5435/event_service \
PORT=8082 \
KAFKA_BROKERS=localhost:9094 \
JWT_PUBLIC_KEY_FILE=../../.jwt/jwt-public.pem \
go run ./cmd
```

```bash
docker compose up -d postgres-user
cd services/user-service
DATABASE_URL=postgres://user_service:user_service@localhost:5433/user_service \
JWT_PRIVATE_KEY_FILE=../../.jwt/jwt-private.pem \
JWT_PUBLIC_KEY_FILE=../../.jwt/jwt-public.pem \
cargo run
```

Host ports for each service's own Postgres: `postgres-user` 5433, `postgres-analytics`
5434, `postgres-event` 5435, `postgres-booking` 5436 (all map to container port 5432).

> `booking-service`'s container port 8083 collides with `kafka-connect`'s REST API,
> which also publishes to host port 8083 — so in `docker-compose.yml` it's the only
> service remapped on the host side, at **8085:8083**. Inside the Docker network
> (and from Kong) it's still reached at `booking-service:8083`; only a direct
> `localhost` call from the host needs port 8085.

## Testing

Tests follow [testing-in-microservices](https://github.com/buixuankhai1204/testing-in-microservices):
unit tests sit next to the code, and each service's `tests/` folder has one file per other type
(integration, component in-process and out-of-process, contract, e2e). The Docker tiers start their
own Postgres / Kafka with Testcontainers; the e2e tier needs the compose stack and `E2E_BASE_URL`.

```bash
scripts/run-tests.sh unit all                 # no Docker
scripts/run-tests.sh integration event        # analytics | event | booking | user | all
scripts/run-tests.sh component all
scripts/run-tests.sh contract all
E2E_BASE_URL=http://localhost:8000 scripts/run-tests.sh e2e all
```

## Project layout

Every service follows the same Clean Architecture shape regardless of language —
dependencies point inward only:

```
services/<name>/
├── domain/                  entities, invariants, pure functions, port interfaces
├── usecase/                 one type per business flow, orchestrates via ports
├── adapter/
│   ├── http/                handlers + DTOs, domain ↔ wire mapping
│   ├── repository/postgres/ the only layer allowed to import the DB driver
│   └── messaging/kafka/     consumers / outbox relay adapters
├── migrations/               timestamped SQL, expand/contract-safe
└── cmd/ (Go) or main.rs (Rust)   composition root
```

Full conventions — entity IDs, transaction ownership, pagination envelopes,
migration safety, observability, and the complete saga/outbox design — are written
up in [`CLAUDE.md`](CLAUDE.md).

## Claude Code tooling for this repo

This repo ships a full set of Claude Code skills, subagents, and hooks under
`.claude/` for scaffolding services, wiring saga steps, authoring migrations, and
running read-only architecture/security/concurrency audits — see the tables in
[`CLAUDE.md`](CLAUDE.md#claude-code-tooling-set-up-for-this-repo) and
[`docs/development-workflow.md`](docs/development-workflow.md) for when to use each
one.

## Current status / known limitations

- Kafka runs as a **single broker** in this compose file (`replication-factor: 1`
  everywhere) — fine for local development, not representative of a production
  topology (would need ≥3 brokers and `replication-factor: 3`).
- The seat-reservation saga is **wired end to end**: `booking-service` publishes
  `BookingRequested` → `event-service` reserves the seats and publishes
  `SeatReserved` / `SeatReservationFailed` → `booking-service` holds the booking
  for the owner to confirm, or compensates (`BookingConfirmed` / `BookingCancelled`) → `event-service` finalizes
  or releases the seats, and `analytics-service` projects the outcome into
  `booking_outcomes`. Two stuck-saga checks back it up — `booking-service` cancels
  a booking stranded in `pending` past `BOOKING_PENDING_TIMEOUT`, `event-service`
  reports a seat hold stranded past `SEAT_HOLD_TIMEOUT`. Full event catalog,
  failure sequences, and compensation map:
  [`docs/sagas/seat-reservation.md`](docs/sagas/seat-reservation.md).
