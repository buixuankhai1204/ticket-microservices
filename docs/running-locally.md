# Running the project

How to start, use, configure and test the platform on your own machine. For what it is made of,
see the [README](../README.md). Run commands from the repository root unless a step changes
directory.

- [Prerequisites](#prerequisites)
- [Start the stack](#start-the-stack)
- [Addresses](#addresses)
- [Seed demo data](#seed-demo-data)
- [Book a seat through the gateway](#book-a-seat-through-the-gateway)
- [Watch the saga](#watch-the-saga)
- [Configuration](#configuration)
- [Exposing the stack to a network](#exposing-the-stack-to-a-network)
- [Run one service outside Docker](#run-one-service-outside-docker)
- [Tests](#tests)
- [Stop and reset](#stop-and-reset)

## Prerequisites

- Docker with Docker Compose
- `curl` and `jq` for the examples below
- Only to work outside containers: Go 1.26+, a current stable Rust toolchain (`booking-service`
  also needs a C/C++ toolchain to build `librdkafka`), Node.js 22.22.2+, 24.15+ or 26+, and
  `openssl`

## Start the stack

```bash
cp .env.example .env
```

```bash
docker compose up -d --build
```

The first run builds five services and the web app, so it takes a while. Compose then starts:

- one Postgres per service and a single Kafka broker
- one-shot jobs that create the topics (`kafka-init`) and the token signing keys (`jwt-keys`)
- the five services, each applying its own database migrations on startup
- `outbox-ready`, which waits for the outbox tables, then `connect-init`, which registers the four
  Debezium connectors on Kafka Connect
- Kong, the web app, Prometheus with its two exporters, and Grafana
- Redis, which no service uses yet (the seat lock is designed but not wired)

```bash
docker compose ps
```

Every service serves `GET /healthz` (liveness), `GET /readyz` (readiness, checks its database) and
`GET /metrics`, outside the `/api/v1` prefix and without authentication.

## Addresses

| What | Address |
|---|---|
| Web app and API, through Kong | <http://localhost:8000> |
| Grafana | <http://localhost:3000> (`admin` / `admin` by default) |
| Prometheus | <http://localhost:9090> |
| Kafka Connect REST API | <http://localhost:8083> |
| Kafka, from the host | `localhost:9094` |

Each service is also published directly, which is useful for its Swagger UI:

| Service | Direct address | Swagger UI | Its Postgres, from the host |
|---|---|---|---|
| user-service | `localhost:8081` | <http://localhost:8081/swagger-ui/> | `localhost:5433` |
| event-service | `localhost:8082` | <http://localhost:8082/swagger/> | `localhost:5435` |
| booking-service | `localhost:8085` | <http://localhost:8085/swagger-ui/> | `localhost:5436` |
| analytics-service | `localhost:8084` | <http://localhost:8084/swagger/> | `localhost:5434` |
| product-service | `localhost:8086` | <http://localhost:8086/swagger> | `localhost:5437` |
| payment-service | `localhost:8088` | `/healthz`, `/readyz`, `/metrics` | `localhost:5438` |

`booking-service` listens on 8083 inside the Docker network but is published on **8085**, because
Kafka Connect already uses host port 8083.

## Seed demo data

A new stack is empty. This fills it through the gateway: 8 events (5 on sale, 1 draft, 1 paused, 1
cancelled), 10 products, stock for 5 of them on each on-sale and paused event, 5 demo customers
with 12 bookings (8 confirmed, 2 held, 2 cancelled) and 5 add-on orders. It needs Python 3 and
nothing else.

```bash
SEED_ADMIN_EMAIL=seed-admin@example.com SEED_ADMIN_PASSWORD='choose a password' \
  python3 scripts/seed-demo.py
```

The account is registered if it does not exist. On its first run it is not an admin yet, so the
script exits with code 2 and prints the user id and the variables to put in `.env`. Set them,
run the command it prints, and run the script again. Running it again later adds nothing, and a
run that stopped half way is completed by the next one. Events are matched by name, products by
SKU, bookings by customer and event and orders by booking, so renaming a seeded event makes the
next run create it again.

You can log in as `demo.an`, `demo.binh`, `demo.chi`, `demo.dung` or `demo.ha` (`@example.com`)
with the password the script prints at the end. A held booking expires after 10 minutes and then
shows as cancelled; a later run leaves it that way.

| Variable | Meaning |
|---|---|
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | The admin account |
| `SEED_ADMIN_TOKEN` | A ready admin token, used instead of the email and password |
| `SEED_CUSTOMER_PASSWORD` | Password of the demo customers, for a local stack only |
| `SEED_GATEWAY_URL` | Default `http://localhost:8000`. Only `localhost`, `127.0.0.1` and `::1` are accepted |

To remove the data, reset the stack's volumes ([Stop and reset](#stop-and-reset)).

## Book a seat through the gateway

Register and log in:

```bash
curl -s -X POST http://localhost:8000/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"correct horse battery staple"}'
```

```bash
TOKEN=$(curl -s -X POST http://localhost:8000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"correct horse battery staple"}' | jq -r .token)
```

Creating an event is limited to admins. Print your user id (the token's `sub`):

```bash
echo "$TOKEN" | cut -d. -f2 | tr '_-' '/+' | jq -rR '. + "==" | @base64d | fromjson | .sub'
```

Put that id in the admin lists in `.env` (comma-separated for more than one), then recreate the
containers that read them:

```ini
EVENT_ADMIN_USER_IDS=<your user id>
PRODUCT_ADMIN_USER_IDS=<your user id>
USER_ADMIN_USER_IDS=<your user id>
ANALYTICS_ADMIN_USER_IDS=<your user id>
WEB_ADMIN_USER_IDS=<your user id>
```

```bash
docker compose up -d event-service product-service user-service analytics-service web
```

Then restart Kong:

```bash
docker compose restart kong
```

> [!NOTE]
> Kong keeps the old address of a recreated container. Whenever you recreate or rebuild a service,
> restart Kong too, or some requests answer `502`.

Create an event and pick one of its seats (give Kong a few seconds to come back):

```bash
EVENT_ID=$(curl -s -X POST http://localhost:8000/api/v1/events \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"Demo","venue":"Arena","starts_at":"2031-06-01T19:00:00Z","ends_at":"2031-06-01T22:00:00Z",
       "layout":{"sections":[{"name":"A","rows":2,"seats_per_row":5,"price_minor":5000}]}}' | jq -r .event.id)
```

```bash
SEAT_ID=$(curl -s "http://localhost:8000/api/v1/events/$EVENT_ID/seats" | jq -r '.data[0].id')
```

Book it. The booking starts as `pending`:

```bash
BOOKING_ID=$(curl -s -X POST http://localhost:8000/api/v1/bookings \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"event_id\":\"$EVENT_ID\",\"seat_ids\":[\"$SEAT_ID\"]}" | jq -r .id)
```

A moment later it is `held`:

```bash
curl -s "http://localhost:8000/api/v1/bookings/$BOOKING_ID" \
  -H "Authorization: Bearer $TOKEN" | jq -r .status
```

Confirm it within 10 minutes:

```bash
curl -s -X POST "http://localhost:8000/api/v1/bookings/$BOOKING_ID/confirm" \
  -H "Authorization: Bearer $TOKEN" | jq -r .status
```

Or cancel it, which frees the seat:

```bash
curl -s -X POST "http://localhost:8000/api/v1/bookings/$BOOKING_ID/cancel" \
  -H "Authorization: Bearer $TOKEN" | jq -r .status
```

Apart from registering and logging in, only reading events and the product catalog and menus works
without a token. Everything else needs `Authorization: Bearer <token>`. A user can read only their
own record under `/api/v1/users`; the user list, analytics and catalog changes are for admins.

More requests, including product orders: [curl-examples.md](curl-examples.md) and the
[Postman collection](postman/ticket-platform.postman_collection.json).

## Watch the saga

Check the Debezium connectors:

```bash
curl -s "http://localhost:8083/connectors?expand=status" \
  | jq 'map_values(.status | {connector: .connector.state, tasks: [.tasks[].state]})'
```

Follow a topic (`user.events`, `booking.events`, `seat_reservation.events`,
`subscription.events`, `product_order.events`, `membership.events`, or any of them with `.dlq`):

```bash
docker compose exec kafka kafka-console-consumer.sh \
  --bootstrap-server localhost:9092 --topic booking.events --from-beginning \
  --property print.headers=true
```

`kafka-init` runs once, so a stack that was started before `membership.events` existed needs
`docker compose up kafka-init` to create it and its `.dlq` topic.

Read one service's logs:

```bash
docker compose logs -f booking-service
```

To find out why something is stuck, use the [observability runbook](observability-runbook.md).
`scripts/replay-dlq.sh` replays a dead-lettered message.

## Configuration

`docker compose` reads `.env`. Every value has a local default in `docker-compose.yml`, so the
stack also starts without the file. [`.env.example`](../.env.example) documents the settings.

| Setting | What to know |
|---|---|
| `EVENT_ADMIN_USER_IDS`, `PRODUCT_ADMIN_USER_IDS`, `USER_ADMIN_USER_IDS`, `ANALYTICS_ADMIN_USER_IDS` | Who may create events, manage the catalog, read other users and read analytics. Empty by default, so nobody can. |
| `WEB_ADMIN_USER_IDS` | Who sees the web app's admin screens. The services still check their own lists. |
| `JWT_ISSUER` | Must match the consumer `key` in `kong/kong.yml`, or Kong rejects every token. |
| `KONG_TRUSTED_IPS`, `KONG_REAL_IP_HEADER` | Rate limits are counted per client address. Behind a proxy, set these or every client counts as the proxy. |
| `BOOKING_HOLD_TIMEOUT`, `BOOKING_PENDING_TIMEOUT`, `SEAT_HOLD_TIMEOUT` | Saga timeouts in seconds (600, 120, 1800). |
| `RENEWAL_*`, `PAYMENT_*`, `EMAIL_*` | Subscription renewals. Compose does not pass these to `user-service`, so they apply only when you run it outside Docker. |

### Token signing keys

Tokens are signed with RS256. On first start the `jwt-keys` job creates a key pair in two Docker
volumes. Only `user-service` mounts the private key; the other services and Kong get the public
key (`kong/start.sh` puts it into `kong/kong.yml`). Nothing secret is committed.

To replace the keys, remove the containers, delete both volumes and start again. Every token issued
before that stops working. The volume names start with your Compose project name, which is normally
the checkout's folder name:

```bash
docker compose down
```

```bash
docker volume ls --filter name=jwt_
```

```bash
docker volume rm <project>_jwt_private_key <project>_jwt_public_key
```

## Exposing the stack to a network

Compose publishes every port on `127.0.0.1` only. Kafka, Kafka Connect, Prometheus and the service
ports have no authentication, and the databases and Grafana use default passwords. The Kong admin
API is not published at all.

> [!WARNING]
> The default logins are only safe while nobody else can reach these ports. Widening
> `HOST_BIND_IP` puts them on the network:
>
> - Each Postgres password defaults to its user name (`USER_DB_PASSWORD`,
>   `ANALYTICS_DB_PASSWORD`, `EVENT_DB_PASSWORD`, `BOOKING_DB_PASSWORD`,
>   `PRODUCT_DB_PASSWORD`) and Grafana is `admin` / `admin` (`GRAFANA_ADMIN_PASSWORD`).
>   Change them before the first start. Both keep the password in their volume, so on an
>   existing stack change it inside Postgres or Grafana, or recreate the volume.
> - The Debezium connector files in `debezium/` repeat the database passwords. Change them too,
>   or the events stop being published.
> - Kafka, Kafka Connect, Prometheus and the service ports have no authentication, so no
>   password protects them: whoever reaches them can read data, forge events or add
>   connectors. Restrict them with a firewall.

- `KONG_PROXY_BIND_IP=0.0.0.0` exposes only the gateway.
- `HOST_BIND_IP` does the same for everything else. Leave it unset on any network you do not fully
  trust.

Before starting a stack with either address widened, run this. It reads `.env` and fails, naming
each password still at its default:

```bash
scripts/check-default-passwords.sh
```

## Run one service outside Docker

Start the stack, stop the container you want to replace, and run the service from source. For
example:

```bash
docker compose stop event-service
```

Kong keeps routing to the containers, so call your local process on its own port.

Each service needs the public key that matches whoever signs your tokens. If `user-service` stays
in Docker, copy its public key:

```bash
mkdir -p .jwt && docker compose cp user-service:/run/jwt-public/jwt-public.pem .jwt/stack-public.pem
```

Then use `../../.jwt/stack-public.pem` as `JWT_PUBLIC_KEY_FILE` below. To run `user-service` itself
from source, create your own pair and use it for every service you run this way:

```bash
scripts/gen-jwt-keys.sh .jwt .jwt
```

**event-service**

```bash
cd services/event-service && \
DATABASE_URL=postgres://event_service:event_service@localhost:5435/event_service \
KAFKA_BROKERS=localhost:9094 \
JWT_PUBLIC_KEY_FILE=../../.jwt/stack-public.pem \
go run ./cmd
```

**analytics-service**

```bash
cd services/analytics-service && \
DATABASE_URL=postgres://analytics_service:analytics_service@localhost:5434/analytics_service \
KAFKA_BROKERS=localhost:9094 \
JWT_PUBLIC_KEY_FILE=../../.jwt/stack-public.pem \
go run ./cmd
```

**booking-service** (port 8085, because Kafka Connect holds 8083)

```bash
cd services/booking-service && \
DATABASE_URL=postgres://booking_service:booking_service@localhost:5436/booking_service \
PORT=8085 \
KAFKA_BROKERS=localhost:9094 \
JWT_PUBLIC_KEY_FILE=../../.jwt/stack-public.pem \
cargo run
```

**user-service**

```bash
cd services/user-service && \
DATABASE_URL=postgres://user_service:user_service@localhost:5433/user_service \
KAFKA_BROKERS=localhost:9094 \
JWT_PRIVATE_KEY_FILE=../../.jwt/jwt-private.pem \
JWT_PUBLIC_KEY_FILE=../../.jwt/jwt-public.pem \
cargo run
```

**product-service**

```bash
cd services/product-service && npm ci && \
DATABASE_URL=postgres://product_service:product_service@localhost:5437/product_service \
KAFKA_BROKERS=localhost:9094 \
JWT_PUBLIC_KEY_FILE=../../.jwt/stack-public.pem \
npm run start:dev
```

**web** serves on <http://localhost:5173> and proxies `/api` to Kong on `localhost:8000`
(`API_PROXY_TARGET` overrides it):

```bash
cd web && npm ci && npm run dev
```

## Tests

Tests follow [testing-in-microservices](https://github.com/buixuankhai1204/testing-in-microservices):
unit tests sit next to the code, and each service's `tests/` folder has one file per other type.
The runner takes a tier (`unit`, `integration`, `component`, `contract`, `e2e`) and a service
(`analytics`, `event`, `payment`, `booking`, `user`, `product`, `all`):

```bash
scripts/run-tests.sh unit all
```

```bash
scripts/run-tests.sh integration event
```

```bash
scripts/run-tests.sh component all
```

```bash
scripts/run-tests.sh contract all
```

- Unit tests need no Docker. The integration and component tiers start their own Postgres and
  Kafka with Testcontainers.
- The Go contract tests need the Pact FFI library (`pact-go install -d ~/.pact/lib`).
- `product-service` has unit, integration and component tiers only.

End-to-end tests need the running stack:

```bash
E2E_BASE_URL=http://localhost:8000 scripts/run-tests.sh e2e all
```

Suites that create events or act as an admin need more variables; see the testing table in
[CLAUDE.md](../CLAUDE.md).

Web app checks, and a browser end-to-end run that starts its own copy of the stack and removes it
afterwards:

```bash
cd web && npm ci && npm run lint && npm run typecheck && npm test && npm run build
```

```bash
scripts/run-web-e2e.sh
```

The run includes an accessibility check (`web/e2e/a11y.spec.ts`) that fails on a serious or
critical violation, contrast included. To run one spec, pass it on:
`scripts/run-web-e2e.sh a11y`. The first-load JavaScript budget is checked separately, after a
build, with `npm run check:bundle` in `web/`.

### A separate stack per ticket

To run a second, isolated copy next to this one (its own databases, Kafka, keys and ports, only
the services you name), use `scripts/ticket-env.py`:

```bash
python3 scripts/ticket-env.py up my-fix --services booking
```

```bash
eval "$(python3 scripts/ticket-env.py env my-fix)"
```

```bash
python3 scripts/ticket-env.py down my-fix
```

The agents use the same tool for every ticket; see
[development-workflow.md](development-workflow.md#per-ticket-environments).

Load and stress tests: [stress-testing.md](stress-testing.md) and
[load-testing-view-event.md](load-testing-view-event.md).

## Stop and reset

Stop the containers and keep the data:

```bash
docker compose down
```

Delete everything, including the databases, Grafana's data and the signing keys:

```bash
docker compose down -v
```
