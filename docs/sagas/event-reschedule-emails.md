# Saga: event-reschedule-emails

> Status: **implemented**: the `EventRescheduled` and `EventCancelled` ([event-cancellation](event-cancellation.md))
> producers in event-service, and the consumer and the dispatcher in user-service. The design is
> `docs/epics/425-administration-site/design.md` (D5, D13, D14); this file is the contract that
> `saga-consistency-reviewer` checks the code against.

## 1. Summary

When an admin moves the dates of an event that is on sale or paused, every user with a confirmed booking
of it gets one email with the old and new dates. event-service publishes `EventRescheduled` on
`event.events`; user-service queues the emails in `email_notifications` and a dispatcher sends them. A
newer reschedule or an `EventCancelled` withdraws the notices that are still pending. An email cannot be
recalled, so there is no compensation.

## 2. Participants and ordered steps

| # | Service | Role | Local transaction (one DB txn) | Emits |
|---|---|---|---|---|
| 1 | **event-service** | **initiator** (`http:PUT /api/v1/admin/events/{eventID}`) | `SELECT … FROM events FOR UPDATE` → event updated + `event_changes(updated)` + `outbox_events(EventRescheduled)` | `EventRescheduled` |
| 2 | **user-service** | reactor (`consume:EventRescheduled`) | `processed_events` claim → event lock → withdraw the event's pending emails → upsert `event_reschedule_notices` → one `pending` email per distinct user with a confirmed booking, `ON CONFLICT (source_event_id, user_id) DO NOTHING` | — |
| 3 | **user-service** | reactor (`consume:EventCancelled`) | `processed_events` claim → event lock → withdraw the event's pending emails → delete the event's `event_reschedule_notices` row | — |
| 4 | **user-service** | existing `BookingConfirmed` consumer | under the event lock, a user's first confirmed booking of the event queues the latest recorded notice while its new end is ahead | — |
| 5 | **user-service** | existing `BookingCancelled` consumer | under the event lock, a user left with no confirmed booking of the event has their pending email withdrawn | — |
| 6 | **user-service** | dispatcher job | claim due emails under a lease → send outside any transaction → one short transaction per result | — |

**When step 1 publishes.** The edit moves `starts_at` or `ends_at` of an `on_sale` or `paused` event. A
draft, or an edit that leaves both instants as they were (compared at the microsecond the database keeps,
whatever the offset they are written in), publishes nothing. A cancelled or ended event refuses the edit.
The row lock orders two edits of one event, so their outbox rows are in the order the edits commit.
`name` and `venue` are the values after the edit, at most 200 characters each, and the dates are written
in UTC.

**The event lock** is `pg_advisory_xact_lock` on the ticketed event id, taken by steps 2 to 5 after the
`processed_events` claim (and after the member row lock in steps 4 and 5). It is one lock shared by the
`event.events` consumer and the earn and revoke use cases, so a reschedule and a cancel of one event
serialise and the holder list a reschedule reads cannot change under it. The wait is bounded by a 5 s
`lock_timeout`; the resulting SQLSTATE `55P03`, like a deadlock `40P01`, is transient and retried.

**`event_reschedule_notices`** holds one row per ticketed event: the id and payload of the latest
reschedule consumed. It exists so a holder confirmed after that reschedule can still be told. The
reschedule upserts it and the cancel deletes it, both under the event lock.

## 3. Event catalog

| Event | aggregate_type | Topic | Key | Producer | Consumer group(s) | Delivery | Payload |
|---|---|---|---|---|---|---|---|
| `EventRescheduled` | `event` | `event.events` | `ticketed_event_id` | event-service, outbox | `user-service-event-events` | effectively once | `event_id`, `ticketed_event_id`, `name`, `venue`, `old_starts_at`, `old_ends_at`, `new_starts_at`, `new_ends_at`, `rescheduled_at` |
| `EventCancelled` | `event` | `event.events` | `ticketed_event_id` | event-service, outbox | `user-service-event-events`, `booking-service-EventCancelled` | effectively once | `event_id`, `ticketed_event_id`, `reason`, `cancelled_at` |

user-service handles both types in **one** group, so it sees a reschedule and a later cancel of one event
in the order they were written. It dedupes on the `event_id` in the payload and routes on the
`event_type` header; any other type is acked and skipped.

A message with no `event_type` header, an empty payload or a payload that does not parse is poison and
goes to `event.events.dlq`. So does an unusable notice, as a permanent error: a name or venue with no
readable character, longer than 200 characters after control and format characters are removed, or over
4096 bytes raw, or new dates that do not end after they start. A permanent SQLSTATE is dead-lettered at
once. A transient one is retried in place with capped backoff up to `KAFKA_CONSUMER_MAX_ATTEMPTS` (20),
then dead-lettered.

## 4. Happy path

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant ES as event-service
    participant EDB as event DB
    participant K as Kafka
    participant US as user-service
    participant UDB as user DB
    participant M as SMTP server

    C->>ES: PUT /api/v1/admin/events/{eventID}
    ES->>EDB: txn: SELECT events FOR UPDATE → event updated + event_changes(updated) + outbox(EventRescheduled)
    Note over EDB,K: Debezium tails the WAL, aggregate_type event routes to event.events
    ES->>K: EventRescheduled (event.events, key=ticketed_event_id)
    K->>US: EventRescheduled
    US->>UDB: txn: processed_events? → advisory lock on ticketed_event_id → withdraw pending emails → upsert event_reschedule_notices → SELECT DISTINCT confirmed holders → insert email_notifications(pending) ON CONFLICT DO NOTHING
    US->>UDB: txn: claim due pending emails FOR UPDATE SKIP LOCKED → attempts+1, lease
    US->>M: SMTP send, outside any transaction
    US->>UDB: txn: status sent, where still pending and still this claim's attempts
```

With no `SMTP_HOST` the log-only mailer sends nothing and the email is marked `skipped`.

## 5. Failure sequences

### 5.1 The message cannot be applied

```mermaid
sequenceDiagram
    autonumber
    participant K as Kafka
    participant US as user-service
    participant UDB as user DB

    K->>US: EventRescheduled
    alt no event_type header, an empty or undeserializable payload, or an unusable notice
        US->>US: dead-letter to event.events.dlq, then commit
    else a redelivery
        US->>UDB: txn: processed_events? already applied, nothing else
    else a transient SQLSTATE, the event lock timeout among them
        US->>US: retry in place with capped backoff, then event.events.dlq
    else a permanent SQLSTATE
        US->>US: dead-letter to event.events.dlq, then commit
    end
```

`EventCancelled` follows the same branches. A failed dead-letter write is retried for the same message;
the offset is never committed past it.

### 5.2 The event is cancelled while notices are pending

```mermaid
sequenceDiagram
    autonumber
    participant ES as event-service
    participant K as Kafka
    participant US as user-service
    participant UDB as user DB

    ES->>K: EventCancelled (event.events, key=ticketed_event_id)
    K->>US: EventCancelled
    US->>UDB: txn: processed_events? → advisory lock on ticketed_event_id → withdraw pending emails → delete the event_reschedule_notices row
```

Two reschedules in a row work the same way: queuing the second withdraws the first's pending emails.
An email already sent stays sent.

### 5.3 Other cases

- **user-service is down or lags:** emails are queued late and the consumer lag alert fires.
- **A booking confirmed after the reschedule was consumed:** step 4 queues the latest notice. It re-arms
  a `withdrawn` row only if that row was never claimed.
- **A booking confirmed earlier whose `BookingConfirmed` is still in the `booking.events` backlog of
  `user-service-booking-events`** gets the notice through step 4. One confirmed before that group's first
  offset is missed (A17).
- **A booking cancelled after the holders were read:** step 5 withdraws the email unless it was already
  claimed.
- **SMTP down or slow:** the email stays `pending` and is retried with backoff; after 10 attempts it is
  `failed`. A permanent reply or an unrenderable payload fails it at once.
- **A crash after the SMTP reply and before the result is stored:** the lease expires and the email is
  sent again (A14).

## 6. Known limits

- **Replay order is not protected.** Dedup is by `event_id`, not by `rescheduled_at`. A message that was
  dead-lettered without being applied and is replayed with `scripts/replay-dlq.sh` after a newer
  reschedule of the same event withdraws the newer pending emails, queues the older dates and records
  them as the latest notice. A reschedule replayed **after a cancel** likewise queues emails for the
  cancelled event's still-confirmed holders and recreates its `event_reschedule_notices` row. Before
  replaying an `EventRescheduled`, check that no later message for that `ticketed_event_id` has been
  applied.
- **A claimed notice can still be sent after a withdrawal.** Withdrawing only changes `pending` rows'
  status; the dispatcher does not re-read a row between claiming and sending it. A claim takes up to
  `EMAIL_DISPATCH_BATCH` (20) emails and sends them one at a time, so a claimed notice can go out several
  minutes after the cancel or the newer reschedule, within the claim lease
  (`EMAIL_CLAIM_LEASE_SECS`, 600). Its result write finds the row `withdrawn` and changes nothing.

- **A name or venue with no letter or digit** passes event-service's rules and is dead-lettered by
  user-service as an unusable notice, so a reschedule of such an event emails nobody.

## 7. Compensation map

None. An email cannot be recalled and nothing upstream depends on it.

## 8. Stuck-saga policy

`email_notifications_overdue` counts pending emails due more than 15 minutes ago (a stopped dispatcher);
`email_notifications_failed` counts given-up emails. Both are on the dashboard; neither has an alert.

## 9. Infra delta

No new topic (`event.events` and `event.events.dlq` are created by `kafka-init`) and no new connector
(event-service's outbox connector routes by `aggregate_type`). New consumer group
`user-service-event-events`; user-service reads the topic name from `KAFKA_EVENT_EVENTS_TOPIC` (default
`event.events`).
