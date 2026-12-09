# Tasks: Membership tiers and star discounts on tickets

Epic: [epic.md](epic.md) · Design: [design.md](design.md)

## Plan

| ID | Title | Service | Kind | Depends on | Wave | Size | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|
| T1 | Send the seat total in SeatReserved | event-service | saga-step | — | 1 | S | saga-consistency-reviewer | #375 |
| T2 | Add price and discount columns to bookings | booking-service | migration | — | 1 | S | migration-reviewer | #376 |
| T3 | Store and return the booking subtotal | booking-service | saga-step | T2 | 2 | M | saga-consistency-reviewer, security-reviewer | #377 |
| T4 | Add the membership tables | user-service | migration | — | 1 | S | migration-reviewer | #378 |
| T5 | Add the tier and star rules | user-service | endpoint | — | 1 | S | concurrency-reviewer | #379 |
| T6 | Add the membership read endpoints | user-service | endpoint | T4, T5, T7 | 2 | M | security-reviewer, api-contract-reviewer | #380 |
| T7 | Carry the SQLSTATE on user-service repository errors | user-service | consumer | — | 1 | S | security-reviewer | #381 |
| T8 | Earn and revoke stars for bookings | user-service | consumer | T6 | 3 | M | concurrency-reviewer, security-reviewer | #382 |
| T9 | Add the booking.events consumer adapter to user-service | user-service | consumer | T7, T8 | 4 | M | saga-consistency-reviewer, security-reviewer, scalability-reviewer | #383 |
| T9b | Test the user-service Kafka consumer against Kafka | user-service | consumer | T9 | 5 | M | saga-consistency-reviewer | #403 |
| T9c | Wire the booking.events consumer into user-service | user-service | consumer | T9, T9b | 6 | M | saga-consistency-reviewer, scalability-reviewer | #404 |
| T9d | Add the booking.events message pacts to user-service | user-service | consumer | T9 | 5 | S | saga-consistency-reviewer | #405 |
| T10 | Add the star redemption records and events to user-service | user-service | saga-step | T9c | 7 | M | concurrency-reviewer, security-reviewer | #384 |
| T10b | Decide a star redemption | user-service | saga-step | T10 | 8 | M | concurrency-reviewer, security-reviewer | #410 |
| T10c | Consume StarRedemptionRequested and publish the answer | user-service | saga-step | T10b | 9 | M | saga-consistency-reviewer, security-reviewer | #411 |
| T10d | Pin and document the redemption saga | user-service | saga-step | T10c | 10 | M | saga-consistency-reviewer | #412 |
| T11 | Release and refund redeemed stars | user-service | saga-step | T10c | 10 | M | concurrency-reviewer, saga-consistency-reviewer, security-reviewer | #385 |
| T12 | Add the discount rules to bookings | booking-service | endpoint | T3 | 3 | M | concurrency-reviewer, security-reviewer | #386 |
| T13 | Request and withdraw a booking discount | booking-service | endpoint | T12 | 4 | M | concurrency-reviewer, security-reviewer, api-contract-reviewer, saga-consistency-reviewer | #387 |
| T14 | Decide an answer to a discount request in booking-service | booking-service | consumer | T13 | 5 | M | concurrency-reviewer, security-reviewer | #388 |
| T14b | Consume the membership answers | booking-service | consumer | T14 | 6 | M | concurrency-reviewer, saga-consistency-reviewer, security-reviewer | #418 |
| T14c | Pin and prove the membership answers end to end | booking-service | consumer | T14b | 7 | M | saga-consistency-reviewer | #419 |
| T15 | Show membership on the profile page | web | web | T6 | 3 | M | security-reviewer | #389 |
| T16 | Spend stars on the booking page | web | web | T11, T14b, T15 | 11 | M | security-reviewer | #390 |
| T17 | Cover the discount flow end to end | web | web | T16 | 12 | S | security-reviewer | #391 |

Kinds: `migration`, `endpoint`, `saga-step`, `consumer`, `job`, `web`, `infra`, `docs`.
Every task also gets the `verifier` and `code-reviewer`, and the `diagram-conformance-reviewer`
when it cites diagram steps. 17 tasks exceeds the usual cap of 12 by the requester's choice. A task that would pass about 400
changed lines, T9 and T10 most likely, is split and recorded in the change log.

```mermaid
flowchart LR
    T2 --> T3
    T4 --> T6
    T5 --> T6
    T7 --> T6
    T6 --> T8
    T7 --> T9
    T8 --> T9
    T9 --> T9b
    T9 --> T9d
    T9b --> T9c
    T9 --> T9c
    T9c --> T10
    T10 --> T10b
    T10b --> T10c
    T10c --> T10d
    T10c --> T11
    T3 --> T12
    T12 --> T13
    T13 --> T14
    T14 --> T14b
    T14b --> T14c
    T6 --> T15
    T11 --> T16
    T14b --> T16
    T15 --> T16
    T16 --> T17
    T1
```

## T1 — Send the seat total in SeatReserved

- **Goal:** `SeatReserved` carries the sum of the reserved seats' prices.
- **Requirements:** R1
- **Diagram steps:** D1.1–D1.2
- **Skill:** `/new-go-api-endpoint`
- **Files:** `services/event-service/internal/domain/events.go`, `internal/usecase/reserve_seat.go`, `docs/sagas/seat-reservation.md` (event catalog)
- **Done when:**
  - [ ] `total_price_minor` equals the sum of the locked seats' `price_minor`
  - [ ] a unit test asserts the serialized field name
  - [ ] `SeatReservationFailed` is unchanged
- **Verify:** `scripts/run-tests.sh unit event`, `scripts/run-tests.sh component event`, `scripts/run-tests.sh contract event`
- **Out of scope:** booking-service reading the field and its pact (T3)

## T2 — Add price and discount columns to bookings

- **Goal:** The schema booking-service needs, safe beside the running version.
- **Requirements:** R2, R9
- **Diagram steps:** none
- **Skill:** `/new-migration`
- **Files:** two files in `services/booking-service/migrations/`
- **Done when:**
  - [ ] the seven columns of design, Data 1, exist and are nullable
  - [ ] the check is added `NOT VALID` and validated in the second file
- **Verify:** `scripts/run-tests.sh integration booking`
- **Out of scope:** any code that reads the columns

## T3 — Store and return the booking subtotal

- **Goal:** A held booking knows its subtotal and returns it.
- **Requirements:** R1, R2
- **Diagram steps:** D1.3–D1.6
- **Skill:** `/new-rust-api-endpoint`
- **Files:** `services/booking-service/src/{domain,usecase/hold_booking.rs,platform/port.rs,adapter/repository,adapter/http/dto.rs}`, `services/booking-service/tests/contract_consumer.rs`, `services/booking-service/pacts/booking-service-event-service.json`, `docs/openapi/booking-service.yaml` (new), `services/booking-service/tests/integration_repository.rs`
- **Done when:**
  - [ ] a `SeatReserved` with a total stores `subtotal_minor`, one without leaves it null
  - [ ] booking reads return `subtotal_minor`, `total_minor` and `discount: null`
  - [ ] the `SeatReserved` pact carries `total_price_minor`
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh integration booking`, `scripts/run-tests.sh component booking`, `scripts/run-tests.sh contract booking`
- **Out of scope:** discounts (T12, T13)

## T4 — Add the membership tables

- **Goal:** The four membership tables of design, Data 3.
- **Requirements:** R3, R13
- **Diagram steps:** none
- **Skill:** `/new-migration`
- **Files:** one file in `services/user-service/migrations/`
- **Done when:**
  - [ ] the tables, checks and indexes of design, Data 3, exist
- **Verify:** `scripts/run-tests.sh integration user`
- **Out of scope:** `user_booking_stats`

## T5 — Add the tier and star rules

- **Goal:** `Membership`, `Tier` and the discount rules as pure domain code.
- **Requirements:** R6
- **Diagram steps:** D3.1–D3.3
- **Skill:** none
- **Files:** `services/user-service/src/domain/`
- **Done when:**
  - [ ] tier thresholds are tested at and below each boundary
  - [ ] earn, revoke, redeem and refund keep the invariants of the Rules table
- **Verify:** `scripts/run-tests.sh unit user`
- **Out of scope:** persistence and HTTP

## T6 — Add the membership read endpoints

- **Goal:** A user reads their membership and history.
- **Requirements:** R7, R8
- **Diagram steps:** D3.1–D3.6
- **Skill:** `/new-rust-api-endpoint`
- **Files:** `services/user-service/src/{platform/port.rs,usecase,adapter/repository,adapter/http,app.rs}`, `kong/kong.yml`, `docs/openapi/user-service.yaml`, `docs/curl-examples.md`, `CLAUDE.md` (route table)
- **Done when:**
  - [ ] both routes answer with a token and 401 without one
  - [ ] `kong.yml` has `membership-routes` with JWT, `exp` and 100/min by IP
  - [ ] a user with no row reads as bronze with zero stars
- **Verify:** `scripts/run-tests.sh unit user`, `scripts/run-tests.sh integration user`, `scripts/run-tests.sh component user`
- **Out of scope:** anything that changes a balance

## T7 — Carry the SQLSTATE on user-service repository errors

- **Goal:** Repository errors can be told apart as transient or permanent.
- **Requirements:** R3
- **Diagram steps:** none
- **Skill:** none
- **Files:** `services/user-service/src/{domain/errors.rs,platform/port.rs,adapter/repository,adapter/http/handlers.rs}` and the use cases and tests that build `UserError::Repository`
- **Done when:**
  - [ ] every database error keeps its SQLSTATE
  - [ ] HTTP responses are unchanged and a 5xx still carries the fixed message
- **Verify:** `scripts/run-tests.sh unit user`, `scripts/run-tests.sh integration user`, `scripts/run-tests.sh component user`
- **Out of scope:** the consumer (T9)

## T8 — Earn and revoke stars for bookings

- **Goal:** The two use cases that turn a confirmed or cancelled booking into stars, with no transport yet.
- **Requirements:** R3, R4, R5
- **Diagram steps:** D2.6–D2.8, D8.7, D8.9
- **Skill:** none
- **Files:** `services/user-service/src/{platform/port.rs,usecase,adapter/repository}`
- **Done when:**
  - [ ] one grant per user and event, one revoke when the last confirmed booking goes
  - [ ] every path locks the member row before it reads bookings
- **Verify:** `scripts/run-tests.sh unit user`, `scripts/run-tests.sh integration user`
- **Out of scope:** the Kafka consumer (T9), refunds (T11)

## T9 — Add the booking.events consumer adapter to user-service

- **Goal:** user-service has a consumer adapter for `booking.events` that drives the T8 use cases with the repo's retry and dead-letter contract. It is not wired into `main` yet (T9c).
- **Requirements:** R3, R4, R5
- **Diagram steps:** D2.5, D8.6
- **Skill:** `/new-rust-api-endpoint`
- **Files:** `services/user-service/src/adapter/messaging/kafka/`, `services/user-service/Cargo.toml` (testcontainers `kafka` feature)
- **Done when:**
  - [ ] group `user-service-booking-events` handles `BookingConfirmed` and `BookingCancelled` and acks and skips other types
  - [ ] unit tests: transient SQLSTATE codes retry, other database errors and `BookingMismatch` are permanent, undeserializable or empty payloads and a missing `event_type` header are poison
  - [ ] offsets are committed only after the transaction, the backoff stops on shutdown without committing
- **Verify:** `scripts/run-tests.sh unit user`
- **Out of scope:** the Kafka integration tests (T9b), wiring (T9c), pacts (T9d), the redemption events (T10, T11)

## T9b — Test the user-service Kafka consumer against Kafka

- **Goal:** the consumer adapter is proven against a real broker.
- **Requirements:** R3, R4, R5
- **Diagram steps:** D2.5, D8.6
- **Skill:** none
- **Files:** `services/user-service/tests/{integration_kafka.rs,common}`, `scripts/run-tests.sh`
- **Done when:**
  - [ ] `scripts/run-tests.sh integration user` runs `integration_kafka`
  - [ ] poison goes to `booking.events.dlq` with the original key and headers plus the diagnostic headers
  - [ ] the offset is committed only after the transaction, and not past a message whose dead-letter write failed
  - [ ] shutdown during backoff is graceful
- **Verify:** `scripts/run-tests.sh integration user`
- **Out of scope:** wiring into `main` (T9c)

## T9c — Wire the booking.events consumer into user-service

- **Goal:** user-service consumes `booking.events` when it runs.
- **Requirements:** R3, R4, R5
- **Diagram steps:** D2.5, D8.6
- **Skill:** none
- **Files:** `services/user-service/src/{main.rs,app.rs}`, `docker-compose.yml`, `services/user-service/tests/{component_in_process.rs,component_out_of_process.rs}`, `docs/sagas/seat-reservation.md`, `CLAUDE.md` (user-service now consumes)
- **Done when:**
  - [ ] `KAFKA_BROKERS` is required, and the out-of-process test starts Kafka and passes it
  - [ ] compose gives user-service the Kafka settings and waits for Kafka
  - [ ] shutdown cancels the consumer and awaits it
  - [ ] component tests: a first confirm grants 10 stars, and cancelling both of two bookings for one event revokes them once
- **Verify:** `scripts/run-tests.sh component user`, `scripts/run-tests.sh unit user`
- **Out of scope:** the redemption events (T10, T11)

## T9d — Add the booking.events message pacts to user-service

- **Goal:** the two consumed event shapes are pinned as message pacts.
- **Requirements:** R3, R4
- **Diagram steps:** D2.5, D8.6
- **Skill:** none
- **Files:** `services/user-service/tests/{contract_consumer.rs,contract_provider.rs}`, `services/user-service/pacts/`
- **Done when:**
  - [ ] message pacts exist for `BookingConfirmed` and `BookingCancelled`
- **Verify:** `scripts/run-tests.sh contract user`
- **Out of scope:** the redemption events (T10, T11)

## T10 — Add the star redemption records and events to user-service

- **Goal:** user-service can store a star redemption and name the two answer events; nothing is wired yet.
- **Requirements:** R12, R13
- **Diagram steps:** D6.1, D6.2
- **Skill:** `/new-rust-api-endpoint`
- **Files:** `services/user-service/src/{domain,platform/port.rs,adapter/repository}`, `services/user-service/tests/integration_repository.rs`
- **Done when:**
  - [ ] a star redemption entity and the wire rejection reasons exist, with `StarsRedeemed` and `StarRedemptionRejected` field names asserted
  - [ ] the repository can lock a member without creating one, find and save a redemption, find a redeemed booking, and write the outbox
  - [ ] two concurrent redemptions of the last stars let one succeed (integration test)
- **Verify:** `scripts/run-tests.sh unit user`, `scripts/run-tests.sh integration user`
- **Out of scope:** the decision (T10b), the consumer (T10c), the pact and the saga doc (T10d)

## T10b — Decide a star redemption

- **Goal:** one use case decides a redemption request in one transaction and writes the answer event.
- **Requirements:** R11, R12, R13, R19
- **Diagram steps:** D6.1, D6.2, D6.3, D9.1–D9.5
- **Skill:** `/new-rust-api-endpoint`
- **Files:** `services/user-service/src/usecase/`
- **Done when:**
  - [ ] each rejection reason has a unit test and deducts nothing
  - [ ] a request for a cancelled or confirmed booking deducts nothing
  - [ ] a redelivery, a released request id and a booking recorded for another user are handled as the design says
  - [ ] the transaction order is claim, lock the member, read, write, commit
- **Verify:** `scripts/run-tests.sh unit user`
- **Out of scope:** the consumer (T10c), refunds (T11)

## T10c — Consume StarRedemptionRequested and publish the answer

- **Goal:** the booking.events consumer routes `StarRedemptionRequested` to the use case and the answers reach `membership.events`.
- **Requirements:** R11, R12, R13, R19
- **Diagram steps:** D4.5–D4.7, D6.1–D6.4
- **Skill:** `/new-rust-api-endpoint`
- **Files:** `services/user-service/src/{adapter/messaging/kafka,app.rs}`, `docker-compose.yml` (`membership.events` and its DLQ), `services/user-service/tests/component_in_process.rs`
- **Done when:**
  - [ ] the handler handles `StarRedemptionRequested` and still skips other types
  - [ ] `membership.events` and `membership.events.dlq` are created by `kafka-init`
  - [ ] component tests: a redemption lowers the balance and publishes `StarsRedeemed`, a rejection publishes `StarRedemptionRejected`, a late request after a cancellation deducts nothing, a redelivery changes nothing
- **Verify:** `scripts/run-tests.sh unit user`, `scripts/run-tests.sh component user`
- **Out of scope:** the pact and the saga doc (T10d)

## T10d — Pin and document the redemption saga

- **Goal:** the consumed request is pinned as a message pact and the saga is written down.
- **Requirements:** R19
- **Diagram steps:** D4.5, D6.1
- **Skill:** none
- **Files:** `services/user-service/tests/{contract_consumer.rs,contract_provider.rs}`, `services/user-service/pacts/`, `docs/sagas/membership-discount.md`, `CLAUDE.md` (the new saga)
- **Done when:**
  - [ ] `StarRedemptionRequested` has a message pact fed to the real parser
  - [ ] the saga doc holds the catalog, flows, compensation, stuck policy and infra delta
- **Verify:** `scripts/run-tests.sh contract user`
- **Out of scope:** refunds (T11), booking-service (T12 to T14)

## T11 — Release and refund redeemed stars

- **Goal:** Withdrawal and cancellation return stars once.
- **Requirements:** R18, R19, R25
- **Diagram steps:** D7.5–D7.9, D8.8, D9.1–D9.3
- **Skill:** `/new-rust-api-endpoint`
- **Files:** `services/user-service/src/{usecase,adapter/repository,adapter/messaging/kafka}`, `services/user-service/tests/`, `services/user-service/pacts/`, `services/user-service/src/{platform/port.rs,app.rs}`
- **Done when:**
  - [ ] withdrawal and cancellation refund once, in either order and on redelivery
  - [ ] a request processed after its withdrawal deducts nothing
  - [ ] `StarRedemptionWithdrawn` has a message pact
- **Verify:** `scripts/run-tests.sh unit user`, `scripts/run-tests.sh integration user`, `scripts/run-tests.sh component user`, `scripts/run-tests.sh contract user`
- **Out of scope:** booking-service

## T12 — Add the discount rules to bookings

- **Goal:** `Discount`, its transitions and its persistence, with no new route or event.
- **Requirements:** R9, R10, R14, R15, R16, R17, R23, R24
- **Diagram steps:** none
- **Skill:** none
- **Files:** `services/booking-service/src/{domain,platform/port.rs,adapter/repository,adapter/http/dto.rs}`, `services/booking-service/src/adapter/http/handlers.rs`, `services/booking-service/tests/integration_repository.rs`
- **Done when:**
  - [ ] each transition and refusal has a unit test
  - [ ] the total is rounded down and ignores the discount of a cancelled booking
  - [ ] confirm refuses a pending discount, mapped to `409 discount pending`
  - [ ] `update_pricing` writes only the price and discount columns
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh integration booking`, `scripts/run-tests.sh component booking`
- **Out of scope:** routes and events (T13, T14)

## T13 — Request and withdraw a booking discount

- **Goal:** The owner can ask for and remove a discount.
- **Requirements:** R9, R10, R16, R17, R22, R23
- **Diagram steps:** D4.1–D4.4, D5.1–D5.12, D7.1–D7.4, D8.3
- **Skill:** `/new-rust-api-endpoint`
- **Files:** `services/booking-service/src/{domain/events.rs,usecase,adapter/http,app.rs}`, `services/booking-service/tests/`, `docs/openapi/booking-service.yaml`, `docs/curl-examples.md`
- **Done when:**
  - [ ] `POST` writes the pending discount and `StarRedemptionRequested` in one transaction
  - [ ] `DELETE` writes `StarRedemptionWithdrawn` only for a pending or applied discount
  - [ ] `DELETE` on another user's booking is 404 and on a booking not held is 409, with nothing written
  - [ ] the field names of both new events are asserted
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh component booking`
- **Out of scope:** consuming the answer (T14)

## T14 — Decide an answer to a discount request in booking-service

- **Goal:** booking-service can decide a membership answer for a pending discount; nothing consumes it yet.
- **Requirements:** R14, R15, R24
- **Diagram steps:** D4.9–D4.10, D6.6
- **Skill:** `/new-rust-api-endpoint`
- **Files:** `services/booking-service/src/{domain,usecase}`
- **Done when:**
  - [ ] a matching answer applies the percent or records the reason, a stale one changes nothing
  - [ ] a percent outside 0 to 100 and an answer for another owner are permanent errors
  - [ ] rejection reasons are a closed set of five
- **Verify:** `scripts/run-tests.sh unit booking`
- **Out of scope:** the consumer and wiring (T14b), the pact (T14c)

## T14b — Consume the membership answers

- **Goal:** booking-service consumes `StarsRedeemed` and `StarRedemptionRejected` from `membership.events` and runs the use cases.
- **Requirements:** R14, R15, R24
- **Diagram steps:** D4.8, D6.5, D9.6
- **Skill:** `/new-rust-api-endpoint`
- **Files:** `services/booking-service/src/{adapter/messaging/kafka,main.rs,app.rs}`, `services/booking-service/tests/`, `docker-compose.yml` (`KAFKA_MEMBERSHIP_EVENTS_TOPIC` on booking-service)
- **Done when:**
  - [ ] one consumer group per answer type reads `membership.events` and dead-letters poison to `membership.events.dlq`
  - [ ] component tests: answer applied, rejected, stale after confirm, after withdrawal and after expiry
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh component booking`
- **Out of scope:** pacts and the out-of-process journey (T14c)

## T14c — Pin and prove the membership answers end to end

- **Goal:** the two answers are pinned as message pacts and one run through the binary proves the consumer.
- **Requirements:** R24
- **Diagram steps:** D4.8, D6.5
- **Skill:** none
- **Files:** `services/booking-service/tests/`, `services/booking-service/pacts/`
- **Done when:**
  - [ ] message pacts exist for `StarsRedeemed` and `StarRedemptionRejected`
  - [ ] the out-of-process test consumes an answer from real Kafka
- **Verify:** `scripts/run-tests.sh component booking`, `scripts/run-tests.sh contract booking`
- **Out of scope:** user-service

## T15 — Show membership on the profile page

- **Goal:** The buyer sees tier, balance, progress and history.
- **Requirements:** R20
- **Diagram steps:** D3.1–D3.6
- **Skill:** none
- **Files:** `web/src/features/membership/`, `web/src/app/pages/ProfilePage.tsx`
- **Done when:**
  - [ ] loading, empty, error and paginated history states render
  - [ ] the import boundaries and the bundle limit hold
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run check:bundle`
- **Out of scope:** the booking page (T16)

## T16 — Spend stars on the booking page

- **Goal:** The buyer sees the price of a held booking and applies or removes stars.
- **Requirements:** R21
- **Diagram steps:** D4.1–D4.4, D4.10–D4.11, D5.1–D5.8, D6.5–D6.6, D7.1–D7.3
- **Skill:** none
- **Files:** `web/src/app/pages/BookingPage.tsx`, `web/src/app/pages/booking/`, `web/src/features/{bookings,membership}/`
- **Done when:**
  - [ ] choices are limited to the balance and the tier's largest discount
  - [ ] confirm is disabled while pending, and the buyer can remove a pending discount
  - [ ] rejection reasons and 409 answers show readable messages
- **Verify:** in `web/`: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run check:bundle`
- **Out of scope:** the end-to-end flow (T17)

## T17 — Cover the discount flow end to end

- **Goal:** One browser flow proves the services agree.
- **Requirements:** R21
- **Diagram steps:** D4.1–D4.11, D7.1–D7.9
- **Skill:** none
- **Files:** `web/e2e/`, `scripts/run-web-e2e.sh`
- **Done when:**
  - [ ] the flow earns stars on one event's booking and applies them to the next
  - [ ] removing the discount returns the stars shown on the profile
- **Verify:** `scripts/run-web-e2e.sh`
- **Out of scope:** load or stress tests

## Change log

Changes after approval. Splitting a task or adding a fix task is recorded here; a change to a
requirement or a diagram needs a new approval through `/epic` and `/epic-run`.

- 2026-12-09: T9 split into T9 (consumer adapter), T9b (Kafka integration tier), T9c (wiring, compose, component tests) and T9d (message pacts), because the work was estimated at about 1,100 changed lines. No requirement or diagram changes. T10 now depends on T9c, so T10 is wave 7, T11 and T14 wave 8, T16 wave 9 and T17 wave 10.

- 2026-12-09: T10 split into T10 (redemption records and events), T10b (the decision use case), T10c (consumer, publish and compose topic) and T10d (pact, saga doc and CLAUDE.md), because the work was estimated at about 1,300 changed lines. No requirement or diagram changes. T11 and T14 now depend on T10c, so T10 is wave 7, T10b wave 8, T10c wave 9, T10d, T11 and T14 wave 10, T16 wave 11 and T17 wave 12.
- 2026-12-09: T14 no longer waits for T10c: it consumes the `membership.events` contract written in design.md, not user-service code, so it depends on T13 only (wave 5) and runs beside T10c. It adds `KAFKA_MEMBERSHIP_EVENTS_TOPIC` for booking-service in `docker-compose.yml`; T10c owns the `membership.events` topic in `kafka-init`. No requirement or diagram changes.
- 2026-12-09: T14 split into T14 (domain types and the two use cases), T14b (consumers, wiring, compose env, in-process component tests) and T14c (out-of-process test, pacts), because the built work was about 1,060 changed lines. T16 now depends on T14b. No requirement or diagram changes.
