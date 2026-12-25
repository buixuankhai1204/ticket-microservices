# Design: Pay for bookings with VNPay, Stripe cards and Visa

Epic: [epic.md](epic.md) · Tasks: [tasks.md](tasks.md)

## Overview

A new Go `payment-service` owns payments. It never calls `booking-service` over HTTP. When the
customer starts checkout, `booking-service` publishes `BookingPaymentRequested` with the frozen amount;
`payment-service` records a payable attempt, creates a hosted provider session on request (VNPay
redirect URL, Stripe Checkout Session) and settles it from the provider's webhook. It publishes
`PaymentSucceeded`, which `booking-service` turns into the existing confirm. A cancelled booking reaches
`payment-service` as the existing `BookingCancelled`, which cancels or refunds. The provider call is
always outside a transaction, and every provider event is deduplicated by `processed_events`.

The whole booking saga is now `BookingRequested`, `SeatReserved`, `BookingHeld`,
`BookingPaymentRequested`, `PaymentSucceeded`, `BookingConfirmed` and the seat finalize: about six hops and
three branches (seat taken, payment failed, cancellation with refund). `docs/sagas/seat-reservation.md` §10
says to re-evaluate an orchestrator at that size; the decision is under Decisions.

## Sequence diagrams

### D1 — Start checkout and create a VNPay session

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

### D2 — VNPay IPN succeeds and the booking is confirmed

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

### D3 — Stripe card payment succeeds, or the provider is down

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

### D4 — Rejected, duplicate, failed and late provider events, and pay again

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

### D5 — Booking cancelled: cancel attempts, refund a paid one, tombstone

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

### D6 — Refund job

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

### D7 — Reconciliation of pending, cancelled and expired attempts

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

### D8 — Stub hosted page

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

### D9 — A plain confirm and a late discount are refused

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

## Changes by service

### payment-service (new, Go, container port 8087, host port 8088)

| Layer | Change |
|---|---|
| domain | `Payment` entity: status `payable`, `pending`, `succeeded`, `failed`, `cancelled`, `expired`; refund status `none`, `pending`, `refunding`, `refunded`, `failed`; transitions as methods taking `now`; `Method` (`vnpay`, `card`), `Money`; pure `PaymentProvider` port: `CreateSession`, `ExpireSession`, `ParseWebhook` (verifies signature, returns provider event key, payment id, amount, outcome), `QueryStatus`, `Refund` |
| platform/port | `PaymentRepository` (insert payable, tombstone, lock attempts by booking, claim due refunds and stale pending, update, `WriteOutbox`, `MarkProcessed`), `Transactor` |
| usecase | `RecordPayable`, `CancelForBooking` (consumers), `CreatePayment`, `GetPayment`, `ListPayments`, `HandleProviderEvent`, `RunRefunds`, `ReconcilePending`. Provider calls run before or after, never inside, a transaction |
| adapter/http | `/api/v1/payments` (POST, GET, GET by id), `/api/v1/payment-webhooks/{vnpay,stripe,stub}`, the stub page; DTOs and one `ToPaymentResponse` mapper; webhook handlers read the raw body for the signature |
| adapter/provider | `vnpay` (HMAC-SHA512 over sorted params, sessions built locally, query and refund over HTTPS), `stripe` (Checkout Session, expire, retrieve, refund, `Stripe-Signature`), `stub` |
| adapter/repository/postgres | implements the port on the passed transaction, `FOR UPDATE SKIP LOCKED` claims |
| adapter/messaging | two consumers on `booking.events`, one group per event type (`payment-service-BookingPaymentRequested`, `payment-service-BookingCancelled`, each followed by the `KAFKA_GROUP_SUFFIX` like the other services' groups), each skipping other types, DLQ classification by SQLSTATE |
| migrations | `payments`, `outbox_events`, `processed_events` |

### booking-service

| Layer | Change |
|---|---|
| domain | `Booking::checkout(now)` returns the payable amount or a refusal; `payment_requested_at`; `request_discount` refused after checkout; `BookingPaymentRequested` event |
| usecase | `CheckoutBookingUseCase` (one transaction: lock the booking, mark, outbox row); `ConfirmFromPaymentUseCase` (consumer, same confirm rule as `ConfirmBookingUseCase`, a non-confirmable booking is a committed no-op); `ConfirmBookingUseCase` refuses a payable booking while `PAYMENTS_ENABLED` |
| adapter/http | `POST /api/v1/bookings/{id}/checkout`; 409 `payment_required`; `payment_required` on the booking response; openapi |
| adapter/messaging | consumer group `booking-service-PaymentSucceeded` on `payment.events` |
| migrations | `bookings.payment_requested_at TIMESTAMPTZ` nullable |

### web

A pay step in the booking stepper (VNPay, Card), a `/payments/return` route, retry on failure, expiry and
timeout states, polling as in D1, and the old confirm button when `payment_required` is false.

### Infra

`kong/kong.yml`, `docker-compose.yml` (service, `postgres-payment` on `127.0.0.1:5438`, service on `127.0.0.1:8088`,
topics `payment.events` and `payment.events.dlq`, `OUTBOX_DATABASES`, `PAYMENTS_ENABLED` and consumer env on
`booking-service`), `debezium/payment-service-outbox.json`, `scripts/ticket-env.json` (ports and DB ports),
`scripts/run-tests.sh` (a `payment` target), `scripts/run-web-e2e.sh`, Prometheus scrape and alerts.

## API

| Method | Path | Auth | Kong route and limit | Request | Responses |
|---|---|---|---|---|---|
| POST | `/api/v1/bookings/{id}/checkout` | JWT, owner | `booking-routes`, 300/min | none | 202, 404, 409 |
| GET | `/api/v1/bookings/{id}` | JWT, owner | `booking-routes` | none | adds `payment_required` |
| POST | `/api/v1/payments` | JWT, owner of the booking | `payment-routes`, 300/min | `{booking_id, method}` | 201 `{id, status, redirect_url}`, 400, 404, 409, 502 |
| GET | `/api/v1/payments/{id}` | JWT, owner | `payment-routes`, 300/min | none | 200, 404 |
| GET | `/api/v1/payments` | JWT, owner | `payment-routes`, 300/min | `booking_id`, `limit`, `offset` | 200 paginated envelope |
| POST | `/api/v1/payment-webhooks/stripe` | provider signature | `payment-webhook-routes`, 300/min | provider JSON | 200, 400, 503, 500 |
| GET | `/api/v1/payment-webhooks/vnpay` | provider signature | `payment-webhook-routes`, 300/min | query | 200 `{RspCode, Message}` (RspCode 00, 02, 97, 01, 04, 99), 503, 500 |
| GET | `/api/v1/payment-webhooks/stub/{id}` | stub mode only | `payment-webhook-routes` | none | 200 page, 404 outside stub mode |
| POST | `/api/v1/payment-webhooks/stub` | stub signature | `payment-webhook-routes` | `{payment_id, outcome, signature}` | 303, 400, 404 outside stub mode, 503, 500 |

## Events

| Event | aggregate_type | Topic | Key | Producer | Consumer group(s) | Delivery | Payload |
|---|---|---|---|---|---|---|---|
| `BookingPaymentRequested` | `booking` | `booking.events` | `booking_id` | booking-service | `payment-service-BookingPaymentRequested` | at-least-once, idempotent on event id | `event_id, booking_id, user_id, ticketed_event_id, amount_minor, currency, hold_expires_at, occurred_at` |
| `BookingCancelled` (existing) | `booking` | `booking.events` | `booking_id` | booking-service | `payment-service-BookingCancelled` (new) | at-least-once | existing payload |
| `PaymentSucceeded` | `payment` | `payment.events` | `booking_id` | payment-service | `booking-service-PaymentSucceeded` | at-least-once, idempotent on event id | `event_id, payment_id, booking_id, user_id, amount_minor, currency, method, occurred_at` |

Failure sequences are D2 and D4 to D7. **Compensation map:** the only compensation is the refund (D4, D5,
D6), a new forward step; `BookingConfirmed` is never rolled back. A booking cannot be confirmed without
payment while `PAYMENTS_ENABLED` (D9). **Stuck-saga policy:** a `payable` attempt needs no sweep, because the
reaper's `BookingCancelled` cancels it; a `pending` attempt past `session_expires_at` is settled by D7;
a refund stuck `refunding` for more than five minutes returns to `pending`, or becomes `failed` at the maximum attempts (D6.1). After 50 reconcile tries a payment is no longer claimed and is left for an operator (D7). `session_expires_at` is the
hold expiry, so a payment never outlives its hold; a Stripe session lives at least 30 minutes, so D7 expires
it explicitly. **Infra delta:** topic `payment.events` and its DLQ, the connector `payment-service-outbox`, a
database in `OUTBOX_DATABASES`, the consumer groups above.

## Data

`payments` (one file): `id UUID`, `booking_id UUID`, `user_id UUID`, `ticketed_event_id UUID`,
`amount_minor BIGINT CHECK >= 0` (0 only for a tombstone), `currency TEXT`, `method TEXT` nullable until chosen
with a `CHECK`, `status TEXT CHECK`, `attempt INT`, `provider_ref TEXT`, `failure_reason TEXT`,
`hold_expires_at`, `session_expires_at`, `refund_status TEXT CHECK`, `refund_attempts INT`, `next_refund_at`,
`refund_ref TEXT`, `reconcile_attempts INT`, `next_check_at`, `created_at`, `updated_at`, and the nullable
`paid_at`, `refund_failure_reason TEXT`, `provider_created_at` (the create time signed into the VNPay session),
`provider_transaction_no TEXT` (VNPay's own transaction number, sent with a refund) and `provider_answered_at`
(a `cancelled` or `expired` attempt that the provider has answered).

Lifecycle: `RecordPayable` inserts attempt 1 as `payable`. The first `POST /api/v1/payments` moves it to
`pending` in place; a later one cancels the older attempt and inserts attempt n+1 `pending`, copying the
amount and hold expiry. Unique `(booking_id, attempt)`; a partial unique index on `booking_id` where
`status = 'pending' OR (status = 'succeeded' AND refund_status = 'none')` allows one live attempt. Indexes:
`user_id, created_at, id`; `provider_ref`; `next_refund_at` where `refund_status = 'pending'`;
`session_expires_at` where `status = 'pending'`;
`updated_at` where `refund_status = 'refunding'`; `id` where `refund_status = 'failed'`; `session_expires_at`
where the attempt is `cancelled` or `expired`, has a `provider_ref` and no `provider_answered_at`. `outbox_events` and `processed_events` use the canonical
shapes. booking-service gets one nullable column `payment_requested_at`, additive, so the running code
survives it. No contract phase.

## Failure handling

| Failure | Detected by | Response | Diagram |
|---|---|---|---|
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
| Checkout refused | booking-service checks under the row lock | 404 for another user's booking, otherwise 409, nothing written | D1.3–D1.4 |
| Attempt superseded or cancelled while the session was being created | `provider_ref` update matches no pending row | session expired best effort, 409 | D3.7–D3.8 |
| Storing the session fails | repository error | session expired best effort, attempt `failed` with `provider_unavailable`, 500 | D3.9–D3.11 |

## Security

Owner checks on every payment route: the payment's `user_id` must equal the JWT subject, otherwise 404 (no
IDOR). The webhook routes have no JWT; trust comes from the provider signature (Stripe `Stripe-Signature`
with a timestamp tolerance, VNPay HMAC-SHA512), checked over the raw body or query before any lookup,
constant-time compare. The amount in the event must equal the stored amount. Provider keys and secrets
(`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`) come from env, never
from a request, never logged. The `redirect_url` is built from the provider; the return URL is the
configured `PAYMENT_RETURN_URL`. The stub routes exist only in stub mode, and the service refuses stub mode
unless `PAYMENT_ENV` is explicitly `development` or `test`.

## Observability

Request id and access log as in every service. RED metrics on `/metrics`. Gauges: payments `pending` past
`session_expires_at`, refunds `pending` and `failed`, oldest pending refund age. Alerts: any `failed` refund,
a pending payment older than 30 minutes, provider error rate. Counters per provider outcome. Follow a saga by
`booking_id` and `payment_id`. No OpenTelemetry (not implemented in the repo).

## Rollout

Deploy order: infra and `payment-service` (T1), the booking migration (T2), the `booking-service` consumer
(T4) before the publisher goes live (T3 ships dormant behind `PAYMENTS_ENABLED`, and every `booking.events`
consumer skips an unknown event type), then web. `PAYMENTS_ENABLED` stays false until the providers are
configured and `payment-service` is healthy; the web shows the pay step only when a booking says
`payment_required`. Rollback: turn the flag off; open payments still settle and refund.

## Decisions

| Decision | Why | Alternatives considered |
|---|---|---|
| Choreography, not an orchestrator, at six hops | `payment-service` is a leaf that reacts to two events and emits one, `booking-service` already owns the booking state that serves as saga state, and an orchestrator would duplicate it. Revisit if add-ons or renewals also pay through this service | A `booking-orchestrator`: clearer sequence, one more service and a second copy of booking state |
| New `payment-service` | Provider secrets, webhooks and refunds scale and fail apart from booking | Put it in `booking-service`: fewer hops, but secrets and the public webhook sit with the seat saga |
| Hosted pages only (Stripe Checkout, VNPay redirect) | No card data in our systems, minimal PCI scope | Stripe Elements: nicer UX, larger scope |
| Amount frozen by `BookingPaymentRequested`, discounts refused after | The payment service never calls booking-service, and the customer cannot pay one price and burn stars on another | A sync HTTP read: breaks the Kafka-only rule |
| Reuse `BookingCancelled` for refunds, with a tombstone | One cancel signal covers user, admin, event cancellation and hold expiry, and the tombstone closes the ordering race | A dedicated refund request event: another event to keep in step |
| Refund by job with `SKIP LOCKED` | Survives provider outages and restarts | Refund inside the consumer: pins the offset on a provider outage |
| A `stub` provider with a hosted page | Tests and the local stack need no network or keys, and Playwright can drive it | WireMock only: cannot drive a browser flow |

## Traceability

| Requirement | Diagram steps | Tasks |
|---|---|---|
| R1 | D1.1–D1.2, D1.6–D1.7 | T2, T3 |
| R2 | D1.1–D1.4 | T3 |
| R3 | D1.2, D9.3–D9.6 | T2, T3 |
| R4 | D1.8–D1.9, D5.4–D5.5 | T5 |
| R5 | D1.12–D1.15, D4.11–D4.14 | T8 |
| R6 | D1.12–D1.15, D3.5–D3.14, D4.15–D4.18 | T8 |
| R7 | D2.1–D2.4 | T6, T9 |
| R8 | D3.16–D3.19 | T7, T9 |
| R9 | D4.1–D4.2 | T9 |
| R10 | D4.3–D4.4 | T9 |
| R11 | D2.5–D2.7 | T4 |
| R12 | D9.1–D9.2 | T3, T4 |
| R13 | D5.1–D5.3 | T5 |
| R14 | D4.7–D4.8 | T9 |
| R15 | D6.1–D6.9 | T10 |
| R16 | D7.1–D7.8 | T11 |
| R17 | D3.2–D3.3 | T1, T6, T7 |
| R18 | D1.1, D1.10–D1.16, D2.8–D2.12 | T12 |
| R19 | D4.9–D4.14 | T12 |
| R20 | D1.12, D4.1 | T1, T8, T9 |
| R21 | D8.1–D8.6 | T6, T9 |
