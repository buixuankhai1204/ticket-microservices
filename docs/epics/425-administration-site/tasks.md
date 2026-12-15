# Tasks: Administration site

Epic: [epic.md](epic.md) · Design: [design.md](design.md)

## Plan

| ID | Title | Service | Kind | Depends on | Wave | Size | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|
| T1 | Add event statuses and the event history table | event-service | migration | — | 1 | S | migration-reviewer | #428 |
| T2 | Show the event status on public reads and create drafts | event-service | endpoint | T1 | 2 | M | security-reviewer, api-contract-reviewer | #429 |
| T3 | Refuse reservations for events not on sale and release seats for the new reasons | event-service | saga-step | T2 | 3 | M | concurrency-reviewer, saga-consistency-reviewer, security-reviewer | #430 |
| T4 | Add the admin event read API | event-service | endpoint | T2 | 3 | M | security-reviewer, api-contract-reviewer, scalability-reviewer | #431 |
| T5 | Edit, publish, pause and resume events | event-service | endpoint | T4 | 4 | M | concurrency-reviewer, security-reviewer, api-contract-reviewer | #432 |
| T6 | Cancel an event and publish EventCancelled | event-service | saga-step | T3, T5, T9 | 5 | M | concurrency-reviewer, saga-consistency-reviewer, security-reviewer, api-contract-reviewer | #433 |
| T7 | Add event closures and the admin booking columns | booking-service | migration | — | 1 | S | migration-reviewer | #434 |
| T8 | Record cancelled events from EventCancelled | booking-service | consumer | T7 | 2 | M | saga-consistency-reviewer, security-reviewer | #435 |
| T9 | Cancel the open bookings of a cancelled event | booking-service | job | T8 | 3 | M | migration-reviewer, concurrency-reviewer, saga-consistency-reviewer, security-reviewer, api-contract-reviewer, scalability-reviewer | #436 |
| T9b | Quarantine pending bookings the reaper cannot cancel, with rolling-deploy safety | booking-service | job | T9 | 3 | S | migration-reviewer, concurrency-reviewer, scalability-reviewer | #480 |
| T10 | Add the admin booking read API | booking-service | endpoint | T7 | 2 | M | security-reviewer, api-contract-reviewer, scalability-reviewer | #437 |
| T11 | Cancel bookings for customers and check them in | booking-service | endpoint | T9, T10 | 4 | M | concurrency-reviewer, saga-consistency-reviewer, security-reviewer, api-contract-reviewer | #438 |
| T12a | Build the admin console shell | web | web | T4 | 4 | M | security-reviewer | #439 |
| T12b1 | Add event-admin API, model and shared table primitives | web | web | T12a | 5 | S | security-reviewer | #464 |
| T12b2 | Build the admin events list page | web | web | T12b1 | 5 | M | security-reviewer | #467 |
| T12c | Build the admin overview | web | web | T12b2 | 6 | S | security-reviewer | #465 |
| T13a | Create drafts and build the event page with publish, pause and resume | web | web | T5, T10, T12b2 | 6 | M | security-reviewer | #440 |
| T13b | Edit event details on the event page | web | web | T13a | 7 | M | security-reviewer | #483 |
| T13c | Add the event page overview and history tabs | web | web | T13b | 8 | M | security-reviewer | #484 |
| T13d | Add the event page bookings tab | web | web | T13c | 9 | M | security-reviewer | #485 |
| T14 | Build the bookings screen and cancelling a booking | web | web | T11, T13d | 10 | M | security-reviewer | #441 |
| T14b | Add Check in to the booking panel | web | web | T14, T15 | 11 | S | security-reviewer | #499 |
| T15 | Build door check-in | web | web | T11, T13c | 9 | M | security-reviewer | #442 |
| T16 | Cancel events from the console and show event status to buyers | web | web | T6, T13c | 9 | M | security-reviewer | #443 |
| T17 | Cover the admin workflow end to end | web | web | T14, T15, T16 | 11 | S | security-reviewer | #444 |
| T18 | Publish EventRescheduled when an on-sale or paused event's dates change | event-service | saga-step | T5, T20b | 5 | S | saga-consistency-reviewer, concurrency-reviewer | #445 |
| T19a | Add the email queue table, the email domain types and the log-only mailer | user-service | infra | — | 1 | S | migration-reviewer, security-reviewer | #446 |
| T19b | Add the SMTP mailer | user-service | infra | T19a | 2 | M | security-reviewer | #451 |
| T20a | Queue and withdraw reschedule emails | user-service | consumer | T19a, T21 | 3 | M | concurrency-reviewer, security-reviewer | #447 |
| T20b | Consume event.events in user-service | user-service | consumer | T8, T20a | 4 | M | saga-consistency-reviewer, security-reviewer | #461 |
| T21 | Send queued emails with retry | user-service | job | T19a | 2 | M | concurrency-reviewer, security-reviewer, scalability-reviewer | #448 |

Kinds: `migration`, `endpoint`, `saga-step`, `consumer`, `job`, `web`, `infra`, `docs`.
Every task also gets the `verifier` and `code-reviewer`, and the `diagram-conformance-reviewer`
when it cites diagram steps. 21 tasks is over the usual cap of 12 so that each stays near 400
changed lines (epic.md, A11).

File ownership where tasks share a wave: T13 builds `features/booking-admin/api/adminBookings.ts`
and `components/BookingsTable.tsx`; T14 and T15 only import them and add their own `api/` files.
Each web task adds its own line to `app/routes.tsx` and `app/pages/admin/sections.ts`. A feature
never imports another feature: pages in `app/` pass data between `event-admin` and `booking-admin`
(design, Changes by service, web). T3 and T4, and T8 and T10, share a wave and add methods to the
same port, repository and wiring files; each appends its own block, and the second to merge rebases
onto the first. T6 and T18 share wave 5 and both add an outbox event to event-service's domain
events file, and T10 and T21 both edit `CLAUDE.md` in wave 2; the same rule applies.

```mermaid
flowchart LR
    T1 --> T2
    T2 --> T3
    T2 --> T4
    T4 --> T5
    T3 --> T6
    T5 --> T6
    T9 --> T6
    T7 --> T8
    T8 --> T9
    T7 --> T10
    T9 --> T11
    T10 --> T11
    T4 --> T12a
    T12a --> T12b1
    T12b1 --> T12b2
    T12b2 --> T12c
    T5 --> T13a
    T10 --> T13a
    T12b2 --> T13a
    T13a --> T13b
    T13b --> T13c
    T13c --> T13d
    T11 --> T14
    T13d --> T14
    T11 --> T15
    T13c --> T15
    T6 --> T16
    T13c --> T16
    T14 --> T17
    T15 --> T17
    T16 --> T17
    T5 --> T18
    T20b --> T18
    T19a --> T20a
    T21 --> T20a
    T20a --> T20b
    T8 --> T20b
    T19a --> T21
    T19a --> T19b
```

## T1 — Add event statuses and the event history table

- **Goal:** The schema the event lifecycle needs, safe beside the running event-service.
- **Requirements:** R1
- **Diagram steps:** none
- **Skill:** `/new-migration`
- **Files:** `services/event-service/migrations/<timestamp>_add_event_status.sql`, `<timestamp>_validate_event_status_check.sql`, `<timestamp>_create_event_changes.sql`, `tests/integration_repository_test.go`
- **Done when:**
  - [ ] `events` has `status` (`NOT NULL DEFAULT 'on_sale'`), `cancel_reason` and `status_changed_at` (nullable), as in design, Data 1
  - [ ] `events_status_check` is added `NOT VALID` in one file and validated in a later one
  - [ ] `event_changes` exists with its action check and the `(event_id, occurred_at DESC, id DESC)` index
  - [ ] `events (status, created_at DESC)` exists; nothing is indexed on `seats`
  - [ ] each file states its down path; the running code's inserts still succeed
  - [ ] integration (repository): an event inserted without a status reads back `on_sale`, and a bad status is refused
- **Verify:** `scripts/run-tests.sh integration event`, `go build ./... && go vet ./...` in `services/event-service`
- **Environment:** none
- **Out of scope:** reading or writing the new columns (T2)

## T2 — Show the event status on public reads and create drafts

- **Goal:** Drafts are invisible to buyers, public reads carry the status, and an admin can create a draft.
- **Requirements:** R1, R2, R3, R4
- **Diagram steps:** D1.1–D1.5, D2.1–D2.11
- **Skill:** `/new-go-api-endpoint` (`http:POST:/api/v1/events`, `http:GET:/api/v1/events`)
- **Files:** `services/event-service/internal/domain/{entities,ports,errors}.go`, `internal/platform/port/`, `internal/usecase/{create_new_event,get_event,list_events,list_event_seats,list_event_sections}.go`, `internal/adapter/http/{auth,dto,handlers}.go`, `internal/adapter/repository/postgres/`, `docs/` (swag), `tests/component_in_process_test.go`
- **Done when:**
  - [ ] `Event` carries `Status`, `CancelReason`, `StatusChangedAt`; `EventChange` exists
  - [ ] `AdminAuth.Require` puts the admin id in the request context
  - [ ] `POST /api/v1/events` accepts `status` `draft` or `on_sale` (anything else `400`), defaults to `on_sale`, and writes the `created` change with the admin id in the create transaction
  - [ ] `GET /api/v1/events` lists only `on_sale` and `paused`; a draft is `404` on the get, seats and sections routes; a cancelled event is readable by id; responses carry `status` and `cancel_reason`
  - [ ] component (in-process): R2, R3, R4
- **Verify:** `scripts/run-tests.sh unit event`, `scripts/run-tests.sh component event`, `go build ./... && go vet ./... && gofmt -l .`
- **Environment:** none
- **Out of scope:** the reservation gate (T3); admin routes (T4, T5, T6); the web (T13, T16)

## T3 — Refuse reservations for events not on sale and release seats for the new reasons

- **Goal:** No seat is reserved for an event that is not on sale, and cancelling a confirmed booking for the event or by an admin frees its seats.
- **Requirements:** R5, R6, R20, R39
- **Diagram steps:** D3.5–D3.12, D7.3–D7.4, the note on D8
- **Skill:** `/new-go-api-endpoint` (`consume:BookingRequested:booking.events`, `consume:BookingCancelled:booking.events`)
- **Files:** `services/event-service/internal/domain/{entities,events}.go`, `internal/platform/port/`, `internal/usecase/{reserve_seat,release_seat}.go` and their tests, `internal/adapter/repository/postgres/`, `tests/{integration_repository,component_in_process}_test.go`, `docs/sagas/seat-reservation.md` (the new failure reasons, §4b and §5.3 release rule)
- **Done when:**
  - [ ] `ReserveSeat` reads the event with `SELECT … FOR KEY SHARE` and refuses draft, paused and cancelled with `event_not_found`, `sales_paused` and `event_cancelled`
  - [ ] `SeatReservation.Release` releases a finalized reservation for `user_cancelled`, `event_cancelled` and `admin_cancelled`, and still refuses the automatic reasons
  - [ ] unit: one reserve case per status, one release case per reason; integration (repository): R6; component (in-process): a finalized reservation released by `event_cancelled`
- **Verify:** `scripts/run-tests.sh unit event`, `scripts/run-tests.sh component event`, `scripts/run-tests.sh integration event`, `go build ./... && go vet ./... && gofmt -l .`
- **Environment:** none
- **Out of scope:** changing the status (T5, T6)

## T4 — Add the admin event read API

- **Goal:** Admins list events in every status with seat counts, and read one event, its seat summary and its history.
- **Requirements:** R7, R8, R9, R10, R11
- **Diagram steps:** D9.1–D9.10, D9.17–D9.19, D12.1–D12.3
- **Skill:** `/new-go-api-endpoint` (`http:GET:/api/v1/admin/events`, `http:GET:/api/v1/admin/events/{eventID}`, `http:GET:/api/v1/admin/events/{eventID}/summary`, `http:GET:/api/v1/admin/events/{eventID}/history`)
- **Files:** `services/event-service/internal/{domain,platform/port,usecase,adapter/http,adapter/repository/postgres}/`, `docs/` (swag), `tests/component_in_process_test.go`, `kong/kong.yml` (`event-admin-console-routes`), `CLAUDE.md` (routes table)
- **Done when:**
  - [ ] the four routes exist behind `admin.Require`, each use case in one read-only transaction
  - [ ] the list filters by repeatable `status`, `q` (escaped `ILIKE`, at most 100 characters) and `when`, is newest first, uses the shared `Pagination`, and adds seat counts for the page in one grouped query
  - [ ] the summary returns per-section and total counts and booked face value with a saturating sum
  - [ ] the history is newest first and paginated
  - [ ] Kong routes `/api/v1/admin/events` with `jwt` (`exp`), 300/min, `limit_by: ip`
  - [ ] unit: summary totals; component (in-process): filters, counts, `401` and `403`
- **Verify:** `scripts/run-tests.sh unit event`, `scripts/run-tests.sh component event`, `go build ./... && go vet ./... && gofmt -l .`
- **Environment:** none
- **Out of scope:** writes (T5, T6); booking figures (T10)

## T5 — Edit, publish, pause and resume events

- **Goal:** Admins edit an event's details and move it between draft, on sale and paused, each change recorded.
- **Requirements:** R11, R12, R13, R14
- **Diagram steps:** D1.6–D1.11, D4.1–D4.12, D5.1–D5.6, D5.8–D5.9 (D5.7 is T18)
- **Skill:** `/new-go-api-endpoint` (`http:PUT:/api/v1/admin/events/{eventID}`, `http:POST:/api/v1/admin/events/{eventID}/publish`, `http:POST:/api/v1/admin/events/{eventID}/pause`, `http:POST:/api/v1/admin/events/{eventID}/resume`)
- **Files:** `services/event-service/internal/domain/entities.go` and its test, `internal/platform/port/`, `internal/usecase/{update_event_details,change_event_status}.go`, `internal/adapter/http/`, `internal/adapter/repository/postgres/`, `docs/` (swag), `tests/component_in_process_test.go`
- **Done when:**
  - [ ] `Publish`, `Pause`, `Resume` and `UpdateDetails` take `now`, implement epic.md, Rules, and `UpdateDetails` returns the changed field names and refuses `ends_at` at or before now
  - [ ] each write locks the event `FOR UPDATE`, changes it and writes the `event_changes` row in one transaction; validation runs before `Begin`
  - [ ] `409` for a refused transition or edit, `400` for invalid values, `404` for an unknown id
  - [ ] unit: the transition table for every status and these three actions, each edit refusal; component (in-process): publish, pause, resume, edit, then the history
- **Verify:** `scripts/run-tests.sh unit event`, `scripts/run-tests.sh component event`, `go build ./... && go vet ./... && gofmt -l .`
- **Environment:** none
- **Out of scope:** cancel (T6)

## T6 — Cancel an event and publish EventCancelled

- **Goal:** Admins cancel an event with a reason, and the cancellation reaches booking-service.
- **Requirements:** R11, R15, R16
- **Diagram steps:** D6.1–D6.8, D6.11
- **Skill:** `/new-go-api-endpoint` (`http:POST:/api/v1/admin/events/{eventID}/cancel`, `publish:EventCancelled:event`)
- **Files:** `services/event-service/internal/domain/{entities,events}.go` and tests, `internal/usecase/cancel_event.go`, `internal/adapter/http/`, `internal/adapter/repository/postgres/`, `docs/` (swag), `tests/component_in_process_test.go`, `docs/sagas/event-cancellation.md` (new, from design, The event-cancellation saga), `CLAUDE.md` (saga list, event lifecycle)
- **Done when:**
  - [ ] `Cancel(reason, now)` allows on sale and paused, not ended, reason 1–500 characters
  - [ ] the use case locks the event `FOR UPDATE`, sets it cancelled with the reason, writes the `event_changes` row and the `EventCancelled` outbox row in one transaction
  - [ ] `EventCancelled` has `aggregate_type = "event"`, key `ticketed_event_id`, payload `{event_id, ticketed_event_id, reason, cancelled_at}`; a unit test pins the JSON field names
  - [ ] the saga document is written and passes the diagram check
  - [ ] unit: each refusal; component (in-process): status, history and the event in `outbox_tap`; a second cancel is `409`
- **Verify:** `scripts/run-tests.sh unit event`, `scripts/run-tests.sh component event`, `go build ./... && go vet ./... && gofmt -l .`, `python3 scripts/check-diagrams.py docs/sagas/event-cancellation.md`
- **Environment:** none
- **Out of scope:** consuming `EventCancelled` (T8)

## T7 — Add event closures and the admin booking columns

- **Goal:** The schema booking-service needs for closed events, admin cancels and check-in, safe beside the running version.
- **Requirements:** R17, R21, R24, R25
- **Diagram steps:** none
- **Skill:** `/new-migration`
- **Files:** `services/booking-service/migrations/<timestamp>_create_event_closures.sql`, `<timestamp>_add_booking_admin_fields.sql`, three `<timestamp>_index_bookings_*.sql` files
- **Done when:**
  - [ ] `event_closures` exists as in design, Data 2
  - [ ] `bookings` gains the four nullable columns
  - [ ] each of the three indexes is `CREATE INDEX CONCURRENTLY IF NOT EXISTS` in its own file whose first line is exactly `-- no-transaction +migrate NoTransaction`, including the partial index on open bookings
  - [ ] each file states its down path, and each index file its recovery: `DROP INDEX CONCURRENTLY IF EXISTS <name>` after a failed build
- **Verify:** `scripts/run-tests.sh integration booking`, `cargo build` in `services/booking-service`
- **Environment:** none
- **Out of scope:** any code reading the new schema (T8–T11)

## T8 — Record cancelled events from EventCancelled

- **Goal:** booking-service consumes `EventCancelled` and records the event as closed exactly once.
- **Requirements:** R17
- **Diagram steps:** D6.9–D6.10
- **Skill:** `/new-rust-api-endpoint` (`consume:EventCancelled:event.events`)
- **Files:** `services/booking-service/src/domain/events.rs`, `src/platform/port.rs`, `src/usecase/record_event_closure.rs`, `src/adapter/messaging/kafka/`, `src/adapter/repository/postgres.rs`, `src/main.rs`, `tests/{component_in_process,contract_consumer,integration_kafka}.rs`, `docker-compose.yml` (`kafka-init`: `event.events`, `event.events.dlq`; booking-service `KAFKA_EVENT_EVENTS_TOPIC`)
- **Done when:**
  - [ ] group `booking-service-EventCancelled` consumes `event.events`, acks and skips other `event_type`s, dead-letters poison and a missing header to `event.events.dlq`, classifies by SQLSTATE
  - [ ] `RecordEventClosure` checks `processed_events` and inserts the closure in one transaction
  - [ ] `kafka-init` creates both topics
  - [ ] unit: a redelivery changes nothing; contract: an `EventCancelled` message pact; integration (Kafka): a poison message and one without `event_type` land in `event.events.dlq`; component (in-process): consume twice, one closure row
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh integration booking`, `scripts/run-tests.sh component booking`, `scripts/run-tests.sh contract booking`, `cargo build && cargo clippy -- -D warnings && cargo fmt --check`
- **Environment:** none
- **Out of scope:** cancelling bookings (T9)

## T9 — Cancel the open bookings of a cancelled event

- **Goal:** The reaper cancels every open booking of a closed event, new bookings and confirmations for it are refused, and a stuck drain raises an alert.
- **Requirements:** R18, R19, R20
- **Diagram steps:** D3.2, D7.1–D7.2, D8.1–D8.7
- **Skill:** `/new-rust-api-endpoint` (`publish:BookingCancelled:booking`)
- **Files:** `services/booking-service/migrations/<timestamp>_add_booking_reap_quarantine.sql`, `services/booking-service/src/domain/entities.rs`, `src/platform/port.rs`, `src/usecase/{reap_pending_bookings,create_booking,confirm_booking,report_booking_health}.rs`, `src/adapter/repository/postgres.rs`, `src/adapter/health_reporter.rs`, `src/adapter/http/handlers.rs`, `tests/component_in_process.rs`, `monitoring/grafana/provisioning/` (panel and alert), `docs/sagas/event-cancellation.md` (the drain), `CLAUDE.md` (gauge list, alert count)
- **Done when:**
  - [ ] `cancel_for_event(now)` cancels a pending, held or confirmed booking with `event_cancelled`
  - [ ] the reaper's third claim takes one open booking of a closed event `FOR UPDATE OF bookings SKIP LOCKED` in a slice of the per-tick cap of 100 reserved for closed events (20 per tick), so stale pending and expired holds cannot starve it, and writes `BookingCancelled` in the same transaction; the claim is ordered by `created_at`
  - [ ] a booking the reaper cannot cancel or load is quarantined (`reap_quarantined_at`, a nullable column added by a migration in this task) in its own transaction, and the pending claims skip quarantined rows (held and confirmed rows are never quarantined, so a rolling deploy cannot wedge a held seat; the quarantine and rolling-deploy hardening is split to T9b); a unit test with more failures than the phase budget shows healthy rows are still reached on the next tick
  - [ ] create and confirm answer `409 event cancelled` for a closed event (confirm refuses held, confirmed and cancelled bookings alike), checked inside their transaction under the per-event advisory lock that the closure write also takes
  - [ ] gauge `bookings_open_for_cancelled_events`, its panel, and an alert that fires when it has been above zero for the whole last 15 minutes and has not dropped over them (`min_over_time(…[15m]) > 0 and … >= … offset 15m`)
  - [ ] unit: reaper order and cap; component (in-process): three bookings in three states end cancelled with three events in `outbox_tap`, create and confirm `409` after a closure
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh component booking`, `cargo build && cargo clippy -- -D warnings && cargo fmt --check`
- **Environment:** none
- **Out of scope:** admin routes (T10, T11)

## T10 — Add the admin booking read API

- **Goal:** Admins list and read any booking and see an event's booking figures.
- **Requirements:** R21, R22, R23, R28
- **Diagram steps:** D9.11–D9.16, D10.1–D10.7, D12.4–D12.6
- **Skill:** `/new-rust-api-endpoint` (`http:GET:/api/v1/admin/bookings`, `http:GET:/api/v1/admin/bookings/summary`, `http:GET:/api/v1/admin/bookings/{id}`)
- **Files:** `services/booking-service/src/{domain,platform/port.rs,usecase,adapter/http,adapter/repository/postgres.rs,main.rs}`, `tests/component_in_process.rs`, `kong/kong.yml` (`booking-admin-routes`), `docker-compose.yml` and `.env.example` (`BOOKING_ADMIN_USER_IDS`), `scripts/run-web-e2e.sh` (the seeded admin in the new list), `CLAUDE.md` (routes table, admin lists)
- **Done when:**
  - [ ] an admin extractor verifies the token and `BOOKING_ADMIN_USER_IDS` before any database access: `401`, `403`
  - [ ] the list filters by `event_id`, `user_id`, `status`, `checked_in`, newest first, shared `Pagination`, count and page in one read-only transaction
  - [ ] the summary computes counts by status, confirmed seats, ticket value, applied discounts, net value, checked-in bookings and seats, and open bookings, with saturating sums
  - [ ] `summary` is routed before `{id}`; the admin booking response is built by one `From` impl
  - [ ] Kong routes `/api/v1/admin/bookings` with `jwt` (`exp`), 600/min, `limit_by: ip`
  - [ ] unit: summary arithmetic with null subtotals and rejected discounts; component (in-process): filters, another user's booking, `401`, `403`
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh component booking`, `cargo build && cargo clippy -- -D warnings && cargo fmt --check`
- **Environment:** none
- **Out of scope:** admin writes (T11)

## T11 — Cancel bookings for customers and check them in

- **Goal:** Admins cancel a booking with a note, and door staff check a confirmed booking in exactly once.
- **Requirements:** R24, R25, R26, R27, R28
- **Diagram steps:** D10.8–D10.16, D11.1–D11.9
- **Skill:** `/new-rust-api-endpoint` (`http:POST:/api/v1/admin/bookings/{id}/cancel` + `publish:BookingCancelled:booking`, `http:POST:/api/v1/admin/bookings/{id}/check-in`)
- **Files:** `services/booking-service/src/domain/entities.rs`, `src/platform/port.rs`, `src/usecase/{cancel_booking_by_admin,check_in_booking}.rs`, `src/adapter/http/`, `src/adapter/repository/postgres.rs`, `tests/component_in_process.rs`
- **Done when:**
  - [ ] `cancel_by_admin` and `check_in` take `now` and return the refusals in epic.md
  - [ ] admin cancel locks the row, stores `cancelled_by` and `cancel_note`, writes `BookingCancelled` reason `admin_cancelled` in one transaction; a repeat is `409`
  - [ ] check-in locks the row and stores `checked_in_at` and `checked_in_by`; refusals are `409` with `code` and, for a repeat, `checked_in_at`
  - [ ] the note is 1–500 characters and never logged
  - [ ] unit: each refusal; component (in-process): cancel with the event in `outbox_tap`, check-in then read, two concurrent check-ins answer one `200` and one `409`
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh component booking`, `cargo build && cargo clippy -- -D warnings && cargo fmt --check`
- **Environment:** none
- **Out of scope:** undoing a check-in or a cancel

## T12b1 — Add event-admin API, model and shared table primitives

- **Goal:** Provide the event list API/model and reusable table/progress primitives needed by the events page.
- **Requirements:** R31, R38
- **Diagram steps:** D9.1–D9.4
- **Skill:** `/react`
- **Files:** `web/src/features/event-admin/{api,model}/`, `web/src/shared/ui/{Table,ProgressBar}.tsx`, tests next to them
- **Done when:**
  - [ ] GET `/api/v1/admin/events` maps the paginated admin event response to typed event rows
  - [ ] shared table loading/empty primitives and progress bars render the required states
  - [ ] vitest covers response mapping and shared primitives
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:bundle`
- **Environment:** none
- **Out of scope:** the EventsPage and URL/search state (T12b2)

## T12b2 — Build the admin events list page

- **Goal:** Admins browse and filter events with status tabs, search, sold/capacity bars and URL pagination.
- **Requirements:** R31, R38
- **Diagram steps:** D9.1–D9.4
- **Skill:** `/react`
- **Files:** `web/src/app/pages/admin/EventsPage.tsx`, `web/src/app/routes.tsx`, `web/src/features/event-admin/components/`, tests
- **Done when:**
  - [ ] the events list has status tabs, search and pagination in the URL
  - [ ] sold-of-capacity bars use the T12b1 model
  - [ ] loading, empty, error and 403 states are handled
  - [ ] vitest covers R31 and the 403 case
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:bundle`
- **Environment:** none
- **Out of scope:** the event detail page (T13); overview (T12c)

## T13 — Build the event page with edit, publish, pause and resume

- **Goal:** Admins see an event's figures, sections, bookings, details and history, create drafts, and publish, pause, resume and edit events.
- **Requirements:** R32, R34, R38, R45
- **Diagram steps:** D1.1–D1.11, D4.1–D4.12, D5.1–D5.6, D5.8–D5.9, D9.5–D9.19
- **Skill:** none
- **Files:** `web/src/app/pages/admin/{EventDetailPage,CreateEventPage}.tsx`, `web/src/features/event-admin/`, `web/src/features/booking-admin/api/adminBookings.ts`, `web/src/features/booking-admin/components/BookingsTable.tsx`, `web/src/features/admin/components/CreateEventForm.tsx`, `web/src/shared/ui/{Tabs,SidePanel}.tsx`, tests
- **Done when:**
  - [ ] tabs Overview, Bookings, Details and History as in design, UI design; figures from the event and booking summaries
  - [ ] actions per status from one `allowedActions(status, ended)` function with a unit test over every status
  - [ ] the create form sends `status: draft` and lands on the new event; publish asks first
  - [ ] the details form shows the `400` and `409` messages next to the form
  - [ ] saving new dates for an on-sale or paused event says ticket holders with confirmed bookings will be emailed; a draft or a change without new dates says nothing of the kind
  - [ ] vitest per R32, R34, R45 and a `403` case
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:bundle`
- **Environment:** none
- **Out of scope:** cancelling (T16); the bookings screen and check-in (T14, T15)

## T14 — Build the bookings screen and cancelling a booking

- **Goal:** Admins find any booking, see its details and cancel it for the customer.
- **Requirements:** R35, R38
- **Diagram steps:** D9.14–D9.16, D10.1–D10.16
- **Skill:** none
- **Files:** `web/src/app/pages/admin/BookingsPage.tsx`, `web/src/features/booking-admin/api/cancelBooking.ts`, `web/src/features/booking-admin/components/{BookingPanel,CancelBookingDialog}.tsx`, tests
- **Done when:**
  - [ ] lookup by full booking id, filters in the URL, the side panel with email, timeline and actions
  - [ ] the email comes from `GET /api/v1/users/{id}`, and a `403` there shows "email hidden" rather than failing the panel
  - [ ] cancel asks for a note and confirms first
  - [ ] vitest per R35 and a `403` case
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:bundle`
- **Environment:** none
- **Out of scope:** check-in (T15)

## T14b — Add Check in to the booking panel

- **Goal:** An admin checks a booking in from its panel on the bookings screen.
- **Requirements:** R35, R38
- **Diagram steps:** D11.2–D11.9
- **Skill:** none
- **Files:** `web/src/features/booking-admin/components/BookingPanel.tsx`, `web/src/features/booking-admin/api/checkIn.ts` (reuse), tests
- **Done when:**
  - [ ] the panel offers Check in only for a confirmed booking that is not checked in
  - [ ] the request carries the booking's event id, the result or the refusal reason is shown, and the panel and lists refresh
  - [ ] vitest per R35 (check in from the panel, a refusal) and a `403` case
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:bundle`
- **Environment:** none
- **Out of scope:** undoing a check-in

## T15 — Build door check-in

- **Goal:** Door staff check bookings in from a phone or a scanner.
- **Requirements:** R36, R38
- **Diagram steps:** D11.1–D11.10
- **Skill:** none
- **Files:** `web/src/app/pages/admin/CheckInPage.tsx` (picks the event from the public `GET /api/v1/events?upcoming=true`), `web/src/features/booking-admin/api/checkIn.ts`, `web/src/features/booking-admin/components/{CheckInScanner,CheckInResult}.tsx`, `web/src/features/booking-admin/model/checkIn.ts`, tests
- **Done when:**
  - [ ] one input keeps focus, accepts Enter from a scanner, and the result shows in an `aria-live` region with the checked-in count from the booking summary
  - [ ] each `409` code and `404` has its own text
  - [ ] works at 375 px
  - [ ] vitest per R36 (accepted, already checked in, wrong event) and a `403` case
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:bundle`
- **Environment:** none
- **Out of scope:** camera scanning (a hardware scanner or typing only)

## T16 — Cancel events from the console and show event status to buyers

- **Goal:** Admins cancel an event knowing its impact and watch the drain, and buyers see cancelled and paused events for what they are.
- **Requirements:** R33, R37
- **Diagram steps:** D2.4–D2.7, D3.12, D6.1–D6.7, D9.11–D9.13
- **Skill:** none
- **Files:** `web/src/features/event-admin/components/CancelEventDialog.tsx`, `web/src/app/pages/admin/EventDetailPage.tsx`, `web/src/features/events/components/EventStatusBadge.tsx`, `web/src/features/events/api/events.ts`, `web/src/app/pages/EventPage.tsx`, `web/src/features/bookings/model/messages.ts`, tests
- **Done when:**
  - [ ] the cancel dialog gets the booking counts as props from `EventDetailPage`, shows the impact, needs a reason and the typed event name, says the reason is public, then the page polls the summary every 5 s until `open_bookings` is 0
  - [ ] a missing `status` is read as `on_sale`
  - [ ] cancelled and paused events show a badge and no seat selection; a cancelled event shows its reason
  - [ ] booking messages for `event_cancelled`, `sales_paused`, `admin_cancelled`
  - [ ] vitest per R33, R37
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:bundle`
- **Environment:** none
- **Out of scope:** emails to buyers

## T17 — Cover the admin workflow end to end

- **Goal:** One Playwright flow proves the admin workflow against the running stack.
- **Requirements:** R20
- **Diagram steps:** D1.1–D1.11, D6.1–D6.10, D7.1–D7.10, D11.1–D11.5
- **Skill:** none
- **Files:** `web/e2e/`, `scripts/run-web-e2e.sh` (`BOOKING_REAPER_INTERVAL=2` for the e2e stack)
- **Done when:**
  - [ ] the admin creates a draft and publishes it; a buyer books and confirms; the admin checks the booking in; the admin cancels the event
  - [ ] with `expect.poll` up to 90 s: the buyer's booking ends cancelled with the event-cancelled message, and the admin event page's summary counts the seat as available again
- **Verify:** `scripts/run-web-e2e.sh`
- **Environment:** services: web, booking
- **Out of scope:** load and stress scenarios

## T18 — Publish EventRescheduled when an on-sale or paused event's dates change

- **Goal:** An edit that moves an on-sale or paused event's dates writes `EventRescheduled` in the same transaction.
- **Requirements:** R40
- **Diagram steps:** D5.7, D13.1
- **Skill:** `/new-go-api-endpoint` (`publish:EventRescheduled:event`)
- **Files:** `services/event-service/internal/domain/` (the reschedule outcome of `UpdateDetails`, the `EventRescheduled` outbox event), `internal/usecase/update_event_details.go`, `tests/component_in_process` (Go component test file), `docs/sagas/event-reschedule-emails.md` (producer side)
- **Done when:**
  - [ ] `UpdateDetails` reports a reschedule only when `starts_at` or `ends_at` changes on an `on_sale` or `paused` event
  - [ ] `UpdateEventDetails` writes and deletes the `EventRescheduled` outbox row (`aggregate_type = "event"`, key `ticketed_event_id`, the payload in design, Events) in the edit's transaction
  - [ ] unit: the reschedule decision for each status and for a change of dates, of other fields, and of nothing; component (in-process): `EventRescheduled` in `outbox_tap` only for the date change
- **Verify:** `scripts/run-tests.sh unit event`, `scripts/run-tests.sh component event`, `go build ./... && go vet ./... && gofmt -l .`
- **Environment:** none
- **Out of scope:** emailing (T20, T21); cancellation emails (A13)

## T19 — Add the SMTP mailer and the email queue table (split into T19a and T19b, see Change log)

- **Goal:** user-service has the email domain types, a `Mailer` port with an SMTP adapter and a log-only adapter chosen by settings, and the `email_notifications` table the queue needs.
- **Requirements:** R43, R44
- **Diagram steps:** D14.2–D14.3
- **Skill:** `/new-migration`, `/add-resilience` (timeout on the SMTP call only; retries are the dispatcher's, T21)
- **Files:** `services/user-service/migrations/` (`email_notifications` and the `membership_bookings` index, one transactional file), `src/domain/` (`Mailer`, `OutgoingEmail`, `Delivery`, `MailError`, `EmailNotification`, `RescheduleNotice`), `src/adapter/email/{smtp_mailer,log_mailer}.rs`, `src/main.rs` (choose the mailer, startup checks), `Cargo.toml` (`lettre` with tokio and rustls), `tests/integration_gateways.rs` (an in-process SMTP stub server), `docker-compose.yml` (empty `SMTP_*` for user-service), `.env.example`
- **Done when:**
  - [ ] the domain types in design, Changes by service, user-service, rows marked T19; `RescheduleNotice::render` strips control characters from name and venue
  - [ ] `SmtpMailer` sends with `SMTP_HOST`, `SMTP_PORT` (default 587), `SMTP_TLS` (`starttls` default, `tls`, `none`), `SMTP_USERNAME`, the password from `SMTP_PASSWORD_FILE`, `SMTP_FROM` and `SMTP_TIMEOUT_SECS` (default 10)
  - [ ] startup treats an empty `SMTP_HOST` as unset, and refuses `SMTP_HOST` without `SMTP_FROM` and `SMTP_TLS=none` with `SMTP_USERNAME`
  - [ ] a connection failure, a timeout, a 4xx and 530/534/535 are `MailError::Transient`, any other 5xx `MailError::Permanent`; `LogMailer` returns `Skipped` and logs only the id and kind
  - [ ] the migration creates `email_notifications` with its three partial indexes and the `membership_bookings (ticketed_event_id) WHERE status = 'confirmed'` index, as in design, Data
  - [ ] unit: reply-code classification, the retry schedule of `after_failure`, control characters stripped by `render`; integration (in-process SMTP stub): a 250 delivery with the subject and body, a 421 as transient, a 550 as permanent
- **Verify:** `scripts/run-tests.sh unit user`, `scripts/run-tests.sh integration user`, `cargo build --locked && cargo clippy -- -D warnings && cargo fmt --check`
- **Environment:** none
- **Out of scope:** queuing (T20) and sending (T21); moving the dunning email off its HTTP gateway (A16)
- **Split if large:** if the PR passes about 400 changed lines, the implementer returns `NEEDS_SPLIT` with `SmtpMailer` and its stub test as their own task; nothing but T21 needs it.

## T20 — Queue reschedule emails from EventRescheduled

- **Goal:** user-service consumes `event.events`: an `EventRescheduled` queues one email per user with a confirmed booking of that event, exactly once, and it or an `EventCancelled` withdraws the event's older pending notices.
- **Requirements:** R41, R46
- **Diagram steps:** D13.2–D13.10
- **Skill:** `/new-rust-api-endpoint` (`consume:EventRescheduled:event.events`, `consume:EventCancelled:event.events`)
- **Files:** `services/user-service/src/domain/` (`EventRescheduled`, `EventCancelled`), `src/platform/port.rs` (`withdraw_pending_for_event`, `queue_for_confirmed_holders`), `src/usecase/{queue_reschedule_emails,withdraw_reschedule_emails}.rs`, `src/adapter/messaging/kafka/event_events.rs`, `src/adapter/repository/postgres/`, `src/main.rs`, `tests/{component_in_process,contract_consumer,integration_kafka}.rs`, `docker-compose.yml` (user-service `KAFKA_EVENT_EVENTS_TOPIC`), `docs/sagas/event-reschedule-emails.md`, `CLAUDE.md` (user-service consumes `event.events`; the saga list)
- **Done when:**
  - [ ] group `user-service-event-events` consumes `event.events`, handles `EventRescheduled` and `EventCancelled`, acks and skips other `event_type`s, dead-letters poison, a missing header and a permanent SQLSTATE to `event.events.dlq`, retries a transient one
  - [ ] `QueueRescheduleEmails` checks `processed_events`, withdraws the event's pending `event_rescheduled` emails, reads the distinct users with a confirmed booking of the event and inserts one `pending` email each with `ON CONFLICT (source_event_id, user_id) DO NOTHING`, in one transaction
  - [ ] `WithdrawRescheduleEmails` checks `processed_events` and withdraws the event's pending emails in one transaction
  - [ ] `docs/sagas/event-reschedule-emails.md` holds the saga in design, Events
  - [ ] contract: `EventRescheduled` and `EventCancelled` message pacts; integration (Kafka): a poison message and one without `event_type` land in `event.events.dlq`; component (in-process): per R41 and R46
- **Verify:** `scripts/run-tests.sh unit user`, `scripts/run-tests.sh integration user`, `scripts/run-tests.sh component user`, `scripts/run-tests.sh contract user`, `cargo build --locked && cargo clippy -- -D warnings && cargo fmt --check`
- **Environment:** none
- **Out of scope:** sending (T21); emails for cancellations (A13)

## T21 — Send queued emails with retry

- **Goal:** A dispatcher sends due emails through the mailer outside any transaction, under a lease that outlasts its batch, retries transient failures with backoff and gives up after 10 attempts.
- **Requirements:** R42, R43
- **Diagram steps:** D14.1–D14.7
- **Skill:** none
- **Files:** `services/user-service/src/platform/port.rs` (`claim_due`, `mark_sent`, `mark_skipped`, `reschedule`, `mark_failed`, `count_overdue`, `count_failed`), `src/usecase/dispatch_emails.rs`, `src/adapter/repository/postgres/`, `src/main.rs` (loop, settings and startup check, stopped on shutdown; the two gauges), `tests/component_in_process.rs`, `monitoring/grafana/provisioning/` (two panels), `CLAUDE.md` (the mailer, its settings, the gauges)
- **Done when:**
  - [ ] one transaction marks due pending rows (`next_attempt_at <= now()`) with 10 attempts `failed`, then claims up to `EMAIL_DISPATCH_BATCH` (20) due `pending` emails with the user's address `FOR UPDATE OF email_notifications SKIP LOCKED`, increments `attempts` and sets `next_attempt_at` to now plus `EMAIL_CLAIM_LEASE_SECS` (600), and commits before any send
  - [ ] when `SmtpMailer` is chosen, startup refuses a lease not above batch × (`SMTP_TIMEOUT_SECS` + 5); the defaults pass; the loop runs every `EMAIL_DISPATCH_INTERVAL` (30 s)
  - [ ] each result is stored in its own short transaction: `Sent` → `sent` with `sent_at` and `Skipped` → `skipped`, both only while still `pending`; a transient error sets `next_attempt_at` from `after_failure` and `last_error`; a permanent error or the 10th attempt sets `failed`; every result write applies only while the row is still `pending`, so a `withdrawn` row stays withdrawn
  - [ ] log lines carry `email_id`, `kind`, `attempt` and the outcome, never the address or the body
  - [ ] gauges `email_notifications_overdue` and `email_notifications_failed` with dashboard panels
  - [ ] component (in-process): per R42 and R43, with a fake mailer and with no `SMTP_HOST`
- **Verify:** `scripts/run-tests.sh unit user`, `scripts/run-tests.sh component user`, `cargo build --locked && cargo clippy -- -D warnings && cargo fmt --check`
- **Environment:** none
- **Out of scope:** an alert on the gauges; resending `failed` emails by hand; purging old rows

## Change log

Changes after approval. Splitting a task or adding a fix task is recorded here; a change to a
requirement or a diagram needs a new approval through `/epic` and `/epic-run`.

- 2026-12-10, T19 split (NEEDS_SPLIT, about 795 changed lines). No requirement or diagram changes.
  - **T19a** (#446, wave 1): `email_notifications` and the `membership_bookings` index, the email
    domain types (`Mailer`, `OutgoingEmail`, `Delivery`, `MailError`, `EmailNotification`,
    `RescheduleNotice`) with their unit tests, and `LogMailer`, which `main.rs` always uses.
    Requirement R43; steps D14.2 and D14.5. Reviewers: migration-reviewer, security-reviewer.
  - **T19b** (#451, wave 2, depends on T19a): `SmtpMailer` on `lettre`, the SMTP settings and their
    startup checks, `main.rs` choosing the mailer, the in-process SMTP stub tests, and the `SMTP_*`
    settings in Compose and `.env.example`. Requirement R44; steps D14.2–D14.3 and D14.6–D14.7.
    Reviewer: security-reviewer.
  - T20 and T21 depend on T19a only. The T19 section above lists the work of both parts.
- 2026-12-11, D14.7 and R42 amended at the user's request (PR #457 review): an email whose stored
  payload cannot be rendered is marked `failed` at once (`invalid_payload`) without calling the
  mailer. Needs re-approval through `/epic-run`; T21 builds it.
- 2026-12-11, T20 split (NEEDS_SPLIT, about 800 changed lines). No requirement or diagram changes.
  - **T20a** (#447, wave 3, after T19a and T21, whose `EmailNotificationRepository` and
    `email_notification_postgres.rs` it extends): the `EventRescheduled` and `EventCancelled`
    domain types, `withdraw_pending_for_event` and `queue_for_confirmed_holders`,
    `QueueRescheduleEmails` and `WithdrawRescheduleEmails` with unit tests, and
    `integration_repository` tests. The withdraw changes only `status` (pending → withdrawn) and
    never `attempts`. Requirements R41 and R46 (the transaction); steps D13.4 and D13.10.
    Reviewers: concurrency-reviewer, security-reviewer.
  - **T20b** (#461, wave 4, after T20a and T8): the `user-service-event-events` consumer, `main.rs`
    wiring and `KAFKA_EVENT_EVENTS_TOPIC`, the in-process component tests for R41 and R46, the
    contract pacts, the Kafka DLQ test, `docs/sagas/event-reschedule-emails.md` and CLAUDE.md.
    Steps D13.2–D13.3 and D13.5–D13.9. Reviewers: saga-consistency-reviewer, security-reviewer.
  - T18 depends on T20b. The T20 section above lists the work of both parts.
- 2026-12-11, T12b split (NEEDS_SPLIT, about 537 changed lines). No requirement or diagram changes.
  - **T12b1** (#464): event-admin API/model for `GET /api/v1/admin/events`, shared `Table` loading/empty primitives and `ProgressBar`, and Vitest coverage. R31 and R38.
  - **T12b2** (TBD): the EventsPage, status tabs, search, URL pagination, events table integration, loading/empty/error/403 states and Vitest coverage. Depends on T12b1. R31 and R38. T12c and T13 depend on T12b2.

- 2026-12-11, spec revised at the user's request: D14 draws the drain loop and the claim fence on
  result writes; D10.6 answers 404, as user-service already does; every task gained an
  Environment line (the per-ticket environment workflow, PR #460). Needs re-approval.
- 2026-12-11, T9 decisions (review of #462, taken at the user's request: the recommended option
  each time): (1) the alert fires only when the gauge has been above zero over the whole last
  15 minutes and has not dropped; (2) closed events get 20 of the 100 per-tick cap every tick,
  ordered by `created_at`, so stale work cannot starve the drain; (3) create and confirm take a
  per-event advisory lock that the closure write also takes, so a confirm either commits before
  the closure (and is cancelled by the drain) or is refused; (4) a confirm of any booking of a
  closed event answers 409. D7, D8, A7 and the Done-when items above are updated to match.
- 2026-12-11, T5 diagram review (PR #463, default recommendation): D1, D4 and D5 gain the 404
  (unknown event after each lock) and 400 (eventID not a UUID; a malformed PUT body) failure
  branches that the code and T5's Done-when already require; the D5.7 outbox step is marked
  (planned: T18). Needs re-approval.
- 2026-12-11, decisions taken with the default recommendation:
  - T9 (#462): a booking the reaper cannot cancel or load is quarantined in a new nullable column
    `reap_quarantined_at` and skipped by every claim, so failures cannot stall the drain across
    ticks (A18). D7 and the Data section are updated, migration-reviewer is added to T9, and A7 now
    states the per-tick floor and its interval assumption.
  - T12 (NEEDS_SPLIT, about 950 lines) splits into T12a (#439, console shell; R29, R38), T12b
    (events list; R31, R38) and T12c (overview; R30), in that order because each adds to
    `app/routes.tsx` and `sections.ts`. R29 now says Bookings and Check-in appear once T14 and T15
    build their screens. T13 depends on T12b.
  - T21 (#457): D14 now names the TLS and auth settings on the SMTP send, the
    `attempts_exhausted` reason, the gauge timer, the stop paths (shutdown, claim error) and the
    resend after a failed result write.
- 2026-12-11, D13 revised for a per-event lock (PR #478 review). The reschedule and cancel consumers take
  `pg_advisory_xact_lock` on the ticketed event after `processed_events`, before they withdraw or insert,
  so a reschedule and a cancel of one event serialise. `earn_stars` and `revoke_stars` (existing
  booking.events consumers, user-service) take the same lock before they change a holder's confirmed
  status, so the holder list that the reschedule reads is stable under it. Replay of an older reschedule
  after a newer one is not ordered and stays a documented limit. Needs re-approval through `/epic-run`.
  T20a (#478) gains the lock; `earn_stars` and `revoke_stars` gain the same call under T20b or a new
  small task (decided at re-approval).
- 2026-12-14, D13 revised after the PR #478 concurrency re-review (two MAJOR findings, decided by the user).
  Earn: a holder confirmed after a reschedule of the same event was consumed gets the latest reschedule
  notice of that event queued, once (`ON CONFLICT`). Revoke: a cancelled holder's pending
  `event_rescheduled` email for the event is withdrawn in the same transaction, under the event lock.
  Both are in T20a's scope (the revoke and earn use cases gain these calls). Needs re-approval through `/epic-run`.
- 2026-12-14, T9 split and A18 narrowed after the PR #462 code review (sized M, about 1,700 lines; the user
  decided). Quarantine of pending bookings the reaper cannot cancel or load, the reaper-side rolling-deploy
  safety, and their tests move to T9b (depends on T9). T9 keeps the closed-event drain, the 409s, the
  gauge and the alert. A18, the D7 notes, the Data section and T9's Done-when now say only pending bookings
  are quarantined and held or confirmed bookings are never quarantined (rolling deploy). Needs re-approval
  through `/epic-run`.
- 2026-12-14, T20a adds `event_reschedule_notices` (a per-event latest-notice row) to the Data section of
  design.md, so the late-holder queue of D13 has the latest reschedule notice to send. The user chose this
  at the T20a review. Needs re-approval through `/epic-run`.
- 2026-12-14, D13 updated after the T20a review of bc303558: the diagram now names the
  event_reschedule_notices upsert, delete and read, the unusable-notice dead-letter branch, and the
  late-holder rule (only while the new end is ahead; a withdrawn, never claimed row is re-armed). A
  reschedule whose new start has passed is no longer refused (code fix, R41). Needs re-approval.
- 2026-12-14, T13 split (NEEDS_SPLIT, about 1,500 changed lines). No requirement or diagram changes.
  T13a (#440): draft creation, the event page header, publish, pause and resume, 403 and 404 states
  (R32 actions, R34, R38; D1, D4, D9.5-D9.7). T13b: Tabs, the Details form and the reschedule notice
  (R32 details, R45; D5 except D5.7). T13c: Overview and History tabs and the booking summary (R32;
  D9.8-D9.13, D9.17-D9.19). T13d: the Bookings tab, BookingsTable and SidePanel (R32; D9.14-D9.16).
  Built in that order. T14 depends on T13d; T15 and T16 depend on T13c.
- 2026-12-15, spec revision from the T11, T13d, T16 and T18 reviews. D10 draws the `400` branch for an
  empty or over-long cancel note, which adds one arrow, so T11 cites D10.8-D10.16 and T14
  D10.1-D10.16. The rest describes what is built: transport `400` notes (D6, D10, D11), the summary
  read and poll around a cancel (D6), lazy tabs and the checked-in field names (D9), the reason the
  `BookingCancelled` event carries after a failed reservation (D3), removed "planned" markers, and
  corrected API, Data, web and UI wording. No requirement changes. Needs re-approval.
- 2026-12-15, T14b added. R35's Check in action in the booking panel belonged to no task: T14 put
  check-in out of scope and T15 did not list the panel. No requirement or diagram changes.
- 2026-12-15, T22-fix added at integration: merge `main` into the epic branch and resolve the
  `scripts/run-web-e2e.sh` conflict with the per-ticket environment script (#460). No requirement or
  diagram changes.
- 2026-12-15, T23-fix added at integration: `docs/sagas/event-cancellation.md` and
  `seat-reservation.md` do not describe the quarantine path built by T9b. Docs only; no requirement
  or design diagram changes.
