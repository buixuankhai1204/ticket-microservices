# Design: Seed meaningful demo data into the local stack

Epic: [epic.md](epic.md) · Tasks: [tasks.md](tasks.md)

## Overview

`scripts/seed-demo.py` is an HTTP client of the platform. It goes through Kong like any other
client, so every domain rule, outbox event and saga runs as in real use, and analytics, stars and
product booking references fill themselves. No service changes. Data is declared as constants in
the script; each step looks up what exists before creating it. The gateway defaults to
`http://localhost:8000` and any non-loopback host is refused before the first request.

## Data set

| Events (status) | Venue layout |
|---|---|
| Midnight Premiere, Symphony Under Stars, Indie Night Live, City Derby Final, DevConf Saigon (`on_sale`) | one hall each, 2 or 3 priced sections, 40 to 80 seats |
| Comedy Gala (`paused`), Jazz on the Roof (`cancelled`), Winter Ballet (`draft`) | same shape |

10 products: 3 `drink`, 3 `food`, 2 `snack`, 2 `merchandise`, SKUs `DEMO-…`, stock 100 each, so five
orders never exhaust it. Customers: `demo.an`, `demo.binh`, `demo.chi`, `demo.dung`, `demo.ha`
(`@example.com`). Each of the first
2 customers books 3 of the 5 `on_sale` events and the other 3 book 2 each, 12 bookings in the order
`confirmed` ×8, `held` ×2, `cancelled` ×2. SKUs are `DEMO-DRINK-1` to `-3`, `DEMO-FOOD-1` to `-3`,
`DEMO-SNACK-1` and `-2`, `DEMO-MERCH-1` and `-2`.
Dates are 14 to 120 days ahead.

## Sequence diagrams

The diagrams show the service behind the gateway. All arrows are existing behaviour.

### D1 — Seed the catalog

```mermaid
sequenceDiagram
    autonumber
    actor S as seed script
    participant US as user-service
    participant ES as event-service
    participant PS as product-service

    alt gateway host is not loopback
        Note over S: exit 1, no request sent
    end
    alt SEED_ADMIN_TOKEN not set
        S->>US: POST /api/v1/auth/register {email, password}
        US-->>S: 201, or 400 email already registered
        S->>US: POST /api/v1/auth/login {email, password}
        US-->>S: 200 {token}
        alt register or login refused
            US-->>S: any other 400, or 401, or 429 too many login attempts
            Note over S: exit non-zero
        end
    end
    S->>ES: GET /api/v1/admin/events
    ES-->>S: 200 names and statuses, all pages
    S->>PS: GET /api/v1/products/events/{eventID}/inventory
    PS-->>S: 200 admin allowed, probed with the nil UUID
    S->>ES: POST /api/v1/events {name, venue, layout, status}
    ES-->>S: 201 {event, seat_count}
    alt planned paused and still on_sale
        S->>ES: POST /api/v1/admin/events/{eventID}/pause
    else planned cancelled and on_sale or paused
        S->>ES: POST /api/v1/admin/events/{eventID}/cancel {reason}
    end
    S->>PS: GET /api/v1/products
    PS-->>S: 200 all pages, limit 100, matched by SKU
    S->>PS: POST /api/v1/products {sku, name, category, price_minor}
    PS-->>S: 201 product
    S->>PS: PUT /api/v1/products/events/{eventID}/inventory/{productId} {stock_total}
    PS-->>S: 200 inventory
```

### D2 — Seed customer activity

```mermaid
sequenceDiagram
    autonumber
    actor S as seed script
    participant US as user-service
    participant ES as event-service
    participant BS as booking-service
    participant PS as product-service

    S->>US: POST /api/v1/auth/register {email, password}
    US-->>S: 201, or 400 email already registered
    S->>US: POST /api/v1/auth/login {email, password}
    US-->>S: 200 {token}
    alt wrong password or login throttled
        US-->>S: 401, or 429 too many login attempts
        Note over S: exit non-zero
    end
    S->>BS: GET /api/v1/bookings
    BS-->>S: 200 existing bookings, matched by event
    alt no booking for this customer and event
        S->>ES: GET /api/v1/events/{eventID}/seats
        ES-->>S: 200 paged seat map, script picks available seats
        S->>BS: POST /api/v1/bookings {event_id, seat_ids}
        BS-->>S: 202 pending
        alt booking refused
            BS-->>S: 400, 404 or 409
            Note over S: exit non-zero
        end
    else a booking already exists
        Note over S: reuse it. A confirmed or cancelled one gets no further call, a run still exits 0 and counts a planned confirmed or held one as unconfirmed
    end
    Note over BS,ES: seat reservation saga, docs/sagas/seat-reservation.md
    loop while pending, capped
        S->>BS: GET /api/v1/bookings/{id}
    end
    alt still pending at the cap, or cancelled by the saga on this run
        Note over S: exit non-zero naming the booking
    else held and planned confirmed
        S->>BS: POST /api/v1/bookings/{id}/confirm
        BS-->>S: 200 confirmed, any other status ends the run
    else held and planned cancelled
        S->>BS: POST /api/v1/bookings/{id}/cancel
        BS-->>S: 200 cancelled
    else held and planned held
        Note over S: leave it held
    end
    Note over BS,PS: confirm and cancel write BookingConfirmed or BookingCancelled to the outbox in the same transaction, product-service consumes them
    S->>PS: GET /api/v1/product-orders
    alt one of the first 5 confirmed bookings with no order
        S->>PS: GET /api/v1/products/events/{eventID}/menu
        S->>PS: POST /api/v1/product-orders {booking_id, items}
        PS-->>S: 201 order
    else any other booking
        Note over S: no order
    end
```

### D3 — Refusals, limits and waits

```mermaid
sequenceDiagram
    autonumber
    actor S as seed script
    participant ES as event-service
    participant PS as product-service

    S->>ES: GET /api/v1/admin/events
    alt admin id not listed
        ES-->>S: 403 Forbidden
        Note over S: exit 2, print the token sub and .env variables
    end
    S->>PS: GET /api/v1/products/events/{eventID}/inventory
    alt admin id not listed for products
        PS-->>S: 403 Forbidden
        Note over S: exit 2, print the token sub and .env variables
    end
    S->>ES: POST /api/v1/events {name, venue, layout, status}
    alt rate limited
        ES-->>S: 429 Too Many Requests
        Note over S: wait, retry, exit non-zero after the cap
    end
    S->>PS: POST /api/v1/product-orders {booking_id, items}
    alt booking reference not arrived yet
        PS-->>S: 409 booking not confirmed
        Note over S: wait, retry up to the cap
    else any other refusal
        PS-->>S: 409 booking cancelled, hold expired or no stock
        Note over S: exit non-zero
    end
```

## Changes by service

No service changes. New files: `scripts/seed-demo.py`, `scripts/test_seed_demo.py`, and a section
in `docs/running-locally.md`.

## API

No new or changed route.

## Events

No new or changed event. The seeded writes publish the existing ones.

## Data

No migrations. All writes go through the APIs.

## Failure handling

| Failure | Detected by | Response | Diagram |
|---|---|---|---|
| Admin id not listed | 403 on the two admin reads | exit 2 with instructions, no catalog write | D3 |
| Account already registered | 400 on register | log in | D1, D2 |
| Login throttle or wrong password | 401, or 429 `too many login attempts, try again later` | exit non-zero, a capped wait cannot clear the 15 minute throttle | D1, D2 |
| Kong rate limit on any call, auth and reads included | 429 | wait (`Retry-After` if sent) and retry, capped | D3 |
| Booking not held in time, or cancelled by the saga | polling | exit non-zero naming the booking | D2 |
| Confirm refused | non-200 | exit non-zero | D2 |
| Product booking reference late | 409 `booking not confirmed` | retry, capped | D3 |
| Interrupted run | rerun | skip what exists, pause or cancel and confirm or cancel only from a status that allows it | D1, D2 |

## Security

- The script refuses a gateway host other than `localhost`, `127.0.0.1` or `::1`.
- Credentials come from the environment. Tokens and passwords of the admin are never printed. The
  demo customer password is printed on purpose.
- The script reads no key file and does not read or write `.env`.

## Observability

No new metrics. The script prints one line per step and a final count of what it created, skipped
and left unconfirmed.

## Rollout

Nothing to deploy. Removing the data means resetting the stack's volumes.

## Decisions

| Decision | Why | Alternatives considered |
|---|---|---|
| Seed through the public API | runs the real sagas, no schema coupling | SQL inserts: would skip outbox events and leave read models empty |
| Python standard library | matches `scripts/`, no install | shell with `curl` and `jq`: hard to test and to make rerunnable |
| On demand, not at stack start | an empty stack stays the default for tests | a compose one-shot |

## Traceability

| Requirement | Diagram steps | Tasks |
|---|---|---|
| R1 | D1.6–D1.13 | T1 |
| R2 | D1.14–D1.19 | T1 |
| R3 | D2.1–D2.17 | T2 |
| R4 | D2.18–D2.21 | T2 |
| R5 | D1.7, D1.15, D2.2, D2.7, D2.18 | T1, T2 |
| R6 | D3.1–D3.4 | T1 |
| R7 | D1 guard alt, before D1.1 | T1 |
| R8 | D3.6, D3.8 | T1, T2 |
| R9 | D1.5, D2.5, D2.12–D2.15, D3.9 | T1, T2 |
