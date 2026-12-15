# Saga: event-cancellation

> Status: **implemented**: the producer in event-service, the closure consumer, the drain and the quarantine
> of pending bookings the reaper cannot cancel (T9b) in booking-service, and the email withdrawal in
> user-service. The design is `docs/epics/425-administration-site/design.md` (D6, D7, D8); this file is the
> contract that `saga-consistency-reviewer` checks the code against.

## 1. Summary

An admin cancels an on-sale or paused event that has not ended, with a reason of 1 to 500 characters.
event-service sets it `cancelled` and publishes `EventCancelled` on `event.events`. booking-service
records the event as closed, and its reaper then cancels every open booking of it, one per transaction,
each announced by the existing `BookingCancelled`. The services that already consume `BookingCancelled`
release the seats, return and revoke stars, cancel add-on orders and record the outcome. Cancelling an
event cannot be undone.

## 2. Participants and ordered steps

| # | Service | Role | Local transaction (one DB txn) | Emits |
|---|---|---|---|---|
| 1 | **event-service** | **initiator** (`http:POST /api/v1/admin/events/{eventID}/cancel`) | `SELECT … FROM events FOR UPDATE` → `status='cancelled'`, `cancel_reason` + `event_changes(cancelled)` + `outbox_events(EventCancelled)` | `EventCancelled` |
| 2 | **booking-service** | reactor (`consume:EventCancelled`) | `processed_events` claim → exclusive event-closure lock → insert `event_closures`, `ON CONFLICT (event_id) DO NOTHING` | — |
| 3 | **user-service** | reactor (`consume:EventCancelled`) | `processed_events` claim → event lock → withdraw the event's pending reschedule emails → delete its `event_reschedule_notices` row ([event-reschedule-emails](event-reschedule-emails.md)) | — |
| 4 | **booking-service** | reaper job (the drain) | claim one open booking of a closed event that is not a quarantined pending one, `FOR UPDATE SKIP LOCKED` → `cancelled`, reason `event_cancelled` + `outbox_events(BookingCancelled)` | `BookingCancelled` |
| 5 | **event-service** | reactor (`consume:BookingCancelled`) | release the seats, a finalized reservation too ([seat-reservation](seat-reservation.md)) | — |
| 6 | **user-service**, **product-service**, **analytics-service** | existing `BookingCancelled` consumers, unchanged | return and revoke stars, cancel add-on orders and restock, record the outcome | — |

A status other than `on_sale` or `paused`, or an event that has ended, is refused with `409`. An empty
reason, one longer than 500 characters after trimming, or one with a NUL byte is refused with `400` before
any transaction.

## 3. Event catalog

| Event | aggregate_type | Topic | Key | Producer | Consumer group(s) | Delivery | Payload |
|---|---|---|---|---|---|---|---|
| `EventCancelled` | `event` | `event.events` | `ticketed_event_id` | event-service, outbox | `booking-service-EventCancelled`, `user-service-event-events` | effectively once, deduped on `event_id` | `event_id`, `ticketed_event_id`, `reason`, `cancelled_at` |
| `BookingCancelled` | `booking` | `booking.events` | `booking_id` | booking-service, outbox | the existing groups ([seat-reservation](seat-reservation.md)) | unchanged | unchanged, `reason` is `event_cancelled` from the drain, `seat_unavailable` after a failed reservation (5.3) and `booking_quarantined` after a late `SeatReserved` for a quarantined booking (5.6) |

booking-service's group acks and skips every other `event_type` on `event.events`, `EventRescheduled`
among them. The events of one ticketed event share a key, so each group reads a reschedule and a later
cancel in order.

## 4. Happy path

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant ES as event-service
    participant EDB as event DB
    participant K as Kafka
    participant BS as booking-service
    participant BDB as booking DB
    participant US as user-service
    participant UDB as user DB

    C->>ES: POST /api/v1/admin/events/{eventID}/cancel {reason}
    ES->>EDB: txn: SELECT events FOR UPDATE → status cancelled, cancel_reason + event_changes(cancelled) + outbox(EventCancelled)
    ES-->>C: 200 OK {status: cancelled}
    Note over EDB,K: Debezium tails the WAL, aggregate_type event routes to event.events
    ES->>K: EventCancelled (event.events, key=ticketed_event_id)
    K->>BS: EventCancelled
    BS->>BDB: txn: processed_events? → exclusive event-closure lock → insert event_closures ON CONFLICT DO NOTHING
    K->>US: EventCancelled
    US->>UDB: txn: processed_events? → advisory lock on ticketed_event_id → withdraw pending emails → delete the event_reschedule_notices row
    loop every BOOKING_REAPER_INTERVAL, until no booking of a closed event is open
        BS->>BDB: txn: claim one open booking of a closed event FOR UPDATE SKIP LOCKED → cancelled, event_cancelled + outbox(BookingCancelled)
        BS->>K: BookingCancelled (booking.events, key=booking_id)
    end
    K->>ES: BookingCancelled
    ES->>EDB: txn: processed_events? → release the seats, a finalized reservation too
```

### 4.1 The drain

The drain is a phase of booking-service's reaper, which runs every `BOOKING_REAPER_INTERVAL` (30 s) and
cancels at most 100 bookings a tick. Stale pending bookings and expired holds take up to 80 first, closed
events take the rest, at least 20, and stale work then takes any slot left over. That is at least 40
bookings a minute at the default interval, and up to 200 when nothing else competes (A7).

Closed events give up their bookings oldest `created_at` first, across all closed events. Each booking is
its own transaction. A booking that fails to load or to cancel is rolled back, logged, counted in
`booking_reaper_errors_total{phase="closed"}` and skipped for the rest of the tick. It is taken again on the
next one unless it is quarantined (5.6). A row another transaction holds is passed over.

Both claims of the first phase, stale pending and expired hold, skip bookings of a closed event. A stale or
expired booking of a closed event is therefore cancelled by the reaper only in the drain, with reason
`event_cancelled`, never `reservation_timeout` or `hold_expired`.

## 5. Failure sequences

### 5.1 The cancel is refused

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant ES as event-service
    participant EDB as event DB

    C->>ES: POST /api/v1/admin/events/{eventID}/cancel {reason}
    alt eventID is not a UUID, a malformed body, or an unusable reason
        ES-->>C: 400 Bad Request
    else no such event
        ES->>EDB: txn: SELECT events FOR UPDATE
        ES-->>C: 404 Not Found
    else a draft, already cancelled or ended
        ES->>EDB: txn: SELECT events FOR UPDATE → rollback, nothing written
        ES-->>C: 409 Conflict
    end
```

Two admins cancelling one event are serialised by the row lock, so the second sees `cancelled` and gets
`409`. One `EventCancelled` is written.

### 5.2 The message cannot be applied

```mermaid
sequenceDiagram
    autonumber
    participant K as Kafka
    participant BS as booking-service
    participant BDB as booking DB

    K->>BS: EventCancelled
    alt no event_type header, an empty or undeserializable payload
        BS->>BS: dead-letter to event.events.dlq, then commit
    else a redelivery
        BS->>BDB: txn: processed_events? already applied, nothing else
    else a transient SQLSTATE
        BS->>BS: retry in place with capped backoff, then event.events.dlq
    else a permanent SQLSTATE
        BS->>BS: dead-letter to event.events.dlq, then commit
    end
```

A failed dead-letter write is retried for the same message, so the offset is never committed past it. Both
consumer groups dead-letter to the one `event.events.dlq`. Replaying an `EventCancelled` with
`scripts/replay-dlq.sh` is safe: `processed_events` makes it a no-op for a group that had applied it.

### 5.3 A reservation races the cancel

```mermaid
sequenceDiagram
    autonumber
    participant K as Kafka
    participant ES as event-service
    participant EDB as event DB
    participant BS as booking-service

    K->>ES: BookingRequested
    ES->>EDB: txn: processed_events? → SELECT events FOR KEY SHARE
    alt the reservation locked the event first
        ES->>EDB: txn: (same transaction) seats reserved + seat_reservations(held) + outbox(SeatReserved)
        ES->>K: SeatReserved (seat_reservation.events, key=booking_id)
        K->>BS: SeatReserved
    else the cancel committed first
        ES->>EDB: txn: (same transaction) outbox(SeatReservationFailed, event_cancelled)
        ES->>K: SeatReservationFailed (seat_reservation.events, key=booking_id)
        K->>BS: SeatReservationFailed
    end
```

The cancel locks the event `FOR UPDATE`, which waits for the reservation's `FOR KEY SHARE`, so no seat is
reserved after the cancel commits. A booking held by a `SeatReserved` from before it, or delivered late, is
open and the drain cancels it. A quarantined pending booking is not held by it (5.6). After
`SeatReservationFailed` the booking keeps `event_cancelled` as its `failure_reason`, and the
`BookingCancelled` it publishes carries `seat_unavailable`.

### 5.4 A buyer books or confirms around the closure

A create or a confirm takes the event-closure advisory lock shared, and the closure write takes it
exclusive. Each therefore either commits before the closure is recorded, and the drain cancels the booking,
or sees the closure and is refused.

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB

    C->>BS: POST /api/v1/bookings {event_id, seat_ids}
    BS->>BDB: txn: shared event-closure lock → event_closures has the event
    BS-->>C: 409 Conflict {error: event cancelled}
    C->>BS: POST /api/v1/bookings/{id}/confirm
    BS->>BDB: txn: SELECT bookings FOR UPDATE by owner → shared event-closure lock → event_closures has the event
    BS-->>C: 409 Conflict {error: event cancelled}
```

Between the cancel in event-service and the closure in booking-service, a create is still accepted and then
refused by event-service (5.3), and a held booking can still be confirmed. The drain cancels it.

### 5.5 Other cases

- **booking-service is down or the topic lags:** the closure arrives late and bookings stay open until it
  does. event-service already refuses new reservations. The consumer lag alert fires.
- **The outbox connector is down:** the event is cancelled but `EventCancelled` is not published yet. The
  connector alert fires, and the row is published from the WAL when it returns.
- **The reaper stops mid-drain:** each booking is its own transaction, so the next tick continues.
- **The owner cancels first:** the booking is `cancelled` with `user_cancelled` and the drain does not claim
  it. event-service releases its seats either way.

### 5.6 A pending booking cannot be cancelled or read

The reaper quarantines a `pending` booking whose cancel or load fails with a Postgres error outside its
transient set (`40001`, `40P01`, `55P03`, `55006`, `53300`, `57014`, `57P01`, `57P02`, `57P03` and every `08`
code), or whose row cannot be decoded. `reap_quarantined_at` is set in its own transaction, and the stale and
the closed-event claims skip the row from then on. A failed commit is read back first and counts as reaped
if the cancel landed. A transient error, an error with no SQLSTATE and a refusal by the domain are only
retried. A held or confirmed booking is never quarantined.

```mermaid
sequenceDiagram
    autonumber
    participant K as Kafka
    participant BS as booking-service
    participant BDB as booking DB
    participant ES as event-service
    participant EDB as event DB

    BS->>BDB: txn: claim one open booking of a closed event FOR UPDATE SKIP LOCKED → the cancel or the load fails → rollback
    alt the booking is pending, and the error is deterministic or the row unreadable
        BS->>BDB: txn: set reap_quarantined_at where status is pending and it is not set
        opt a late SeatReserved arrives
            K->>BS: SeatReserved
            BS->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE, pending and quarantined → cancelled, booking_quarantined + outbox(BookingCancelled)
            BS->>K: BookingCancelled (booking.events, key=booking_id)
            K->>ES: BookingCancelled
            ES->>EDB: txn: processed_events? → release the seats
        end
    else a transient error, no SQLSTATE, a domain refusal, or a held or confirmed booking
        Note over BS,BDB: nothing is written, the next tick takes it again
    end
```

The late `SeatReserved` cancel needs a row that can be read and updated. If it cannot, `HoldBooking` fails and
the message is retried or dead-lettered to `seat_reservation.events.dlq`
([seat-reservation](seat-reservation.md) §5.4). A quarantined booking also ends on a `SeatReservationFailed`, on
a cancel by its owner or an admin, or when an operator repairs the row and clears the flag so that the reaper
takes it again.

## 6. Compensation map

Cancelling an event has no automatic undo. Each cancelled booking is compensated forward by the existing
`BookingCancelled` consumers.

| Earlier step | Compensated by | How |
|---|---|---|
| seats reserved or booked | event-service | seats `available`, reservation `released` |
| seats reserved for a quarantined pending booking | booking-service, then event-service | the late `SeatReserved` cancels the booking with `booking_quarantined`, and `BookingCancelled` releases the seats |
| stars redeemed or earned | user-service | redeemed stars returned, earned stars revoked |
| add-on orders placed | product-service | orders cancelled, stock returned |
| confirmed outcome recorded | analytics-service | the outcome becomes `cancelled` |

## 7. Stuck-saga policy

- `bookings_open_for_cancelled_events` counts pending, held and confirmed bookings of closed events. It is
  refreshed every `BOOKING_HEALTH_INTERVAL` (60 s). The alert fires when it has been above zero for the whole
  last 15 minutes and has not dropped over them, so a slow but healthy drain does not page.
- A second alert fires when `booking_reaper_errors_total{phase="closed"}` has kept rising for 10 minutes.
- The runbook (`docs/observability-runbook.md`) has the steps for both.
- A quarantined pending booking (5.6) takes no further claim slot. It still counts in
  `bookings_open_for_cancelled_events` and `bookings_stuck_pending`, and still counts against its owner's 10-seat
  limit, until it is cancelled.
- A booking that keeps failing without being quarantined is retried every tick and takes one claim slot each
  time until an operator repairs its row.

## 8. Infra delta

Topic `event.events` (3 partitions) and `event.events.dlq` (1 partition), created by `kafka-init`. No new
connector: event-service's `event-service-outbox` connector routes by `aggregate_type`. No change to
`OUTBOX_DATABASES`. New consumer group `booking-service-EventCancelled`; booking-service and user-service
read the topic name from `KAFKA_EVENT_EVENTS_TOPIC` (default `event.events`).
