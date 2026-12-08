# Design: Order food and drinks between seat pick and payment

Epic: [epic.md](epic.md) · Tasks: [tasks.md](tasks.md)

## Overview

product-service already knows how to take an add-on order for a booking and how to undo it when
the booking is cancelled; it only lacks a way to learn that a booking is held. booking-service
moves a booking to `held` when `SeatReserved` arrives but announces nothing. This epic adds one
event, `BookingHeld`, written to booking-service's outbox in that same transaction. product-service
records it in its `booking_refs` projection as a third, lowest-ranked status (`held` <
`confirmed` < `cancelled`, never downgraded, enforced in SQL) together with the hold expiry, and
accepts orders for a held booking until that expiry. Nothing new is needed for the unhappy end: when a hold expires
or the owner cancels, booking-service already publishes `BookingCancelled`, and product-service
already cancels the booking's placed order and returns the stock. The web booking page shows the
existing add-ons feature for a held booking, below "Confirm booking", and a `booking_id`
filter on the order list lets it show that booking's order, and its cancellation, on every
status. No synchronous call between services is added,
which keeps to the choreography rule in CLAUDE.md.

## Sequence diagrams

Every requirement appears in at least one step. Steps are cited as `D<n>.<step>`.

### D1 — A seat hold is announced and recorded by the shop

```mermaid
sequenceDiagram
    autonumber
    participant ES as event-service
    participant K as Kafka
    participant BS as booking-service
    participant BDB as booking DB
    participant PS as product-service
    participant PDB as product DB

    ES->>K: SeatReserved (seat_reservation.events, key=booking_id)
    K->>BS: SeatReserved
    BS->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE (pending) → held, hold_expires_at = now + 10m → outbox(BookingHeld)
    Note over BDB,K: Debezium tails the WAL
    BS->>K: BookingHeld (booking.events, key=booking_id)
    K->>PS: BookingHeld
    PS->>PDB: txn: processed_events? → booking_refs insert held with hold_expires_at, no change if confirmed or cancelled
```

### D2 — The buyer orders food and drinks during the hold

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant PS as product-service
    participant PDB as product DB
    participant K as Kafka

    C->>BS: GET /api/v1/bookings/{id}
    BS-->>C: 200 {status: held, hold_expires_at}
    C->>PS: GET /api/v1/products/events/{ticketed_event_id}/menu
    PS-->>C: 200 menu with prices and stock
    C->>PS: POST /api/v1/product-orders {booking_id, items}
    PS->>PDB: txn: booking_refs FOR SHARE (owner is caller, held and now < hold_expires_at, or confirmed) → price lines → conditional stock UPDATE (all lines or none) → product_orders(placed) + items + outbox(ProductOrderPlaced)
    alt order taken
        PS-->>C: 201 Created {order}
        PS->>K: ProductOrderPlaced (product_order.events, key=booking_id)
    else hold not recorded yet, rolled back
        PS-->>C: 409 booking not confirmed, the web retries
    else hold expired, rolled back
        PS-->>C: 409 booking hold expired
    else stock short, rolled back
        PS-->>C: 409 insufficient stock, the web refreshes the menu
    end
    C->>PS: GET /api/v1/product-orders?booking_id={id}
    PS-->>C: 200 {data: [order], pagination}
```

### D3 — Confirming keeps the add-on order

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB
    participant K as Kafka
    participant PS as product-service
    participant PDB as product DB

    C->>BS: POST /api/v1/bookings/{id}/confirm
    BS->>BDB: txn: SELECT bookings FOR UPDATE (held, not expired) → confirmed + outbox(BookingConfirmed)
    BS-->>C: 200 {status: confirmed}
    opt the buyer orders before product-service has consumed BookingConfirmed
        C->>PS: POST /api/v1/product-orders {booking_id, items}
        PS-->>C: 409 booking hold expired (ref still held past its expiry), the web retries because it knows the booking is confirmed
    end
    BS->>K: BookingConfirmed (booking.events, key=booking_id)
    K->>PS: BookingConfirmed
    PS->>PDB: txn: processed_events? → booking_refs held → confirmed, insert confirmed if absent, cancelled stays
    Note over PS,PDB: the placed order is untouched
    C->>PS: GET /api/v1/product-orders?booking_id={id}
    PS-->>C: 200 {data: [order placed], pagination}
```

### D4 — The hold ends without a confirm and the order is released

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB
    participant K as Kafka
    participant PS as product-service
    participant PDB as product DB
    participant AS as analytics-service

    alt the hold expires
        BS->>BDB: txn: (reaper) held and hold_expires_at passed → cancelled(hold_expired) + outbox(BookingCancelled)
    else the owner cancels
        C->>BS: POST /api/v1/bookings/{id}/cancel
        BS->>BDB: txn: SELECT bookings FOR UPDATE → cancelled(user_cancelled) + outbox(BookingCancelled)
        BS-->>C: 200 {status: cancelled}
    end
    BS->>K: BookingCancelled (booking.events, key=booking_id)
    K->>PS: BookingCancelled
    PS->>PDB: txn: processed_events? → booking_refs cancelled → placed order cancelled(booking_cancelled) + stock returned + outbox(ProductOrderCancelled)
    PS->>K: ProductOrderCancelled (product_order.events, key=booking_id)
    K->>AS: ProductOrderCancelled
    loop while the booking is cancelled and its order still reads placed, a bounded poll
        C->>PS: GET /api/v1/product-orders?booking_id={id}
        PS-->>C: 200 {data: [order cancelled(booking_cancelled)], pagination}
    end
```

## Changes by service

### booking-service (Rust)

| Layer | Change |
|---|---|
| domain | `BookingHeld` event (`event_id`, `booking_id`, `user_id`, `ticketed_event_id`, `seat_ids`, `hold_expires_at`, `occurred_at`) and its `DomainEvent` variant and `event_type` `"BookingHeld"` |
| usecase | `HoldBookingUseCase`: after `booking.hold(now, ttl)` and `update_status`, call `write_outbox` with `BookingHeld` on the same transaction, only when the status actually moved from `pending` |
| adapter | none: `write_outbox` already serialises any `DomainEvent` and the existing connector routes `aggregate_type = booking` to `booking.events` |

### product-service (NestJS)

| Layer | Change |
|---|---|
| domain | `BookingRefStatus` gains `held`; `BookingRef.held(input, holdExpiresAt, now)`; `holdExpiresAt` on the ref; `assertOrderableBy(userId, now)` refuses a held ref at or after its expiry with `BookingHoldExpiredError` (conflict, `booking hold expired`). The rank `held` < `confirmed` < `cancelled` lives in the repository SQL only |
| platform/port | `BookingRefRepository.insertHeldIfAbsent(tx, ref)`; `upsertConfirmed` replaces `insertConfirmedIfAbsent` and upgrades only from `held`; `ProductOrderRepository` list takes an optional `bookingId` |
| usecase | `RecordBookingHeldUseCase` (`processed_events` check, then `insertHeldIfAbsent`, one transaction); `PlaceProductOrderUseCase` passes `now` to `assertOrderableBy`; `ListProductOrdersUseCase` takes `bookingId` |
| adapter/http | `GET /api/v1/product-orders` accepts `booking_id` (UUID, validated); the global exception filter maps the new conflict to 409 |
| adapter/repository | `booking_refs` SQL: held insert `ON CONFLICT DO NOTHING`; confirmed upsert `ON CONFLICT DO UPDATE SET status = 'confirmed' WHERE booking_refs.status = 'held'`; list query filters `user_id = $caller AND booking_id = $id` |
| adapter/messaging | `parseBookingEvent` accepts `BookingHeld` (payload adds `hold_expires_at`), routed to `RecordBookingHeldUseCase`; poison and retry handling unchanged |
| migrations | `booking_refs.status` CHECK widened to `held`, `confirmed`, `cancelled` (new constraint `NOT VALID`, validated, old one dropped), nullable `hold_expires_at TIMESTAMPTZ`; an index on `product_orders (booking_id)` built `CONCURRENTLY` in its own non-transactional migration |

### web (React)

| Area | Change |
|---|---|
| `app/pages/BookingPage.tsx` | an add-ons section rendered as the page's own content, which `FollowedBooking` places below the hold countdown and "Confirm booking", after the progress bar and ticket stub: the composer while the booking is `held` or `confirmed` and has no placed order; the booking's order summary for `held`, `confirmed` and `cancelled`. On every booking status change the page invalidates the booking's orders |
| `features/addons` | `useBookingOrders(bookingId)` over `GET /api/v1/product-orders?booking_id=`, polling every few seconds for at most one minute while the booking is `cancelled` and its order still reads `placed`; an order summary component (items, total, status, cancel reason, the existing `CancelOrder` while placed); `describeOrderError` maps `booking hold expired` and `order already exists for booking`, and words `booking not confirmed` as catching up |
| `features/addons` retry | `placeOrderOnceConfirmed` also retries `booking hold expired` when the caller says the booking is `confirmed` (D3 opt); `OrderComposer` passes the booking status in. The order button shows its pending state while retries run |
| `web/e2e` | the booking flow adds a drink during the hold, confirms, and sees the order still placed on the booking page |

Buyer-facing texts (R9), shown once the retries have run out: `booking not confirmed`, or `booking hold expired` on a confirmed booking → "The shop has not caught up with your booking yet. Try again in a moment."; `booking hold expired` on a held booking → "Your seat hold has expired, so food and drinks can no longer be added."; `order already exists for booking` → "This booking already has a food and drinks order. Cancel it to order something else."

## API

| Method | Path | Auth | Kong route and limit | Request | Responses |
|---|---|---|---|---|---|
| POST | `/api/v1/product-orders` (existing) | JWT | `product-order-routes`, 300/min | `{booking_id, items: [{product_id, quantity}]}` | 201 order; 400; 404 not the owner; 409 `booking not confirmed` (unknown to the shop yet), `booking hold expired` (new), `booking cancelled`, `insufficient stock`, `order already exists for booking` |
| GET | `/api/v1/product-orders` (existing, new filter) | JWT | `product-order-routes`, 300/min | `limit`, `offset`, optional `booking_id` (UUID) | 200 `{data, pagination}`; 400 invalid `booking_id` |

## Events

| Event | aggregate_type | Topic | Key | Producer | Consumer group(s) | Delivery | Payload |
|---|---|---|---|---|---|---|---|
| `BookingHeld` (new) | `booking` | `booking.events` | `booking_id` | booking-service (outbox, CDC) | `product-service-booking-events`; event-service and analytics-service skip it | at-least-once, deduped on `event_id` in `processed_events`, so effectively once | `event_id` uuid, `booking_id` uuid, `user_id` uuid, `ticketed_event_id` uuid, `seat_ids` uuid[], `hold_expires_at` RFC 3339, `occurred_at` RFC 3339 |

Saga delta: step 3a of `docs/sagas/seat-reservation.md` now emits `BookingHeld`;
`docs/sagas/product-order.md` gains the held projection and the held-order rules. No new topic,
DLQ or connector: `booking.events`, `booking.events.dlq` and the booking-service connector exist.
Compensation is unchanged and already in place: `BookingCancelled` cancels the add-on order (D4).
Stuck state: a `held` booking_ref whose `BookingCancelled` or `BookingConfirmed` never arrives
cannot take orders after `hold_expires_at` (R5), and booking-service's reaper still cancels the
booking, so nothing new needs a reaper.

## Data

1. product-service, migration A (transactional): add nullable `booking_refs.hold_expires_at
   TIMESTAMPTZ`; add `booking_refs_status_check_v2 CHECK (status IN ('held','confirmed','cancelled')) NOT VALID`;
   drop the old status check. Only widens what is allowed, so the running version is
   unaffected. `down()` deletes `held` rows, drops `booking_refs_status_check_v2`, restores the
   old check `NOT VALID` and drops `hold_expires_at`.
2. product-service, migration B (transactional, a separate later file):
   `VALIDATE CONSTRAINT booking_refs_status_check_v2`, so the validating scan does not run under
   the lock `ADD CONSTRAINT` took. `down()` does nothing.
3. product-service, migration C (`transaction = false`, honoured because migrations run with
   `transaction: 'each'`): `SET statement_timeout = 0`, drop `idx_product_orders_booking` if a
   failed earlier build left it invalid, then `CREATE INDEX CONCURRENTLY IF NOT EXISTS
   idx_product_orders_booking ON product_orders (booking_id, created_at DESC, id)` for the list
   filter, resetting the timeout in a `finally` so a failed build never returns a connection
   without it. `down()` is `DROP INDEX CONCURRENTLY IF EXISTS idx_product_orders_booking`.

No booking-service schema change.

## Failure handling

| Failure | Detected by | Response | Diagram |
|---|---|---|---|
| The buyer orders before product-service has processed `BookingHeld` | no `booking_refs` row | 409 `booking not confirmed`, and the web retries with its existing waits | D2.9 |
| The buyer orders after the hold expiry but before `BookingCancelled` arrives | `now >= hold_expires_at` on a held ref | 409 `booking hold expired`, nothing written | D2.10 |
| The buyer confirms just before expiry and orders before `BookingConfirmed` is consumed | held ref past its expiry on a booking the web knows is confirmed | 409 `booking hold expired`; the web retries with the existing waits and shows the catching-up text | D3.4–D3.5 |
| Not enough stock | conditional stock update | 409 `insufficient stock`, rolled back, menu refreshed | D2.11 |
| The hold expires or the owner cancels after an order was placed | `BookingCancelled` | order cancelled, stock returned, `ProductOrderCancelled`; the page polls until it reads the cancelled order | D4 |
| `BookingHeld` arrives after `BookingConfirmed` or `BookingCancelled` | existing ref of higher rank | no change | D1.6 |
| Duplicate `BookingHeld` | `processed_events` | committed, no-op | D1.6 |
| `BookingHeld` is poison or runs out of retries | consumer classification | dead-lettered to `booking.events.dlq` (DLQ depth alert); the buyer gets `booking not confirmed` for that hold and can order after confirming; replay with `scripts/replay-dlq.sh` | D1.6 |
| `BookingHeld` consumed by a product-service whose schema lacks `held` | CHECK violation `23514` | permanent, dead-lettered as above; prevented by the deploy order | D1.6 |

## Security

The caller is the JWT subject. An order needs `booking_refs.user_id = caller` (a stranger gets
404, as today), and the list filter is applied inside `WHERE user_id = $caller`, so a guessed
`booking_id` reveals nothing. `booking_id` is validated as a UUID before it reaches SQL.
`BookingHeld` carries no personal data beyond the user id other booking events already carry.

## Observability

No new metric. Existing request metrics cover the order routes; product-service's consumer logs
poison, retry and dead-letter outcomes; consumer lag and DLQ depth alerts already cover
`booking.events`. Cancelled add-on orders keep their `booking_cancelled` reason, visible on the
order and in `product_order_outcomes`.

## Rollout

1. product-service first: migrations A, B and C, then the code that records `BookingHeld` and
   accepts held orders. With booking-service not yet publishing, behaviour is unchanged.
2. booking-service second: it starts publishing `BookingHeld`. Deployed earlier, its events would
   be skipped by the old product-service and lost for those bookings (they would simply behave as
   before the epic).
3. web last.

Rollback: revert in the reverse order, web first. A new web against an old product-service gets
400 on `?booking_id=` (unknown query parameters are rejected), so the web must not outlive the
product-service change. booking-service reverts cleanly. Reverting product-service leaves `held` rows,
which the old code treats as orderable without an expiry check and never upgrades to
`confirmed`; acceptable for the time a rollback lasts, and `BookingCancelled` still wins.

## Decisions

| Decision | Why | Alternatives considered |
|---|---|---|
| A new `BookingHeld` event | product-service must learn about the hold without a synchronous call between services (CLAUDE.md); every `booking.events` consumer already skips unknown types | product-service calling booking-service over HTTP (breaks choreography); web holding a local cart and ordering after confirm (no stock reserved, confirm can succeed while the order fails) |
| Rank `held` < `confirmed` < `cancelled` in `booking_refs` | the projection stays monotonic, so any arrival order converges, as the product-order saga already requires | separate columns per status (more state for the same rule) |
| product-service enforces the hold expiry itself | the expired-but-not-yet-cancelled window would otherwise accept orders that are cancelled seconds later | trusting `BookingCancelled` alone |
| Keep the `booking not confirmed` 409 text | web clients from before this epic retry on that exact text | a new `booking not ready` text, which needs both texts during rollout |
| No hold extension for add-ons | keeps the seat-reservation saga unchanged | extending the hold on order, which changes booking-service, the reaper and seat locks |

## Traceability

| Requirement | Diagram steps | Tasks |
|---|---|---|
| R1 | D1.1–D1.4 | T2 |
| R2 | D1.5–D1.6 | T1, T3 |
| R3 | D3.6–D3.10 | T3, T4 |
| R4 | D2.5–D2.8 | T4 |
| R5 | D2.6, D2.10 | T4 |
| R6 | D4.5–D4.9 | T4 |
| R7 | D2.12–D2.13 | T1, T5 |
| R8 | D2.1–D2.13, D3.9–D3.10 | T6 |
| R9 | D2.9–D2.11, D3.4–D3.5 | T6 |
| R10 | D4.10–D4.11 | T6 |
