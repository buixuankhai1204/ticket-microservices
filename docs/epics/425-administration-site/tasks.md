# Tasks: Administration site

Epic: [epic.md](epic.md) · Design: [design.md](design.md)

## Plan

| ID | Title | Service | Kind | Depends on | Wave | Size | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|
| T1 | Add event statuses and the event history table | event-service | migration | — | 1 | S | migration-reviewer | |
| T2 | Show the event status on public reads and create drafts | event-service | endpoint | T1 | 2 | M | security-reviewer, api-contract-reviewer | |
| T3 | Refuse reservations for events not on sale and release seats for the new reasons | event-service | saga-step | T2 | 3 | M | concurrency-reviewer, saga-consistency-reviewer, security-reviewer | |
| T4 | Add the admin event read API | event-service | endpoint | T2 | 3 | M | security-reviewer, api-contract-reviewer, scalability-reviewer | |
| T5 | Edit, publish, pause and resume events | event-service | endpoint | T4 | 4 | M | concurrency-reviewer, security-reviewer, api-contract-reviewer | |
| T6 | Cancel an event and publish EventCancelled | event-service | saga-step | T3, T5, T9 | 5 | M | concurrency-reviewer, saga-consistency-reviewer, security-reviewer, api-contract-reviewer | |
| T7 | Add event closures and the admin booking columns | booking-service | migration | — | 1 | S | migration-reviewer | |
| T8 | Record cancelled events from EventCancelled | booking-service | consumer | T7 | 2 | M | saga-consistency-reviewer, security-reviewer | |
| T9 | Cancel the open bookings of a cancelled event | booking-service | job | T8 | 3 | M | concurrency-reviewer, saga-consistency-reviewer, security-reviewer, api-contract-reviewer, scalability-reviewer | |
| T10 | Add the admin booking read API | booking-service | endpoint | T7 | 2 | M | security-reviewer, api-contract-reviewer, scalability-reviewer | |
| T11 | Cancel bookings for customers and check them in | booking-service | endpoint | T9, T10 | 4 | M | concurrency-reviewer, saga-consistency-reviewer, security-reviewer, api-contract-reviewer | |
| T12 | Build the admin console shell, overview and events list | web | web | T4 | 4 | M | security-reviewer | |
| T13 | Build the event page with edit, publish, pause and resume | web | web | T5, T10, T12 | 5 | M | security-reviewer | |
| T14 | Build the bookings screen and cancelling a booking | web | web | T11, T13 | 6 | M | security-reviewer | |
| T15 | Build door check-in | web | web | T11, T13 | 6 | M | security-reviewer | |
| T16 | Cancel events from the console and show event status to buyers | web | web | T6, T13 | 6 | M | security-reviewer | |
| T17 | Cover the admin workflow end to end | web | web | T14, T15, T16 | 7 | S | security-reviewer | |

Kinds: `migration`, `endpoint`, `saga-step`, `consumer`, `job`, `web`, `infra`, `docs`.
Every task also gets the `verifier` and `code-reviewer`, and the `diagram-conformance-reviewer`
when it cites diagram steps. 17 tasks is over the usual cap of 12 so that each stays near 400
changed lines (epic.md, A11).

File ownership where tasks share a wave: T13 builds `features/booking-admin/api/adminBookings.ts`
and `components/BookingsTable.tsx`; T14 and T15 only import them and add their own `api/` files.
Each web task adds its own line to `app/routes.tsx` and `app/pages/admin/sections.ts`. A feature
never imports another feature: pages in `app/` pass data between `event-admin` and `booking-admin`
(design, Changes by service, web). T3 and T4, and T8 and T10, share a wave and add methods to the
same port, repository and wiring files; each appends its own block, and the second to merge rebases
onto the first.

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
    T4 --> T12
    T5 --> T13
    T10 --> T13
    T12 --> T13
    T11 --> T14
    T13 --> T14
    T11 --> T15
    T13 --> T15
    T6 --> T16
    T13 --> T16
    T14 --> T17
    T15 --> T17
    T16 --> T17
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
- **Out of scope:** writes (T5, T6); booking figures (T10)

## T5 — Edit, publish, pause and resume events

- **Goal:** Admins edit an event's details and move it between draft, on sale and paused, each change recorded.
- **Requirements:** R11, R12, R13, R14
- **Diagram steps:** D1.6–D1.11, D4.1–D4.12, D5.1–D5.8
- **Skill:** `/new-go-api-endpoint` (`http:PUT:/api/v1/admin/events/{eventID}`, `http:POST:/api/v1/admin/events/{eventID}/publish`, `http:POST:/api/v1/admin/events/{eventID}/pause`, `http:POST:/api/v1/admin/events/{eventID}/resume`)
- **Files:** `services/event-service/internal/domain/entities.go` and its test, `internal/platform/port/`, `internal/usecase/{update_event_details,change_event_status}.go`, `internal/adapter/http/`, `internal/adapter/repository/postgres/`, `docs/` (swag), `tests/component_in_process_test.go`
- **Done when:**
  - [ ] `Publish`, `Pause`, `Resume` and `UpdateDetails` take `now`, implement epic.md, Rules, and `UpdateDetails` returns the changed field names and refuses `ends_at` at or before now
  - [ ] each write locks the event `FOR UPDATE`, changes it and writes the `event_changes` row in one transaction; validation runs before `Begin`
  - [ ] `409` for a refused transition or edit, `400` for invalid values, `404` for an unknown id
  - [ ] unit: the transition table for every status and these three actions, each edit refusal; component (in-process): publish, pause, resume, edit, then the history
- **Verify:** `scripts/run-tests.sh unit event`, `scripts/run-tests.sh component event`, `go build ./... && go vet ./... && gofmt -l .`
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
  - [ ] each of the three indexes is `CREATE INDEX CONCURRENTLY IF NOT EXISTS` in its own file starting with `-- no-transaction`, including the partial index on open bookings
  - [ ] each file states its down path, and each index file its recovery: `DROP INDEX CONCURRENTLY IF EXISTS <name>` after a failed build
- **Verify:** `scripts/run-tests.sh integration booking`, `cargo build` in `services/booking-service`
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
- **Out of scope:** cancelling bookings (T9)

## T9 — Cancel the open bookings of a cancelled event

- **Goal:** The reaper cancels every open booking of a closed event, new bookings and confirmations for it are refused, and a stuck drain raises an alert.
- **Requirements:** R18, R19, R20
- **Diagram steps:** D3.2, D7.1–D7.2, D8.1–D8.7
- **Skill:** `/new-rust-api-endpoint` (`publish:BookingCancelled:booking`)
- **Files:** `services/booking-service/src/domain/entities.rs`, `src/platform/port.rs`, `src/usecase/{reap_pending_bookings,create_booking,confirm_booking,report_booking_health}.rs`, `src/adapter/repository/postgres.rs`, `src/adapter/health_reporter.rs`, `src/adapter/http/handlers.rs`, `tests/component_in_process.rs`, `monitoring/grafana/provisioning/` (panel and alert), `docs/sagas/event-cancellation.md` (the drain), `CLAUDE.md` (gauge list, alert count)
- **Done when:**
  - [ ] `cancel_for_event(now)` cancels a pending, held or confirmed booking with `event_cancelled`
  - [ ] the reaper's third claim takes one open booking of a closed event `FOR UPDATE OF bookings SKIP LOCKED`, after stale pending and expired holds, within the existing cap, and writes `BookingCancelled` in the same transaction
  - [ ] create and confirm answer `409 event cancelled` for a closed event, checked inside their transaction
  - [ ] gauge `bookings_open_for_cancelled_events`, its panel, and an alert when it is above zero and not lower than 15 minutes earlier
  - [ ] unit: reaper order and cap; component (in-process): three bookings in three states end cancelled with three events in `outbox_tap`, create and confirm `409` after a closure
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh component booking`, `cargo build && cargo clippy -- -D warnings && cargo fmt --check`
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
- **Out of scope:** admin writes (T11)

## T11 — Cancel bookings for customers and check them in

- **Goal:** Admins cancel a booking with a note, and door staff check a confirmed booking in exactly once.
- **Requirements:** R24, R25, R26, R27, R28
- **Diagram steps:** D10.8–D10.15, D11.1–D11.9
- **Skill:** `/new-rust-api-endpoint` (`http:POST:/api/v1/admin/bookings/{id}/cancel` + `publish:BookingCancelled:booking`, `http:POST:/api/v1/admin/bookings/{id}/check-in`)
- **Files:** `services/booking-service/src/domain/entities.rs`, `src/platform/port.rs`, `src/usecase/{cancel_booking_by_admin,check_in_booking}.rs`, `src/adapter/http/`, `src/adapter/repository/postgres.rs`, `tests/component_in_process.rs`
- **Done when:**
  - [ ] `cancel_by_admin` and `check_in` take `now` and return the refusals in epic.md
  - [ ] admin cancel locks the row, stores `cancelled_by` and `cancel_note`, writes `BookingCancelled` reason `admin_cancelled` in one transaction; a repeat is `409`
  - [ ] check-in locks the row and stores `checked_in_at` and `checked_in_by`; refusals are `409` with `code` and, for a repeat, `checked_in_at`
  - [ ] the note is 1–500 characters and never logged
  - [ ] unit: each refusal; component (in-process): cancel with the event in `outbox_tap`, check-in then read, two concurrent check-ins answer one `200` and one `409`
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh component booking`, `cargo build && cargo clippy -- -D warnings && cargo fmt --check`
- **Out of scope:** undoing a check-in or a cancel

## T12 — Build the admin console shell, overview and events list

- **Goal:** Admins work in a sidebar console with an overview and a searchable events list.
- **Requirements:** R29, R30, R31, R38
- **Diagram steps:** D9.1–D9.4
- **Skill:** none
- **Files:** `web/src/app/pages/admin/{AdminLayout,OverviewPage,EventsPage}.tsx`, `web/src/app/pages/admin/sections.ts`, `web/src/app/routes.tsx`, `web/src/features/event-admin/{api,components,model}/`, `web/src/shared/ui/{StatCard,ProgressBar,Breadcrumbs}.tsx`, `web/src/shared/ui/Table.tsx`, tests next to them and in `web/src/app/`
- **Done when:**
  - [ ] the shell follows design, UI design: grouped sidebar with `aria-current`, breadcrumbs, "View site", the menu below 768 px with focus trapped and `Escape`
  - [ ] the existing product, stock, user, analytics and new-event screens render inside the shell unchanged
  - [ ] the overview shows counts per status (list totals), the next seven days' events with sell-through, and drafts and paused events as needing attention
  - [ ] the events list has status tabs, search, sold-of-capacity bars and pagination in the URL, with loading, empty, error and `403` states
  - [ ] vitest per R29, R30, R31 and a `403` case
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:bundle`
- **Out of scope:** the event page (T13); bookings and check-in (T14, T15)

## T13 — Build the event page with edit, publish, pause and resume

- **Goal:** Admins see an event's figures, sections, bookings, details and history, create drafts, and publish, pause, resume and edit events.
- **Requirements:** R32, R34, R38
- **Diagram steps:** D1.1–D1.11, D4.1–D4.12, D5.1–D5.8, D9.5–D9.19
- **Skill:** none
- **Files:** `web/src/app/pages/admin/{EventDetailPage,CreateEventPage}.tsx`, `web/src/features/event-admin/`, `web/src/features/booking-admin/api/adminBookings.ts`, `web/src/features/booking-admin/components/BookingsTable.tsx`, `web/src/features/admin/components/CreateEventForm.tsx`, `web/src/shared/ui/{Tabs,SidePanel}.tsx`, tests
- **Done when:**
  - [ ] tabs Overview, Bookings, Details and History as in design, UI design; figures from the event and booking summaries
  - [ ] actions per status from one `allowedActions(status, ended)` function with a unit test over every status
  - [ ] the create form sends `status: draft` and lands on the new event; publish asks first
  - [ ] the details form shows the `400` and `409` messages next to the form
  - [ ] vitest per R32, R34 and a `403` case
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:bundle`
- **Out of scope:** cancelling (T16); the bookings screen and check-in (T14, T15)

## T14 — Build the bookings screen and cancelling a booking

- **Goal:** Admins find any booking, see its details and cancel it for the customer.
- **Requirements:** R35, R38
- **Diagram steps:** D9.14–D9.16, D10.1–D10.15
- **Skill:** none
- **Files:** `web/src/app/pages/admin/BookingsPage.tsx`, `web/src/features/booking-admin/api/cancelBooking.ts`, `web/src/features/booking-admin/components/{BookingPanel,CancelBookingDialog}.tsx`, tests
- **Done when:**
  - [ ] lookup by full booking id, filters in the URL, the side panel with email, timeline and actions
  - [ ] the email comes from `GET /api/v1/users/{id}`, and a `403` there shows "email hidden" rather than failing the panel
  - [ ] cancel asks for a note and confirms first
  - [ ] vitest per R35 and a `403` case
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:bundle`
- **Out of scope:** check-in (T15)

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
- **Out of scope:** load and stress scenarios

## Change log

Changes after approval. Splitting a task or adding a fix task is recorded here; a change to a
requirement or a diagram needs a new approval through `/epic` and `/epic-run`.
