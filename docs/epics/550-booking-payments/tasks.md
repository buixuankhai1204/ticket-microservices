# Tasks: Pay for bookings with VNPay, Stripe cards and Visa

Epic: [epic.md](epic.md) · Design: [design.md](design.md)

## Plan

| ID | Title | Service | Kind | Depends on | Wave | Size | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|
| T1 | Scaffold payment-service and its infrastructure | payment-service | infra | — | 1 | L | scalability-reviewer, security-reviewer, api-contract-reviewer | #552 |
| T2 | Add the checkout mark to bookings | booking-service | migration | — | 1 | S | migration-reviewer | #553 |
| T3 | Start checkout with BookingPaymentRequested | booking-service | saga-step | T2 | 2 | M | saga-consistency-reviewer, api-contract-reviewer, concurrency-reviewer | #554 |
| T4 | Confirm a held booking from PaymentSucceeded | booking-service | consumer | T1, T3 | 3 | M | saga-consistency-reviewer, concurrency-reviewer, api-contract-reviewer | #555 |
| T5 | Record payable attempts and cancel them on BookingCancelled | payment-service | consumer | T1 | 2 | L | saga-consistency-reviewer, migration-reviewer, concurrency-reviewer, security-reviewer | #556 |
| T6 | Add the provider port, the VNPay adapter and the stub page | payment-service | endpoint | T1 | 2 | L | security-reviewer | #557 |
| T7 | Add the Stripe card adapter | payment-service | endpoint | T6 | 3 | M | security-reviewer | #558 |
| T8 | Create and read payments | payment-service | endpoint | T5, T6, T7 | 4 | M | security-reviewer, api-contract-reviewer, concurrency-reviewer | #559 |
| T9 | Settle payments from provider webhooks | payment-service | saga-step | T8 | 5 | L | saga-consistency-reviewer, security-reviewer, concurrency-reviewer, api-contract-reviewer | #560 |
| T10 | Refund paid attempts of cancelled bookings | payment-service | job | T9 | 6 | M | concurrency-reviewer, security-reviewer | #561 |
| T11 | Reconcile payments stuck pending | payment-service | job | T10 | 7 | M | concurrency-reviewer | #562 |
| T12 | Add the payment step to the booking page | web | web | T4, T9 | 6 | M | — | #563 |

Every task also gets the `verifier` and `code-reviewer`, and the `diagram-conformance-reviewer`
when it cites diagram steps.

```mermaid
flowchart LR
    T2 --> T3
    T1 --> T4
    T3 --> T4
    T1 --> T5
    T1 --> T6
    T6 --> T7
    T5 --> T8
    T6 --> T8
    T7 --> T8
    T8 --> T9
    T9 --> T10
    T10 --> T11
    T4 --> T12
    T9 --> T12
```

T3 ships dormant: every `booking.events` consumer skips an unknown event type (design, Rollout). T4
depends on T3 because both change booking-service's error type and HTTP mapping, and on T1 because the
compose environment for booking-service (`PAYMENTS_ENABLED`, consumer settings) is set there. T10 and T11
follow T9 because they share its repository methods and `cmd/main.go`. T8 owns the provider factory that
selects `vnpay`, `stripe` or `stub` by method and `PAYMENT_PROVIDER_MODE`, so it follows T7. T1, T5 and T6 are
sized L and are accepted over about 400 lines: the 12-task cap forbids splitting them, and each has no
natural seam that merges alone.

## T1 — Scaffold payment-service and its infrastructure

- **Goal:** a healthy `payment-service` runs in compose behind Kong with its own database, topics and outbox connector, and the test runner knows it.
- **Requirements:** R17, R20
- **Diagram steps:** D1.9, D3.2–D3.3
- **Skill:** `/new-go-service`
- **Files:** `services/payment-service/**` (scaffold, `CLAUDE.md`, `README.md`, `tests/` with the `component`, `integration` and `e2e` build tags and `main_test.go` as in `event-service`), `docker-compose.yml`, `kong/kong.yml`, `debezium/payment-service-outbox.json`, `scripts/ticket-env.json`, `scripts/run-tests.sh`, Prometheus config, `.env.example`, `docs/running-locally.md`, `docs/sagas/README.md`, root `CLAUDE.md` service table
- **Done when:**
  - [ ] `payment-service` serves `/healthz`, `/readyz` and `/metrics` on container port 8087 with the request-id access log, published on `127.0.0.1:8088`, with `postgres-payment` on `127.0.0.1:5438`; both ports are in `scripts/ticket-env.json` `ports` and `db_ports` and clash with no other entry
  - [ ] `payment.events` and `payment.events.dlq` are created by `kafka-init`, `payment-service-outbox.json` follows the other connectors and the database is in `OUTBOX_DATABASES`
  - [ ] `kong.yml` has `payment-routes` (JWT, 60/min) and `payment-webhook-routes` (no JWT, 300/min, `limit_by: ip`), both `strip_path: false`, and `ticket-env.json` lists the service, database and connector
  - [ ] `scripts/run-tests.sh` accepts the target `payment` and lists `payment-service` in `go_services`
  - [ ] booking-service's compose environment carries `PAYMENTS_ENABLED=false` and the `payment.events` consumer settings
  - [ ] configuration reads provider secrets from env, and a unit test shows no secret or signature in a request log line
  - [ ] with `PAYMENT_PROVIDER_MODE=stub` and `PAYMENT_ENV=production` startup fails with a clear error
- **Verify:** `scripts/run-tests.sh unit payment`, `python3 scripts/ticket-env.py plan --services payment`
- **Evidence:** `GET /healthz 200`, `GET /api/v1/payments 401`
- **Environment:** services: payment
- **Out of scope:** payment tables (T5), any payments handler (T8).

## T2 — Add the checkout mark to bookings

- **Goal:** bookings can record that checkout started, without disturbing the running version.
- **Requirements:** R1, R3
- **Diagram steps:** D1.2
- **Skill:** `/new-migration`
- **Files:** `services/booking-service/migrations/<timestamp>_add_booking_payment_requested_at.sql`
- **Done when:**
  - [ ] the file adds nullable `bookings.payment_requested_at TIMESTAMPTZ` and nothing else, with a documented down path
- **Verify:** `scripts/run-tests.sh integration booking`
- **Evidence:** `none` (a migration shows no behaviour)
- **Environment:** none
- **Out of scope:** code that reads the column (T3).

## T3 — Start checkout with BookingPaymentRequested

- **Goal:** the owner of a held booking starts checkout and the frozen amount is published, and the booking says whether payment is required.
- **Requirements:** R1, R2, R3, R12
- **Diagram steps:** D1.1–D1.4, D9.3–D9.4
- **Skill:** `/new-rust-api-endpoint` (`http:POST:/api/v1/bookings/{id}/checkout`, `publish:BookingPaymentRequested:booking`)
- **Files:** `services/booking-service/src/domain/{entities,events,errors}.rs`, `usecase/checkout_booking.rs`, `usecase/request_discount.rs`, `adapter/repository/postgres.rs`, `adapter/http/{handlers,routes,dto,openapi}.rs`, `src/main.rs` (reads `PAYMENTS_ENABLED`), `src/app.rs`, `src/usecase/mod.rs`, `docs/sagas/booking-payment.md`
- **Done when:**
  - [ ] `Booking::checkout(now)` returns the payable `total_minor` or refuses a booking that is not held, is expired, has a pending discount, has no amount above zero, or whose event is closed
  - [ ] the use case locks the booking, sets `payment_requested_at`, writes `BookingPaymentRequested` to the outbox in the same transaction and commits once, with no non-DB work inside it
  - [ ] the route answers 202, 404 for another user's booking and 409 for the refusals, with a fixed 5xx message
  - [ ] `POST /api/v1/bookings/{id}/discount` answers 409 once `payment_requested_at` is set
  - [ ] the booking response carries `payment_required` (true while `PAYMENTS_ENABLED` and the booking has an amount above zero) through the one response mapper
  - [ ] `docs/sagas/booking-payment.md` carries the design's events, failure map, compensation map, reaper policy and infra delta
- **Verify:** `cargo clippy -- -D warnings`, `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh component booking`
- **Evidence:** `POST /api/v1/bookings/{id}/checkout 202`, `POST /api/v1/bookings/{id}/checkout 409`, `POST /api/v1/bookings/{id}/checkout 404`, `POST /api/v1/bookings/{id}/discount 409`
- **Environment:** services: booking
- **Out of scope:** the payment-service side (T5), gating confirm (T4).

## T4 — Confirm a held booking from PaymentSucceeded

- **Goal:** booking-service confirms a held booking when payment succeeds and refuses a plain confirm for payable bookings when payments are on.
- **Requirements:** R11, R12
- **Diagram steps:** D2.5–D2.7, D9.1–D9.2
- **Skill:** `/new-rust-api-endpoint` (`consume:PaymentSucceeded:payment.events`)
- **Files:** `services/booking-service/src/usecase/confirm_from_payment.rs`, `usecase/confirm_booking.rs`, `domain/errors.rs`, `adapter/http/handlers.rs`, `adapter/messaging/kafka/*`, `src/main.rs`, `src/app.rs`, `src/usecase/mod.rs`
- **Done when:**
  - [ ] the consumer group `booking-service-PaymentSucceeded` (with `KAFKA_GROUP_SUFFIX`) reads `payment.events`, skips other event types, checks `processed_events` on the same transaction and DLQs poison messages by SQLSTATE class
  - [ ] a held, unexpired booking with a settled discount and an open event becomes `confirmed` with `BookingConfirmed` in the outbox; any other state, including a held but expired booking, changes nothing and still commits the offset
  - [ ] with `PAYMENTS_ENABLED=true`, `POST /api/v1/bookings/{id}/confirm` on a booking with `total_minor > 0` answers 409 `payment_required`; with the flag off or a free booking it behaves as today
- **Verify:** `scripts/run-tests.sh unit booking`, `scripts/run-tests.sh integration booking`, `scripts/run-tests.sh component booking`
- **Evidence:** `POST /api/v1/bookings/{id}/confirm 409`, `POST /api/v1/bookings/{id}/confirm 200` (the consumer is shown by a PaymentSucceeded event injected into the payment events topic, since no publisher exists until T9, then `GET /api/v1/bookings/{id} 200`), and the same event for an expired hold leaves `GET /api/v1/bookings/{id} 200` still held (the no-op branch)
- **Environment:** services: booking
- **Out of scope:** publishing `PaymentSucceeded` (T9).

## T5 — Record payable attempts and cancel them on BookingCancelled

- **Goal:** payment-service owns its schema, turns each checkout request into one payable attempt, and cancels or marks for refund when the booking is cancelled.
- **Requirements:** R4, R13
- **Diagram steps:** D1.5–D1.6, D5.1–D5.5
- **Skill:** `/new-go-api-endpoint` (`consume:BookingPaymentRequested:booking.events`, `consume:BookingCancelled:booking.events`) and `/new-migration`
- **Files:** `services/payment-service/migrations/<timestamp>_create_payments.sql`, `_create_outbox_events.sql`, `_create_processed_events.sql`, `internal/domain/payment.go`, `internal/platform/port/repository.go`, `internal/usecase/{record_payable,cancel_for_booking}.go`, `internal/adapter/repository/postgres/payment_repository.go`, `internal/adapter/messaging/kafka/*`, `cmd/main.go` (consumers only)
- **Done when:**
  - [ ] `payments` has the columns, `CHECK`s, `UNIQUE (booking_id, attempt)`, the partial unique index and the indexes from design.md; `outbox_events` and `processed_events` match the canonical shapes
  - [ ] two consumer groups (`payment-service-BookingPaymentRequested`, `payment-service-BookingCancelled`, each with `KAFKA_GROUP_SUFFIX`) read `booking.events`, each skipping other types, DLQ poison messages and classify repository errors by SQLSTATE
  - [ ] `RecordPayable` inserts attempt 1 `payable` with `ON CONFLICT DO NOTHING`; a redelivery or a tombstone leaves one row
  - [ ] `CancelForBooking` cancels `payable`, `pending` and `failed` attempts with `failure_reason=booking_cancelled`, sets `refund_status=pending` on a `succeeded` one, and inserts a `cancelled` amount 0 tombstone when none exists, idempotently on the event id
- **Verify:** `go build ./... && go vet ./...`, `scripts/run-tests.sh unit payment`, `scripts/run-tests.sh integration payment`
- **Evidence:** `none` (consumers, shown by T8's list call and T10's refund evidence)
- **Environment:** none
- **Out of scope:** the refund call (T10), late success handling (T9).

## T6 — Add the provider port, the VNPay adapter and the stub page

- **Goal:** a pure `PaymentProvider` port with a VNPay adapter, and a stub adapter with a hosted stub page.
- **Requirements:** R7, R17, R21
- **Diagram steps:** D1.10, D2.1, D8.1–D8.2
- **Skill:** `/new-go-api-endpoint` (`http:GET:/api/v1/payment-webhooks/stub/{id}`)
- **Files:** `services/payment-service/internal/domain/provider.go`, `internal/adapter/provider/{vnpay,stub}/*`, `internal/adapter/http/stub_page.go`, `internal/adapter/http/router.go` (registers the stub route), `internal/app/app.go` (constructs the providers from config), `internal/app/config.go`, `.env.example`; T6 leaves `cmd/main.go` to T5
- **Done when:**
  - [ ] the port names no infra type and has `CreateSession`, `ExpireSession`, `ParseWebhook`, `QueryStatus` and `Refund`
  - [ ] VNPay builds the redirect URL with sorted params, HMAC-SHA512, amount x 100 and `vnp_ExpireDate`, and `ParseWebhook` rejects a bad signature or an amount that differs, returning the key `vnp_TxnRef` plus `vnp_TransactionNo`
  - [ ] VNPay `QueryStatus` and `Refund` call the sandbox API with a timeout, capped retry and a circuit breaker, mapped to transient or permanent errors
  - [ ] the stub provider supports `succeed`, `fail`, `expire` and a forced create failure, and `GET /api/v1/payment-webhooks/stub/{id}` serves a page with signed outcome buttons only in stub mode (404 otherwise)
  - [ ] adapter tests run against an in-process stub server and a known signature vector
- **Verify:** `go build ./... && go vet ./...`, `scripts/run-tests.sh unit payment`, `scripts/run-tests.sh integration payment`, `scripts/run-tests.sh component payment`
- **Evidence:** `GET /api/v1/payment-webhooks/stub/{id} 200`, `GET /api/v1/payment-webhooks/stub/{id} 404` (stub mode off)
- **Environment:** services: payment
- **Out of scope:** Stripe (T7), the webhook that settles (T9).

## T7 — Add the Stripe card adapter

- **Goal:** a Stripe Checkout adapter behind the same port, so Visa and other cards can be paid.
- **Requirements:** R8, R17
- **Diagram steps:** D3.3–D3.4, D4.13, D6.2
- **Skill:** `/new-go-api-endpoint`
- **Files:** `services/payment-service/internal/adapter/provider/stripe/*`, `internal/app/config.go`, `.env.example`
- **Done when:**
  - [ ] `CreateSession` posts a Checkout Session with `Idempotency-Key` equal to the payment id and the amount in the zero-decimal currency, and returns the hosted URL and session id
  - [ ] `ParseWebhook` checks `Stripe-Signature` with a timestamp tolerance and a constant-time compare over the raw body, returning the Stripe event id
  - [ ] `ExpireSession`, `QueryStatus` (a missing `provider_ref` is `expired`) and `Refund` use the same timeout, retry and breaker as T6
  - [ ] tests run against an in-process stub of the Stripe API with recorded request shapes, never the network
- **Verify:** `go build ./... && go vet ./...`, `scripts/run-tests.sh unit payment`, `scripts/run-tests.sh integration payment`
- **Evidence:** `none` (adapter without a route, T9 shows it)
- **Environment:** none
- **Out of scope:** HTTP handlers.

## T8 — Create and read payments

- **Goal:** the owner creates a payment for a payable booking, retries after a failure, and reads it.
- **Requirements:** R5, R6, R20
- **Diagram steps:** D1.7–D1.12, D3.1–D3.9, D4.9–D4.16
- **Skill:** `/new-go-api-endpoint` (`http:POST:/api/v1/payments`, `http:GET:/api/v1/payments/{id}`, `http:GET:/api/v1/payments`)
- **Files:** `services/payment-service/internal/usecase/{create_payment,get_payment,list_payments}.go`, `internal/adapter/http/payment_handlers.go`, `internal/adapter/http/router.go`, `internal/adapter/provider/factory.go` (selects the adapter by method and `PAYMENT_PROVIDER_MODE`), repository methods, swagger docs, `cmd/main.go`
- **Done when:**
  - [ ] `CreatePayment` moves the payable attempt to `pending` (or cancels an older attempt and inserts n+1) in one transaction with `session_expires_at` equal to the hold expiry, calls the provider after commit, then stores `provider_ref`; a provider failure marks the attempt `failed` with `provider_unavailable` and answers 502; a superseded Stripe session is expired best effort after commit
  - [ ] unknown method 400, no payable record or another user's booking 404, an already succeeded attempt, a cancelled booking (attempts cancelled with `booking_cancelled`) or a passed hold expiry 409, and no provider call in any refusal
  - [ ] `GET /api/v1/payments/{id}` and the list are owner-only (404 otherwise); the list is paginated with the envelope and a `booking_id` filter
  - [ ] one `ToPaymentResponse` mapper, ids are UUIDs, no provider payload in the response
- **Verify:** `go build ./... && go vet ./...`, `scripts/run-tests.sh unit payment`, `scripts/run-tests.sh component payment`
- **Evidence:** `POST /api/v1/payments 201`, `POST /api/v1/payments 400`, `POST /api/v1/payments 404`, `POST /api/v1/payments 409` (once for a paid booking, once for a cancelled one), `POST /api/v1/payments 502`, `GET /api/v1/payments/{id} 200`, `GET /api/v1/payments 200`
- **Environment:** services: payment, booking
- **Out of scope:** webhooks (T9).

## T9 — Settle payments from provider webhooks

- **Goal:** a verified VNPay IPN, Stripe webhook or stub outcome settles the payment and publishes `PaymentSucceeded`, and late successes are refunded.
- **Requirements:** R7, R8, R9, R10, R14, R20, R21
- **Diagram steps:** D2.1–D2.4, D3.11–D3.14, D4.1–D4.8, D8.3–D8.6
- **Skill:** `/new-go-api-endpoint` (`http:GET:/api/v1/payment-webhooks/vnpay`, `http:POST:/api/v1/payment-webhooks/stripe`, `http:POST:/api/v1/payment-webhooks/stub`, `publish:PaymentSucceeded:payment`)
- **Files:** `services/payment-service/internal/usecase/handle_provider_event.go`, `internal/adapter/http/webhook*.go`, `internal/adapter/http/router.go`, `internal/app/app.go`, repository methods, `cmd/main.go`
- **Done when:**
  - [ ] the signature is verified over the raw body or query before any database read, and a bad signature, unknown payment or differing amount answers 400 (VNPay `RspCode 97`, `01`, `04`) with no write
  - [ ] success writes `succeeded` and the `PaymentSucceeded` outbox row in one transaction, using `processed_events` on the provider event key; a replay changes nothing and answers 200 (Stripe) or `RspCode 02` (VNPay)
  - [ ] failed or expired outcomes write `failed` with a reason and publish nothing
  - [ ] a success for a `cancelled` attempt (booking cancel or supersession) is stored `succeeded` with `refund_status=pending` and no event; so is one for a `failed` attempt while the booking is cancelled or another attempt is `pending` or `succeeded`; any other `failed` attempt settles as a normal success
  - [ ] the orderings of success, cancellation and webhook each end `succeeded` with a confirmed booking, or `cancelled` or `refunded`
  - [ ] `POST /api/v1/payment-webhooks/stub` settles through the same use case and redirects to `PAYMENT_RETURN_URL`
- **Verify:** `go build ./... && go vet ./...`, `scripts/run-tests.sh unit payment`, `scripts/run-tests.sh integration payment`, `scripts/run-tests.sh component payment`, `scripts/run-tests.sh e2e payment`
- **Evidence:** `GET /api/v1/payment-webhooks/vnpay 200`, `POST /api/v1/payment-webhooks/stripe 200`, `POST /api/v1/payment-webhooks/stripe 400`, `GET /api/v1/payment-webhooks/vnpay 200` with RspCode 97, 01, 04 and 02 for the bad signature, unknown payment, amount mismatch and replay, `POST /api/v1/payment-webhooks/stub 303` for success and for the failed outcome, `POST /api/v1/payment-webhooks/stub 400`, `GET /api/v1/payments/{id} 200` for a late success marked for refund, `GET /api/v1/bookings/{id} 200`
- **Environment:** services: payment, booking
- **Out of scope:** reconciliation (T11), the refund call (T10).

## T10 — Refund paid attempts of cancelled bookings

- **Goal:** a cancelled booking never keeps a customer's money.
- **Requirements:** R15
- **Diagram steps:** D6.1–D6.8
- **Skill:** `/new-go-api-endpoint`
- **Files:** `services/payment-service/internal/usecase/run_refunds.go`, the refund job wiring, repository claim methods, alerts and gauges
- **Done when:**
  - [ ] the job holds `pg_try_advisory_lock`, returns `refunding` rows older than five minutes to `pending`, claims due rows with `FOR UPDATE SKIP LOCKED`, and calls the provider outside any transaction with the payment id as idempotency key
  - [ ] success records `refunded` with `refund_ref`; a transient provider failure backs off and retries; a permanent rejection or exhausted attempts sets `failed`
  - [ ] the failed-refund gauge and its alert rule exist
- **Verify:** `go build ./... && go vet ./...`, `scripts/run-tests.sh unit payment`, `scripts/run-tests.sh integration payment`
- **Evidence:** `GET /api/v1/payments/{id} 200` three times: refunded after a paid booking is cancelled, back to pending with a count after a stubbed 503, and failed after a stubbed permanent rejection
- **Environment:** services: payment, booking
- **Out of scope:** partial refunds, refund fees.

## T11 — Reconcile payments stuck pending

- **Goal:** a lost webhook never leaves a payment pending forever.
- **Requirements:** R16
- **Diagram steps:** D7.1–D7.6
- **Skill:** `/new-go-api-endpoint`
- **Files:** `services/payment-service/internal/usecase/reconcile_pending.go`, the job wiring, repository claim methods, gauge and alert
- **Done when:**
  - [ ] the job holds `pg_try_advisory_lock`, claims pending rows past `session_expires_at` with `SKIP LOCKED`, and queries the provider outside any transaction
  - [ ] paid settles through `HandleProviderEvent` from T9 and publishes `PaymentSucceeded`; failed, no transaction or no `provider_ref` marks `expired` (an open Stripe session is expired first); unreachable backs off
  - [ ] the pending-too-long gauge and its alert exist
- **Verify:** `go build ./... && go vet ./...`, `scripts/run-tests.sh unit payment`, `scripts/run-tests.sh integration payment`
- **Evidence:** `GET /api/v1/payments/{id} 200` three times: an attempt past its expiry settled succeeded, settled expired, and still pending with a retry count while the provider stub is unreachable
- **Environment:** services: payment, booking
- **Out of scope:** webhook handling (T9).

## T12 — Add the payment step to the booking page

- **Goal:** the customer pays from the booking page and sees the ticket.
- **Requirements:** R18, R19
- **Diagram steps:** D1.1, D1.7–D1.12, D2.8–D2.12, D4.9–D4.14, D9.1–D9.2
- **Skill:** none
- **Files:** `web/src/features/bookings/**`, `web/src/features/payments/**`, `web/src/app/App.tsx`, `web/e2e/*`, `scripts/run-web-e2e.sh` (adds `payment` to its services and sets `PAYMENT_PROVIDER_MODE=stub` and `PAYMENTS_ENABLED=true`)
- **Done when:**
  - [ ] when the booking says `payment_required` the page calls checkout, lists the attempts until the payable one appears (timeout state after 10 s), and offers VNPay and Card
  - [ ] the chosen method redirects to `redirect_url`; `/payments/return` polls the payment and the booking and shows the ticket stub once `confirmed`
  - [ ] a failed, cancelled or expired payment shows its reason and a pay-again button while the hold lasts; an expired hold shows the expiry
  - [ ] when `payment_required` is false (a free booking with amount 0) the old confirm button shows
  - [ ] vitest tests cover the wait, timeout, failed, expired and flag-off states; a Playwright flow runs against the stub page; `npm run lint`, `typecheck`, `format:check` and `build` pass
- **Verify:** `npm run build`, `npm run lint`, `npm run typecheck`, `npm run format:check`, `scripts/run-web-e2e.sh`
- **Evidence:** `payment-method-step`, `payment-wait-timeout`, `payment-stub-page`, `payment-return-confirmed`, `payment-loading`, `payment-cancelled-by-customer`, `payment-failed-retry`, `payment-hold-expired`, `confirm-button-free-booking`
- **Environment:** services: web, user, event, booking, payment
- **Out of scope:** admin payment screens, saved cards.

## Change log

Changes after approval. Splitting a task or adding a fix task is recorded here; a change to a
requirement or a diagram needs a new approval through `/epic` and `/epic-run`.

- 2026-12-22: added `T0-fix` (booking-service, test-only, no requirement or diagram change). `integration_kafka` fails intermittently with an rdkafka `DestroyBroker` metadata error on `fetch_watermarks`, on the base commit too, so no task in booking-service can pass its Verify list. T0-fix makes the test helper retry the metadata fetch. It merges before T2 is re-verified.
- 2026-12-22: the user approved, in chat, a refinement of design.md D2.2, D3.12, D4 and D8.4 and the prose after D4 so the diagrams match the webhook code (signature check first, a read-only payment lookup for the amount check, then a write transaction that takes the per-booking lock; ignored events and VNPay RspCode replies described). No step numbers, requirements or routes change.
- 2026-12-22: T9 Done-when and R9 say a rejected webhook "answers 400 (VNPay RspCode 97, 01, 04)": it is read as HTTP 400 for Stripe and the stub and, for VNPay, as its 97, 01 and 04 `RspCode` replies on HTTP 200, which is VNPay's protocol and what the design API table lists; 503 (provider not configured) and a fixed-message 500 (transient failure, so the provider redelivers) are added to the same refinement. Covered by the user's chat approval above; no requirement text changes.
- 2026-12-22: T9 settlement also stores a paid outcome on a `pending` attempt as a refund (no event) when another attempt of the booking already succeeded: a deliberate safety extension of R14 that is unreachable through the API today and protects against a double charge. design.md API and failure tables now list the webhook 503 and 500 responses. Recorded here so the PR and tasks agree; no requirement text changes.
- 2026-12-22: notes carried into the briefs of later tasks (no change to requirements, diagrams or Done-when): a success on a locally expired attempt must be settled through the D4 late-success arm and tested (T9); `ExpireSession` for VNPay returns `ErrNotSupported` and callers treat it as a no-op (T8, T9, T11); the reconcile job (T11) backs off on a transient error for unmapped VNPay statuses and does not poll them forever; evidence scenarios and tests use no password literals (GitGuardian blocks merges on them).
- 2026-12-22: T1 Evidence keeps `GET /healthz 200`. Kong has no `/healthz` route, so that probe runs against the service's published port (`E2E_BASE_URL=http://127.0.0.1:8088`) from its own scenario file; the 401 runs through Kong. Neither the requirements nor the diagrams change.
- 2026-12-23: the user approved, in chat, a change to design.md D5.3: cancelling a booking also gives its `expired` attempts `failure_reason=booking_cancelled` without changing their status, so a late paid result is refunded and no `PaymentSucceeded` is published. The R13 integration expectation for an expired attempt changes with it. T11 also adds the nullable column `payments.provider_created_at` (the create time signed into the VNPay session), which design.md's data section does not list.
- 2026-12-23: added `T13-fix` (#586) for integration review findings. No requirement or diagram change.
- 2026-12-23: the user approved, in chat, closing the lost-webhook refund gap: R16 and D7 now also cover `cancelled` and `expired` attempts that have a provider session (T14-fix, #587), and drawing the paths the code already takes but D1, D3, D4, D6, D7 and D9 did not show (T15-fix, #588).
- 2026-12-23: the user approved, in chat, raising the `/api/v1/payments` rate limit from 60 to 300 requests a minute per IP (epic.md constraints and the design.md API table), because the web app's own polling nearly fills 60. T13-fix makes the change in kong.yml.
- 2026-12-23: orchestrator's reading of R14 in T14-fix, not a change: "another attempt is `succeeded`" means succeeded and not being refunded, so a refunded superseded payment never causes the customer's live payment to be refunded too.
- 2026-12-23: the user approved, in chat, hardening the stub default: R21 now also refuses stub mode unless `PAYMENT_ENV` is explicitly `development` or `test` (T16-fix, #592), after the second integration security review.
- 2026-12-23: the user approved, in chat, one more fix task after the two integration rounds: T17-fix (#594) makes the T4 and T11 evidence reproducible. No requirement or diagram change.

## T13-fix — Integration review fixes for payment-service

- **Goal:** close the code findings of the epic integration reviews.
- **Requirements:** R15, R18 (and design.md Observability)
- **Skill:** `/new-go-api-endpoint`
- **Done when:**
  - [ ] the VNPay refund sends VNPay's own transaction number (stored at settlement, from the webhook and from the reconcile query), never the payment id; the optional field is omitted when unknown; a test covers it
  - [ ] the default `PAYMENT_RETURN_URL` (compose and `.env.example`) reaches the web route `/payments/return` with the default stack
  - [ ] the `payment-routes` rate limit does not cut off the web app's own polling; docs that state the limit match
  - [ ] the provider error-rate alert and the per-outcome provider counters from design.md Observability exist
- **Verify:** `go build ./... && go vet ./...`, `scripts/run-tests.sh unit payment`, `scripts/run-tests.sh integration payment`
- **Evidence:** `GET /api/v1/payment-webhooks/stub/{id} 200` and the 303 it posts to, whose Location is the web app's payment return page with the default settings
- **Environment:** services: payment, booking
- **Out of scope:** any change to requirements or diagrams (the reaper gap, the saga doc).

## T14-fix — Reconcile cancelled and expired attempts

- **Goal:** a paid booking whose webhook was lost is refunded even when the reaper cancels it first.
- **Requirements:** R16, R14
- **Diagram steps:** D7 (update it in this PR)
- **Skill:** `/new-go-api-endpoint`
- **Depends on:** T13-fix
- **Done when:**
  - [ ] the reconcile job also claims `cancelled` and `expired` attempts with a `provider_ref` that are past `session_expires_at` and have no final provider answer, under the same lock, claim and backoff rules
  - [ ] a paid answer settles through the existing late-success path (refund, or `PaymentSucceeded` when no conflict exists); a final unpaid answer stops further queries; unreachable or still pending backs off
  - [ ] D7 in design.md draws this, including the still-pending answer and the 50-try limit
- **Verify:** `go build ./... && go vet ./...`, `scripts/run-tests.sh unit payment`, `scripts/run-tests.sh integration payment`
- **Evidence:** `GET /api/v1/payments/{id} 200` for a cancelled attempt the provider reports paid, ending succeeded with a refund due
- **Environment:** services: payment, booking
- **Out of scope:** booking-service.

## T15-fix — Bring the diagrams and saga doc up to the built code

- **Goal:** design.md and docs/sagas match what is built.
- **Diagram steps:** D1, D3, D4, D6, D9 (draw only what the code does today)
- **Skill:** `sequence-diagrams`
- **Depends on:** T14-fix
- **Done when:**
  - [ ] the branches listed in the integration diagram report are drawn
  - [ ] `docs/sagas/booking-payment.md` matches design.md, has no `(planned)` markers and says implemented; `docs/sagas/README.md` is current; `(planned)` markers in design.md are removed
  - [ ] `scripts/check-diagrams.py --mode conform` passes
- **Verify:** `python3 scripts/check-diagrams.py`
- **Evidence:** none (docs)
- **Environment:** none
- **Out of scope:** code.

## T16-fix — Refuse the stub provider unless the environment is stated

- **Goal:** a deployment that never sets `PAYMENT_ENV` cannot run the stub provider.
- **Requirements:** R21
- **Skill:** `/new-go-api-endpoint`
- **Done when:**
  - [ ] payment-service refuses to start in stub mode unless `PAYMENT_ENV` is explicitly `development` or `test`; unset, empty or any other value refuses, as `production` does; a test covers each case
  - [ ] compose, ticket environments, test and e2e scripts still start the stub; `.env.example`, docs and design.md state the rule
- **Verify:** `go build ./... && go vet ./...`, `scripts/run-tests.sh unit payment`, `scripts/run-tests.sh component payment`
- **Evidence:** `GET /api/v1/payment-webhooks/stub/{id} 200` on the default local stack
- **Environment:** services: payment, booking
- **Out of scope:** authentication on the stub page.

## T17-fix — Make the T4 and T11 evidence reproducible

- **Goal:** the T4 and T11 evidence scenarios pass on a fresh ticket environment from a committed script.
- **Skill:** `testing`
- **Done when:**
  - [ ] evidence/T4 and evidence/T11 each have a committed run.sh that starts a fresh environment with every required --set and runs its scenarios (T11 has three)
  - [ ] each script passes twice in a row; any added wait step waits for a condition and no assertion is widened or removed
  - [ ] the recorded evidence is regenerated by those scripts
- **Verify:** both scripts, `python3 scripts/evidence.py check --epic 550-booking-payments`
- **Evidence:** the regenerated T4 and T11 files
- **Environment:** services: payment, booking
- **Out of scope:** product code.
