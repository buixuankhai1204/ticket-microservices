---
name: sequence-diagrams
description: Conventions for Mermaid sequence diagrams in this repo (epic designs, docs/sagas, PR descriptions) so that scripts/check-diagrams.py can verify every HTTP route and Kafka event against the code. Load it before drawing, copying or reviewing a sequence diagram.
user-invocable: false
---

# Sequence diagrams that can be checked against the code

A diagram here is a claim about the code. `scripts/check-diagrams.py` verifies part of the claim
mechanically: every HTTP arrow names a route the target service really serves, every Kafka arrow
names an event the publishing or consuming service really handles, and every topic exists. The
`diagram-conformance-reviewer` agent verifies the rest: transactions, locks, ordering, failure
branches. Draw so both can do their job.

## Rules

1. **One flow per diagram**, at most about 25 messages. The happy path, each failure path, each
   compensation and each timeout or reaper gets its own diagram or an `alt` block.
2. **`autonumber` on every diagram.** Steps are cited as `D<n>.<step>` in tasks and PRs.
3. **In an epic design, every diagram sits under a heading `### D<n> — <flow name>`.** The id is
   unique in the file and never reused for a different flow.
4. **Declare every participant** with a short id and an alias the checker understands:

   | What | Declaration |
   |---|---|
   | a caller | `actor C as Client` |
   | the web app | `participant W as web` |
   | the gateway | `participant G as Kong` |
   | a service | `participant BS as booking-service` (the alias is the folder name under `services/`) |
   | the broker | `participant K as Kafka` |
   | a database | `participant BDB as booking DB` (alias contains `DB`) |
   | Redis | `participant R as booking Redis` |
   | a third party | `participant PP as payment provider` |

   Never use a Mermaid keyword as an id (`loop`, `alt`, `opt`, `par`, `end`, `note`, `box`,
   `critical`, `break`, `rect`, `activate`, `create`...).
5. **HTTP arrows start with the exact route**: `C->>BS: POST /api/v1/bookings {seat_ids}`. Path
   parameters use `{name}`. The response arrow starts with the status: `BS-->>C: 202 Accepted`.
6. **Kafka arrows start with the exact `event_type`** and name the topic once:
   `BS->>K: BookingRequested (booking.events, key=booking_id)` then
   `K->>ES: BookingRequested`. The outbox → Debezium hop is a `Note over BDB,K`, not an arrow.
7. **Database arrows start with `txn:`** and list what the one transaction does, in order:
   `ES->>EDB: txn: processed_events? → SELECT seats FOR UPDATE → seats reserved + outbox(SeatReserved)`.
   A transaction that writes the outbox must show it in the same arrow.
8. **Failure branches use `alt` / `else`** with the condition in words
   (`alt all seats available` / `else a seat is taken`). Every compensation event appears.
9. **Not built yet?** Add `(planned)` to the arrow label, or `(planned: T4)` in a task PR when
   a later task builds it, or put `(planned)` in the heading for a whole diagram. The checker
   then reports the arrow as new instead of failing. A finished epic has no planned arrows left.
10. No styling, no colours, no `%%` comments, and no `;` in a label or note: Mermaid reads it as
    the end of the statement and the diagram stops rendering. Write `,` instead.

## Example

````markdown
### D1 — Reserve seats (happy path)

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB
    participant K as Kafka
    participant ES as event-service
    participant EDB as event DB

    C->>BS: POST /api/v1/bookings {ticketed_event_id, seat_ids}
    BS->>BDB: txn: insert bookings(pending) + outbox(BookingRequested)
    BS-->>C: 202 Accepted {id, status: pending}
    Note over BDB,K: Debezium tails the WAL
    BS->>K: BookingRequested (booking.events, key=booking_id)
    K->>ES: BookingRequested
    ES->>EDB: txn: processed_events? → SELECT seats FOR UPDATE
    alt all seats available
        ES->>EDB: txn: seats reserved + seat_reservations(held) + outbox(SeatReserved)
        ES->>K: SeatReserved (seat_reservation.events)
    else a seat is taken or the event is over
        ES->>EDB: txn: outbox(SeatReservationFailed)
        ES->>K: SeatReservationFailed (seat_reservation.events)
    end
```
````

## Checking

```bash
python3 scripts/check-diagrams.py docs/epics/<id>/design.md            # plan mode until the epic is done
python3 scripts/check-diagrams.py --mode conform docs/epics/<id>/design.md
python3 scripts/check-diagrams.py --format md <file>                   # the table for a PR description
gh pr view <n> --json body --jq .body | python3 scripts/check-diagrams.py --stdin pr.md
```

Exit code 1 means a diagram disagrees with the code or is malformed. Fix the code when the
diagram is the approved design; when the code is right and the design is wrong, that is a design
change and needs the user's approval again.
