# Saga: booking-payment

> Status: **implemented**. The design is `docs/epics/550-booking-payments/design.md`. This file is the contract
> that `saga-consistency-reviewer` checks the code against.

## 1. Summary

`payment-service` owns payments and never calls `booking-service` over HTTP. When the owner of a held
booking starts checkout, `booking-service` freezes the amount, marks the booking and publishes
`BookingPaymentRequested` in one transaction. `payment-service` records a payable attempt, creates a hosted
provider session on request and settles it from the provider's webhook. It publishes `PaymentSucceeded`,
which `booking-service` turns into the existing confirm. A cancelled booking reaches `payment-service` as
the existing `BookingCancelled`, which cancels the open attempts or refunds a paid one.

The saga is choreography: `BookingRequested`, `SeatReserved`, `BookingHeld`, `BookingPaymentRequested`,
`PaymentSucceeded`, `BookingConfirmed` and the seat finalize, with three branches (seat taken, payment
failed, cancellation with refund). No orchestrator: `payment-service` is a leaf that reacts to two events
and emits one, and the booking row already is the saga state.

## 2. Participants and ordered steps

| Step | Service | Does | Event |
|---|---|---|---|
| 1 | booking-service | `POST /api/v1/bookings/{id}/checkout`: lock the booking, check it, set `payment_requested_at`, write the outbox row | `BookingPaymentRequested` |
| 2 | payment-service | records attempt 1 `payable`, idempotent on the event id | none |
| 3 | payment-service | `POST /api/v1/payments` creates the provider session | none |
| 4 | payment-service | provider webhook settles the attempt | `PaymentSucceeded` |
| 5 | booking-service | confirms a held booking | `BookingConfirmed` |
| 6 | payment-service | on `BookingCancelled`, cancels open attempts, refunds a paid one, or leaves a tombstone | none |

## 3. Event catalog

| Event | aggregate_type | Topic | Key | Producer | Consumer group(s) | Delivery | Payload |
|---|---|---|---|---|---|---|---|
| `BookingPaymentRequested` | `booking` | `booking.events` | `booking_id` | booking-service | `payment-service-BookingPaymentRequested` | at-least-once, idempotent on event id | `event_id, booking_id, user_id, ticketed_event_id, amount_minor, currency, hold_expires_at, occurred_at` |
| `BookingCancelled` (existing) | `booking` | `booking.events` | `booking_id` | booking-service | `payment-service-BookingCancelled` (new) | at-least-once | existing payload |
| `PaymentSucceeded` | `payment` | `payment.events` | `booking_id` | payment-service | `booking-service-PaymentSucceeded` | at-least-once, idempotent on event id | `event_id, payment_id, booking_id, user_id, amount_minor, currency, method, occurred_at` |

`amount_minor` is the booking total after any applied discount, frozen at checkout, in the platform
currency (`PAYMENT_CURRENCY`, default `VND`). `hold_expires_at` is the booking's hold expiry.

## 4. Sequence diagrams

### 4.D1 — Start checkout and create a VNPay session

```mermaid
sequenceDiagram
    autonumber
    participant W as web
    participant BS as booking-service
    participant BDB as booking DB
    participant K as Kafka
    participant PS as payment-service
    participant PDB as payment DB
    participant VP as VNPay payment provider

    W->>BS: POST /api/v1/bookings/{id}/checkout
    BS->>BDB: txn: SELECT booking FOR UPDATE → shared event-closure lock → when held and unexpired and event open and checkout not yet started and discount settled and amount above zero: payment_requested_at + outbox(BookingPaymentRequested)
    alt no such booking for this user
        BS-->>W: 404 Not Found
    else event cancelled, not held, hold expired, or checkout not yet started with a pending discount or no amount above zero
        BS-->>W: 409 Conflict, nothing written
    else checkout already started
        BS-->>W: 202 Accepted, nothing written
    else checkout starts
        BS-->>W: 202 Accepted
        Note over BDB,K: Debezium tails the WAL
        BS->>K: BookingPaymentRequested (booking.events, key=booking_id)
        K->>PS: BookingPaymentRequested
        PS->>PDB: txn: processed_events? → INSERT payments attempt 1 payable ON CONFLICT DO NOTHING
        W->>PS: GET /api/v1/payments?booking_id={id}
        PS-->>W: 200 OK {payable attempt}
        W->>PS: POST /api/v1/payments {booking_id, method vnpay}
        PS->>PDB: txn: booking advisory lock → payable attempt → pending, or cancel the older attempt and INSERT attempt n+1 pending
        Note over PS,VP: payment-service signs the VNPay URL itself, no network call
        PS->>PDB: txn: booking advisory lock → provider_ref and provider_created_at on the still pending attempt
        PS-->>W: 201 Created {id, status pending, redirect_url}
        W->>VP: browser redirect to the hosted page
    end
```

The consumer (step 9) runs a moment after the 202, so a `POST /api/v1/payments` straight away could find
no payable row. The web lists the attempts (step 10) until the payable one appears, for up to 10 s, then
posts (step 12). If the booking was cancelled first, step 9 meets the tombstone from D5 and inserts nothing.
Step 14 can also find the attempt no longer pending or fail, with the same answers as D3.7 to D3.11.

### 4.D2 — VNPay IPN succeeds and the booking is confirmed

```mermaid
sequenceDiagram
    autonumber
    participant W as web
    participant VP as VNPay payment provider
    participant PS as payment-service
    participant PDB as payment DB
    participant K as Kafka
    participant BS as booking-service
    participant BDB as booking DB

    VP->>PS: GET /api/v1/payment-webhooks/vnpay
    PS->>PDB: txn: after the HMAC check, a read-only payment lookup for the amount check, then in the write transaction the booking advisory lock → processed_events? → payments succeeded + outbox(PaymentSucceeded)
    PS-->>VP: 200 OK {RspCode 00}
    Note over PDB,K: Debezium tails the WAL
    PS->>K: PaymentSucceeded (payment.events, key=booking_id)
    K->>BS: PaymentSucceeded
    BS->>BDB: txn: processed_events? → SELECT booking FOR UPDATE → held and unexpired and discount settled and event open: confirmed + outbox(BookingConfirmed), any other state: no change
    BS->>K: BookingConfirmed (booking.events, key=booking_id)
    VP->>W: browser redirect to /payments/return
    W->>PS: GET /api/v1/payments/{id}
    PS-->>W: 200 OK {status succeeded}
    W->>BS: GET /api/v1/bookings/{id}
    BS-->>W: 200 OK {status confirmed}
```

Step 6 commits the offset in every case. A booking that is no longer confirmable (hold expired, event
closed) stays as it is, and the cancellation the reaper or the event closure writes reaches D5, which
refunds the payment. `BookingConfirmed` (step 7) is written only in the confirm case.

### 4.D3 — Stripe card payment succeeds, or the provider is down

```mermaid
sequenceDiagram
    autonumber
    participant W as web
    participant PS as payment-service
    participant PDB as payment DB
    participant SP as Stripe payment provider
    participant K as Kafka

    W->>PS: POST /api/v1/payments {booking_id, method card}
    PS->>PDB: txn: booking advisory lock → payable attempt → pending, session_expires_at = hold expiry
    PS->>SP: POST create Checkout Session with Idempotency-Key = payment id
    alt provider accepts
        SP-->>PS: 200 {session id, url}
        PS->>PDB: txn: booking advisory lock → provider_ref = session id on the still pending attempt
        alt stored
            PS-->>W: 201 Created {id, status pending, redirect_url}
        else no longer pending, superseded or cancelled meanwhile
            PS->>SP: POST expire the new Checkout Session, best effort
            PS-->>W: 409 Conflict, checkout conflict
        else the transaction fails
            PS->>SP: POST expire the new Checkout Session, best effort
            PS->>PDB: txn: booking advisory lock → pending attempt with no provider_ref failed with reason provider_unavailable
            PS-->>W: 500 Internal Server Error
        end
    else provider down or rejects
        SP-->>PS: 503
        PS->>PDB: txn: booking advisory lock → pending attempt failed with reason provider_unavailable
        PS-->>W: 502 Bad Gateway
    end
    W->>SP: browser redirect, customer pays with Visa or another card
    SP->>PS: POST /api/v1/payment-webhooks/stripe
    PS->>PDB: txn: after the signature check, a read-only payment lookup for the amount check, then in the write transaction the booking advisory lock → processed_events? → payments succeeded + outbox(PaymentSucceeded)
    PS-->>SP: 200 OK
    Note over PDB,K: Debezium tails the WAL
    PS->>K: PaymentSucceeded (payment.events, key=booking_id)
```

A crash between the `pending` commit (step 2) and the provider call leaves a `pending` row with no
`provider_ref`; D7 settles it as expired once `session_expires_at` passes, and a retry from the customer
supersedes it at once (D4.12).

### 4.D4 — Rejected, duplicate, failed and late provider events, and pay again

```mermaid
sequenceDiagram
    autonumber
    participant SP as Stripe payment provider
    participant PS as payment-service
    participant PDB as payment DB
    participant W as web

    SP->>PS: POST /api/v1/payment-webhooks/stripe
    alt signature invalid or unknown payment or amount differs
        PS-->>SP: 400 Bad Request, nothing written
    else event id already processed
        PS->>PDB: txn: after the signature check, the booking advisory lock → processed_events? → exists, no change
        PS-->>SP: 200 OK
    else provider reports failed or expired
        PS->>PDB: txn: after the signature check, the booking advisory lock → processed_events? → pending attempt failed with reason
        PS-->>SP: 200 OK
    else success on an attempt that is cancelled or failed
        PS->>PDB: txn: after the signature check, the booking advisory lock → processed_events? → attempt succeeded, and when it was cancelled or the booking is cancelled or another attempt is pending or paid: refund_status pending, no event, otherwise outbox(PaymentSucceeded)
        PS-->>SP: 200 OK
    end
    W->>PS: GET /api/v1/payments/{id}
    PS-->>W: 200 OK {status failed, reason}
    W->>PS: POST /api/v1/payments {booking_id, method}
    PS->>PDB: txn: older pending attempt → cancelled, INSERT attempt n+1 pending
    PS->>SP: POST expire the superseded Checkout Session, best effort
    PS-->>W: 201 Created {id, status pending, redirect_url}
    W->>PS: POST /api/v1/payments after the booking was cancelled, the hold expired or an attempt already succeeded
    PS-->>W: 409 Conflict, no attempt created and no provider call
    W->>PS: POST /api/v1/payments for a booking with no attempt or another user's
    PS-->>W: 404 Not Found, no attempt created and no provider call
```

Webhook handling refinements that the arrows above summarise:
the signature is always verified before any database read; the amount check reads the payment in its own short
read-only transaction; the write transaction takes the per-booking advisory lock first (the same lock
`POST /api/v1/payments` and the cancel consumer take); an event that verifies but names no payment (for example an
unrelated Stripe event type, or a provider status still in flight) is recorded in `processed_events` and answered 200
with no state change and no event; VNPay always answers HTTP 200 with a `RspCode` in the body (00 success, 02 already
confirmed, 97 invalid signature, 01 unknown order, 04 amount mismatch, 99 malformed), 503 when the provider is
not configured, and a fixed-message 500 on a transient internal failure so the provider redelivers; Stripe answers 200
or 400, with the same 503 and 500; the stub answers 303 or 400. A bad signature, unknown payment or amount mismatch
is therefore an HTTP 400 for Stripe and the stub, and VNPay's 97, 01 and 04 `RspCode` replies on HTTP 200.

For VNPay the replay arm answers `RspCode 02` and the event key is `vnp_TxnRef` plus `vnp_TransactionNo`.
Stripe never tells us a customer walked away, so a new attempt, not an event, ends the older one; if the
older session was already paid, the success arm above refunds it.

### 4.D5 — Booking cancelled: cancel attempts, refund a paid one, tombstone

```mermaid
sequenceDiagram
    autonumber
    participant BS as booking-service
    participant K as Kafka
    participant PS as payment-service
    participant PDB as payment DB

    BS->>K: BookingCancelled (booking.events, key=booking_id)
    K->>PS: BookingCancelled
    PS->>PDB: txn: processed_events? → lock the booking's attempts → none: INSERT cancelled attempt 1 with amount 0 as a tombstone, otherwise payable and pending and failed → cancelled with failure_reason booking_cancelled, expired keeps its status and takes failure_reason booking_cancelled, and succeeded → refund_status pending
    K->>PS: BookingPaymentRequested, delivered after the cancellation
    PS->>PDB: txn: processed_events? → INSERT attempt 1 ON CONFLICT DO NOTHING, the tombstone wins and no payable row appears
```

The two events are read by separate consumer groups, so either order can happen. A success that arrives for
a cancelled attempt is refunded in D4.

### 4.D6 — Refund job

```mermaid
sequenceDiagram
    autonumber
    participant PS as payment-service
    participant PDB as payment DB
    participant SP as Stripe payment provider

    Note over PS,PDB: a session advisory lock (pg_try_advisory_lock) is held for the whole run
    PS->>PDB: txn: refunding older than 5 min gets refund_attempts + 1 and goes back to pending, or failed at the maximum → claim pending and due FOR UPDATE SKIP LOCKED, mark refunding
    PS->>PDB: txn: before each provider call, heartbeat updated_at while still refunding, otherwise skip the payment
    PS->>SP: POST create refund with Idempotency-Key = payment id
    alt provider accepts
        SP-->>PS: 200 {refund id}
        PS->>PDB: txn: refund_status refunded, refund_ref set
    else transient failure 5xx or timeout or 429
        SP-->>PS: 503
        PS->>PDB: txn: refund_attempts + 1, next_refund_at = now + backoff, back to pending
    else permanent rejection or attempts exhausted
        SP-->>PS: 400
        PS->>PDB: txn: refund_status failed with reason
    end
```

VNPay refunds use its refund command behind the same port method; the arrows are the same.

### 4.D7 — Reconciliation of pending, cancelled and expired attempts

```mermaid
sequenceDiagram
    autonumber
    participant PS as payment-service
    participant PDB as payment DB
    participant VP as VNPay payment provider
    participant K as Kafka

    Note over PS,PDB: a session advisory lock (pg_try_advisory_lock) is held for the whole run
    PS->>PDB: txn: claim attempts past session_expires_at that are pending, or cancelled or expired with a provider_ref and no final answer, FOR UPDATE SKIP LOCKED, under 50 tries
    PS->>VP: query the transaction by payment id
    alt provider says paid
        PS->>PDB: txn: booking advisory lock → processed_events? → settle as D4 success: attempt succeeded, and refund_status pending on a conflict, otherwise outbox(PaymentSucceeded)
        opt no conflict
            Note over PDB,K: Debezium tails the WAL
            PS->>K: PaymentSucceeded (payment.events, key=booking_id)
        end
    else provider says failed, expired or no transaction
        PS->>PDB: txn: pending → expired with reason, and provider_answered_at set on the expired or cancelled attempt
    else provider still says pending for a pending attempt and has no cancel call
        PS->>PDB: txn: pending → expired, reconcile_attempts + 1, next_check_at = now + backoff, asked again later
    else provider still says pending for a cancelled or expired attempt
        PS->>PDB: txn: reconcile_attempts + 1, next_check_at = now + backoff
    else provider unreachable, or the settlement fails
        PS->>PDB: txn: reconcile_attempts + 1, next_check_at = now + backoff
    end
```

D7 draws VNPay, and a Stripe attempt has the same shape: the job retrieves the session by `provider_ref`. For a
`pending` attempt whose session is still open it expires the session first, which is a final answer, and if that
call is refused it backs off. It never expires the session of a `cancelled` or `expired` attempt. A `pending`
attempt with no `provider_ref` is treated as expired, a `cancelled` or `expired` one without it is never claimed.

`provider_answered_at` is a nullable column that marks a `cancelled` or `expired` attempt as answered, so it is not
asked again. The tries are counted over the life of the attempt, pending and closed together. After the 50th the
attempt is no longer claimed and is left for an operator.

### 4.D8 — Stub hosted page

```mermaid
sequenceDiagram
    autonumber
    participant W as web
    participant PS as payment-service
    participant PDB as payment DB
    participant K as Kafka

    W->>PS: GET /api/v1/payment-webhooks/stub/{id}
    PS-->>W: 200 OK {page with signed outcome buttons}
    W->>PS: POST /api/v1/payment-webhooks/stub {payment_id, outcome, signature}
    PS->>PDB: txn: after the stub signature check, the booking advisory lock → processed_events? → settle as D2 or D4
    PS-->>W: 303 See Other to PAYMENT_RETURN_URL
    Note over PDB,K: Debezium tails the WAL
    PS->>K: PaymentSucceeded (payment.events, key=booking_id)
```

Served only when `PAYMENT_PROVIDER_MODE=stub`; the service refuses to start in that mode unless
`PAYMENT_ENV` is explicitly `development` or `test`. Step 6 happens only for the success outcome.

### 4.D9 — A plain confirm and a late discount are refused

```mermaid
sequenceDiagram
    autonumber
    participant W as web
    participant BS as booking-service

    W->>BS: POST /api/v1/bookings/{id}/confirm
    BS-->>W: 409 Conflict {payment_required}
    W->>BS: POST /api/v1/bookings/{id}/discount
    BS-->>W: 409 Conflict, checkout already started
    W->>BS: DELETE /api/v1/bookings/{id}/discount
    BS-->>W: 409 Conflict, checkout already started and a pending or applied discount would be removed
```

## 5. Failure map

| Failure | Detected by | Response | Diagram |
|---|---|---|---|
| Checkout on a booking that is not held, expired, has a pending discount, has no amount above zero, or whose event is closed | `Booking::checkout` and the closed-event check, under the booking row lock | 409, no state change, no event | D1.2, D1.4 |
| Checkout on another user's booking | owner lookup | 404 | D1.3 |
| Checkout repeated | `payment_requested_at` already set | 202 with the booking, no second event and no write | D1.5 |
| Two checkouts at once | `SELECT ... FOR UPDATE` on the booking | both answer 202, one outbox row | D1.2 |
| Discount requested after checkout, or a live discount withdrawn | `payment_requested_at` set | 409 | D9.3 to D9.6 |
| Invalid signature, unknown payment, amount mismatch | webhook parse | Stripe and stub: 400. VNPay: HTTP 200 with RspCode 97, 01 or 04 (99 for a malformed request). No state change, no payload in the log | D4.2 |
| Provider not configured | empty secret | 503, no state change | D4.2 |
| Transient internal failure while settling | repository error | fixed-message 500, nothing committed, the provider redelivers | D4.2 |
| Duplicate provider delivery | `processed_events` | no change, the provider's replay reply | D4.3–D4.4 |
| Card declined or session expired | provider outcome | attempt `failed`, web offers a retry while the hold lasts | D4.5–D4.14 |
| Customer walks away (Stripe) | new attempt | older attempt cancelled, session expired, late success refunded | D4.11–D4.14, D4.7–D4.8 |
| Webhook lost, or crash before the provider call | reconciliation job | provider queried, attempt settled or expired | D7 |
| Success after cancellation | attempt cancelled or booking cancelled | refund | D4.7–D4.8, D5 |
| Cancel before the payable row | tombstone | no payable row is created | D5.4–D5.5 |
| Pay after the booking was cancelled or the hold expired | attempts cancelled with `failure_reason=booking_cancelled`, or `hold_expires_at` passed | 409, no attempt, no provider call | D4.15–D4.18 |
| Paid but booking no longer confirmable | `ConfirmFromPayment` no-op | the reaper's or event closure's `BookingCancelled` refunds | D2.6, D5 |
| Provider down when creating a session | `CreateSession` error | 502, attempt `failed` with `provider_unavailable`, retry allowed | D3.12–D3.14 |
| Refund transient failure | provider status | backoff and retry | D6.6–D6.7 |
| Refund rejected or exhausted | provider status or attempts | `refund_status=failed`, gauge and alert | D6.8–D6.9 |
| Consumer poison or permanent rejection | consume step | DLQ then commit | D2, D5 |
| Plain confirm or discount after checkout | booking-service | 409 | D9 |
| Attempt superseded or cancelled while the session was being created | `provider_ref` update matches no pending row | session expired best effort, 409 | D3.7–D3.8 |
| Storing the session fails | repository error | session expired best effort, attempt `failed` with `provider_unavailable`, 500 | D3.9–D3.11 |

## 6. Compensation map

The only compensation is the refund (D4, D5, D6), a new forward step on `payment-service`.
`BookingConfirmed` is never rolled back. A booking cannot be confirmed without payment while
`PAYMENTS_ENABLED` (D9). `payment_requested_at` is never cleared: the frozen amount stays frozen until the
booking ends.

## 7. Stuck-saga policy

A `payable` attempt needs no sweep, because the reaper's `BookingCancelled` cancels it. A `pending` attempt
past `session_expires_at` is settled by the reconciliation job, which also asks about `cancelled` and `expired`
attempts that have a provider session (D7). A refund stuck `refunding` for more
than five minutes returns to `pending`, or becomes `failed` at the maximum attempts (D6.1). After 50 reconcile
tries a payment is no longer claimed and is left for an operator (D7). `session_expires_at` is the hold expiry, so a payment never
outlives its hold; a Stripe session lives at least 30 minutes, so D7 expires it explicitly. A booking whose
hold expires after checkout is cancelled by the existing reaper, which publishes `BookingCancelled`.

## 8. Idempotency and DLQ requirements per consumer

| Consumer | Group | Idempotency | Poison and permanent failure |
|---|---|---|---|
| `payment-service` `BookingPaymentRequested` | `payment-service-BookingPaymentRequested` | `processed_events` on the event id, plus `UNIQUE (booking_id, attempt)` with `ON CONFLICT DO NOTHING` | `booking.events.dlq`, then commit |
| `payment-service` `BookingCancelled` | `payment-service-BookingCancelled` | `processed_events` on the event id | `booking.events.dlq`, then commit |
| `booking-service` `PaymentSucceeded` | `booking-service-PaymentSucceeded` | `processed_events` on the event id, and a booking that is no longer confirmable is a committed no-op | `payment.events.dlq`, then commit |

Each consumer skips event types it does not handle, so publishing `BookingPaymentRequested` before
`payment-service` runs is safe: every existing `booking.events` consumer already skips an unknown type.
Retry classification is by Postgres SQLSTATE as in `docs/sagas/seat-reservation.md`.

## 9. Infra delta

Topic `payment.events` and `payment.events.dlq`, the connector `payment-service-outbox`, a database in
`OUTBOX_DATABASES`, the three consumer groups above, and on `booking-service` the env `PAYMENTS_ENABLED`
(default false, the publisher is dormant until the providers are configured and `payment-service` is
healthy) and `PAYMENT_CURRENCY` (default `VND`). Rollback is turning the flag off: open payments still settle
and refund. The booking column `payment_requested_at` is additive and nullable.

## 10. Choreography sanity check

Each service knows only what it does on an event it observes. `booking-service` knows nothing of providers,
attempts or refunds. `payment-service` knows the booking only through `BookingPaymentRequested` and
`BookingCancelled`, and reads nothing from `booking-service` over HTTP.
