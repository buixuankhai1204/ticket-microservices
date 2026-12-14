# Design: Administration site

Epic: [epic.md](epic.md) · Tasks: [tasks.md](tasks.md)

## Overview

Two services gain an admin surface and the web app gains a console in front of it.

- **event-service** owns the event lifecycle. `events` gets a `status` (`draft`, `on_sale`,
  `paused`, `cancelled`) and an `event_changes` history table. Public reads hide drafts and show the
  status. The seat reservation step refuses an event that is not on sale and reads the event
  `FOR KEY SHARE`, so a pause or cancel, which locks the row `FOR UPDATE` first, is a clean cut-off.
  The seat release step learns to release a confirmed (finalized) reservation for the two new
  cancellation reasons, as it already does for `user_cancelled`. A new `/api/v1/admin/events`
  surface lists events in any status with seat counts, returns one event, its seat summary and its
  history, edits details, and runs the transitions in epic.md, Rules. Cancelling writes
  `EventCancelled` to the outbox in the same transaction.
- **booking-service** consumes `EventCancelled` into an `event_closures` row. Its existing reaper
  then cancels the event's open bookings one per transaction, each with the `BookingCancelled` that
  every other service already handles (seats, stars, add-on orders, analytics). New bookings and
  confirmations for a closed event are refused at once. A new `/api/v1/admin/bookings` surface lists
  and reads any booking, summarises an event's bookings, cancels a booking for a customer and checks
  bookings in at the door.
- **user-service** emails ticket holders when an on-sale or paused event's dates change. event-service
  writes `EventRescheduled` with the edit; user-service consumes it into one queued email per user
  with a confirmed booking (from its existing `membership_bookings`), withdrawing older pending
  notices for that event, and a later `EventCancelled` withdraws them too. A dispatcher sends due
  emails through a `Mailer` port: SMTP when `SMTP_HOST` is set, a log-only mailer until then.
- **web** replaces the tab strip with a console: sidebar, breadcrumbs, overview, events list, event
  page with lifecycle actions, bookings, and a check-in screen built for a phone at the door. Buyers
  see cancelled and paused events for what they are.

Admin rights stay per service (A1). The choreography is unchanged in kind: event-service says what
happened to its event, booking-service decides what that means for bookings.

## Sequence diagrams

Every requirement appears in at least one step. Steps are cited as `D<n>.<step>`. Conventions:
the `sequence-diagrams` skill. `python3 scripts/check-diagrams.py docs/epics/425-administration-site/design.md`
lists what is already in the code and what this epic will build. The web app reaches every service
through Kong (`/api/v1/admin/events` and `/api/v1/admin/bookings` are new routes, Constraints in
epic.md); Kong is left out of the diagrams.

### D1 — An admin creates a draft and publishes it

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin
    participant W as web
    participant ES as event-service
    participant EDB as event DB

    A->>W: Save as draft on the new event form
    W->>ES: POST /api/v1/events {name, description, venue, starts_at, ends_at, layout, status: draft}
    ES->>ES: verify token, caller in EVENT_ADMIN_USER_IDS, admin id into the request context, build event and seats
    ES->>EDB: txn: insert events(draft) + seats + event_changes(created, admin id)
    ES-->>W: 201 Created {id, status: draft}
    A->>W: Publish, confirmed in a dialog
    W->>ES: POST /api/v1/admin/events/{eventID}/publish
    Note over W,ES: eventID is not a UUID (and, for PUT, a malformed body): 400 Bad Request before any lock
    ES->>EDB: txn: SELECT events FOR UPDATE
    Note over ES,EDB: no such event: 404 Not Found
    alt the event is a draft and has not ended
        ES->>EDB: txn: (same transaction) status on_sale, status_changed_at + event_changes(published)
        ES-->>W: 200 OK {id, status: on_sale}
    else any other status, or the event has ended
        ES-->>W: 409 Conflict {error}
    end
```

### D2 — A buyer reads events in each status

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant ES as event-service
    participant EDB as event DB

    C->>ES: GET /api/v1/events?limit=20&offset=0
    ES->>EDB: txn: (read only) count and page of events WHERE status IN (on_sale, paused)
    ES-->>C: 200 {data: [{id, name, status}], pagination}
    C->>ES: GET /api/v1/events/{eventID}
    ES->>EDB: txn: (read only) events by id
    alt the event is on sale, paused or cancelled
        ES-->>C: 200 {id, name, status, cancel_reason}
    else the event is a draft or does not exist
        ES-->>C: 404 Not Found {error}
    end
    C->>ES: GET /api/v1/events/{eventID}/seats
    ES-->>C: 404 for a draft, otherwise 200 {data, pagination}
    C->>ES: GET /api/v1/events/{eventID}/sections
    ES-->>C: 404 for a draft, otherwise 200 {data, pagination}
```

### D3 — A booking request for an event that is not on sale

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB
    participant K as Kafka
    participant ES as event-service
    participant EDB as event DB

    C->>BS: POST /api/v1/bookings {event_id, seat_ids}
    BS->>BDB: txn: shared event-closure lock → event_closures? → lock held seat count → insert bookings(pending) + outbox(BookingRequested)
    BS-->>C: 202 Accepted {id, status: pending}
    Note over BDB,K: Debezium tails the WAL
    BS->>K: BookingRequested (booking.events, key=booking_id)
    K->>ES: BookingRequested
    ES->>EDB: txn: processed_events? → SELECT events FOR KEY SHARE
    alt the event is on sale and has not ended
        ES->>EDB: txn: (same transaction) SELECT seats FOR UPDATE → seats reserved + seat_reservations(held) + outbox(SeatReserved)
        ES->>K: SeatReserved (seat_reservation.events, key=booking_id)
    else draft, paused, cancelled or ended
        ES->>EDB: txn: (same transaction) outbox(SeatReservationFailed, reason event_not_found, sales_paused, event_cancelled or event_ended)
        ES->>K: SeatReservationFailed (seat_reservation.events, key=booking_id)
        K->>BS: SeatReservationFailed
        BS->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE → cancelled with the reason + outbox(BookingCancelled)
        Note over BS,BDB: the booking row keeps the reason received, the BookingCancelled event carries seat_unavailable as before this epic
    end
```

### D4 — An admin pauses and resumes sales

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin
    participant W as web
    participant ES as event-service
    participant EDB as event DB

    A->>W: Pause sales
    W->>ES: POST /api/v1/admin/events/{eventID}/pause
    Note over W,ES: eventID is not a UUID (and, for PUT, a malformed body): 400 Bad Request before any lock
    ES->>EDB: txn: SELECT events FOR UPDATE
    Note over ES,EDB: no such event: 404 Not Found
    alt on sale and not ended
        ES->>EDB: txn: (same transaction) status paused + event_changes(paused)
        ES-->>W: 200 OK {status: paused}
    else not on sale, or the event has ended
        ES-->>W: 409 Conflict {error}
    end
    Note over ES,EDB: reservations holding the key-share lock finish first, later ones see paused and fail with sales_paused
    A->>W: Resume sales
    W->>ES: POST /api/v1/admin/events/{eventID}/resume
    Note over W,ES: eventID is not a UUID (and, for PUT, a malformed body): 400 Bad Request before any lock
    ES->>EDB: txn: SELECT events FOR UPDATE
    Note over ES,EDB: no such event: 404 Not Found
    alt paused and not ended
        ES->>EDB: txn: (same transaction) status on_sale + event_changes(resumed)
        ES-->>W: 200 OK {status: on_sale}
    else not paused, or the event has ended
        ES-->>W: 409 Conflict {error}
    end
```

### D5 — An admin edits an event's details

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin
    participant W as web
    participant ES as event-service
    participant EDB as event DB

    A->>W: Save on the Details tab
    W->>ES: PUT /api/v1/admin/events/{eventID} {name, description, venue, starts_at, ends_at}
    Note over W,ES: eventID is not a UUID (and, for PUT, a malformed body): 400 Bad Request before any lock
    ES->>ES: validate with the create rules and ends_at after now
    alt the values break a rule
        ES-->>W: 400 Bad Request {error}
    else the values are valid
        ES->>EDB: txn: SELECT events FOR UPDATE
        Note over ES,EDB: no such event: 404 Not Found
        alt not cancelled and not ended
            ES->>EDB: txn: (same transaction) update details + event_changes(updated, changed fields)
            opt the dates of an on-sale or paused event changed
                ES->>EDB: txn: (same transaction) outbox(EventRescheduled)
            end
            ES-->>W: 200 OK {event}
        else cancelled or ended
            ES-->>W: 409 Conflict {error}
        end
    end
```

### D6 — An admin cancels an event

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin
    participant W as web
    participant ES as event-service
    participant EDB as event DB
    participant K as Kafka
    participant BS as booking-service
    participant BDB as booking DB

    Note over W,BS: before the dialog the web reads the booking summary (D9) to state the impact, and the cancel is allowed when the counts cannot be read
    A->>W: Cancel event, reason and the event name typed back
    W->>ES: POST /api/v1/admin/events/{eventID}/cancel {reason}
    Note over W,ES: eventID is not a UUID or the body is malformed: 400 Bad Request before any lock
    ES->>ES: validate the reason, 1 to 500 characters
    alt the reason is empty or too long
        ES-->>W: 400 Bad Request {error}
    else the reason is valid
        ES->>EDB: txn: SELECT events FOR UPDATE
        Note over ES,EDB: no such event: 404 Not Found
        alt on sale or paused, not ended
            ES->>EDB: txn: (same transaction) status cancelled, cancel_reason + event_changes(cancelled) + outbox(EventCancelled)
            ES-->>W: 200 OK {status: cancelled}
            Note over EDB,K: Debezium tails the WAL, aggregate_type event routes to event.events
            ES->>K: EventCancelled (event.events, key=ticketed_event_id)
            K->>BS: EventCancelled
            BS->>BDB: txn: processed_events? → exclusive event-closure lock → insert event_closures ON CONFLICT DO NOTHING
        else a draft, already cancelled or ended
            ES-->>W: 409 Conflict {error}
        end
    end
    Note over W,BS: after the 200 the web re-reads the summary every 5 s until open_bookings is 0 or the read is refused, and a quarantined pending booking (D7) keeps it above 0 until a person clears it
```

### D7 — The bookings of a cancelled event are cancelled

```mermaid
sequenceDiagram
    autonumber
    participant BS as booking-service
    participant BDB as booking DB
    participant K as Kafka
    participant ES as event-service
    participant US as user-service
    participant PS as product-service
    participant AS as analytics-service

    loop every BOOKING_REAPER_INTERVAL, within the per-tick cap of 100 (stale pending and expired holds take up to 80 first, closed events take the rest, at least 20, then stale takes any leftover)
        BS->>BDB: txn: claim one pending booking of a closed event that is not quarantined, or one held or confirmed booking of a closed event, FOR UPDATE OF bookings SKIP LOCKED → cancelled, reason event_cancelled + outbox(BookingCancelled)
        Note over BDB,K: Debezium tails the WAL, aggregate_type booking routes to booking.events
        BS->>K: BookingCancelled (booking.events, key=booking_id)
        Note over BS,BDB: a pending booking that fails to cancel or to load is quarantined (reap_quarantined_at, set in its own transaction), the pending claims skip it until a person clears it, held or confirmed bookings are never quarantined
    end
    K->>ES: BookingCancelled
    ES->>ES: release the seats, a finalized reservation too for event_cancelled and admin_cancelled
    K->>US: BookingCancelled
    US->>US: return redeemed stars, revoke earned stars (existing)
    K->>PS: BookingCancelled
    PS->>PS: cancel placed add-on orders, return stock (existing)
    K->>AS: BookingCancelled
    AS->>AS: record the cancelled outcome (existing)
    Note over BS,BDB: a late SeatReserved for a pending booking the reaper quarantined cancels it with reason booking_quarantined (BookingCancelled, compensation) and never holds it
```

### D8 — A booking races the cancellation

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB
    participant ES as event-service
    participant EDB as event DB

    Note over ES,EDB: a reservation holds SELECT events FOR KEY SHARE
    Note over ES,EDB: the cancel locks FOR UPDATE first, so a reservation either commits before the cancel or sees cancelled
    Note over BS,BDB: a create or confirm and the closure write take a per-event advisory lock in turn, so each commits before the closure is recorded (the drain then cancels it, D7) or sees the closure and is refused
    alt the booking was created or confirmed before the closure was recorded
        BS->>BDB: txn: the reaper claims it like any open booking of a closed event (D7)
    else the buyer creates a booking after the closure
        C->>BS: POST /api/v1/bookings {event_id, seat_ids}
        BS->>BDB: txn: shared event-closure lock → event_closures has the event
        BS-->>C: 409 Conflict {error: event cancelled}
    else the buyer confirms a booking (held, confirmed or cancelled) after the closure
        C->>BS: POST /api/v1/bookings/{id}/confirm
        BS->>BDB: txn: SELECT bookings FOR UPDATE by owner → shared event-closure lock → event_closures has the event
        BS-->>C: 409 Conflict {error: event cancelled}
    end
```

### D9 — An admin reads the console

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin
    participant W as web
    participant ES as event-service
    participant EDB as event DB
    participant BS as booking-service
    participant BDB as booking DB

    A->>W: Open Events, a tab and a search
    W->>ES: GET /api/v1/admin/events?status=on_sale&q=jazz&when=upcoming&limit=20&offset=0
    ES->>EDB: txn: (read only) count and page of events + seat counts by event and status for that page
    ES-->>W: 200 {data: [{event, seats: {capacity, available, reserved, booked}}], pagination}
    A->>W: Open one event
    W->>ES: GET /api/v1/admin/events/{eventID}
    ES-->>W: 200 {event, status, cancel_reason, status_changed_at}
    W->>ES: GET /api/v1/admin/events/{eventID}/summary
    ES->>EDB: txn: (read only) seat counts and booked face value by section and status
    ES-->>W: 200 {sections, totals}
    W->>BS: GET /api/v1/admin/bookings/summary?event_id={eventID}
    BS->>BDB: txn: (read only) counts by status, confirmed seats, ticket value, discounts, checked in, open
    BS-->>W: 200 {by_status, confirmed_seats, ticket_value_minor, discount_minor, net_minor, checked_in_bookings, checked_in_seats, open_bookings}
    Note over W,BS: the bookings list is read when the Bookings tab is first opened and the history when the History tab is, and status is sent only for a filter other than All
    W->>BS: GET /api/v1/admin/bookings?event_id={eventID}&status=confirmed&limit=20&offset=0
    BS->>BDB: txn: (read only) count and page of bookings
    BS-->>W: 200 {data, pagination}
    W->>ES: GET /api/v1/admin/events/{eventID}/history?limit=20&offset=0
    ES->>EDB: txn: (read only) count and page of event_changes newest first
    ES-->>W: 200 {data, pagination}
```

### D10 — An admin cancels one booking for a customer

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin
    participant W as web
    participant BS as booking-service
    participant BDB as booking DB
    participant US as user-service
    participant K as Kafka

    A->>W: Open a booking from the bookings table or a pasted id
    W->>BS: GET /api/v1/admin/bookings/{id}
    BS->>BDB: txn: (read only) bookings by id
    alt the booking exists
        BS-->>W: 200 {booking, user_id, cancelled_by, cancel_note, checked_in_at, checked_in_by}
        W->>US: GET /api/v1/users/{id}
        US-->>W: 200 {id, email}, or 404 when the admin is not a user admin
    else no such booking
        BS-->>W: 404 Not Found {error}
    end
    A->>W: Cancel booking with a note, confirmed in a dialog
    W->>BS: POST /api/v1/admin/bookings/{id}/cancel {note}
    Note over W,BS: id is not a UUID or the body is malformed: 400 Bad Request before any lock
    alt the note is empty or over 500 characters
        BS-->>W: 400 Bad Request {error}
    else the note is valid
        BS->>BDB: txn: SELECT bookings FOR UPDATE
        alt the booking is pending, held or confirmed
            BS->>BDB: txn: (same transaction) cancelled, reason admin_cancelled, cancelled_by, cancel_note + outbox(BookingCancelled)
            BS-->>W: 200 OK {booking}
            BS->>K: BookingCancelled (booking.events, key=booking_id)
            Note over K: the existing consumers react as in D7
        else already cancelled
            BS-->>W: 409 Conflict {error}
        else no such booking
            BS-->>W: 404 Not Found {error}
        end
    end
```

### D11 — Door staff check a booking in

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin
    participant W as web
    participant BS as booking-service
    participant BDB as booking DB

    A->>W: Scan or type a booking id on the check-in screen of an event
    W->>BS: POST /api/v1/admin/bookings/{id}/check-in {event_id}
    Note over W,BS: id or event_id is not a UUID: 400 Bad Request before any lock
    BS->>BDB: txn: SELECT bookings FOR UPDATE
    alt confirmed, for this event, not checked in
        BS->>BDB: txn: (same transaction) checked_in_at, checked_in_by
        BS-->>W: 200 OK {booking}
    else already checked in
        BS-->>W: 409 Conflict {error, code: already_checked_in, checked_in_at}
    else for another event
        BS-->>W: 409 Conflict {error, code: wrong_event}
    else not confirmed
        BS-->>W: 409 Conflict {error, code: not_confirmed}
    else no such booking
        BS-->>W: 404 Not Found {error}
    end
    W-->>A: accepted or refused, count updated, focus back on the input
```

### D12 — A caller without admin rights is refused

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant ES as event-service
    participant BS as booking-service

    C->>ES: GET /api/v1/admin/events
    alt no token or a bad signature
        ES-->>C: 401 Unauthorized {error}
    else a valid token not in EVENT_ADMIN_USER_IDS
        ES-->>C: 403 Forbidden {error}
    end
    C->>BS: GET /api/v1/admin/bookings
    alt no token or a bad signature
        BS-->>C: 401 Unauthorized {error}
    else a valid token not in BOOKING_ADMIN_USER_IDS
        BS-->>C: 403 Forbidden {error}
    end
```

### D13 — Ticket holders are told about new dates

```mermaid
sequenceDiagram
    autonumber
    participant ES as event-service
    participant EDB as event DB
    participant K as Kafka
    participant US as user-service
    participant UDB as user DB

    Note over ES,EDB: D5.7 committed EventRescheduled for an on-sale or paused event
    Note over EDB,K: Debezium tails the WAL, aggregate_type event routes to event.events
    ES->>K: EventRescheduled (event.events, key=ticketed_event_id)
    K->>US: EventRescheduled
    alt no event_type header, an undeserializable payload or an unusable notice (name or venue with no letter or digit or oversize, end not after start)
        US->>US: dead-letter to event.events.dlq, then commit
    else a valid event
        US->>UDB: txn: processed_events? → advisory lock on ticketed_event_id (shared with earn and revoke below) → withdraw the event's pending event_rescheduled emails → upsert the event's event_reschedule_notices row → SELECT DISTINCT user_id FROM membership_bookings WHERE ticketed_event_id AND status confirmed → insert email_notifications(event_rescheduled, pending) ON CONFLICT (source_event_id, user_id) DO NOTHING
        alt already processed
            US->>US: no-op, commit the offset
        else a transient SQLSTATE
            US->>US: retry in place with capped backoff, then event.events.dlq
        else a permanent SQLSTATE
            US->>US: dead-letter to event.events.dlq, then commit
        end
    end
    Note over ES,EDB: later, D6 commits EventCancelled for the same event
    ES->>K: EventCancelled (event.events, key=ticketed_event_id)
    K->>US: EventCancelled
    US->>UDB: txn: processed_events? → advisory lock on ticketed_event_id → withdraw the event's pending event_rescheduled emails → delete the event's event_reschedule_notices row
    Note over US,UDB: earn stars and revoke stars for a booking of the same ticketed event take the same advisory lock before they change its confirmed status, so the holder set read above is stable while the lock is held
    Note over US,UDB: earn stars for a holder confirmed after a reschedule was consumed reads event_reschedule_notices and, while the new end is still ahead, queues that notice once for that holder (ON CONFLICT re-arms only a withdrawn row never claimed)
    Note over US,UDB: revoke stars for a cancelled holder withdraws that holder's pending event_rescheduled email for the event in the same transaction, under the lock
```

### D14 — Queued emails are sent

```mermaid
sequenceDiagram
    autonumber
    participant US as user-service
    participant UDB as user DB
    participant M as SMTP server

    loop every EMAIL_DISPATCH_INTERVAL (default 30 s), and again at once while the last claim returned a full batch
        US->>UDB: txn: due pending rows with attempts ≥ 10 → failed (last_error attempts_exhausted), then claim up to EMAIL_DISPATCH_BATCH (default 20) due pending email_notifications with attempts below 10 JOIN users FOR UPDATE OF email_notifications SKIP LOCKED → attempts+1, next_attempt_at = now + EMAIL_CLAIM_LEASE_SECS (default 600)
        loop each claimed email, one at a time, outside any transaction
            US->>US: Mailer.send(email): SmtpMailer when SMTP_HOST is non-empty, else LogMailer, which logs the id and kind
            opt SmtpMailer
                US->>M: SMTP send (TLS per SMTP_TLS, auth when SMTP_USERNAME is set, from SMTP_FROM)
            end
            alt Ok(Sent)
                US->>UDB: txn: status sent, sent_at, where still pending and still this claim's attempts
            else Ok(Skipped)
                US->>UDB: txn: status skipped, where still pending and still this claim's attempts
            else Transient (connection, timeout, 4xx, 530/534/535) and attempts below 10
                US->>UDB: txn: next_attempt_at = now + backoff(attempts), last_error, where still pending and still this claim's attempts
            else Permanent (any other 5xx), an unrenderable payload (no send) or the 10th attempt failed
                US->>UDB: txn: status failed, last_error, where still pending and still this claim's attempts
            end
        end
    end
    Note over US,UDB: a separate timer reads email_notifications_overdue and email_notifications_failed in a read-only transaction each tick
    Note over US,UDB: on shutdown the pass stops between emails and claimed rows wait out their lease, a claim error ends the pass and the next tick retries, and a result write that fails after the send leaves the row claimed, so it is sent again after the lease (A14)
```

## Changes by service

### event-service (Go)

| Layer | Change |
|---|---|
| domain | `EventStatus` (`draft`, `on_sale`, `paused`, `cancelled`). `Event` gains `Status`, `CancelReason`, `StatusChangedAt`. Methods take `now`: `Publish(now)`, `Pause(now)`, `Resume(now)`, `Cancel(reason, now)` and `UpdateDetails(name, description, venue, startsAt, endsAt, now) (changed []string, err)` apply epic.md, Rules, and return `ErrEventNotEditable`, `ErrInvalidTransition` or `ErrInvalidEvent`. `EventChange` entity (action, actor, from, to, reason, changed fields). `EventCancelled` and `EventRescheduled` outbox events (`aggregate_type = "event"`); `UpdateDetails` also reports whether the edit is a reschedule (dates changed on an on-sale or paused event). Reasons `sales_paused`, `event_cancelled`; `SeatReservation.Release` also releases a finalized reservation for `event_cancelled` and `admin_cancelled`. `SeatCounts` and `EventSummary` with a face-value sum that saturates like `TotalPriceMinor`. |
| platform/port | `Repository` gains `GetEventForKeyShare`, `LockEvent` (`FOR UPDATE`), `UpdateEvent`, `InsertEventChange`, `ListEventChanges`, `ListAdminEvents` (with page seat counts), `SummarizeEvent`. Every method takes `ctx, tx pgx.Tx`. `EventFilter` gains `Statuses`, `NameContains`, `When`. |
| usecase | `CreateNewEvent` takes the status and the admin id and writes the `created` change. `ReserveSeat` reads the event with `GetEventForKeyShare` and refuses a status other than `on_sale`. New: `ListAdminEvents`, `GetAdminEvent`, `GetEventSummary`, `ListEventHistory` (read-only transactions); `UpdateEventDetails` (with the `EventRescheduled` outbox write for a reschedule, T18), `ChangeEventStatus` (publish, pause, resume) and `CancelEvent` (lock, domain method, update, change row and, for cancel, the outbox write, in one transaction; validation before `Begin`). |
| adapter/http | `AdminAuth.Require` puts the admin id in the request context. Public DTOs gain `status` and `cancel_reason`; a draft is `404`. `CreateEventRequest` gains optional `status`. New handlers under `/api/v1/admin/events` wrapped in `admin.Require`; `ToAdminEventResponse`, `ToEventSummaryResponse`, `ToEventChangeResponse` mappers; `ErrInvalidTransition` and `ErrEventNotEditable` map to `409`. swaggo annotations regenerated. |
| adapter/repository | SQL for the above. `ListAdminEvents` runs the count, the page, then one `SELECT event_id, status, count(*) FROM seats WHERE event_id = ANY($1) GROUP BY 1, 2` for the page on the existing `seats_event_position_idx`. `SummarizeEvent` is one grouped query by section and status. `q` is `name ILIKE '%' || $n || '%'` with `%`, `_` and `\` escaped. |
| adapter/messaging | none (the outbox and Debezium publish `EventCancelled` and `EventRescheduled`; the release rule is a domain change) |
| migrations | `events.status` (default `on_sale`), `cancel_reason`, `status_changed_at`; the status check `NOT VALID` then validated; `event_changes`; one index on `events` (Data). |

### booking-service (Rust)

| Layer | Change |
|---|---|
| domain | `Booking` gains `cancelled_by`, `cancel_note`, `checked_in_at`, `checked_in_by`. `cancel_for_event(now) -> bool` cancels a pending, held or confirmed booking with `event_cancelled` (the existing `cancel` refuses a confirmed one). `cancel_by_admin(admin, note, now) -> Result<bool>` and `check_in(event_id, admin, now) -> Result<(), CheckInRefusal>` with `not_confirmed`, `wrong_event`, `already_checked_in(at)`. `BookingSummary` with saturating sums. Reasons `event_cancelled`, `admin_cancelled`. `EventCancelled` inbound event. `AdminBookingFilter`. |
| platform/port | `BookingRepository` gains `is_event_closed`, `record_event_closure`, `claim_open_booking_of_closed_event`, `count_open_bookings_of_closed_events`, `list_all`, `find_any`, `find_any_for_update`, `summarize_event`, `update_admin_cancel`, `update_check_in`; each takes `tx: &mut Tx`. |
| usecase | `RecordEventClosure` (processed check and insert in one transaction). `ReapPendingBookings` gains a third claim after stale pending and expired holds, within the same cap. `CreateBooking` and `ConfirmBooking` refuse a closed event inside their transaction. `ReportBookingHealth` adds the open-bookings-of-closed-events count. New: `ListAllBookings`, `GetAnyBooking`, `SummarizeEventBookings` (read-only), `CancelBookingByAdmin`, `CheckInBooking`. |
| adapter/http | An admin extractor checking the token and `BOOKING_ADMIN_USER_IDS`. Handlers under `/api/v1/admin/bookings`; `AdminBookingResponse`, `BookingSummaryResponse` via `From`; `409` carries `code` for check-in refusals; `409 event cancelled` on create and confirm. utoipa docs. |
| adapter/repository | SQL for the above. The closed-event claim joins `event_closures`, locks `FOR UPDATE OF bookings SKIP LOCKED` and is served by the partial index on open bookings. Check-in and admin cancel run on the row locked `FOR UPDATE`. |
| adapter/messaging | `EventCancelledHandler`, group `booking-service-EventCancelled`, topic `KAFKA_EVENT_EVENTS_TOPIC` (default `event.events`), acks and skips any other `event_type`, dead-letters poison and a missing header to `event.events.dlq`, classifies by SQLSTATE like the other handlers. |
| migrations | `event_closures`; booking columns; three indexes built `CONCURRENTLY` (Data). |

### user-service (Rust)

| Layer | Change |
|---|---|
| domain (T19) | Pure `Mailer` port: `send(&OutgoingEmail) -> Result<Delivery, MailError>`, `Delivery::{Sent, Skipped}`, `MailError::{Transient, Permanent}`. `OutgoingEmail { id, kind, to, subject, body }`. `EmailNotification` (kind `event_rescheduled`; status `pending`, `sent`, `skipped`, `withdrawn`, `failed`) with `after_failure(transient, now)` giving the next attempt (1 min doubling to a 1 h cap) or `failed` at 10 attempts. `RescheduleNotice::render() -> (subject, body)`: plain text with name, venue, old and new dates in UTC, control characters stripped from admin-entered text. |
| domain (T20) | `EventRescheduled` and `EventCancelled` inbound events. |
| platform/port | `EmailNotificationRepository`: `withdraw_pending_for_event`, `queue_for_confirmed_holders` (T20); `claim_due`, `mark_sent`, `mark_skipped`, `reschedule`, `mark_failed`, `count_overdue`, `count_failed` (T21); each takes `tx: &mut Tx`. |
| usecase | `QueueRescheduleEmails` and `WithdrawRescheduleEmails` (processed check and writes in one transaction, T20). `DispatchEmails` (claim in one transaction, send outside it, one short transaction per result, T21). |
| adapter/email (T19) | `SmtpMailer` on `lettre` (tokio, rustls; `SMTP_TLS` `starttls`, `tls` or `none`; `SMTP_TIMEOUT_SECS`), mapping replies to `MailError`: a connection failure, a timeout, 4xx and the auth codes 530, 534 and 535 are transient, any other 5xx permanent. `LogMailer` returns `Skipped`. `main.rs` picks `SmtpMailer` when `SMTP_HOST` is non-empty; an empty value counts as unset. Startup refuses `SMTP_TLS=none` with `SMTP_USERNAME` set, and `SMTP_HOST` without `SMTP_FROM`. |
| adapter/messaging (T20) | `EventEventsHandler`, group `user-service-event-events`, topic `KAFKA_EVENT_EVENTS_TOPIC` (default `event.events`): `EventRescheduled` and `EventCancelled` handled, other `event_type`s acked and skipped, a missing header or poison to `event.events.dlq`, SQLSTATE classification like the booking handler. |
| job (T21) | the dispatcher loop in `main.rs`, which claims again at once while a claim returns a full batch so a backlog drains without waiting for the next tick, with `EMAIL_DISPATCH_INTERVAL` (30 s), `EMAIL_DISPATCH_BATCH` (20) and `EMAIL_CLAIM_LEASE_SECS` (600); when `SmtpMailer` is chosen, startup refuses a lease not above batch × (`SMTP_TIMEOUT_SECS` + 5) (300 with the defaults), so a claim cannot expire while its batch is still sending. The sweep that fails rows at 10 attempts takes only due rows, so it never fails an email whose claim is still running. Every result write is fenced by `status = 'pending' AND attempts = <the claim's attempts>`, so a claimant whose lease expired changes nothing. Stopped on shutdown between emails. Gauges `email_notifications_overdue` (pending, due more than 15 minutes ago) and `email_notifications_failed`. |
| migrations (T19) | `email_notifications`; an index on `membership_bookings` (Data). |

### web

| Area | Change |
|---|---|
| `app/pages/admin/` | `AdminLayout` becomes the console shell: sidebar with grouped sections, breadcrumbs, "View site", a menu button below 768 px. New pages: `OverviewPage`, `EventsPage`, `EventDetailPage` (tabs Overview, Bookings, Details, History), `BookingsPage`, `CheckInPage`. `CreateEventPage` saves drafts. `sections.ts` gains groups. |
| `features/event-admin/` | `api/` (admin events list, get, summary, history, update, publish, pause, resume, cancel), `components/` (`EventsTable`, `LifecycleActions`, `CancelEventDialog`, `EventDetailsForm`, `EventHistory`, `SectionSummary`), `model/` (allowed actions per status, sell-through, URL filters). |
| `features/booking-admin/` | `api/adminBookings.ts` (list, get, summary) and `components/BookingsTable.tsx`, both built by T13 and reused by T14 and T15; `api/cancelBooking.ts`, `BookingPanel`, `CancelBookingDialog` (T14); `api/checkIn.ts`, `CheckInScanner`, `CheckInResult` (T15). |
| import rule | A feature never imports another feature. `EventDetailPage` in `app/` loads the booking summary through `features/booking-admin` and passes the counts to `features/event-admin` components (figures, `CancelEventDialog`) as props; `CheckInPage` in `app/` picks the event from `features/events` (public list, upcoming) and hands its id to `CheckInScanner`. |
| `shared/ui/` | Existing `Table`, `Badge`, `Pagination`, `ConfirmDialog`, `ChipGroup`, `EmptyState`, `ErrorState`, `Skeleton` and `NoAccess` are reused; `Table` gains loading rows and an empty slot. New only where nothing fits: `StatCard`, `Tabs`, `ProgressBar`, `SidePanel`, `Breadcrumbs`. |
| event edit | `EventDetailsForm`'s save confirmation says ticket holders will be emailed when an on-sale or paused event's dates change (T13). |
| public pages | `EventStatusBadge` shows Cancelled and Sales paused; `EventPage` hides seat selection, the food and add-on menu and, for a cancelled or ended event, the calendar button, with a notice and the cancel reason; `features/bookings/model/messages.ts` explains the new reasons. |

### Infra and docs

| File | Change |
|---|---|
| `kong/kong.yml` | `event-admin-console-routes` (`/api/v1/admin/events`, JWT, 300/min) and `booking-admin-routes` (`/api/v1/admin/bookings`, JWT, 600/min), both `limit_by: ip` |
| `docker-compose.yml` | `kafka-init` creates `event.events` and `event.events.dlq` (T8, before the publisher); booking-service gets `KAFKA_EVENT_EVENTS_TOPIC` (T8) and `BOOKING_ADMIN_USER_IDS` (T10); user-service gets `KAFKA_EVENT_EVENTS_TOPIC` (T20) and empty `SMTP_*` settings (T19); `.env.example` lists `BOOKING_ADMIN_USER_IDS` and the `SMTP_*` settings |
| `monitoring/` | the `bookings_open_for_cancelled_events` gauge on the dashboard and one alert rule (T9); the two email gauges on the dashboard (T21) |
| `docs/sagas/event-reschedule-emails.md` | the reschedule saga below: written by T20, producer details by T18 |
| `docs/sagas/event-cancellation.md` | the saga below: written by T6, consumer details by T8 and T9 |
| `docs/sagas/seat-reservation.md` | the new failure reasons and the release rule for the new cancellation reasons (T3) |
| `CLAUDE.md` | the routes table and admin lists (T4, T10), the event lifecycle and the saga list (T6), the gauge and the alert count (T9); user-service's `event.events` consumer and the reschedule saga (T20); the mailer, its settings and the email gauges (T21) |
| `scripts/run-web-e2e.sh` | puts the seeded admin in `BOOKING_ADMIN_USER_IDS` (T10) |

## API

| Method | Path | Auth | Kong route and limit | Request | Responses |
|---|---|---|---|---|---|
| POST | `/api/v1/events` | JWT, event admin | `event-admin-routes`, 60/min | existing body + optional `status` (`draft` or `on_sale`) | 201 `{event}`, 400, 401, 403 |
| GET | `/api/v1/events`, `/{eventID}`, `/{eventID}/seats`, `/{eventID}/sections` | none | `event-routes`, 1000/min | unchanged | adds `status` and `cancel_reason`; a draft is 404 and listed nowhere; a cancelled event is not listed |
| GET | `/api/v1/admin/events` | JWT, event admin | `event-admin-console-routes`, 300/min | `status` (repeatable), `q` (≤ 100 chars), `when` (`upcoming`, `past`), `limit`, `offset` | 200 envelope of `{event, seats}`, 400, 401, 403 |
| GET | `/api/v1/admin/events/{eventID}` | JWT, event admin | same | — | 200 `{event, status, cancel_reason, status_changed_at}`, 404 |
| PUT | `/api/v1/admin/events/{eventID}` | JWT, event admin | same | `{name, description, venue, starts_at, ends_at}` | 200 `{event}`, 400, 404, 409 |
| POST | `/api/v1/admin/events/{eventID}/publish`, `/pause`, `/resume` | JWT, event admin | same | — | 200 `{status}` (publish `{id, status}`), 404, 409 |
| POST | `/api/v1/admin/events/{eventID}/cancel` | JWT, event admin | same | `{reason}` 1–500 chars | 200 `{status}`, 400, 404, 409 |
| GET | `/api/v1/admin/events/{eventID}/summary` | JWT, event admin | same | — | 200 `{sections: [{name, capacity, available, reserved, booked, booked_value_minor}], totals}`, 404 |
| GET | `/api/v1/admin/events/{eventID}/history` | JWT, event admin | same | `limit`, `offset` | 200 envelope of `{action, actor_id, from_status, to_status, reason, changed_fields, occurred_at}`, 404 |
| POST | `/api/v1/bookings`, `/api/v1/bookings/{id}/confirm` | JWT | `booking-routes`, 300/min | unchanged | adds `409 event cancelled` |
| GET | `/api/v1/admin/bookings` | JWT, booking admin | `booking-admin-routes`, 600/min | `event_id`, `user_id`, `status`, `checked_in`, `limit`, `offset` | 200 envelope of admin bookings, 400, 401, 403 |
| GET | `/api/v1/admin/bookings/summary` | JWT, booking admin | same | `event_id` (required) | 200 `{by_status, confirmed_seats, ticket_value_minor, discount_minor, net_minor, checked_in_bookings, checked_in_seats, open_bookings}`, 400 |
| GET | `/api/v1/admin/bookings/{id}` | JWT, booking admin | same | — | 200 admin booking, 404 |
| POST | `/api/v1/admin/bookings/{id}/cancel` | JWT, booking admin | same | `{note}` 1–500 chars | 200 admin booking, 400, 404, 409 |
| POST | `/api/v1/admin/bookings/{id}/check-in` | JWT, booking admin | same | `{event_id}` | 200 admin booking, 400, 404, 409 `{error, code, checked_in_at?}` |

An admin booking is the owner's booking response plus `user_id`, `cancelled_by`, `cancel_note`,
`checked_in_at`, `checked_in_by`. `summary` is a static segment, matched before `{id}`.

## Events

| Event | aggregate_type | Topic | Key | Producer | Consumer group(s) | Delivery | Payload |
|---|---|---|---|---|---|---|---|
| `EventCancelled` (new) | `event` | `event.events` | `ticketed_event_id` | event-service, outbox | `booking-service-EventCancelled`, `user-service-event-events` | at least once, deduped on `event_id` | `{event_id, ticketed_event_id, reason, cancelled_at}` |
| `EventRescheduled` (new) | `event` | `event.events` | `ticketed_event_id` | event-service, outbox | `user-service-event-events` | at least once, deduped on `event_id` | `{event_id, ticketed_event_id, name, venue, old_starts_at, old_ends_at, new_starts_at, new_ends_at, rescheduled_at}` |
| `BookingCancelled` (existing) | `booking` | `booking.events` | `booking_id` | booking-service, outbox | existing groups in event-service, user-service, product-service, analytics-service | unchanged | unchanged; `reason` gains `event_cancelled` and `admin_cancelled` |
| `SeatReservationFailed` (existing) | `seat_reservation` | `seat_reservation.events` | `booking_id` | event-service | `booking-service-SeatReservationFailed` | unchanged | `reason` gains `sales_paused` and `event_cancelled` |

booking-service's group acks and skips `EventRescheduled`; user-service's group handles both types. A
reschedule and a later cancel of one event share its key, so each group sees them in order.

### The event-reschedule emails

Written into `docs/sagas/event-reschedule-emails.md` by T20, producer details by T18.

- **Happy path:** D5 then D13 then D14. One `EventRescheduled`, one queued email per confirmed
  ticket holder, each sent once.
- **Failure sequences:**
  - `EventRescheduled` is redelivered: `processed_events`, and the unique
    `(source_event_id, user_id)`, make it a no-op (R41).
  - user-service is down or lags: emails are queued late; the consumer lag alert fires.
  - The holder list is `membership_bookings` when the event is consumed. A booking confirmed after
    that is queued the latest notice by earn stars (D13). A booking confirmed earlier whose `BookingConfirmed` is still
    in the `user-service-booking-events` backlog, or one confirmed before that group's first offset,
    is missed (A17). A booking cancelled after the read may still get the notice.
  - Two reschedules in a row: queuing the second withdraws the first's pending emails, so a holder
    is not sent stale dates after fresh ones; a first notice already sent stays sent (R46).
  - A reschedule then a cancel: `EventCancelled` withdraws the pending notices (R46). A notice
    already claimed and being sent when the cancel arrives is still sent; its result write finds it
    `withdrawn` and changes nothing.
  - SMTP down or slow: the email stays pending and is retried with backoff; after 10 attempts it is
    `failed` and counted by the gauge (R42). An auth failure (530, 534, 535) is retried like a
    transient error, so a bad password does not fail the whole queue at once.
  - A crash after the SMTP reply and before `sent` is stored: the lease expires and the email is
    sent again (A14). Crash loops still end: the claim fails due rows that reached 10 attempts.
  - Poison, a missing `event_type` or a permanent SQLSTATE: `event.events.dlq`, then commit.
- **Compensation map:** none. An email cannot be recalled, and nothing upstream depends on it.
- **Stuck-saga policy:** `email_notifications_overdue` counts pending emails due more than 15
  minutes ago (a stopped dispatcher); `email_notifications_failed` counts given-up emails. Both are
  on the dashboard; no alert in this epic.
- **Infra delta:** no new topic (`event.events` and its DLQ come with T8), no new connector; group
  `user-service-event-events`.

### The event-cancellation saga

Written into `docs/sagas/event-cancellation.md` by T6.

Consumers of `EventCancelled`: `booking-service-EventCancelled` (closures and the drain) and
`user-service-event-events` (withdraws pending reschedule emails, The event-reschedule emails above).

- **Happy path:** D6 then D7. One `EventCancelled`, then one `BookingCancelled` per open booking.
- **Failure sequences:**
  - `EventCancelled` is redelivered: `processed_events` makes it a no-op (R17).
  - booking-service is down or the topic lags: the closure arrives late and bookings stay open until
    it does; event-service already refuses new reservations (D3). The consumer lag alert fires.
  - A reservation is in flight when the cancel arrives: the key-share lock orders them (the note on
    D8); a `SeatReserved` committed before the cancel holds a booking that the reaper then cancels.
  - A buyer creates or confirms after the closure: `409` (D8.2–D8.7).
  - A buyer confirms between the closure insert and the reaper's claim: refused, because confirm
    checks `event_closures` under the booking's row lock (D8.5–D8.7).
  - A confirmed booking is cancelled: event-service releases its finalized reservation for
    `event_cancelled` (D7.4); before this epic that reason was dead-lettered.
  - The reaper fails mid-drain: each booking is its own transaction; the next tick continues.
  - A poison `EventCancelled` (undeserializable, no `event_type`): `event.events.dlq`, then commit.
- **Compensation map:** cancelling an event has no automatic undo (Out of scope). Each cancelled
  booking is compensated by the existing `BookingCancelled` consumers: seats released, stars
  returned and revoked, add-on orders cancelled with stock returned.
- **Stuck-saga policy:** the gauge `bookings_open_for_cancelled_events` counts open bookings of
  closed events. The reaper drains at least 40 a minute (A7). The alert fires when the gauge has been
  above zero for the whole last 15 minutes and has not dropped over them, so a slow but healthy drain
  does not page. The admin event page shows the count (`open_bookings`).
- **Infra delta:** topic `event.events` (3 partitions) and `event.events.dlq` (1) in `kafka-init`,
  added by the consumer task (T8) so the topic exists before the publisher (T6) merges; no new
  connector (event-service's outbox connector routes by `aggregate_type`); no change to
  `OUTBOX_DATABASES`.

## Data

1. **event-service, expand (T1).**
   - `ALTER TABLE events ADD COLUMN status TEXT NOT NULL DEFAULT 'on_sale'`,
     `ADD COLUMN cancel_reason TEXT`, `ADD COLUMN status_changed_at TIMESTAMPTZ`.
   - `events_status_check CHECK (status IN ('draft','on_sale','paused','cancelled')) NOT VALID`, then
     `VALIDATE` in a second file.
   - `event_changes (id UUID PK, event_id UUID NOT NULL REFERENCES events ON DELETE CASCADE,
     actor_id UUID NOT NULL, action TEXT NOT NULL CHECK (action IN ('created','updated','published',
     'paused','resumed','cancelled')), from_status TEXT, to_status TEXT, reason TEXT,
     changed_fields TEXT[] NOT NULL DEFAULT '{}', occurred_at TIMESTAMPTZ NOT NULL)`, index
     `(event_id, occurred_at DESC, id DESC)`.
   - Index `events (status, created_at DESC)`, a plain build under the runner's transaction:
     `events` is small and written only by creates and status changes, and the `ROW SHARE` lock that
     `FOR KEY SHARE` takes does not conflict with the build.
   - No index on `seats`: the per-page and summary counts use `seats_event_position_idx`, which
     starts with `event_id`; a build on the hottest table would block reservations, and the runner
     has no non-transactional mode.
   - Running code ignores the new columns; its inserts get `on_sale`. Down path: drop the table, the
     index, the constraint and the columns.
2. **booking-service, expand (T7; T9b adds one column and one index).**
   - T9: `bookings` gains nullable `reap_quarantined_at TIMESTAMPTZ`, set by the reaper when a pending booking
     fails to cancel or to load; the pending claims filter `reap_quarantined_at IS NULL`, held and confirmed claims do not; clearing it
     is an operator step after repair. Nullable, no default: running code ignores it.
   - `event_closures (event_id UUID PK, reason TEXT NOT NULL, closed_at TIMESTAMPTZ NOT NULL,
     recorded_at TIMESTAMPTZ NOT NULL DEFAULT now())`.
   - `bookings` gains nullable `cancelled_by UUID`, `cancel_note TEXT`, `checked_in_at TIMESTAMPTZ`,
     `checked_in_by UUID`.
   - Indexes, each `CREATE INDEX CONCURRENTLY IF NOT EXISTS` in its own file whose first line
     is exactly `-- no-transaction +migrate NoTransaction` (sqlx needs the file to begin with
     `-- no-transaction`; `migration-safety-check.sh` looks for `+migrate NoTransaction` on line 1): `bookings (event_id, created_at DESC, id DESC)`,
     `bookings (created_at DESC, id DESC)`, and the partial
     `bookings (event_id) WHERE status IN ('pending','held','confirmed')` that keeps the closed-event
     claim and the gauge off cancelled rows.
   - A failed concurrent build leaves an `INVALID` index that `IF NOT EXISTS` would then skip, so
     each file's recovery note says to `DROP INDEX CONCURRENTLY IF EXISTS <name>` before the retry.
     `migration-reviewer` confirms whether several replicas starting at once, one waiting on sqlx's
     migration lock, can stall a concurrent build; if so the deploy starts one replica first.
3. **user-service, expand (T19).**
   - `email_notifications (id UUID PK, user_id UUID NOT NULL, ticketed_event_id UUID NOT NULL, kind
     TEXT NOT NULL CHECK (kind IN ('event_rescheduled')), source_event_id UUID NOT NULL, payload JSONB
     NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN
     ('pending','sent','skipped','withdrawn','failed')), attempts INT NOT NULL DEFAULT 0,
     next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_error TEXT, created_at TIMESTAMPTZ NOT
     NULL DEFAULT now(), sent_at TIMESTAMPTZ, UNIQUE (source_event_id, user_id))`, with the partial
     indexes `(next_attempt_at) WHERE status = 'pending'` for the claim,
     `(ticketed_event_id) WHERE status = 'pending'` for withdrawing, and
     `(created_at) WHERE status = 'failed'` for the gauge.
   - `membership_bookings (ticketed_event_id) WHERE status = 'confirmed'`, a plain
     `CREATE INDEX IF NOT EXISTS` in the transactional migration: the table is new since epic 373 and
     small, only the booking consumer writes it, and the existing index starts with `user_id` and
     cannot serve the holder lookup.
   - No retention job: `sent`, `skipped` and `withdrawn` rows stay; purging them is a follow-up.
   - The payload carries only the event's name, venue and dates; the address is read at send time.
   - `event_reschedule_notices (ticketed_event_id UUID PK, source_event_id UUID NOT NULL, payload JSONB NOT NULL,
     recorded_at TIMESTAMPTZ NOT NULL DEFAULT now())`, one row per ticketed event holding its latest
     reschedule notice, so a holder confirmed after the reschedule can be queued it (D13). The reschedule
     upserts it and a cancel deletes it, both under the event lock. Additive (expand), no backfill.
4. No backfill: existing events are `on_sale` by default; existing bookings have no admin fields.
5. No backfill for user-service either: only reschedules after T18 queue emails.
6. No contract step in this epic.

## Failure handling

| Failure | Detected by | Response | Diagram |
|---|---|---|---|
| Transition not allowed or event ended | domain method | `409`, nothing written | D1.11, D4.6, D4.12, D6.11 |
| Edit of a cancelled or ended event | domain method | `409`, nothing written | D5.9 |
| Invalid edit values or cancel reason | validation before `Begin` | `400` | D5.4, D6.4 |
| Two admins change one event at once | `SELECT … FOR UPDATE` | the second sees the first's result and may get `409` | D1.8, D6.5 |
| Reservation and cancel race | `FOR KEY SHARE` vs `FOR UPDATE` on the event row | one order or the other, never a reservation after the cancel | D3.6, the note on D8 |
| A confirmed booking cancelled for the event or by an admin | the release rule | seats released (was: dead-lettered) | D7.4 |
| `EventCancelled` redelivered | `processed_events` | no-op | D6.10 |
| `EventCancelled` poison or missing `event_type` | consumer | `event.events.dlq`, commit | — |
| DB blip in the consumer | SQLSTATE | retry in place up to the budget, then DLQ | — |
| Buyer books or confirms after the closure | `event_closures` check in the transaction | `409 event cancelled` | D8.2–D8.7 |
| Reaper crashes mid-drain | one booking per transaction | next tick continues | D7.1 |
| Bookings left open on a closed event | gauge and alert | an operator looks at the reaper and the consumer | D7 |
| Unknown booking id | lookup | `404` | D10.7, D10.15, D11.9 |
| Check-in of a cancelled, held or other event's booking, or a repeat | domain method under the row lock | `409` with `code` | D11.6–D11.8 |
| Two scanners check one booking in | `FOR UPDATE` | one `200`, one `409 already_checked_in` | D11.3 |
| Admin cancels an already cancelled booking | domain method | `409` | D10.14 |
| A service answers `403` to the web app | query error | the no-access state | D12 |
| `EventRescheduled` redelivered | `processed_events`, unique `(source_event_id, user_id)` | no-op | D13.5 |
| `EventRescheduled` poison or missing `event_type` | consumer | `event.events.dlq`, commit | D13.3 |
| Permanent SQLSTATE in the user-service consumer | SQLSTATE | `event.events.dlq`, commit | D13.7 |
| A newer reschedule or a cancel while notices are pending | the consumer | older pending notices `withdrawn` | D13.4, D13.10 |
| SMTP down, timeout, 4xx or an auth reply | `MailError::Transient` | retry with backoff, `failed` after 10 attempts | D14.6 |
| SMTP 5xx | `MailError::Permanent` | `failed` at once | D14.7 |
| Stored payload cannot be rendered | `ClaimedEmail::compose` fails before any send | `failed` at once, `last_error = invalid_payload`, mailer not called | D14.7 |
| Dispatcher crashes after sending | the claim's lease | sent again once the lease expires (A14) | D14.1 |
| SMTP not configured | `SMTP_HOST` unset or empty | log-only, `skipped` | D14.2, D14.5 |

## Security

- Every `/api/v1/admin/...` route is authenticated twice: Kong's `jwt` plugin (`exp`) and the
  service's own signature check plus its admin id list. `401` for a missing or bad token, `403` for
  a valid non-admin token, checked before any database access.
- `POST /api/v1/events` keeps its admin check; `status` accepts only `draft` or `on_sale`.
- Input limits: name, venue and description as on create; `q` up to 100 characters with `LIKE`
  wildcards escaped and bound as a parameter; `reason` and `note` 1–500 characters; ids parsed as
  UUID before use; `status` and `when` from a fixed set.
- Admins see all bookings by design. The owner routes keep their ownership checks and gain no admin
  bypass.
- The cancel reason and the cancel note are stored and returned, never written to logs. Logs carry
  the admin id, the event or booking id and the action.
- The event cancel reason is public on the event page (R4, A6); the cancel dialog says so. The
  booking cancel note is admin-only.
- The web app renders every admin-entered text as text (React escaping); no HTML.
- The SMTP password is read from `SMTP_PASSWORD_FILE`, never from an environment value or a log.
  Email addresses and bodies are never logged; log lines carry the email id, kind and outcome.
- `RescheduleNotice::render` strips control characters, CR and LF included, from the admin-entered
  name and venue before they reach the subject or body, with a unit test, so they cannot add
  headers; the body is plain text.
- `SMTP_TLS=none` with credentials is refused at startup, so a password never crosses the network
  in clear text.
- The dispatcher sends only to the address of a user who held a confirmed booking, read from
  `users` at send time.

## Observability

- Access logs and RED metrics cover the new routes through the existing middleware.
- A structured log line per admin write: `admin_id`, `action`, `event_id` or `booking_id`, result.
- New gauge `bookings_open_for_cancelled_events` from booking-service's health reporter, on the
  "Service RED Metrics" dashboard, with a Grafana alert when it is above zero and has not dropped in
  15 minutes. CLAUDE.md's gauge list and alert count are updated with it.
- Consumer lag and DLQ offsets for `booking-service-EventCancelled` and `event.events.dlq` come from
  `kafka-exporter` with no change (the topic filter already matches `.*\.events(\.dlq)?`).
- user-service logs one line per email with `email_id`, `kind`, `attempt` and the outcome, and
  exposes `email_notifications_overdue` and `email_notifications_failed` (dashboard panels, no
  alert). Lag and DLQ offsets for `user-service-event-events` come from `kafka-exporter`.
- For the scalability reviewer: concurrent `FOR KEY SHARE` lockers on one hot event row share a
  MultiXact; the admin list counts every seat of the events on its page (up to 100 events).

## UI design

The console follows the patterns that the research found across ticket platforms and admin tools.

- **Shell:** a fixed left sidebar (240 px) with grouped sections: *Overview*; *Sales*: Events,
  Bookings, Check-in; *Catalog*: Products, Stock; *People*: Users; *Insights*: Analytics. The active
  item is marked with `aria-current="page"`. A top bar holds breadcrumbs (`Admin / Events / <name>`),
  "View site" and the account menu. Below 768 px the sidebar becomes a menu button that opens it as
  an overlay with focus trapped and `Escape` to close.
- **Page header:** title, one line of context, the primary action on the right (`Create event`),
  secondary actions in a menu.
- **Tables:** a toolbar with filters, plus status tabs with counts and a search box (debounced, `/`
  focuses it) where the list endpoint supports them; sticky header; status badges; numbers right-aligned in tabular figures; dates in the
  viewer's locale; skeleton rows while loading; an empty state with the next action; an error state
  with Retry; pagination with "1–20 of 134". Filters, search and page live in the URL so a view can
  be shared and the back button works.
- **Event page:** a header with name, status badge, date, venue and the actions the status allows
  (epic.md, Rules), each with a confirmation that says what will happen. Overview tab: stat cards
  (Sold of capacity with a sell-through bar, Ticket value, Discounts, Net value, Checked in of
  confirmed) and a per-section table. Bookings tab: the bookings table filtered to the event. Details
  tab: the edit form, read-only when cancelled or ended. History tab: a timeline of changes with the
  admin, the time and the reason.
- **Cancel event:** a danger dialog that states the impact from the booking summary ("12 confirmed,
  3 held and 1 pending booking will be cancelled; seats are released, stars and add-on orders are
  returned"), a reason that buyers will see, and the event name typed back. Afterwards the page
  shows "Cancelling bookings: N left" and refreshes the summary every 5 seconds until it reaches 0.
- **Bookings:** lookup by booking id (paste a full id), filters for event, status and checked in; a
  side panel with the customer's email, seats, amounts, discount, a timeline (created, held,
  confirmed, cancelled by whom and why, checked in by whom and when) and the actions.
- **Check-in:** pick an event, then one large input that keeps focus; a scanner that types and
  presses Enter works as is. The result fills the screen in green (accepted, seat count) or red
  (already checked in at 19:02, another event, not confirmed, not found) and is announced through an
  `aria-live` region. A header shows "Checked in 120 of 450" from the booking summary. Works at
  375 px.
- **Feedback:** a toast after each successful action; errors next to the action that failed; `403`
  shows the no-access state; buttons show a busy state and cannot be pressed twice.
- **Accessibility:** keyboard reachable, visible focus, labels on every control, colour never the
  only signal (badges carry text), contrast at least 4.5:1.

## Rollout

Deploy order follows the waves in tasks.md.

1. Wave 1: both migrations (T1, T7), expand-only and invisible to running code; user-service's
   mailer and queue table (T19), idle with an empty queue.
2. Wave 2: public status and drafts (T2), booking-service's `EventCancelled` consumer with the topic
   (T8, idle on an empty topic), the admin booking reads (T10) and the email dispatcher (T21).
3. Wave 3: the reservation gate and release rule (T3), the admin event reads (T4), the drain and
   refusals (T9), user-service's `event.events` consumer (T20). The old booking-service stores any
   `SeatReservationFailed` reason, so the new ones are safe in any order.
4. Wave 4: admin event writes (T5), admin booking writes (T11), the console shell (T12).
5. Wave 5: event cancel (T6) and the reschedule publish (T18), each after its consumers are live,
   so the first real cancel or reschedule completes end to end; the event page (T13).
6. Waves 6 and 7: the remaining web tasks (T14–T17). The public site reads a missing `status` as
   `on_sale`, so it also works against an older event-service.
7. Rollback: each service rolls back on its own; columns and tables stay (expand only). Rolling
   back event-service after a cancel leaves the event `cancelled` in the database but readable by
   the old code as an ordinary event; rolling back booking-service stops the drain, which resumes
   when it is redeployed.

## Decisions

| Decision | Why | Alternatives considered |
|---|---|---|
| New admin operations under `/api/v1/admin/<resource>` with their own Kong routes | Admin reads include drafts and need JWT, while `GET /api/v1/events` is public; separate routes give admin traffic its own limit and a clear boundary. Event creation stays where it is so existing clients keep working. | Reusing `/api/v1/events` with methods and query flags (mixes public and admin on one GET); moving creation too (breaks seed scripts and tests) |
| Store the status, derive "ended" and "sold out" | Ended depends only on the clock, sold out on seat counts; storing them would need a job and could drift. | A stored `ended` status set by a job |
| Cancel bookings with the reaper, not inside the consumer | Keeps the consumer short, one booking per transaction like the existing reaper, no long partition stall for a large event, and the closure row also guards create and confirm. | Cancelling every booking in the consumer's transaction (unbounded transaction); a loop of batches in the consumer (long handler, poll interval risk) |
| Reuse `BookingCancelled` with new reasons, and widen event-service's release rule | user-service, product-service and analytics-service ignore the reason, so only event-service's rule for finalized reservations changes. | A new `BookingCancelledByEvent` event every consumer must learn |
| `FOR KEY SHARE` on the event row during reservation | Gives pause and cancel a clean cut-off without changing seat locking; key-share locks do not block each other or ordinary updates, only the status change's `FOR UPDATE`. | No lock (a reservation can slip in after the cancel and must be compensated); `FOR SHARE` (also blocks non-key updates) |
| History in event-service only, for lifecycle and edits | Covers the actions with business impact where they happen; booking admin actions are recorded on the booking row. | A generic audit service fed by every service (its own epic) |
| `PUT` for edits | Kong's CORS plugin does not allow `PATCH`. | Adding `PATCH` to CORS |
| Per-page seat counts in the admin list | Sell-through is the first thing an admin looks for; one grouped query per page on an existing index. | Counters on `events` updated by reservations (contention on the hottest row) |
| user-service sends the reschedule emails | It owns the addresses, already keeps each event's confirmed bookings in `membership_bookings`, and already sends email; event-service and booking-service would each need the other half. | booking-service fanning out per-booking events that user-service emails (two hops, an event per booking); event-service calling user-service over HTTP (synchronous cross-service call) |
| A queue table plus a dispatcher, not sending in the consumer | An SMTP call per holder inside the consumer would stall the partition on a slow server and retry the whole event for one bad address; the queue retries each email on its own. | Sending in the consumer; a Kafka topic per email |
| A `Mailer` port with SMTP and log-only adapters | The flow runs end to end now and in CI; SMTP is switched on by settings alone. | Waiting for SMTP to build anything; an HTTP email API (the review asked for SMTP) |
| Topic created by the consumer task | `kafka-init` must create `event.events` before the publisher writes to it, and the consumer merges first. | Creating it with the publisher (the consumer would subscribe to a missing topic for two waves) |

## Traceability

| Requirement | Diagram steps | Tasks |
|---|---|---|
| R1 | D1.4 | T1, T2 |
| R2 | D1.2–D1.5 | T2 |
| R3 | D2.4–D2.11 | T2 |
| R4 | D2.1–D2.7 | T2 |
| R5 | D3.6–D3.12 | T3 |
| R6 | D3.6, D4.3, the note on D8 | T3 |
| R7 | D9.2–D9.4 | T4 |
| R8 | D9.6–D9.7 | T4 |
| R9 | D9.8–D9.10 | T4 |
| R10 | D9.17–D9.19 | T4 |
| R11 | D12.1–D12.3 | T4, T5, T6 |
| R12 | D5.2–D5.6, D5.8 | T5 |
| R13 | D5.3–D5.4, D5.9 | T5 |
| R14 | D1.6–D1.11, D4.1–D4.12 | T5 |
| R15 | D6.2–D6.8 | T6 |
| R16 | D6.3–D6.4, D6.11 | T6 |
| R17 | D6.9–D6.10 | T8 |
| R18 | D7.1–D7.2 | T9 |
| R19 | D3.2, D8.2–D8.7 | T9 |
| R20 | D7.3–D7.10 | T3, T9, T17 |
| R21 | D9.14–D9.16 | T10 |
| R22 | D10.1–D10.7 | T10 |
| R23 | D9.11–D9.13 | T10 |
| R24 | D10.8–D10.15 | T11 |
| R25 | D11.2–D11.5 | T11 |
| R26 | D11.6–D11.8 | T11 |
| R27 | D11.3 | T11 |
| R28 | D12.4–D12.6 | T10, T11 |
| R29 | none: the shell makes no API call | T12 |
| R30 | D9.2–D9.4 | T12 |
| R31 | D9.1–D9.4 | T12 |
| R32 | D9.5–D9.19, D4, D5 | T13 |
| R33 | D6.1–D6.7, D9.11–D9.13 | T16 |
| R34 | D1.1–D1.11 | T13 |
| R35 | D9.14–D9.16, D10.1–D10.15 | T14 |
| R36 | D11.1–D11.10 | T15 |
| R37 | D2.4–D2.7, D3.12 | T16 |
| R38 | D12 | T12, T13, T14, T15 |
| R39 | D7.3–D7.4 | T3 |
| R40 | D5.7 | T18 |
| R41 | D13.2–D13.7 | T20a, T20b |
| R42 | D14.1, D14.4, D14.6–D14.7 | T21 |
| R43 | D14.2, D14.5 | T19, T21 |
| R44 | D14.2–D14.3, D14.6–D14.7 | T19 |
| R45 | D5.1 | T13 |
| R46 | D13.4, D13.8–D13.10 | T20a, T20b |
