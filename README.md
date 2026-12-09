# Ticket Booking Platform

A ticket booking system built as five microservices and a web app behind one Kong gateway. A
customer picks seats, gets a 10-minute hold, can add food and drinks, and confirms. The services
are written in Rust, Go and TypeScript on purpose, share no database, and coordinate through Kafka.
The repository also carries an AI agent workflow that takes a change from a written spec or an
issue to a reviewed pull request.

**To run it, follow [Running the project](docs/running-locally.md).**

## Architecture

```mermaid
flowchart LR
    client([Browser or API client]) --> kong[Kong Gateway :8000]

    kong --> web[web]
    kong --> us[user-service]
    kong --> es[event-service]
    kong --> bs[booking-service]
    kong --> ps[product-service]
    kong --> an[analytics-service]

    us & es & bs & ps -.->|outbox, published by Debezium| kafka[(Kafka)]
    kafka -.->|events| es & bs & ps & an
```

Solid arrows are REST requests, dotted arrows are events.

- **One entry point.** Kong routes by path, checks tokens and rate-limits each client address.
  [`kong/kong.yml`](kong/kong.yml) is the source of truth for routes and ports.
- **One database per service.** No service reads another's tables. A service that needs another's
  facts keeps its own copy, built from events.
- **No calls between services.** State that spans services moves through a
  [choreography saga](docs/sagas/seat-reservation.md): each service reacts to events and undoes its
  own step on failure. There is no coordinator.
- **Transactional outbox.** An event is written in the same database transaction as the change it
  describes, and Debezium publishes it from the database log. Consumers drop duplicates by event
  id and move what they cannot process to a dead-letter topic.
- **Clean Architecture in every backend service.** `domain` ← `platform/port` ← `usecase` ←
  adapters, with the use case owning the transaction.
- **Tokens are RS256.** Only `user-service` holds the private key.
- **Observability.** JSON access logs with a shared request id, Prometheus metrics, a Grafana
  dashboard and alerts ([runbook](docs/observability-runbook.md)).

## Microservices

| Service | Stack | Port | What it does |
|---|---|---|---|
| [`user-service`](services/user-service) | Rust, axum | 8081 | Register, log in, profiles; subscriptions with scheduled renewals |
| [`event-service`](services/event-service) | Go | 8082 | Events, sections and seats; reserves, books and releases seats |
| [`booking-service`](services/booking-service) | Rust, axum | 8083 | Bookings: hold for 10 minutes, confirm, cancel; at most 10 seats per user per event |
| [`product-service`](services/product-service) | NestJS, TypeORM | 8086 | Food, drink and add-on catalog, stock per event, orders on a held or confirmed booking |
| [`analytics-service`](services/analytics-service) | Go | 8084 | Builds read models from events, for admins |
| [`web`](web) | React, Vite | 8080 | The web app, served by Kong on `/` |

Ports are the ones inside the Docker network; see
[addresses](docs/running-locally.md#addresses) for what is published on your machine.

### How a booking flows

1. `booking-service` stores the booking as `pending` and publishes `BookingRequested`.
2. `event-service` reserves the seats and publishes `SeatReserved` or `SeatReservationFailed`.
3. `booking-service` holds the booking (`BookingHeld`) or cancels it (`BookingCancelled`).
4. While it is held, or after it is confirmed, `product-service` accepts food and drink orders.
5. The owner confirms (`BookingConfirmed`) and the seats are booked. A cancel or an expired hold
   publishes `BookingCancelled`, which frees the seats and cancels the orders.

Event catalogs, failure paths and compensations:
[seat reservation](docs/sagas/seat-reservation.md),
[product order](docs/sagas/product-order.md),
[membership discount](docs/sagas/membership-discount.md),
[subscription renewal](docs/sagas/renewal-subscriptions.md).

## How AI is applied

The repository is set up for [Claude Code](https://code.claude.com/docs): skills, agents and hooks
live in [`.claude/`](.claude), so a clone has them with no setup. There are two flows.

| Flow | For | Commands | Your part |
|---|---|---|---|
| Epic | Work bigger than one pull request, or crossing services | `/epic`, then `/epic-run` | Review one spec; running `/epic-run` is the approval |
| Issue | A bug, small feature or chore that fits in one pull request | `/issue-triage`, `/issue <n>`, `/issues` | Open the issue; review and merge anything that is not low risk |

```mermaid
flowchart LR
    ask[Issue or description] --> spec["/epic: requirements, sequence diagrams, tasks"]
    spec --> gate{You review}
    gate -->|changes| spec
    gate -->|"/epic-run"| build[Implementer agent per task]
    build --> check[Verifier and reviewer agents]
    check -->|"findings, up to 3 rounds"| build
    check -->|clean| merge[Merge into main, or hand back to you]
```

What keeps the agents honest:

- **The writer never grades itself.** A separate verifier runs the checks, and reviewers cover
  code, diagrams and, where a change needs it, security, concurrency, sagas, migrations, API
  contract or scalability.
- **Diagrams are checked against the code.** A script verifies every route and event they draw; an
  agent checks transactions, ordering and failure branches.
- **Hooks back the rules.** A commit is blocked when lint or format fails, and an edit that breaks
  the layer dependency rule or writes an unsafe migration is flagged at once.
- **Merging follows fixed rules.** A finished epic merges when everything is green, unless its spec
  says a person merges. An issue pull request merges on its own only when it is low risk and green.
  Agents never push directly to `main` or force a merge.
- **Know the limit.** GitHub CI covers the web app and the diagrams. Backend builds and tests run
  on the machine doing the work.

Smaller skills scaffold a service, add an endpoint or saga step, write a migration, and add
caching, resilience or observability. Full flow:
[development workflow](docs/development-workflow.md). A worked example:
[the food-and-drinks-during-the-hold epic](docs/epics/347-held-booking-addons).

## Documentation

| Document | Contents |
|---|---|
| [Running the project](docs/running-locally.md) | Start, first requests, configuration, tests |
| [Development workflow](docs/development-workflow.md) | The AI flows, PR format, hooks |
| [Sagas](docs/sagas) | Events, failure sequences, compensation |
| [curl examples](docs/curl-examples.md), [Postman collection](docs/postman/ticket-platform.postman_collection.json) | Requests to try |
| [Observability runbook](docs/observability-runbook.md) | Diagnosing the running stack |
| [Stress testing](docs/stress-testing.md) | k6 scenarios and their invariants |
| [CLAUDE.md](CLAUDE.md) | Architecture and coding conventions in full |

## Current limits

- This is a local development setup: one Kafka broker, no replication.
- There is no payment step for tickets: confirming a held booking ends the flow. Subscription
  renewals use stub payment and email providers unless you configure real ones.
- There is no distributed tracing or log aggregation yet.
