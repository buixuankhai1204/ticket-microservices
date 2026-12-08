# Tasks: Order food and drinks between seat pick and payment

Epic: [epic.md](epic.md) · Design: [design.md](design.md)

## Plan

| ID | Title | Service | Kind | Depends on | Wave | Size | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|
| T1 | Allow held booking refs and index orders by booking | product-service | migration | — | 1 | S | migration-reviewer | #351 |
| T2 | Publish BookingHeld when a booking is held | booking-service | saga-step | — | 1 | S | saga-consistency-reviewer | #352 |
| T3 | Record held bookings from BookingHeld | product-service | consumer | T1 | 2 | M | saga-consistency-reviewer, concurrency-reviewer, security-reviewer | #353 |
| T4 | Accept add-on orders for an unexpired hold | product-service | endpoint | T3 | 3 | S | security-reviewer, concurrency-reviewer | #354 |
| T5 | Filter the order list by booking | product-service | endpoint | T1 | 2 | S | security-reviewer | #355 |
| T6 | Offer food and drinks during the seat hold | web | web | T4, T5 | 4 | M | — | #356 |

Every task also gets the `verifier` and `code-reviewer`, and the `diagram-conformance-reviewer`
for the diagram steps it cites.

```mermaid
flowchart LR
    T1 --> T3
    T1 --> T5
    T3 --> T4
    T4 --> T6
    T5 --> T6
    T2
```

T2 has no code dependency: every `booking.events` consumer skips an unknown event type. Its
deploy still follows product-service (design, Rollout).

## T1 — Allow held booking refs and index orders by booking

- **Goal:** product-service's schema can store a held booking with its hold expiry, and list
  orders by booking quickly, without disturbing the running version.
- **Requirements:** R2, R7
- **Diagram steps:** D1.6, D2.12
- **Skill:** `/new-migration`
- **Files:** three new files in `services/product-service/src/migrations/`
  (`<timestamp>-booking-refs-held.ts`, `<timestamp>-validate-booking-refs-status.ts`,
  `<timestamp>-index-orders-by-booking.ts`) and the migrations list in the product-service
  `DataSource`
- **Done when:**
  - [ ] migration A adds nullable `booking_refs.hold_expires_at`, adds
        `booking_refs_status_check_v2` (`held`, `confirmed`, `cancelled`) `NOT VALID`, and drops the
        old status check; its `down()` deletes `held` rows, drops `booking_refs_status_check_v2`,
        restores the old check `NOT VALID` and drops `hold_expires_at`
  - [ ] migration B, a separate later file, only validates `booking_refs_status_check_v2`; its
        `down()` does nothing
  - [ ] migration C has `transaction = false`, sets `statement_timeout = 0`, drops an invalid
        `idx_product_orders_booking` left by a failed build, creates it `CONCURRENTLY IF NOT EXISTS`
        on `(booking_id, created_at DESC, id)`, and resets the timeout in a `finally`; its `down()` is
        `DROP INDEX CONCURRENTLY IF EXISTS idx_product_orders_booking`
  - [ ] the service starts on a fresh database and on one at the current schema
- **Verify:** in `services/product-service`: `npm run build`, `npm run lint`, `npm run format:check`,
  `npm run typecheck`; `scripts/run-tests.sh component product` (boots the app on a fresh database,
  which runs every migration)
- **Out of scope:** any code that writes `held`.

## T2 — Publish BookingHeld when a booking is held

- **Goal:** booking-service announces the hold in the same transaction that creates it.
- **Requirements:** R1
- **Diagram steps:** D1.1–D1.4
- **Skill:** `/new-rust-api-endpoint` with `publish:BookingHeld:booking` on `HoldBooking`
- **Files:** `services/booking-service/src/domain/events.rs`,
  `services/booking-service/src/usecase/hold_booking.rs`, the booking-service component test file
  in `services/booking-service/tests/`, `docs/sagas/seat-reservation.md` (step 3a, event catalog,
  diagram)
- **Done when:**
  - [ ] `BookingHeld` serialises with `event_id`, `booking_id`, `user_id`, `ticketed_event_id`,
        `seat_ids`, `hold_expires_at`, `occurred_at` and `event_type` `BookingHeld`
  - [ ] `HoldBookingUseCase` writes it with `write_outbox` before commit only when the booking
        moved from `pending` to `held`; a duplicate `SeatReserved` or a non-pending booking
        writes nothing
  - [ ] the in-process component test sees `BookingHeld` in `outbox_tap` after `SeatReserved`
  - [ ] `docs/sagas/seat-reservation.md` shows step 3a emitting `BookingHeld`, lists it in the
        event catalog with product-service as its consumer, and draws it
- **Verify:** in `services/booking-service`: `cargo build --locked`,
  `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`; `scripts/run-tests.sh unit booking`,
  `scripts/run-tests.sh component booking`
- **Out of scope:** extending the hold; any consumer.

## T3 — Record held bookings from BookingHeld

- **Goal:** product-service's `booking_refs` knows held bookings, and the projection stays
  monotonic: `held` < `confirmed` < `cancelled`, enforced in SQL.
- **Requirements:** R2, R3
- **Diagram steps:** D1.5–D1.6, D3.7–D3.8
- **Skill:** none (NestJS service; follow its existing consumer and use-case shape)
- **Files:** in `services/product-service`: `src/domain/booking-ref.ts`,
  `src/usecase/record-booking-held.usecase.ts`, `src/usecase/record-booking-confirmed.usecase.ts`,
  `src/platform/port/booking-ref.repository.ts`,
  `src/adapter/repository/postgres/postgres-booking-ref.repository.ts`,
  `src/adapter/messaging/kafka/booking-events.ts` and `booking-events.processor.ts`,
  `src/modules/orders.module.ts`, `tests/integration-kafka.spec.ts` (its explicit provider list),
  a new `tests/integration-repository.spec.ts`; `docs/sagas/product-order.md`
- **Done when:**
  - [ ] `BookingHeld` is parsed (payload with `hold_expires_at`), deduped on `event_id`, and stored
        as `held` with `hold_expires_at` in one transaction
  - [ ] a held insert never replaces `confirmed` or `cancelled`; `BookingConfirmed` upgrades
        `held` to `confirmed` and still inserts when absent; `cancelled` always wins
  - [ ] a malformed `BookingHeld` is poison and goes to `booking.events.dlq`
  - [ ] `tests/integration-repository.spec.ts` covers every arrival order of held, confirmed and
        cancelled against a real Postgres
  - [ ] `docs/sagas/product-order.md` describes the held projection and draws `BookingHeld`
- **Verify:** in `services/product-service`: `npm run build`, `npm run lint`, `npm run format:check`,
  `npm run typecheck`, `scripts/run-tests.sh unit product`, `scripts/run-tests.sh component product`
  (the wiring test and the "never resurrects" test exercise what T3 changes),
  `npx vitest run --config vitest.config.integration.ts tests/integration-repository.spec.ts`.
  `tests/integration-kafka.spec.ts` gets a stub provider for the new use case; that suite starts
  Kafka in Docker and stays unverified unless the user asks for it.
- **Out of scope:** accepting orders for held bookings (T4).

## T4 — Accept add-on orders for an unexpired hold

- **Goal:** the owner can order for a held booking until its hold expires; a held order survives
  confirmation and is released with a cancelled booking.
- **Requirements:** R3, R4, R5, R6
- **Diagram steps:** D2.5–D2.11, D3.4–D3.5, D4.5–D4.9
- **Skill:** none
- **Files:** in `services/product-service`: `src/domain/booking-ref.ts`, `src/domain/errors.ts`,
  `src/usecase/place-product-order.usecase.ts`, `tests/product-orders.component.spec.ts`
- **Done when:**
  - [ ] `assertOrderableBy(userId, now)` allows `confirmed`, allows `held` while
        `now < hold_expires_at`, refuses a held booking at or after the expiry with
        `BookingHoldExpiredError` (`409 booking hold expired`), and keeps today's 404 and
        `booking cancelled` answers; the check runs on the ref read `FOR SHARE` in the order's one
        transaction
  - [ ] the use case takes `now` before the transaction opens
  - [ ] component tests: an order for a held booking is 201 with stock taken; after the expiry it is
        409 with stock unchanged; `BookingConfirmed` after a held order leaves the order `placed`,
        the ref `confirmed` and the stock unchanged; `BookingCancelled` with reason `hold_expired`
        cancels the order and returns the stock
- **Verify:** in `services/product-service`: `npm run build`, `npm run lint`, `npm run format:check`,
  `npm run typecheck`; `scripts/run-tests.sh unit product`, `scripts/run-tests.sh component product`
- **Out of scope:** extending the hold; changing the one-placed-order-per-booking rule.

## T5 — Filter the order list by booking

- **Goal:** the owner can fetch the add-on orders of one booking.
- **Requirements:** R7
- **Diagram steps:** D2.12–D2.13
- **Skill:** none
- **Files:** in `services/product-service`: `src/adapter/http/controllers/product-orders.controller.ts`,
  its query DTO, `src/usecase/list-product-orders.usecase.ts`, the order repository port and its
  Postgres implementation, `tests/product-orders.component.spec.ts`
- **Done when:**
  - [ ] `GET /api/v1/product-orders?booking_id=<uuid>` returns only the caller's orders for that
        booking in the usual envelope; without the parameter nothing changes
  - [ ] a non-UUID `booking_id` is 400; another user's booking id gives an empty page
  - [ ] the filter runs inside `WHERE user_id = $caller` with one `COUNT(*)` on the same
        read-only transaction
- **Verify:** in `services/product-service`: `npm run build`, `npm run lint`, `npm run format:check`,
  `npm run typecheck`; `scripts/run-tests.sh component product`
- **Out of scope:** new list fields.

## T6 — Offer food and drinks during the seat hold

- **Goal:** a buyer with held seats can add food and drinks below "Confirm booking", and
  sees the order, or its cancellation, on the booking page afterwards.
- **Requirements:** R8, R9, R10
- **Diagram steps:** D2.1–D2.13, D3.4–D3.5, D3.9–D3.10, D4.10–D4.11
- **Skill:** none (`web/` feature layout from CLAUDE.md; the `react` and
  `frontend-architecture` skills if installed)
- **Files:** `web/src/app/pages/BookingPage.tsx`, `web/src/features/addons/api/orders.ts`,
  `web/src/features/addons/components/OrderComposer.tsx` (passes the booking status to the retry),
  `web/src/features/addons/model/messages.ts`, a new order summary component in
  `web/src/features/addons/components/`, `web/src/app/booking.test.tsx`, `web/e2e/booking.spec.ts`
- **Done when:**
  - [ ] the add-ons section renders as the page's own content (below the confirm action
        `FollowedBooking` already renders); `features/bookings` does not import `features/addons`
  - [ ] the composer shows for a `held` or `confirmed` booking with no placed order; it is hidden
        for `pending`, for `cancelled`, and while an order is placed
  - [ ] the order summary (items, total, status, cancel reason, the existing cancel action while
        placed) shows for `held`, `confirmed` and `cancelled` bookings, read from
        `GET /api/v1/product-orders?booking_id=` through the query cache
  - [ ] every booking status change invalidates the booking's orders; while the booking is
        `cancelled` and its order still reads `placed`, the orders are polled for at most a minute
  - [ ] the texts in design.md (web, R9) are shown for `booking not confirmed`,
        `booking hold expired` and `order already exists for booking`; `booking hold expired` on a
        booking the page knows is confirmed is retried with the existing waits
  - [ ] the Playwright flow adds a drink during the hold, confirms, and still sees the order placed
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`,
  `npm run build`, `npm run check:bundle`; `scripts/run-web-e2e.sh`
- **Out of scope:** a payment form; changing the hold countdown.

## Change log

Changes after approval. Splitting a task or adding a fix task is recorded here; a change to a
requirement or a diagram needs a new approval through `/epic` and `/epic-run`.

- 2026-12-08, T4: also edits `docs/sagas/product-order.md` (held ordering is no longer planned) and `tests/integration-repository.spec.ts` (it asserts the temporary held refusal T3 added), and its Verify adds `npx vitest run --config vitest.config.integration.ts tests/integration-repository.spec.ts`. From T1's review, T1 also changed `src/platform/db/database-migrator.ts`. No requirement or diagram changes.
- 2026-12-08, T7-fix (integration round 1): the diagram check found `docs/sagas/product-order.md` §7 wrong about a lost `BookingConfirmed`. The fix corrects it and the other stale prose the integration reviews listed in the two saga documents. Documentation only; no requirement or diagram changes.
