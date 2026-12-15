# Saga: seat-reservation

> Status: **wired** ([§11](#11-next-actions)). This file is the contract that
> `saga-consistency-reviewer` checks the implementation against.
> The Redis seat lock in [§12](#12-redis-seat-lock-designed-not-wired) is **designed, not wired**.

## 1. Summary

A signed-in client reserves specific seats for an event by calling
`POST /api/v1/bookings` on **booking-service** (Rust/axum, port 8083, JWT
required, 300 req/min — `kong/kong.yml` `booking-routes`). booking-service
creates a `booking`
row in `pending` and announces `BookingRequested`. **event-service** (Go, port
8082) reacts by row-locking the requested `seats` and moving them
`available → reserved`, then announces `SeatReserved` — or, if the event is over
or any seat is not available / not found, `SeatReservationFailed`. booking-service reacts to that
outcome: `SeatReserved` drives the booking `pending → held`, a hold that lasts
`HOLD_PERIOD` (10 minutes), announcing `BookingHeld` so that **product-service** can
take food and drink orders for it ([product-order.md](product-order.md)); the owner then confirms it
(`held → confirmed`, announcing `BookingConfirmed`), or it expires
(`held → cancelled`, `hold_expired`). `SeatReservationFailed` drives the compensation
`pending → cancelled`. Every cancellation announces `BookingCancelled`. event-service then
finalizes its own earlier step — `BookingConfirmed` promotes the held seats
`reserved → booked` (terminal), `BookingCancelled` releases them
`reserved → available` (compensation). **analytics-service** (Go, port 8084)
consumes the two terminal booking events into the existing `booking_outcomes`
read model only. End states: booking `confirmed` (seats `booked`) or booking
`cancelled` (seats back to `available`, or never touched).

Every event in the saga is partitioned by `booking_id` end to end, so a Kafka
partition preserves per-booking ordering across every hop.

## 2. Participants and ordered steps

| # | Service | Role | Local transaction (one DB txn) | Emits |
|---|---|---|---|---|
| 1 | **booking-service** | **initiator** (`http:POST /api/v1/bookings`) | advisory lock on (user, event) → `409` if the user's `pending`, `held` and `confirmed` bookings for the event plus this one exceed 10 seats → insert `bookings` (`status='pending'`, `seat_ids`, `failure_reason=NULL`) + write/delete `outbox_events` | `BookingRequested` |
| 1b | **booking-service** | **initiator** (`http:POST /api/v1/bookings/{id}/cancel`) — owner cancellation | `SELECT … FROM bookings WHERE id=$id AND user_id=$sub FOR UPDATE` → if `pending`, `held` or `confirmed`: `UPDATE bookings SET status='cancelled', failure_reason='user_cancelled'` + write/delete `outbox_events`; if already `cancelled`: no change | `BookingCancelled` |
| 1c | **booking-service** | **initiator** (`http:POST /api/v1/admin/bookings/{id}/cancel`) — admin cancellation | `SELECT … FROM bookings WHERE id=$id FOR UPDATE` → if `pending`, `held` or `confirmed`: `UPDATE bookings SET status='cancelled', failure_reason='admin_cancelled', cancelled_by, cancel_note` + write/delete `outbox_events`; if already `cancelled`: `409` | `BookingCancelled` |
| 2 | **event-service** | reactor (`consume:BookingRequested`) | `processed_events` check → `SELECT … FROM events WHERE id=$ticketed_event_id FOR KEY SHARE` (missing, draft, cancelled, ended or paused: refuse) → `SELECT … FROM seats WHERE id = ANY($seat_ids) FOR UPDATE` → if all `available`: `UPDATE seats SET status='reserved'` + insert `seat_reservations` (`status='held'`) + write/delete `outbox_events`; else: write/delete `outbox_events` only | `SeatReserved` **or** `SeatReservationFailed` |
| 3a | **booking-service** | reactor (`consume:SeatReserved`) — hold | `processed_events` check → `SELECT … FROM bookings WHERE id=$booking_id FOR UPDATE` → if `status='pending'` and the reaper has quarantined it (`reap_quarantined_at` set, §5.9): `UPDATE bookings SET status='cancelled', failure_reason='booking_quarantined'` + write/delete `outbox_events`; else if `status='pending'`: `UPDATE bookings SET status='held', hold_expires_at=now+HOLD_PERIOD, subtotal_minor=total_price_minor` (null when the event carries no total) + write/delete `outbox_events`; else: no change | `BookingHeld` (then waits for the owner), or `BookingCancelled` for a quarantined booking |
| 3c | **booking-service** | **initiator** (`http:POST /api/v1/bookings/{id}/confirm`) — owner confirmation | `SELECT … FROM bookings WHERE id=$id AND user_id=$sub FOR UPDATE` → if `held` and `now < hold_expires_at`: `UPDATE bookings SET status='confirmed', hold_expires_at=NULL` + write/delete `outbox_events`; already `confirmed`: no change; `pending`, `cancelled`, expired, or `held` with a `pending` discount: `409` | `BookingConfirmed` |
| 3b | **booking-service** | reactor (`consume:SeatReservationFailed`) — **compensation** | `processed_events` check → `SELECT … bookings … FOR UPDATE` → if `status='pending'`: `UPDATE bookings SET status='cancelled', failure_reason=$reason` + write/delete `outbox_events` (`reason='seat_unavailable'` whatever `$reason` is) | `BookingCancelled` |
| 4a | **event-service** | reactor (`consume:BookingConfirmed`) — finalize | `processed_events` check → `SELECT … FROM seat_reservations WHERE booking_id=$booking_id FOR UPDATE` → if `status='held'`: `UPDATE seats SET status='booked' WHERE id = ANY($seat_ids)` + `UPDATE seat_reservations SET status='finalized'`; if `released` (a cancellation overtook this event): no change | — (terminal) |
| 4b | **event-service** | reactor (`consume:BookingCancelled`) — **compensation** | `processed_events` check → `SELECT … seat_reservations … FOR UPDATE` → if `status='held'`, or `'finalized'` and `reason` ∈ {`user_cancelled`, `event_cancelled`, `admin_cancelled`}: `UPDATE seats SET status='available'` + `UPDATE seat_reservations SET status='released'`; if no row: `INSERT` it as `released` so a later `BookingRequested` is refused | — (terminal) |
| 4c | **analytics-service** | reactor (`consume:BookingConfirmed` / `consume:BookingCancelled`) — read model | `processed_events` check → `INSERT INTO booking_outcomes (…, status)` (`status` = `confirmed`/`cancelled`); a `cancelled` outcome replaces a `confirmed` one, never the reverse | — (terminal) |

Steps 3a/3b are the two arms of one decision (3c is the owner's follow-up to 3a); steps 4a/4b/4c are fan-out on the
terminal booking event and run independently.

## 3. Event catalog

Topic is always `<aggregate_type>.events`; its DLQ is `<aggregate_type>.events.dlq`.
Partition key is always the `aggregate_id` (the `booking_id` for every event in
this saga). Payload keys are snake_case and become the Kafka message value
verbatim; `event_id` is the saga event's own UUID (= the `outbox_events.id`
column) and is the idempotency key. `ticketed_event_id` is the `events.id` of the
event being booked (named distinctly so it never collides with the saga
`event_id`).

| Event | `aggregate_type` | Topic | Partition key | Producer | Consumer group(s) | Delivery guarantee | Payload fields |
|---|---|---|---|---|---|---|---|
| `BookingRequested` | `booking` | `booking.events` | `booking_id` | booking-service (outbox/CDC) | `event-service-BookingRequested` | **effectively-once** — the consumer performs a seat state transition (`available→reserved`) that is harmful if replayed, and a lost event strands the booking in `pending` until the reaper; at-least-once + `processed_events` dedupe on `event_id` = exactly-once processing. | `event_id` uuid, `booking_id` uuid, `user_id` uuid, `ticketed_event_id` uuid, `seat_ids` uuid[], `requested_at` string(RFC3339) |
| `SeatReserved` | `seat_reservation` | `seat_reservation.events` | `booking_id` | event-service (outbox/CDC) | `booking-service-SeatReserved` | **effectively-once** — drives `booking pending→held`; a duplicate would restart the hold period, a loss strands `pending`. Dedupe on `event_id`. | `event_id` uuid, `booking_id` uuid, `ticketed_event_id` uuid, `seat_ids` uuid[], `total_price_minor` int (sum of the reserved seats' prices in minor units, capped at the int64 maximum; optional for the consumer), `reserved_at` string(RFC3339) |
| `SeatReservationFailed` | `seat_reservation` | `seat_reservation.events` | `booking_id` | event-service (outbox/CDC) | `booking-service-SeatReservationFailed` | **effectively-once** — drives the `pending→cancelled` compensation; a duplicate would double-cancel / double-emit, a loss strands `pending`. Dedupe on `event_id`. | `event_id` uuid, `booking_id` uuid, `ticketed_event_id` uuid, `seat_ids` uuid[], `reason` string (`seat_unavailable`\|`seat_not_found`\|`event_not_found`\|`event_ended`\|`sales_paused`\|`event_cancelled`), `failed_at` string(RFC3339) |
| `BookingHeld` | `booking` | `booking.events` | `booking_id` | booking-service (outbox/CDC) | `product-service-booking-events` (event-service and analytics-service skip it) | **effectively-once** — tells product-service the hold exists and when it ends; a duplicate is deduped on `event_id`, a loss only means no food or drink order can be placed for that booking until it is confirmed. | `event_id` uuid, `booking_id` uuid, `user_id` uuid, `ticketed_event_id` uuid, `seat_ids` uuid[], `hold_expires_at` string(RFC3339), `occurred_at` string(RFC3339) |
| `BookingConfirmed` | `booking` | `booking.events` | `booking_id` | booking-service (outbox/CDC) | `event-service-BookingConfirmed`, `analytics-service-BookingConfirmed`, `product-service-booking-events`, `user-service-booking-events` | **effectively-once** — event-service does `reserved→booked` (harmful if replayed); analytics inserts a `booking_outcomes` row under a `UNIQUE(booking_id)`; product-service records the booking as `confirmed` in `booking_refs`. All dedupe on `event_id`. | `event_id` uuid, `booking_id` uuid, `user_id` uuid, `ticketed_event_id` uuid, `seat_ids` uuid[], `occurred_at` string(RFC3339) |
| `BookingCancelled` | `booking` | `booking.events` | `booking_id` | booking-service (outbox/CDC) | `event-service-BookingCancelled`, `analytics-service-BookingCancelled`, `product-service-booking-events`, `user-service-booking-events` | **effectively-once** — event-service releases the held seats (`reserved→available`); analytics inserts a `booking_outcomes` row under `UNIQUE(booking_id)`; product-service records the booking as `cancelled` and cancels its placed orders, restoring stock. All dedupe on `event_id`. | `event_id` uuid, `booking_id` uuid, `user_id` uuid, `ticketed_event_id` uuid, `seat_ids` uuid[], `reason` string (`seat_unavailable`\|`reservation_timeout`\|`hold_expired`\|`user_cancelled`\|`event_cancelled`\|`admin_cancelled`\|`booking_quarantined`), `occurred_at` string(RFC3339) |

No event in this saga is at-most-once: every one carries state and travels
through the transactional outbox. If a best-effort "seats-selling-fast"
notification is wanted later, that is a direct Kafka producer call outside the DB
transaction, documented as lossy — not an `outbox_events` row and not part of
this saga.

**One topic, several event types.** `booking.events` carries `BookingRequested`,
`BookingHeld`, `BookingConfirmed`, and `BookingCancelled`. Each consumer group guards on the
`event_type` header and **acks-and-skips** the types it does not own (as
`analytics-service` already does on `user.events`); only poison of its *own* type,
permanent domain rejections, and retry-exhausted messages go to
`booking.events.dlq`. `seat_reservation.events` carries `SeatReserved` and
`SeatReservationFailed` with the same rule.

> Implementation note: `event-service` needs three of the four `booking.events` types and
> `analytics-service` needs two, so each *could* run a single group that switches
> on `event_type` instead of N ack-and-skip groups. Both follow the repo's
> established one-group-per-event-type precedent; collapsing is a valid local
> choice as long as a poison message of one type cannot wedge the others, and
> `product-service` does run one group for the three types it needs.

## 4. Happy path

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant B as booking-service
    participant BDB as bookings DB
    participant K as Kafka
    participant E as event-service
    participant EDB as seats / seat_reservations DB
    participant A as analytics-service

    C->>B: POST /api/v1/bookings {ticketed_event_id, seat_ids}
    B->>BDB: txn: insert bookings(status=pending) + outbox(BookingRequested)
    B-->>C: 202 Accepted {id, status: "pending"}
    Note over BDB,K: Debezium tails WAL → booking.events (key=booking_id)

    K->>E: BookingRequested  (booking.events)
    E->>EDB: txn: processed_events? → SELECT events FOR KEY SHARE (on sale) → SELECT seats FOR UPDATE (all available)<br/>→ seats: available→reserved + seat_reservations(status=held)<br/>+ outbox(SeatReserved) + processed_events
    Note over EDB,K: Debezium → seat_reservation.events (key=booking_id)

    K->>B: SeatReserved  (seat_reservation.events)
    B->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE (status=pending)<br/>→ bookings: pending→held, hold_expires_at=now+10m + outbox(BookingHeld) + processed_events
    Note over BDB,K: Debezium → booking.events (key=booking_id)
    B->>K: BookingHeld  (booking.events, key=booking_id)
    Note over K: product-service records the hold (product-order.md)
    C->>B: POST /api/v1/bookings/{id}/confirm (before the hold expires)
    B->>BDB: txn: SELECT bookings FOR UPDATE (status=held, not expired)<br/>→ bookings: held→confirmed + outbox(BookingConfirmed)
    B-->>C: 200 {status: "confirmed"}
    Note over BDB,K: Debezium → booking.events (key=booking_id)

    K->>E: BookingConfirmed  (booking.events)
    E->>EDB: txn: processed_events? → SELECT seat_reservations FOR UPDATE (status=held)<br/>→ seats: reserved→booked + seat_reservations: held→finalized + processed_events
    K->>A: BookingConfirmed  (booking.events)
    A->>A: txn: processed_events? → insert booking_outcomes(status=confirmed) + processed_events
    Note over B,A: booking = confirmed, seats = booked, outcome recorded
```

Terminal: `bookings.status='confirmed'`, all `seat_ids` at `status='booked'`,
`seat_reservations.status='finalized'`, one `booking_outcomes` row with
`status='confirmed'`.

## 5. Failure sequences

### 5.0 The owner does not confirm in time

- **State:** `bookings.status='held'`, seats `reserved`, `seat_reservations.status='held'`.
- **Resolution:** `POST .../confirm` answers `409` from the instant `hold_expires_at`
  passes. The reaper (§7) then cancels the booking (`failure_reason='hold_expired'`)
  and publishes `BookingCancelled`; **ReleaseSeat** frees the seats.
- **Race:** confirm and the reaper both lock the row; the reaper skips a locked row.
  Confirm rejects an expired hold, so a booking is never both confirmed and expired.
- **Terminal state:** `bookings.status='cancelled'`, seats `available`,
  `booking_outcomes` `status='cancelled'`.

### 5.1 The seats cannot be reserved (taken, wrong event, or the event is not on sale)

- **Fails at:** step 2, event-service. First the event row is read
  `FOR KEY SHARE`: if it does not exist or is a `draft` (`event_not_found`), is
  `cancelled` (`event_cancelled`), its `ends_at` is not after the time of
  processing (`event_ended`), or it is `paused` (`sales_paused`), nothing else is
  read. The key-share lock lets reservations for one event run side by side, but
  a pause or cancel locks the row `FOR UPDATE` before changing the status, so a
  reservation either commits before the change or reads the new status. Otherwise the `SELECT … seats … FOR UPDATE` shows at
  least one seat not `available` (held/booked by another booking), or a
  `seat_id` does not exist, or a seat's `event_id` ≠ `ticketed_event_id`.
- **Emitted instead:** `SeatReservationFailed` with `reason` ∈
  `{seat_unavailable, seat_not_found, event_not_found, event_ended, sales_paused, event_cancelled}`. **No seat rows change**
  and **no `seat_reservations` row is written** — only the outbox row, plus
  `processed_events` for the incoming `BookingRequested`. The transaction still
  commits (this is a *permanent domain outcome*, not an error), so the offset is
  committed and the partition moves on.
- **Compensation:** `booking-service-SeatReservationFailed` consumes it and runs
  **CancelBooking** — `SELECT bookings FOR UPDATE`, and if `status='pending'`:
  `UPDATE bookings SET status='cancelled', failure_reason=$reason`, write
  `BookingCancelled` (`reason='seat_unavailable'`) to the outbox, insert
  `processed_events`, commit.
- **Downstream of the compensation:** `event-service-BookingCancelled` consumes
  `BookingCancelled`, finds **no `seat_reservations` row** for this booking,
  records a `released` one, and commits without touching any seat. `analytics-service-BookingCancelled` records
  `status='cancelled'`.
- **If the compensation itself fails:** a transient `RepositoryError` in
  CancelBooking → the `SeatReservationFailed` consumer does not commit, retries
  in-process with capped backoff up to `MAX_ATTEMPTS`; on exhaustion the
  message goes to `seat_reservation.events.dlq` and the offset is committed. The
  booking is then left in `pending` and is picked up by the booking-service
  reaper (§7), which cancels it with `reservation_timeout`.
- **Terminal state:** `bookings.status='cancelled'` (`failure_reason` set), seats
  untouched (still `available`), one `booking_outcomes` row `status='cancelled'`.

```mermaid
sequenceDiagram
    autonumber
    participant B as booking-service
    participant BDB as bookings DB
    participant K as Kafka
    participant E as event-service
    participant EDB as seats / seat_reservations DB
    participant A as analytics-service

    K->>E: BookingRequested  (booking.events)
    E->>EDB: txn: processed_events? → SELECT events FOR KEY SHARE → SELECT seats FOR UPDATE when the event is on sale → outbox(SeatReservationFailed) + processed_events
    E->>K: SeatReservationFailed  (seat_reservation.events, key=booking_id)
    K->>B: SeatReservationFailed
    alt the booking is pending
        B->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE → cancelled, failure_reason=$reason + outbox(BookingCancelled, seat_unavailable) + processed_events
        B->>K: BookingCancelled  (booking.events, key=booking_id)
        K->>E: BookingCancelled
        E->>EDB: txn: processed_events? → no seat_reservations row → insert it as released + processed_events
        K->>A: BookingCancelled
        A->>A: txn: processed_events? → insert booking_outcomes(status=cancelled) + processed_events
    else the booking is no longer pending
        B->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE → processed_events only
    end
```

### 5.2 event-service is down / `BookingRequested` sits unconsumed

- **Fails at:** the hop after step 1 — nothing consumes `booking.events` for a
  while. The booking stays `pending`; the client polling `GET /api/v1/bookings/{id}`
  keeps seeing `pending`.
- **If event-service recovers before the reaper window:** it drains the backlog
  normally; the saga proceeds as the happy path. No compensation.
- **If it stays down past the reaper window (`> PENDING_TIMEOUT`, §7):** the
  booking-service reaper runs **CancelBooking** (`failure_reason`/`reason` =
  `reservation_timeout`) → `BookingCancelled`.
  - When event-service later recovers, its consumer groups read `booking.events`
    independently, each with its own offsets, so **either message can be applied
    first**. Request first: `event-service-BookingRequested` holds the seats and
    `event-service-BookingCancelled` releases them. Cancel first: ReleaseSeat
    finds no row and records a `released` one; ReserveSeat then fails to insert
    its `held` row (one row per `booking_id`), changes no seat and publishes
    nothing (if the seats are already taken it publishes `SeatReservationFailed`,
    which booking-service ignores for a cancelled booking). If both run at once,
    the second insert waits for the first, and a cancel that loses releases the
    new hold. Net effect: this booking holds no seat.
- **Terminal state:** `bookings.status='cancelled'` (`reservation_timeout`),
  seats `available`, `booking_outcomes` `status='cancelled'`.

### 5.3 `SeatReserved` is lost, or booking-service is down after step 2

- **State when stuck:** `bookings.status='pending'`, seats `reserved`,
  `seat_reservations.status='held'`.
- **Resolution:** the booking-service reaper (§7) fires after `PENDING_TIMEOUT`
  and runs **CancelBooking** (`reason='reservation_timeout'`) → `BookingCancelled`
  → `event-service-BookingCancelled` finds the `held` `seat_reservations` row and
  runs **ReleaseSeat** (`seats: reserved→available`, `status='released'`).
- **If `ReleaseSeat` fails:** transient → the `BookingCancelled` consumer retries
  with backoff; exhausted → `booking.events.dlq` + commit + alert. The seats stay
  `reserved`; the stale-hold monitor (§7) reports the `held` row and an operator
  replays the dead-lettered message.
- **Terminal state:** `bookings.status='cancelled'`, seats `available`,
  `booking_outcomes` `status='cancelled'`.

### 5.4 booking-service `HoldBooking` transiently fails (DB/broker blip at step 3a)

- **Fails at:** step 3a, on a transient repository error (§8). A permanent one goes to
  `seat_reservation.events.dlq` at once, and the booking is then handled as when
  retries are exhausted.
- **Handling:** `booking-service-SeatReserved` does not commit the offset;
  retries in-process with capped backoff up to `MAX_ATTEMPTS`.
  - Retry succeeds → booking `held`, happy path resumes.
  - Retries exhausted → message to `seat_reservation.events.dlq`, offset
    committed. The booking stays `pending`; the reaper (§7) cancels it →
    `BookingCancelled` → `event-service-BookingCancelled` releases the seats that
    step 2 reserved.
- **Terminal state:** `held` (retry won) or `cancelled` + seats `available`
  (reaper path).

### 5.5 event-service `FinalizeSeat` fails after `BookingConfirmed` (step 4a)

- **Fails at:** step 4a — `reserved→booked` cannot be applied (transient
  `RepositoryError`, or a permanent anomaly such as a `seat_ids` row that no
  longer exists, or `seat_reservations.status` not `held`).
- **Handling:** transient → `event-service-BookingConfirmed` retries with backoff;
  permanent or exhausted → `booking.events.dlq` + commit + alert
  (`consumer_dead_lettered` metric).
- **No automatic compensation.** The booking is already `confirmed` and the
  client has been told so; un-confirming it is worse than a seat stuck in
  `reserved`. This is the **one point where the saga can settle partially
  inconsistent by design** — a `confirmed` booking whose seats are still
  `reserved`, not `booked`. It is surfaced by the DLQ (a new record on
  `booking.events.dlq` alerts) and resolved by an operator (fix the seat
  row, replay the DLQ message). The `seat_reservations` row stays `held`, and the
  stale-hold monitor (§7) reports it without releasing it, so the seats cannot be
  sold again.
- **Terminal state:** `bookings.status='confirmed'`; seats `reserved` pending
  operator action; `booking_outcomes` `status='confirmed'` (analytics' 4c
  consumer is independent and succeeds).

### 5.6 `event-service-BookingConfirmed` finds no `seat_reservations` row

- Causally impossible in a healthy system (`BookingConfirmed` only exists because
  step 2 committed the `held` row and emitted `SeatReserved`). If it happens
  (data loss, restore-from-backup on event-service's DB), treat it as a
  **transient** error — retry a few times, then `booking.events.dlq` + alert.
  Never ack it as a silent success (that would leave a `confirmed` booking with
  no booked seats and no trace).

### 5.7 Poison message on any saga topic

- Any consumer that cannot deserialize a message of *its own* `event_type`
  publishes it to `<topic>.dlq` with `x-dlq-reason`, `x-dlq-source-topic`,
  `x-dlq-source-partition`, `x-dlq-source-offset` headers, then commits the
  offset. The partition is never wedged. A message of *another* group's
  `event_type` is acked-and-skipped, not dead-lettered. A message with no
  `event_type` header is dead-lettered by every group without running a use case.
  DLQ records keep the original key, value and headers, so
  `scripts/replay-dlq.sh` can replay one to its own handler only.

### 5.8 A booking is cancelled by its owner, an admin or the event's cancellation

A `confirmed` booking becomes `cancelled` in three ways: the owner's
`POST /api/v1/bookings/{id}/cancel` (step 1b, `user_cancelled`), an admin's
`POST /api/v1/admin/bookings/{id}/cancel` (step 1c, `admin_cancelled`) and the reaper's
drain after the event is cancelled (`event_cancelled`,
[event-cancellation.md](event-cancellation.md)). All three also cancel a `pending` or
`held` booking, except that the drain skips a quarantined `pending` one (§5.9). The consumers of `booking.events` run in separate groups, so
every arrival order has to end with free seats:

| Cancellation happens | What converges it |
|---|---|
| before event-service consumes `BookingRequested` | `ReleaseSeat` records a `released` row, so the reservation is refused |
| while seats are held and the booking is `pending` or `held` | `ReleaseSeat` frees them; a late `SeatReserved` finds a non-`pending` booking and changes nothing |
| after confirmation, before `FinalizeSeat` | `ReleaseSeat` frees the held seats; `FinalizeSeat` then finds `released` and changes nothing |
| after `FinalizeSeat` | `ReleaseSeat` frees the `booked` seats because `reason` is `user_cancelled`, `event_cancelled` or `admin_cancelled`; any other (automatic) reason against a `finalized` reservation is still dead-lettered |

product-service cancels the booking's product orders on the same event, and
analytics counts the booking as cancelled whichever outcome arrives first.

### 5.9 The reaper quarantines a pending booking

- **Fails at:** the reaper (§7), cancelling or loading a `pending` booking. A Postgres
  error outside its transient set (`40001`, `40P01`, `55P03`, `55006`, `53300`, `57014`,
  `57P01`, `57P02`, `57P03` and every `08` code), or a row that cannot be decoded,
  quarantines it: `reap_quarantined_at` is set in its own transaction and no `pending`
  claim takes the row again. A failed commit is read back first and counts as reaped if
  the cancel landed.
- **Only retried, not quarantined:** a transient error, an error with no SQLSTATE and a
  refusal by the domain. A `held` or `confirmed` booking is never quarantined.
- **Compensation:** a late `SeatReserved` does not hold a quarantined booking.
  `HoldBooking` cancels it with `booking_quarantined`, so event-service releases the
  seats. A `SeatReservationFailed` (§5.1) or a cancel by the owner or an admin (§5.8)
  cancels it as usual.
- **Otherwise:** the booking stays `pending`, counts against its owner's 10-seat limit and
  keeps `bookings_stuck_pending` above zero until an operator repairs the row and clears
  the flag (`docs/observability-runbook.md`). The same holds if the late `SeatReserved`
  cannot cancel it either, and that message is retried or dead-lettered as in §5.4.

```mermaid
sequenceDiagram
    autonumber
    participant B as booking-service
    participant BDB as bookings DB
    participant K as Kafka
    participant E as event-service
    participant EDB as seats / seat_reservations DB

    B->>BDB: txn: claim a stale pending booking FOR UPDATE SKIP LOCKED → the cancel or the load fails → rollback
    alt the error is deterministic or the row unreadable
        B->>BDB: txn: set reap_quarantined_at where status is pending and it is not set
        opt a late SeatReserved arrives
            E->>K: SeatReserved  (seat_reservation.events, key=booking_id)
            K->>B: SeatReserved
            B->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE, pending and quarantined → cancelled, booking_quarantined + outbox(BookingCancelled) + processed_events
            B->>K: BookingCancelled  (booking.events, key=booking_id)
            K->>E: BookingCancelled
            E->>EDB: txn: processed_events? → seats: reserved→available + seat_reservations: held→released + processed_events
        end
    else a transient error, no SQLSTATE or a domain refusal
        Note over B,BDB: nothing is written, the next tick takes it again
    end
```

## 6. Compensation map

| Forward step | Committed change | Failure trigger event | Compensating step | Owning service | Terminal state |
|---|---|---|---|---|---|
| 1. CreateBooking | `bookings.status='pending'` + `BookingRequested` | `SeatReservationFailed`, **or** `PENDING_TIMEOUT` reaper, **or** a late `SeatReserved` for a quarantined booking (§5.9) | **CancelBooking** — `pending→cancelled`, set `failure_reason`, emit `BookingCancelled` | booking-service | `bookings.status='cancelled'` |
| 2. ReserveSeat | `seats: available→reserved` + `seat_reservations.status='held'` + `SeatReserved` | `BookingCancelled` | **ReleaseSeat** — `seats: reserved→available`, `seat_reservations: held→released`; records a `released` row if none exists, no-op if already released | event-service | seats `available`, reservation `released` |
| 3a. HoldBooking | `bookings.status='pending'→'held'` + `BookingHeld` | `hold_expires_at` passes, or the owner cancels | **ExpireHold** / owner cancel — `held→cancelled`, emit `BookingCancelled` | booking-service | `bookings.status='cancelled'` |
| 3c. ConfirmBooking | `bookings.status='held'→'confirmed'` + `BookingConfirmed` | *none* — success terminal for the booking. If step 4a fails it is retried / DLQ'd, the booking is **not** un-confirmed (see §5.5). | n/a | — | `bookings.status='confirmed'` |
| 3b. CancelBooking | `bookings.status='pending'→'cancelled'` + `BookingCancelled` | *none* — this **is** the compensation; it is a terminal forward transaction. | n/a | — | `bookings.status='cancelled'` |
| 4a. FinalizeSeat | `seats: reserved→booked` + `seat_reservations: held→finalized` | `BookingCancelled` with `reason` `user_cancelled`, `event_cancelled` or `admin_cancelled` only; a failure of this step goes to DLQ + operator, never auto-reversed. | **ReleaseSeat** — `seats: booked→available`, `finalized→released` | event-service | seats `booked`, or `available` after a cancellation by the owner, an admin or the event |
| 4b. ReleaseSeat | `seats: reserved→available` + `seat_reservations: held→released` | *none* — this **is** a compensation and is terminal. | n/a | — | seats `available` |
| 4c. RecordBookingOutcome | `booking_outcomes` row inserted | *none* — pure projection, no downstream, idempotent under `UNIQUE(booking_id)`. | n/a | — | read-model row present |

Every state-mutating forward step (1, 2) has a compensation. Steps 3a/3b/4a/4b/4c
are terminal by construction and are annotated above with why they need none.

## 7. Stuck-saga policy

Choreography has no coordinator, so each service that can hold a non-terminal row
runs its own reaper on its own DB.

### booking-service — primary reaper

- **Second non-terminal state:** `bookings.status='held'`, bounded by `HOLD_PERIOD` =
  **10 minutes** (`BOOKING_HOLD_TIMEOUT`, seconds, default `600`), stored per row as
  `hold_expires_at`. When no stale `pending` row is left, the same tick claims expired
  holds (`status='held' AND hold_expires_at <= now`, `FOR UPDATE SKIP LOCKED`) and
  cancels each with `hold_expired`. Seats are released at most one reaper interval
  after expiry. Keep it well below event-service's `SEAT_HOLD_TIMEOUT`.
  `bookings_stuck_pending` also counts holds overdue by more than two intervals.

- **Non-terminal state:** `bookings.status='pending'`.
- **Max wall-clock in `pending`:** `PENDING_TIMEOUT` = **2 minutes**
  (`BOOKING_PENDING_TIMEOUT` env in seconds, default `120`). Comfortably longer than the
  outbox→Debezium→consumer round trip (sub-second per hop) plus retry backoff.
- **Reaper:** `ReapPendingBookingsUseCase`, a `tokio::spawn`ed ticker in
  booking-service (`BOOKING_REAPER_INTERVAL` in seconds, default `30`). Each
  booking is claimed and cancelled in its own transaction:

  ```sql
  SELECT id
  FROM bookings
  WHERE status = 'pending' AND reap_quarantined_at IS NULL          -- §5.9
    AND created_at < now() - make_interval(secs => $1)              -- $1 = PENDING_TIMEOUT
    AND id <> ALL($2)                                               -- failed earlier in this tick
    AND NOT EXISTS (SELECT 1 FROM event_closures c WHERE c.event_id = bookings.event_id)
  ORDER BY created_at
  FOR UPDATE SKIP LOCKED
  LIMIT 1;
  ```

  then, in the same txn: load the row, `UPDATE bookings SET status='cancelled',
  failure_reason='reservation_timeout'`, write/delete `outbox_events`
  (`BookingCancelled`, `reason='reservation_timeout'`), commit. The expired-hold
  claim has the same `id <> ALL` and closed-event filters. A booking of a closed
  event is left to the drain phase, which cancels it with `event_cancelled`
  ([event-cancellation.md](event-cancellation.md) §4.1). The row lock makes the
  reaper safe against `ConfirmBooking`, `HoldBooking` and an owner or admin cancel:
  whoever locks the row first wins.
- **Budget:** at most 100 claims per tick, failed ones included. Stale `pending`
  rows and expired holds take up to 80 first, the closed-event drain takes the rest
  (at least 20), and stale work then takes any slot left over.

### event-service — stale-hold monitor

- **Non-terminal state:** `seat_reservations.status='held'`.
- **Expected wall-clock in `held`:** under `HOLD_TIMEOUT` = **30 minutes**
  (`SEAT_HOLD_TIMEOUT` env, default `30m`), which is far longer than
  booking-service's `PENDING_TIMEOUT`.
- **It never releases a seat.** A row is still `held` both when the booking was
  never resolved and when it was confirmed but `FinalizeSeat` did not commit
  (§5.5), and event-service cannot tell the two apart from its own data.
  Releasing on age would put confirmed seats back on sale. The only release path
  is `BookingCancelled` (`ReleaseSeat`).
- **Monitor:** ticker (`SEAT_REAPER_INTERVAL`, default `5m`), one read-only txn:

  ```sql
  SELECT booking_id, event_id, seat_ids
  FROM seat_reservations
  WHERE status = 'held' AND created_at < now() - $1::interval        -- $1 = HOLD_TIMEOUT
  ORDER BY created_at
  LIMIT 100;
  ```

  plus a `COUNT(*)` with the same filter. It sets the gauge
  `seat_reservations_stuck_held`, logs the oldest `booking_id`s at **WARN**, and
  the `Seat holds stuck` alert pages while the gauge is above zero.
- **Operator action:** read the booking's status in booking-service and replay the
  matching `BookingConfirmed` or `BookingCancelled`
  (`docs/observability-runbook.md`).
- **Residual risk:** a hold whose event is never replayed keeps its seats
  unsellable. That is the chosen trade: a locked seat can be recovered, a seat
  sold twice cannot.

### What a polling client sees

`POST /api/v1/bookings` returns **`202 Accepted`** immediately with the booking
body (`{ "id", "status": "pending", "ticketed_event_id", "seat_ids",
"created_at" }`), never a hung request. The client polls
`GET /api/v1/bookings/{id}` (JWT, owner-scoped) and observes `status` move
`pending` → `held` → `confirmed` | `cancelled` (a held booking carries
`hold_expires_at` and `hold_seconds_remaining`); on `cancelled` the `failure_reason` field
explains why.

## 8. Idempotency and DLQ requirements per consumer

All consumers follow the same engine contract (`analytics-service`'s
`internal/adapter/messaging/kafka/consumer.go` is the reference): `FetchMessage` →
handle → commit the offset only after the side-effect txn commits; `event_type`-
header guard for ack-and-skip; retryable is decided by the Postgres SQLSTATE
(`40001`, `40P01`, `55P03`, `55006`, `53300`, `08xxx`, `57P01`/`57P02`/`57P03`), and a
repository error with no database code at all is retryable too, while any other
SQLSTATE and a domain rejection go to the DLQ at once; capped backoff to
`MAX_ATTEMPTS` (`KAFKA_CONSUMER_MAX_ATTEMPTS`, default 20, about six minutes); DLQ writer to
`<topic>.dlq` with the `x-dlq-*` diagnostic headers. The `event-service` and
`analytics-service` consumers reuse the Go engine directly; the **booking-service**
consumers (`SeatReserved`, `SeatReservationFailed`) re-implement this same
contract in **Rust with `rdkafka`** (see §11 — first Rust consumer in the repo), and
**product-service** does so in TypeScript ([product-order.md](product-order.md) §8).

| Consumer group | Topic | Owns `event_type` | `processed_events` check | DLQ classification |
|---|---|---|---|---|
| `event-service-BookingRequested` | `booking.events` | `BookingRequested` | On the reserve/fail txn, before any seat write, keyed by `event_id`. Duplicate → return `alreadyProcessed=true`, commit offset, no seat change. Free seats but a reservation row already exists for the booking → no seat change, nothing published, commit. | success / dup no-op / `SeatReservationFailed` domain outcome → **commit**; transient `RepositoryError` → retry→backoff, then `booking.events.dlq`; poison `BookingRequested` → `booking.events.dlq`; `BookingHeld`/`BookingConfirmed`/`BookingCancelled` → **ack-and-skip**. |
| `event-service-BookingConfirmed` | `booking.events` | `BookingConfirmed` | On the finalize txn, before the `seats` update, keyed by `event_id`. | success / dup → **commit**; transient (incl. missing `held` row, §5.6) → retry→backoff→`booking.events.dlq`; permanent anomaly → `booking.events.dlq` + alert (**no** un-confirm); `BookingRequested`/`BookingHeld`/`BookingCancelled` → ack-and-skip. |
| `event-service-BookingCancelled` | `booking.events` | `BookingCancelled` | On the release txn, before the `seats` update, keyed by `event_id`. "No `seat_reservations` row" (fail-before-reserve, or the cancel overtook the request) → insert a `released` row, commit. | success / dup / no-op → **commit**; transient → retry→backoff→`booking.events.dlq`; poison → `booking.events.dlq`; `BookingRequested`/`BookingHeld`/`BookingConfirmed` → ack-and-skip. |
| `booking-service-SeatReserved` | `seat_reservation.events` | `SeatReserved` | On the hold txn, before the `bookings` update, keyed by `event_id`. Status re-check (`pending`) also guards against the reaper. | success / dup / already-non-`pending` no-op → **commit**; transient → retry→backoff→`seat_reservation.events.dlq`; poison → `seat_reservation.events.dlq`; `SeatReservationFailed` → ack-and-skip. Moves a `pending` booking to `held` and emits `BookingHeld`, or cancels a quarantined one and emits `BookingCancelled` (`booking_quarantined`); a duplicate or a non-`pending` booking emits nothing. |
| `booking-service-SeatReservationFailed` | `seat_reservation.events` | `SeatReservationFailed` | On the cancel txn, before the `bookings` update, keyed by `event_id`. | success / dup / already-non-`pending` no-op → **commit**; transient → retry→backoff→`seat_reservation.events.dlq`; poison → `seat_reservation.events.dlq`; `SeatReserved` → ack-and-skip. |
| `analytics-service-BookingConfirmed` | `booking.events` | `BookingConfirmed` | On the projection txn, before the `booking_outcomes` insert, keyed by `event_id`. `UNIQUE(booking_id)` is a second backstop. | success / dup → **commit**; transient → retry→backoff→`booking.events.dlq`; poison → `booking.events.dlq`; `BookingRequested`/`BookingHeld`/`BookingCancelled` → ack-and-skip. |
| `analytics-service-BookingCancelled` | `booking.events` | `BookingCancelled` | As above, keyed by `event_id`. | As `analytics-service-BookingConfirmed`. |
| `product-service-booking-events` | `booking.events` | `BookingHeld`, `BookingConfirmed`, `BookingCancelled` | On the projection txn, before the `booking_refs` write (and, for `BookingCancelled`, the order cancellations), keyed by `event_id`. | success / dup → **commit**; transient → retry→backoff→`booking.events.dlq`; poison or permanent → `booking.events.dlq`; `BookingRequested` → ack-and-skip. |
| `user-service-booking-events` | `booking.events` | `BookingConfirmed`, `BookingCancelled` | On the star txn, before the `memberships` lock, keyed by `event_id` (`processed_events`). The `membership_bookings` row is a second guard: a repeat of a booking already recorded changes nothing. | success / dup / no-op → **commit**; transient SQLSTATE → retry→backoff (20 attempts by default, `KAFKA_CONSUMER_MAX_ATTEMPTS`)→`booking.events.dlq`; poison, a non-transient database error or a cancel that names another user or event than the recorded booking (`BookingMismatch`) → `booking.events.dlq`; `BookingRequested`/`BookingHeld` → ack-and-skip. One group handles both types, wired in user-service `main` with `KAFKA_BROKERS` (required) and `KAFKA_BOOKING_EVENTS_TOPIC`. |

## 9. Infra delta

### Topics — add to the `kafka-init` one-shot in `docker-compose.yml`

```
booking.events                --partitions 3 --replication-factor 1
booking.events.dlq            --partitions 1 --replication-factor 1
seat_reservation.events       --partitions 3 --replication-factor 1
seat_reservation.events.dlq   --partitions 1 --replication-factor 1
```

Parameterize like the existing `user.events`: `KAFKA_BOOKING_EVENTS_TOPIC`
(default `booking.events`), `KAFKA_SEAT_RESERVATION_EVENTS_TOPIC` (default
`seat_reservation.events`).

### Debezium connectors — both publishing services are new to CDC

- **`debezium/booking-service-outbox.json`** — copy `user-service-outbox.json`,
  repoint `database.hostname=postgres-booking`, `database.dbname/user/password`
  to the booking DB, `topic.prefix=bookingdb`, `slot.name=booking_service_outbox`,
  `publication.name=dbz_booking_outbox`. The `EventRouter` SMT config is
  unchanged (`route.by.field=aggregate_type` →
  `route.topic.replacement=${routedByValue}.events`), so `aggregate_type='booking'`
  routes to `booking.events` automatically.
- **`debezium/event-service-outbox.json`** — same copy, repoint to
  `postgres-event`, `topic.prefix=eventdb`, `slot.name=event_service_outbox`,
  `publication.name=dbz_event_outbox`. `aggregate_type='seat_reservation'` routes
  to `seat_reservation.events`.
- Register **both** in the `connect-init` one-shot (add two more `curl -X POST`
  calls; HTTP 409 already treated as success).
- **`docker-compose.yml`:**
  - `postgres-booking` service — **already added** by the `/new-rust-service`
    scaffold, **with** `wal_level=logical` / `max_wal_senders=10` /
    `max_replication_slots=10` in its `command:` (required for the logical
    replication slot), so the connector can be registered without a DB restart.
  - `booking-service` container — **already added** by the scaffold (`depends_on`
    `postgres-booking` healthy). When the first `consume:` step is wired, add
    `depends_on` `kafka` (healthy), `kafka-init` (completed) and the `KAFKA_*` env
    vars. Not `connect-init`: the connector registers after the service has
    migrated `outbox_events` (`outbox-ready`), so waiting on it would deadlock.
  - Add the `wal_level=logical` / `max_wal_senders` / `max_replication_slots`
    command block to the existing **`postgres-event`** service (it currently has
    no `command:` override) — needed for the `event-service-outbox` connector.
  - `event-service` container: add `depends_on` `kafka` (healthy), `kafka-init`
    (completed), and the new `KAFKA_*` env vars — it becomes both a consumer and a
    CDC publisher.
  - `connect-init`: mount already covers `./debezium`; just add the two POSTs, and
    list both service databases in `outbox-ready`'s `OUTBOX_DATABASES`.
  - `kong` `depends_on`: `booking-service` — **already added** by the scaffold.

### Migrations — authored with `/new-migration`, one file per concern

**booking-service** — **the three below already exist** (created with the
`/new-rust-service` scaffold, `services/booking-service/migrations/`), applied on
startup via `sqlx::migrate!`:

- `20260904000001_create_bookings.sql` — `id UUID PK`, `user_id UUID NOT NULL`,
  `event_id UUID NOT NULL` (the ticketed event), `seat_ids UUID[] NOT NULL`,
  `status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN
  ('pending','confirmed','cancelled'))` (`20261201000001` adds `held` and
  `hold_expires_at`), `failure_reason TEXT`, `created_at` /
  `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Indexes
  `bookings_status_created_at_idx (status, created_at)` (reaper) and
  `bookings_user_id_created_at_id_idx (user_id, created_at DESC, id DESC)`
  (owner-scoped list — filter + `ORDER BY created_at DESC, id DESC` from one
  index scan; added by `20260908000001`, which drops the earlier
  `bookings_user_id_idx`).
- `20260904000002_create_outbox_events.sql` — canonical shape: `id UUID PK,
  aggregate_id UUID NOT NULL, aggregate_type TEXT NOT NULL, event_type TEXT NOT
  NULL, payload JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  (no `published_at`; `/add-observability` adds a nullable `tracecontext TEXT`).
- `20260904000003_create_processed_events.sql` — `event_id UUID PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()`.

Run `migration-reviewer` over these three; the `migration-safety-check.sh` hook
already passed them on write.

**event-service** (add to the existing service):

- `outbox_events` — canonical shape (as above). *New* to event-service.
- `processed_events` — as above. *New* to event-service.
- `seat_reservations` — `booking_id UUID PRIMARY KEY` (= the saga aggregate id),
  `event_id UUID NOT NULL`, `seat_ids UUID[] NOT NULL`, `status TEXT NOT NULL
  DEFAULT 'held' CHECK (status IN ('held','finalized','released'))`, `created_at
  TIMESTAMPTZ NOT NULL DEFAULT now()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT
  now()`. Index `seat_reservations_status_created_at_idx ON seat_reservations
  (status, created_at)` for the stale-hold monitor.
- The `seats` table already has the `available/reserved/booked` `CHECK` and the
  `seats_unique_position` constraint — no change needed; `seats (id)` PK covers
  the `WHERE id = ANY($seat_ids) FOR UPDATE` lock.

**analytics-service** — **none.** `booking_outcomes`
(`20260827000001_create_analytics_read_model.sql`, `UNIQUE(booking_id)`, `CHECK
status IN ('confirmed','cancelled')`) and `processed_events`
(`20260827000003`) already exist and match this design.

## 10. Choreography sanity check

**Hops:** 4 — `BookingRequested` → `SeatReserved`/`SeatReservationFailed` →
`BookingConfirmed`/`BookingCancelled` → seat finalize/release + outcome
projection. **Conditional branches:** 2 — (a) reserve succeeds vs fails at
event-service (the one real decision point; the `confirmed` vs `cancelled`
terminal split and the reaper/confirm-failure paths all rejoin one of its two
arms), (b) `BookingConfirmed` vs `BookingCancelled` fan-out at step 4, which is a
consequence of (a) rather than an independent decision.

Within the ≤ 4 hops / ≤ 2 branches budget, so **choreography stays the right
tool** — no service needs to know the whole sequence, only its reaction to each
event. Note for later: adding a payment step (e.g. `BookingConfirmed` gated
behind `PaymentRequested` → `PaymentCaptured`/`PaymentFailed` with its own
refund compensation) would push this to ~6 hops and 3 branches — at that point
re-evaluate against an orchestrator (a `booking-orchestrator` owning the
sequence with per-step state) before wiring it.

## 11. Next actions

> **booking-service is Rust** (scaffolded with `/new-rust-service`), so its saga
> steps are `/new-rust-api-endpoint`. `event-service` and `analytics-service`
> stay Go (`/new-go-api-endpoint`). ~~struck~~ lines are **already done**.

Run in order. Each `/new-*-api-endpoint` is a separate reviewable step; run
`saga-consistency-reviewer` after the batch, then drive the saga by hand once the
stack is up.

```
# --- scaffold + schema -----------------------------------------------------------
# DONE  /new-rust-service    booking-service                    # Rust/axum, port 8083, /api/v1/bookings (matches kong.yml)
# DONE  migrations           booking-service  bookings, outbox_events, processed_events  (services/booking-service/migrations/)
# DONE  migrations           event-service    outbox_events, processed_events, seat_reservations  (services/event-service/migrations/)

# --- read + poll endpoints on the initiator (Rust) -----------------------------
# DONE  GetBooking   http:GET:/api/v1/bookings/{id}  — owner-scoped in SQL: repo find_by_id_for_user(id, JWT sub); a row for another user is BookingError::NotFound, never fetched (no existence leak)
# DONE  ListBookings http:GET:/api/v1/bookings       — paginated envelope, WHERE user_id = JWT sub; adds domain::Pagination (limit/offset, default 20/0, clamp 100)

# --- saga steps (run /plan first; each touches many files + infra) -------------
# DONE  CreateBooking  http:POST:/api/v1/bookings  publish:BookingRequested:booking
# DONE  ReserveSeat    consume:BookingRequested:booking.events  publish:SeatReserved|SeatReservationFailed:seat_reservation  (event-service, Go)
# DONE  HoldBooking     consume:SeatReserved:seat_reservation.events  publish:BookingHeld:booking  (booking-service, Rust rdkafka — first Rust consumer; same connector and topic, no new infra)
# DONE  ConfirmBooking  http:POST:/api/v1/bookings/{id}/confirm  publish:BookingConfirmed:booking  (booking-service, the owner confirms a held booking)
# DONE  CancelBooking   consume:SeatReservationFailed:seat_reservation.events  publish:BookingCancelled:booking  (booking-service, 2nd SagaConsumer on the topic — no new infra)
# DONE  FinalizeSeat   consume:BookingConfirmed:booking.events   (event-service, group event-service-BookingConfirmed — 2nd consumer on booking.events, terminal, emits nothing, no infra change)
# DONE  ReleaseSeat    consume:BookingCancelled:booking.events   (event-service, group event-service-BookingCancelled — 3rd consumer on booking.events; held→released + seats reserved→available; missing row = record a released row §5.1/§5.2; finalized row = permanent §5.3 tail; no infra change)
# DONE  RecordBookingOutcome consume:BookingConfirmed|BookingCancelled:booking.events  (analytics-service, groups analytics-service-BookingConfirmed / -BookingCancelled → booking_outcomes read model; UNIQUE(booking_id) + processed_events idempotent; adds KAFKA_BOOKING_EVENTS_TOPIC; no new connector/migration)

# --- reapers (background jobs, not HTTP endpoints — added by hand per §7) ------
# DONE  booking-service : ReapPendingBookingsUseCase — per-tick loop, each stale row its own txn:
#         SELECT ... WHERE status='pending' AND created_at < now() - make_interval(secs => $1)
#         ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1  -> cancel('reservation_timeout')
#         + update_status + write_outbox(BookingCancelled{reason:reservation_timeout}) + commit.
#         tokio::spawn'd ticker. Env: BOOKING_PENDING_TIMEOUT (secs, default 120),
#         BOOKING_REAPER_INTERVAL (secs, default 30).
# DONE  event-service   : ReportStaleHoldsUseCase — one read-only txn per tick:
#         COUNT(*) + SELECT ... WHERE status='held' AND created_at < now() -
#         make_interval(secs => $1) ORDER BY created_at LIMIT 100. Releases nothing;
#         sets seat_reservations_stuck_held and logs at WARN. Env:
#         SEAT_HOLD_TIMEOUT (secs, default 1800), SEAT_REAPER_INTERVAL (secs, default 300).
```

Consumer-scaffolding status per step:

- **booking-service** — `GetBooking`, `ListBookings`, `CreateBooking`, `HoldBooking`,
  `ConfirmBooking`, `CancelBooking` are wired. `GetBooking` and `ListBookings` both scope to the
  caller's JWT `sub`: `GetBooking` scopes the read in SQL
  (`find_by_id_for_user` — `WHERE id = $1 AND user_id = $2`), so another user's
  row returns `NotFound` and is never fetched (no 403, no existence leak);
  `ListBookings`
  filters `WHERE user_id = $sub` and returns the `{ data, pagination }` envelope
  (`domain::Pagination` — `limit`/`offset`, default 20/0, clamp 100, `has_more`).
  `CreateBooking` verifies the caller's JWT itself (RS256 signature +
  `exp` + `iss`, `jsonwebtoken`), mints the booking + `BookingRequested`;
  `debezium/booking-service-outbox.json` is registered in `connect-init`,
  `booking.events`/`.dlq` in `kafka-init`. All outbox writes are done from the use
  case (`repo.write_outbox` per event), never looped in the repo.
  `HoldBooking` is the repo's **first Rust Kafka consumer** — a generic
  `SagaConsumer<H: SagaHandler>` engine (`src/adapter/messaging/kafka/consumer.rs`,
  `rdkafka` `StreamConsumer`, manual commit, `event_type` ack-and-skip, capped
  backoff to `KAFKA_CONSUMER_MAX_ATTEMPTS`, `FutureProducer` DLQ with `x-dlq-*`
  headers) re-implementing the Go engine's contract. `HoldBookingUseCase`
  (group `booking-service-SeatReserved`) and `CancelBookingUseCase` (group
  `booking-service-SeatReservationFailed`, the compensation arm) both consume
  `seat_reservation.events` via their own `SagaConsumer`; each owns one txn:
  `processed_events` dedupe → `SELECT bookings … FOR UPDATE` → if `pending`:
  `hold()` + `update_status` + `write_outbox(BookingHeld)`, or `cancel(reason)` +
  `update_status` + `write_outbox(BookingCancelled)`; `ConfirmBookingUseCase` serves the owner's confirm
  endpoint and writes `BookingConfirmed`; if already terminal: commit-and-skip. `BookingCancelled.reason`
  on this path is the coarse `seat_unavailable` (design §3 enum); the specific
  upstream `SeatReservationFailed.reason` is kept in `bookings.failure_reason`.
  `domain::Pagination` now exists (added by `ListBookings`), mirroring
  user-service's shape. **The primary reaper is wired** —
  `ReapPendingBookingsUseCase` is a `tokio::spawn`ed ticker
  (`BOOKING_REAPER_INTERVAL`, default 30s) that, each tick, drains stale
  `pending` rows one per txn: `claim_oldest_stale_pending` (`… FOR UPDATE SKIP
  LOCKED LIMIT 1` on `bookings_status_created_at_idx`) →
  `cancel(REASON_RESERVATION_TIMEOUT)` + `update_status` +
  `write_outbox(BookingCancelled{reservation_timeout})` → commit. Safe against a
  racing `ConfirmBooking` (whoever holds the row lock wins; the reaper never sees
  a row it already flipped). `BOOKING_PENDING_TIMEOUT` default 120s. The current
  claim filters, the quarantine and the per-tick budget are in §7 and §5.9.
- **event-service** — `ReserveSeat` is wired: the generic Go consumer engine is
  copied into `internal/adapter/messaging/kafka/` (group `event-service-BookingRequested`
  on `booking.events`), `ReserveSeatUseCase` owns one read-write txn (dedupe on
  `processed_events`, `SELECT … FOR UPDATE` the seats in id order, then emit
  `SeatReserved` or `SeatReservationFailed` through `WriteOutbox`). It is now a
  CDC publisher: `debezium/event-service-outbox.json` (registered in `connect-init`),
  `wal_level=logical` on `postgres-event`, `seat_reservation.events`/`.dlq` in
  `kafka-init`. `FinalizeSeat` is wired: a **2nd** consumer group
  (`event-service-BookingConfirmed`) on `booking.events` via the same generic engine
  (`cmd/main.go` now runs both consumers off a `[]consumerRunner` slice), one
  read-write txn — `processed_events` dedupe → `SELECT seat_reservations … FOR UPDATE`
  → if `held`: `UPDATE seats SET status='booked'` + `seat_reservations held→finalized`;
  a missing row is a transient error (§5.6, retry→DLQ, never a silent success), a
  `released` row is `ErrReservationNotHeld` → permanent → DLQ + alert (§5.5, never
  un-confirm). Emits nothing (terminal, step 4a). No new infra.
  `ReleaseSeat` is wired: a **3rd** group (`event-service-BookingCancelled`) on
  `booking.events` in the same `[]consumerRunner` slice, one read-write txn —
  `processed_events` dedupe → `SELECT seat_reservations … FOR UPDATE` → if `held`:
  `UPDATE seats SET status='available'` + `seat_reservations held→released`. A
  **missing** row is expected (§5.1 fail-before-reserve, §5.2 cancel before
  request): ReleaseSeat inserts it as `released`, which makes ReserveSeat refuse
  that booking. A `finalized` row is `ErrReservationNotHeld` → permanent → DLQ
  (§5.3 tail). Emits nothing (terminal, step 4b). No infra change.
  **The stale-hold monitor is wired** — `ReportStaleHoldsUseCase` runs on a ticker
  (`SEAT_REAPER_INTERVAL`, default 5m): one read-only txn that counts and lists
  `held` rows older than `SEAT_HOLD_TIMEOUT` (on
  `seat_reservations_status_created_at_idx`). It changes nothing and emits **no**
  event; it sets `seat_reservations_stuck_held` and logs at **WARN**.
- **analytics-service** — runs the generic engine on `user.events` (2 groups) and,
  with `RecordBookingOutcome`, on `booking.events` (2 more groups —
  `analytics-service-BookingConfirmed` / `-BookingCancelled`, `cmd/main.go` now
  wires all four off a `[]consumerRunner` slice). Each booking consumer builds a
  `BookingOutcome` (`status` `confirmed`/`cancelled`) and calls one
  `RecordBookingOutcome` repo method: `processed_events` dedupe →
  `INSERT INTO booking_outcomes … ON CONFLICT (booking_id) DO UPDATE` (only a
  `cancelled` outcome replaces a `confirmed` one). `reason`
  and `seat_ids` are not projected (no columns). Adds `KAFKA_BOOKING_EVENTS_TOPIC`
  (config + compose). No new connector (analytics never publishes), no migration
  (`booking_outcomes` / `processed_events` already exist).

## 12. Redis seat lock (designed, not wired)

### 12.1 Purpose and limits

Today two clients asking for the same seat both get `202`, and the loser learns it
only from `SeatReservationFailed`. booking-service will take a short-lived lock per
seat in Redis so the loser gets `409` from `POST /api/v1/bookings` instead.

The lock is an early rejection, **not** the guarantee against overselling. That stays
with the row locks in event-service (step 2) and with `bookings.hold_expires_at`.
Correctness must not depend on a key existing, so a single Redis node is enough:
no Redlock, no fencing token, no persistence requirement. No event, topic, consumer
group or event-service change is involved.

### 12.2 Key, port and operations

- **Key:** `seat-hold:{<event_id>}:<seat_id>`. The braces are literal: they are a Redis
  Cluster hash tag, so one booking's keys share a slot.
- **Value:** the `booking_id` that owns the lock.
- **Port:** `SeatLock` in `domain` (it names no infrastructure type), implemented in
  `adapter/`. Called from use cases, never inside a DB transaction.

| Operation | Behaviour |
|---|---|
| `acquire(event_id, seat_ids, booking_id, ttl)` | One Lua script: if any key holds another value, set nothing and report the seats as taken; otherwise `SET … PX` them all |
| `extend(event_id, seat_ids, booking_id, ttl)` | `PEXPIRE` each key whose value is still `booking_id`; never creates a key |
| `release(event_id, seat_ids, booking_id)` | `DEL` each key whose value is still `booking_id` |

### 12.3 Lifetime

| Moment | Use case | Lock action, always outside the transaction |
|---|---|---|
| Request | `CreateBooking` | `acquire` before `Begin`, TTL = `BOOKING_PENDING_TIMEOUT` + `BOOKING_HOLD_TIMEOUT` (12 min) |
| Request rejected | `CreateBooking` | `release` if the seat limit check, a write or the commit fails |
| `SeatReserved` | `HoldBooking` | after commit, `extend` to `hold_expires_at - now` + `BOOKING_REAPER_INTERVAL` |
| `SeatReservationFailed` | `CancelBooking` | `release` after commit |
| Pending timeout or hold expiry | `ReapPendingBookings` | `release` after each commit |
| Owner cancels | `CancelOwnBooking` | `release` after commit |
| Owner confirms | `ConfirmBooking` | none: the seats are sold, and the key lapses on its own |

The hold stays 10 minutes. The key outlives it by one reaper interval so a new request
is not let through before the reaper has cancelled the expired booking. The TTLs are
derived from the existing settings, so there is no separate lock duration to keep in
step with them.

`release` and `extend` are best effort: a failure is logged and counted, and never
fails the request or the Kafka message.

### 12.4 Failure sequences

| Case | Outcome |
|---|---|
| A requested seat is locked by another booking | `409`, no `bookings` row, no event, no key changed |
| Redis is down, slow or out of memory at `acquire` | **Fail open**: create the booking as today and count it. The saga decides |
| `acquire` times out after Redis applied it | Same as above; the keys carry this `booking_id`, so later `release` calls still remove them |
| Process dies between `acquire` and commit | Orphan keys block those seats until the TTL ends (at most 12 min); no booking exists |
| Process dies between commit and `release` | The key lingers until its TTL; a redelivered event is a `processed_events` no-op and does not retry it |
| `extend` fails | The key keeps its original TTL and may lapse shortly before the hold does; a rival then gets `202` and `SeatReservationFailed` |
| Redis restarts and loses every key | Behaviour returns to today's until new bookings lock again |
| `release` runs before event-service has freed the seats | A new request passes the lock and may still get `SeatReservationFailed` |
| A late `release` for an old booking | The value no longer matches, so the new owner's lock stays |

### 12.5 API change

`POST /api/v1/bookings` gains a second `409`. The web app currently reads every `409`
as the 10-seat limit (`web/src/features/bookings/model/messages.ts`), so the response
needs a machine-readable field:

```json
{ "error": "one or more seats are being held by another booking", "code": "seats_held" }
```

`code` is additive and present only on this response. The message does not say which
booking or user holds the seat. The web app must handle it before or with the deploy
that starts returning it.

### 12.6 Configuration, infrastructure and observability

- `REDIS_URL`: unset disables the lock. `SEAT_LOCK_TIMEOUT_MS` (default `100`) bounds
  every call.
- Compose: a `redis` service with a healthcheck, `maxmemory-policy noeviction` and no
  published port. booking-service must start and serve without it, and `/readyz` must
  not depend on it.
- Metric: `seat_lock_operations_total{operation, outcome}` with `outcome` in
  `ok` | `taken` | `error`. A rising `error` rate means requests are failing open.

### 12.7 Tests required before it counts as wired

- Integration, against a real Redis: all-or-nothing `acquire`; `release` and `extend`
  leave another booking's key alone.
- Use case: a taken seat opens no transaction; a failed commit releases; a lock error
  still creates the booking.
- On a running stack: the k6 contention scenario with Redis up, then stopped mid-run,
  with no oversold seat either way; and the hold-expiry path end to end.

### 12.8 Order of work

1. Done, not yet called by any use case: Compose `redis`, the `SeatLock` port, the
   adapter and its integration test (`tests/integration_seat_lock.rs`).
2. The web app's handling of `code: "seats_held"`.
3. `acquire` in `CreateBooking`, the `409`, API docs.
4. `extend` and `release` on the other paths.
5. Metrics, stack tests, then update the status line at the top of this file.
