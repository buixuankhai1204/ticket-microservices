---
id: 550-booking-payments
title: Pay for bookings with VNPay, Stripe cards and Visa
issue: 550
status: integrating
merge_policy: auto
services: [payment-service, booking-service, web]
approved_by: buixuankhai1204
approved_at: 2026-12-22T08:05:35Z
approved_spec_sha: 7c397c2f4451aae9112d0835078a68dcc1381ed7
---

# Pay for bookings with VNPay, Stripe cards and Visa

## Problem

A customer holds seats and then presses "confirm", and the booking is confirmed with no money taken:
`POST /api/v1/bookings/{id}/confirm` is the payment step today and there is no payment provider for
bookings (`docs/epics/347-held-booking-addons/epic.md` A1). The only payment code is the stub gateway
`user-service` uses for membership renewals. The platform cannot sell a ticket. Epic issue: #550.

## Outcome

A customer with a held booking chooses VNPay or a bank card (Visa, Mastercard and the other networks
Stripe accepts), is sent to the provider's hosted page, comes back, and the booking is confirmed
once the provider reports success. A booking that is cancelled after payment is refunded in full. A
new `payment-service` owns payments, provider adapters, webhooks and refunds, and talks to
`booking-service` only through Kafka.

## Scope

- **In:** a new Go `payment-service` (container port 8087, host port 8088); `POST /api/v1/bookings/{id}/checkout` and a payment
  consumer in `booking-service`; the provider adapters for VNPay and Stripe Checkout (hosted page, so
  Visa and the other card networks are Stripe's concern); webhooks and IPN; refunds on cancellation;
  reconciliation of payments stuck pending; a payment step in `web`; gateway routes; compose, Debezium
  and `ticket-env` wiring; `docs/sagas/booking-payment.md`.
- **Out:** paying for add-on product orders (`product-service`) and membership renewals
  (`user-service` keeps its stub gateway); partial refunds; an admin screen for payments; saved cards;
  payouts and accounting; currencies other than the one configured; real provider credentials in
  the repo (sandbox keys come from env).

## Requirements

| ID | Requirement | Proven by |
|---|---|---|
| R1 | WHEN the owner calls `POST /api/v1/bookings/{id}/checkout` on a held, unexpired booking with a settled discount, an amount above zero and an open event THE booking-service SHALL record that checkout started, write `BookingPaymentRequested` (amount, currency, hold expiry) through the outbox in the same transaction and answer 202. | component: 202, the booking's checkout mark and one outbox row with the payable amount |
| R2 | IF the booking is not held, is expired, has a pending discount, has no amount above zero, or its event is closed THEN THE booking-service SHALL answer 409 and write no event, and for another user's booking it SHALL answer 404. | component: 409 and 404 statuses, no outbox row |
| R3 | WHEN checkout has started on a booking THE booking-service SHALL answer 409 to `POST /api/v1/bookings/{id}/discount` for it. | component: 409 after checkout, 200 before |
| R4 | WHEN the payment-service consumes `BookingPaymentRequested` THE payment-service SHALL record one `payable` attempt 1 per booking, and a redelivery, or a booking already cancelled, SHALL change nothing. | integration: the same event twice leaves one row, a cancelled booking leaves a tombstone only |
| R5 | WHEN the owner calls `POST /api/v1/payments {booking_id, method}` with `method` `vnpay` or `card` THE payment-service SHALL move the payable attempt to `pending` and answer 201 with `redirect_url`, and a new call after a failure or cancel, or while another attempt is `pending`, SHALL cancel the older attempt and create the next. | component: 201 with a provider URL, attempt numbers, the older attempt `cancelled`, against a stub provider |
| R6 | IF the method is unknown THEN THE payment-service SHALL answer 400, IF there is no payable record or it is another user's THEN 404, IF an attempt already succeeded, the booking was cancelled or its hold expired THEN 409, and IF the provider is down THEN 502 with the attempt `failed`, and no refusal SHALL call a provider. | component: each status, provider stub receives no call on 400, 404 and 409, including after a cancel and after the hold expiry |
| R7 | WHEN VNPay calls the IPN endpoint with a valid signature and the recorded amount, reporting success, THE payment-service SHALL mark the payment `succeeded`, write `PaymentSucceeded` through the outbox in the same transaction and answer `RspCode 00`. | component: payment row, outbox row, response body |
| R8 | WHEN Stripe calls the webhook endpoint with a valid signature for a completed Checkout Session THE payment-service SHALL do the same as R7 and answer 200. | component: payment row, outbox row, status 200 |
| R9 | IF a webhook has an invalid signature, an unknown payment, or an amount that differs from the payment's THEN THE payment-service SHALL answer 400 (VNPay: its error code), change nothing and write no event. | component: statuses, no state change |
| R10 | WHEN the same provider event is delivered twice THE payment-service SHALL change nothing the second time and answer what the provider expects (Stripe 200, VNPay `RspCode 02`). | integration: `processed_events` keyed on the Stripe event id and on the VNPay `vnp_TxnRef` plus `vnp_TransactionNo` blocks the replay |
| R11 | WHEN the booking-service consumes `PaymentSucceeded` for a held, unexpired booking with a settled discount and an open event THE booking-service SHALL confirm it and write `BookingConfirmed`; for any other booking it SHALL commit the offset and change nothing. | integration: consumer against Postgres, confirmed and every no-op state |
| R12 | WHILE `PAYMENTS_ENABLED` is true THE booking-service SHALL refuse `POST /api/v1/bookings/{id}/confirm` on a booking with a payable amount above zero with 409 `payment_required`, and its booking response SHALL carry `payment_required`. | component: 409 with the flag on, 200 with it off or for a free booking |
| R13 | WHEN the payment-service consumes `BookingCancelled` THE payment-service SHALL cancel the booking's `payable`, `pending` and `failed` attempts, mark a `succeeded` attempt for refund, and write a `cancelled` tombstone when no attempt exists yet. | integration: each starting state ends as stated |
| R14 | WHEN a success arrives for an attempt that is `cancelled` (by the booking or because a newer attempt superseded it), or for a `failed` one while the booking is cancelled or another attempt is `pending` or `succeeded`, THE payment-service SHALL store it `succeeded`, mark it for refund and publish nothing; a `failed` attempt with no such conflict SHALL settle as in R7. | integration: late success after booking cancel, after supersession, after another paid attempt, and after a wrong failure |
| R15 | WHEN a refund is due THE payment-service SHALL refund it in full through the provider with the payment id as idempotency key, retry a transient failure with capped backoff, and after the last attempt or on a permanent rejection mark the refund `failed` and raise the failed-refund gauge. | integration: stub 503 then 200, and a permanent 4xx |
| R16 | WHILE a payment is `pending` past its session expiry with no webhook THE payment-service SHALL ask the provider for its status and settle the payment as the provider says, treating a payment with no provider session as expired. WHILE a `cancelled` or `expired` payment that has a provider session is past its session expiry THE payment-service SHALL ask the provider until it gives a final answer, and SHALL store a paid one as a late success (R14, or R7 where no conflict exists). | integration: stubbed provider status becomes success, failed, expired and unreachable |
| R17 | THE payment-service SHALL read provider secrets only from the environment and SHALL NOT store or log card data, signatures, secrets or full provider payloads. | unit: log redaction of the structured request log, review: no card fields in the schema |
| R18 | WHEN the booking response says `payment_required` THE web SHALL offer a pay step with VNPay and Card, send the customer to the provider's page, and on return show the ticket once the booking is `confirmed`; otherwise it SHALL keep the confirm button. | e2e: Playwright against the stub provider, booking ends confirmed, and a free booking keeps the confirm button |
| R19 | IF the payment fails, is cancelled by the customer or the hold expires THEN THE web SHALL show the reason and, while the hold lasts, offer to pay again. | e2e: Playwright, failed provider outcome shows retry, expired hold shows the expiry |
| R20 | THE gateway SHALL require a JWT on `/api/v1/payments` and SHALL expose the webhook paths without one, relying on the provider signature. | contract: `kong.yml` routes, an unauthenticated 401 on `/api/v1/payments`, and a webhook call that reaches the service without a token |
| R21 | WHERE `PAYMENT_PROVIDER_MODE` is `stub` THE payment-service SHALL serve a hosted stub page and accept its signed outcome, and WHERE `PAYMENT_ENV` is `production` it SHALL refuse to start in that mode, and IF `PAYMENT_ENV` is not explicitly `development`, `test` or `production` THEN it SHALL refuse to start in stub mode. | component: page and outcome, startup refusal |

EARS forms: `THE <system> SHALL …`, `WHEN <event> THE … SHALL …`, `WHILE <state> THE … SHALL …`,
`IF <unwanted condition> THEN THE … SHALL …`, `WHERE <feature is present> THE … SHALL …`.

## Constraints

- Kong: new service `payment-service` at `http://payment-service:8087`. `/api/v1/payments` JWT (`exp`),
  300 req/min; `/api/v1/payment-webhooks` no JWT, 300 req/min, `limit_by: ip`, `strip_path: false`.
  `/api/v1/bookings` already exists (300 req/min), so the checkout route needs no gateway change.
- Saga delivery: at-least-once, outbox, Debezium, idempotent consumers, DLQ (CLAUDE.md). A new
  publisher's database goes into `OUTBOX_DATABASES`; the service must not `depends_on connect-init`.
- Migrations expand/contract: only new tables here, so one file each. Money is integer minor units.
- Clean Architecture per service; the usecase owns the transaction and **no provider HTTP call runs
  inside a transaction**. Reads are paginated if any list is added.
- Payment status values and the provider names are `TEXT` plus `CHECK`.
- No card number, CVV or provider secret ever reaches our code, logs or database: both providers
  host the page where card data is typed.
- Publish new ports on `127.0.0.1` only.

## Assumptions

- A1: "Visa" is a card network, not a provider. It is paid through Stripe Checkout (hosted page), so
  Visa, Mastercard and the other networks are one method, `card`.
- A2: One currency for the whole platform, `PAYMENT_CURRENCY` (default `VND`), minor unit 1 đồng.
  VNPay takes amount x 100 and Stripe takes VND as a zero-decimal currency; the adapters own that.
- A3: Payment is its own service rather than part of `booking-service`, so provider secrets, webhooks
  and the refund job scale and deploy separately. The cost is one more hop (D1).
- A4: The amount is frozen when the customer starts checkout (`BookingPaymentRequested`), after the
  membership discount is settled, and a discount can no longer be requested after that (R3).
- A5: A booking that is cancelled for any reason after payment is refunded in full, with no fee
  or time rules.
- A6: `PAYMENTS_ENABLED` defaults to false so the old confirm button keeps working until the
  providers are configured; turning it on is a deployment decision.
- A7: Tests and local runs use a `stub` provider (`PAYMENT_PROVIDER_MODE=stub`, R21) with a hosted stub page; sandbox keys for VNPay
  and Stripe are supplied by the user for manual checks only.
- A8: A new attempt supersedes a `pending` one at the customer's request: the older attempt is cancelled and
  a Stripe session is expired best effort, because Stripe sends no event when a customer walks away. A
  success that still arrives for the older attempt is refunded (R14).
- A9: The payments service is reached on host port 8088 and its database on host port 5438 (8087 is the web).

## Open questions

- none
