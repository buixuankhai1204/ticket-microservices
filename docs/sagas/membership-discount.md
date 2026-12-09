# Saga: membership-discount

> Status: **implemented** in user-service and booking-service. The design is
> `docs/epics/373-membership-star-discounts/design.md`; this file is the contract that
> `saga-consistency-reviewer` checks the code against.

## 1. Summary

user-service owns stars: it is the only writer of balances. booking-service owns the price of a
booking. Spending stars is a choreography saga keyed by `booking_id`:

1. The owner of a `held` booking asks booking-service to apply stars
   (`POST /api/v1/bookings/{id}/discount`). booking-service records a `pending` discount and publishes
   `StarRedemptionRequested`.
2. user-service decides in one transaction: it spends the stars and answers `StarsRedeemed`, or it spends
   nothing and answers `StarRedemptionRejected` with a reason.
3. booking-service applies the discount (`applied`, with a discount amount) or marks it `rejected`.

Compensation is the owner's withdrawal (`StarRedemptionWithdrawn`) or the `BookingCancelled` that already
exists (the owner cancels, or the hold expires). Either returns the stars once.

Every booking-side message is on `booking.events` with key `booking_id`, so user-service sees a request,
its withdrawal and the booking's end in the order booking-service wrote them. user-service handles all four
booking-side types (`BookingConfirmed`, `BookingCancelled`, `StarRedemptionRequested`,
`StarRedemptionWithdrawn`) in **one** consumer group, because four groups would lose that order.

A request is identified by its `event_id`, which is also the request id. A booking has at most one
`redeemed` redemption at a time (a unique partial index on `star_redemptions (booking_id)` where
`status = 'redeemed'`).

End states of a discount: `applied` (stars spent, price reduced), `rejected` (nothing spent, full price)
or cleared by the owner (stars returned). The booking itself ends `confirmed` or `cancelled` as in the
[seat-reservation](seat-reservation.md) saga.

## 2. Participants and ordered steps

| # | Service | Role | Local transaction (one DB txn) | Emits |
|---|---|---|---|---|
| 1 | **booking-service** | **initiator** (`http:POST /api/v1/bookings/{id}/discount`) | `SELECT bookings FOR UPDATE` by owner (held, not expired, a price above zero, no `pending` or `applied` discount; a `rejected` one can be requested again) → discount `pending` with the request id → `outbox_events(StarRedemptionRequested)` | `StarRedemptionRequested` |
| 2 | **user-service** | reactor (`consume:StarRedemptionRequested`) | `processed_events` claim → lock the member if one exists → any row for the request id is a no-op → booking recorded for another user is a permanent error → booking recorded `confirmed` or `cancelled` is rejected → booking already holding a `redeemed` redemption is rejected → amount, tier limit and balance checks → either (balance −stars, `star_redemptions(redeemed)`, `star_transactions(redeemed)`, `outbox_events(StarsRedeemed)`) or (`star_redemptions(rejected)`, `outbox_events(StarRedemptionRejected)`) | `StarsRedeemed` or `StarRedemptionRejected` |
| 3a | **booking-service** | reactor (`consume:StarsRedeemed`) | `processed_events` claim → `SELECT bookings FOR UPDATE` (held, discount pending, same request id) → discount `applied`, `discount_minor` | — (terminal) |
| 3b | **booking-service** | reactor (`consume:StarRedemptionRejected`) | `processed_events` claim → `SELECT bookings FOR UPDATE` (held, discount pending, same request id) → discount `rejected` with the reason | — (terminal) |
| 4 | **booking-service** | **initiator** (`http:DELETE /api/v1/bookings/{id}/discount`) — compensation | `SELECT bookings FOR UPDATE` by owner (held) → discount cleared → `outbox_events(StarRedemptionWithdrawn)` when it was pending or applied | `StarRedemptionWithdrawn` |
| 5 | **user-service** | reactor (`consume:StarRedemptionWithdrawn`) — compensation | claim → lock the member → find the redemption by request id → `redeemed` becomes `released`, balance +stars, `star_transactions(refunded)`; `rejected` or never seen is recorded `released` with no star change; already `released` changes nothing; a redemption recorded for another user or booking is a permanent error (`BookingMismatch`) | — |
| 6 | **user-service** | reactor (`consume:BookingCancelled`) — compensation | claim → lock the member → booking recorded `cancelled` → a `redeemed` redemption for it is `released`, balance +stars, `star_transactions(refunded)` (same transaction as the revoke of earned stars); a booking already recorded for another user or event, or a `redeemed` redemption of another user, is a permanent error (`BookingMismatch`, also raised by earning on `BookingConfirmed`) | — |
| 7 | **booking-service** | existing | the owner's confirm is refused while the discount is `pending` (`409 discount pending`); a hold that expires follows the existing reaper | `BookingConfirmed`, `BookingCancelled` |

Steps 3a and 3b change a booking only when it is `held` and its discount is `pending` with the **same
request id**. An answer for an existing booking of the same user that does not match (another request id,
or a booking that is not held or has no pending discount) is a no-op: it commits and changes nothing. An
answer for an unknown booking, for a booking of another user (`AnswerForAnotherUser`), or a `StarsRedeemed`
with `discount_percent` outside 0 to 100 is a permanent error: it is dead-lettered once to
`membership.events.dlq` and the booking is unchanged. Step 7 is what keeps stars from being spent without the booking showing the discount.

## 3. Event catalog

| Event | aggregate_type | Topic | Key | Producer | Consumer group(s) | Delivery | Payload |
|---|---|---|---|---|---|---|---|
| `StarRedemptionRequested` | `booking` | `booking.events` | `booking_id` | booking-service | `user-service-booking-events` | effectively once | `event_id` (also the request id), `booking_id`, `user_id`, `ticketed_event_id`, `stars`, `occurred_at` |
| `StarRedemptionWithdrawn` | `booking` | `booking.events` | `booking_id` | booking-service | `user-service-booking-events` | effectively once | `event_id`, `booking_id`, `user_id`, `request_id`, `occurred_at` |
| `StarsRedeemed` | `membership` | `membership.events` | `booking_id` | user-service | `booking-service-StarsRedeemed` | effectively once | `event_id`, `booking_id`, `user_id`, `request_id`, `stars`, `discount_percent`, `occurred_at` |
| `StarRedemptionRejected` | `membership` | `membership.events` | `booking_id` | user-service | `booking-service-StarRedemptionRejected` | effectively once | `event_id`, `booking_id`, `user_id`, `request_id`, `stars`, `reason`, `occurred_at` |
| `BookingConfirmed`, `BookingCancelled` (existing) | `booking` | `booking.events` | `booking_id` | booking-service | adds `user-service-booking-events` | effectively once | unchanged |
| `SeatReserved` (existing, new field) | `seat_reservation` | `seat_reservation.events` | `booking_id` | event-service | `booking-service-SeatReserved` | effectively once | adds `total_price_minor`, optional for the consumer |

Headers: the Debezium Outbox Event Router puts `event_type` and `event_id` on every message. user-service
takes the request id and its dedupe id for `StarRedemptionRequested` from the `event_id` header, and for
`StarRedemptionWithdrawn` it dedupes on the header and reads the request to withdraw from `request_id` in
the payload. In user-service a message with no `event_type` header, an empty payload or a missing or
invalid `event_id` header is poison and goes to the DLQ. booking-service dedupes on the `event_id` in the
payload and checks only the `event_type` header, an empty payload and that the payload parses.

`reason` is one of `invalid_amount`, `tier_limit`, `insufficient_stars`, `booking_closed`,
`already_redeemed`. `invalid_amount` means the stars are not a positive multiple of 10 (each 10 stars is
5 percent). `tier_limit` means more stars than the member's tier allows: 20 for Bronze (10 percent), 30
for Silver (15), 40 for Gold (20) and 50 for Platinum (25). `insufficient_stars` means more than the
balance. Delivery is at-least-once on every hop (Debezium can re-emit, a consumer can crash
after its commit); the consumers' `processed_events` claim makes processing effectively once.

`BookingConfirmed` and `BookingCancelled` also drive earning and revoking stars (requirements R3 to R5 of
the epic): the first confirmed booking of a user for an event earns 10 stars, a `BookingCancelled` of the
last confirmed booking for that event revokes them, and a balance can go negative. event-service,
analytics-service and product-service already skip the `booking.events` types they do not handle.

## 4. Happy path

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB
    participant K as Kafka
    participant US as user-service
    participant UDB as user DB

    C->>BS: POST /api/v1/bookings/{id}/discount {stars}
    BS->>BDB: txn: SELECT bookings FOR UPDATE by owner → discount pending, request id + outbox(StarRedemptionRequested)
    BS-->>C: 202 Accepted {discount: {status: pending}}
    BS->>K: StarRedemptionRequested (booking.events, key=booking_id)
    K->>US: StarRedemptionRequested
    US->>UDB: txn: processed_events? → memberships FOR UPDATE → balance -stars + star_redemptions(redeemed) + star_transactions(redeemed) + outbox(StarsRedeemed)
    US->>K: StarsRedeemed (membership.events, key=booking_id)
    K->>BS: StarsRedeemed
    BS->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE (held, pending, same request id) → applied, discount_minor
    C->>BS: GET /api/v1/bookings/{id}
    BS-->>C: 200 {total_minor, discount: {status: applied, stars, percent, discount_minor}}
```

Terminal: `star_redemptions.status = 'redeemed'`, balance reduced by `stars`, one `star_transactions` row of
kind `redeemed`, and the booking's discount `applied`.

### 4.1 Earning stars

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB
    participant K as Kafka
    participant US as user-service
    participant UDB as user DB

    C->>BS: POST /api/v1/bookings/{id}/confirm
    BS->>BDB: txn: SELECT bookings FOR UPDATE (held, not expired, discount not pending) → confirmed + outbox(BookingConfirmed)
    BS-->>C: 200 {status: confirmed}
    BS->>K: BookingConfirmed (booking.events, key=booking_id)
    K->>US: BookingConfirmed
    US->>UDB: txn: processed_events? → memberships upsert and FOR UPDATE → membership_bookings
    alt first confirmed booking of this user for this event
        US->>UDB: txn: (same transaction) balance +10, qualifying +10, star_transactions(earned)
    else another confirmed booking exists, or this booking is recorded cancelled
        US->>UDB: txn: (same transaction) no star change
    end
```

A confirmed booking records `membership_bookings` as `confirmed`, so a request that arrives after the
confirm is rejected as `booking_closed` (5.5). The reverse, revoking earned stars on `BookingCancelled`, is
in 5.4.

## 5. Failure sequences

### 5.1 booking-service refuses at once

No event is written, nothing is spent. `POST /discount` answers `400` for stars outside 1 to 1000
(checked before any transaction; this is only a range check, so a `202` does not mean the amount is
valid: user-service decides later, and `stars = 5` is rejected there as `invalid_amount`), `404` for a booking that is not the caller's, and `409` for a booking
that is not `held`, whose hold expired, that has no price or a zero price (`SeatReserved` carried no
total, or a total of zero), or that already has a `pending` or `applied` discount. A `rejected` discount
can be requested again. `POST /confirm` answers `409 discount pending` while the
discount is `pending`. `DELETE /discount` answers `404` for another user's booking and `409` for one that
is not `held`.

### 5.2 user-service rejects the redemption

```mermaid
sequenceDiagram
    autonumber
    participant K as Kafka
    participant US as user-service
    participant UDB as user DB
    participant BS as booking-service
    participant BDB as booking DB

    K->>US: StarRedemptionRequested
    US->>UDB: txn: processed_events? → memberships FOR UPDATE → check amount, tier limit, balance, booking open, no redemption
    US->>UDB: txn: (same transaction) nothing deducted, star_redemptions(rejected) + outbox(StarRedemptionRejected with reason)
    US->>K: StarRedemptionRejected (membership.events, key=booking_id)
    K->>BS: StarRedemptionRejected
    BS->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE (held, pending, same request id) → rejected with reason
```

The rejection is recorded against the request id, so a redelivery of the same request is a no-op rather
than a second answer. The booking stays `held` at full price.

### 5.3 The owner removes the discount

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB
    participant K as Kafka
    participant US as user-service
    participant UDB as user DB

    C->>BS: DELETE /api/v1/bookings/{id}/discount
    BS->>BDB: txn: SELECT bookings FOR UPDATE by owner (held) → discount cleared + outbox(StarRedemptionWithdrawn) when it was pending or applied
    BS-->>C: 200 {discount: null}
    BS->>K: StarRedemptionWithdrawn (booking.events, key=booking_id)
    K->>US: StarRedemptionWithdrawn
    US->>UDB: txn: processed_events? → memberships FOR UPDATE → star_redemptions by request id
    alt the redemption is redeemed
        US->>UDB: txn: (same transaction) redemption released, balance +stars, star_transactions(refunded)
    else rejected, or never seen
        US->>UDB: txn: (same transaction) redemption recorded as released, no star change
    else already released
        US->>UDB: txn: (same transaction) no change
    end
```

Recording a withdrawal for a request user-service has not seen yet is what makes a request that arrives
later deduct nothing (5.5). While user-service is down the discount stays `pending`; the owner withdraws
it, confirms at full price, and the request and the withdrawal are consumed in order later.

### 5.4 The booking is cancelled or its hold expires

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB
    participant K as Kafka
    participant US as user-service
    participant UDB as user DB

    alt the owner cancels
        C->>BS: POST /api/v1/bookings/{id}/cancel
        BS->>BDB: txn: SELECT bookings FOR UPDATE → cancelled + outbox(BookingCancelled)
        BS-->>C: 200 {status: cancelled}
    else the hold expires
        BS->>BDB: txn: (reaper) held and expired → cancelled(hold_expired) + outbox(BookingCancelled)
    end
    BS->>K: BookingCancelled (booking.events, key=booking_id)
    K->>US: BookingCancelled
    US->>UDB: txn: processed_events? → memberships FOR UPDATE → membership_bookings cancelled
    opt the booking has redeemed stars
        US->>UDB: txn: (same transaction) redemption released, balance +stars, star_transactions(refunded)
    end
    opt it was the user's last confirmed booking for the event
        US->>UDB: txn: (same transaction) balance -10, qualifying -10, star_transactions(revoked)
    end
```

### 5.5 A replayed request arrives too late

```mermaid
sequenceDiagram
    autonumber
    participant K as Kafka
    participant US as user-service
    participant UDB as user DB
    participant BS as booking-service

    K->>US: StarRedemptionRequested
    US->>UDB: txn: processed_events? → memberships FOR UPDATE → redemption by request id and membership_bookings
    alt the request id is already released
        US->>UDB: txn: (same transaction) no change
    else the booking is recorded cancelled or confirmed
        US->>UDB: txn: (same transaction) nothing deducted + outbox(StarRedemptionRejected booking_closed)
        US->>K: StarRedemptionRejected (membership.events, key=booking_id)
        K->>BS: StarRedemptionRejected
        Note over BS: no pending request with that id, ignored (no-op)
    end
```

### 5.6 Failures of the messaging itself

| Failure | Detected by | Response |
|---|---|---|
| user-service down | the discount stays `pending` | the owner removes it and confirms at full price (5.3); the request and the withdrawal are consumed in order later |
| `StarRedemptionRequested` dead-lettered | DLQ alert on `booking.events.dlq` | as above; replaying it is safe (5.5) |
| `StarsRedeemed` or `StarRedemptionRejected` dead-lettered | DLQ alert on `membership.events.dlq` | the booking stays `pending` until withdrawn or expired; replay |
| `BookingCancelled` or `StarRedemptionWithdrawn` dead-lettered | DLQ alert | stars stay spent until replay |
| `BookingConfirmed` dead-lettered in user-service | DLQ alert | stars are not granted until replay, and a replay after a cancellation grants nothing |
| duplicate delivery | `processed_events` claim | commit, no change |
| transient database error | SQLSTATE | retry with backoff, then DLQ |
| unparsable payload, empty payload, missing `event_type` | either consumer | DLQ then commit |
| missing or invalid `event_id` header | user-service consumer | DLQ then commit |
| `StarsRedeemed` or `StarRedemptionRejected` for an unknown booking or another user's booking, or a `discount_percent` outside 0 to 100 | booking-service use case, permanent error | dead-lettered once to `membership.events.dlq`, booking unchanged |
| a request, withdrawal, cancellation or confirmation that contradicts what user-service recorded for that booking or redemption | user-service use case, `BookingMismatch` | dead-lettered once to `booking.events.dlq`, nothing written |
| `SeatReserved` without a total | null subtotal | the booking works, a discount is refused with `409` |

Three behaviours of the decision in user-service, settled while building it, differ in detail from the
sentence in the sequence diagram that lists the checks in order:

- A booking that user-service already holds for **another user** than the request names is a permanent
  error (`BookingMismatch`): the message is dead-lettered and nothing is written, not even the claim.
- **Any** recorded request id is a no-op, whatever its status (`redeemed`, `rejected` or `released`), so a
  redelivered request never produces a second answer.
- Reasons are decided **closed first**: `booking_closed`, then `already_redeemed`, then `invalid_amount`,
  `tier_limit` and `insufficient_stars` from the member's rules. A request for a closed booking is
  `booking_closed` even when its amount is also wrong.

Accepted trade-off: for a booking user-service has not recorded, it does not check that `user_id` owns the
booking. It trusts `booking.events`, which only booking-service writes, and booking-service takes the
owner from the verified token and checks the booking is the caller's before it publishes.

## 6. Compensation map

| Forward step | Failure trigger | Compensation | Terminal state |
|---|---|---|---|
| discount `pending` (booking-service) | `StarRedemptionRejected` | discount `rejected` (3b) | full price |
| discount `pending` | no answer | the owner withdraws (4), or the hold expires | cleared, or booking cancelled |
| stars spent (user-service, 2) | `StarRedemptionWithdrawn` or `BookingCancelled` | stars refunded once (5, 6) | redemption `released` |
| stars earned | `BookingCancelled` | stars revoked | balance may be negative |

A compensation is a new forward transaction, never a rollback. The refund is guarded by the redemption's
status: only `redeemed` becomes `released`, so a withdrawal and a cancellation arriving in either order
return the stars once.

## 7. Stuck-saga policy

The only non-terminal state is a `pending` discount, and it sits on a `held` booking. It ends with the
answer, the owner's withdrawal, or booking-service's existing hold reaper, which cancels the booking and so
publishes `BookingCancelled` (5.4). There is **no new reaper** and no new timeout. A booking cannot be
confirmed while the discount is `pending`, so stars are never spent without the booking showing the
discount. Every dead-letter case in 5.6 is visible through the existing DLQ alert and resolved by replaying
the record (`scripts/replay-dlq.sh`).

## 8. Idempotency and DLQ requirements per consumer

| Consumer | Group id | Idempotency | DLQ |
|---|---|---|---|
| user-service `EarnStars`, `RevokeStars`, `RedeemStars`, `WithdrawRedemption` | `user-service-booking-events` (one group, four types, other types acks-and-skips) | `processed_events` claim first, same transaction as the side effect; the request id is `event_id` | `booking.events.dlq` |
| booking-service `ApplyDiscount` | `booking-service-StarsRedeemed` | `processed_events` claim, then the request-id match on the booking | `membership.events.dlq` |
| booking-service `RejectDiscount` | `booking-service-StarRedemptionRejected` | same | `membership.events.dlq` |

Classification is the repo's: success or no-op → commit; transient SQLSTATE (`40001`, `40P01`, `55P03`,
`55006`, `53300`, `08xxx`, `57P01`/`57P02`/`57P03`) or no database code → retry with backoff from 250 ms
to 30 s up to `KAFKA_CONSUMER_MAX_ATTEMPTS` (default 20), then DLQ; constraint, data or schema errors,
poison payloads and permanent domain rejections (`BookingMismatch` in user-service, an answer for an unknown or another user's booking or an out-of-range percent in booking-service) → DLQ at once. The offset is
committed only after the message is resolved.

## 9. Infra delta

- **Topics** (`kafka-init` in `docker-compose.yml`): `membership.events` (3 partitions) and
  `membership.events.dlq` (1), named by `KAFKA_MEMBERSHIP_EVENTS_TOPIC`. `kafka-init` is a one-shot and
  the broker does not create topics on demand, so a stack that is already running needs
  `docker compose up kafka-init` once before user-service answers a request.
- **Debezium**: no new connector. The `user-service-outbox` connector routes `aggregate_type = membership`
  to `membership.events` through the Outbox Event Router (`${routedByValue}.events`).
- **user-service**: `KAFKA_BROKERS`, `KAFKA_BOOKING_EVENTS_TOPIC`, `KAFKA_CONSUMER_MAX_ATTEMPTS`, and
  `depends_on` `kafka` and `kafka-init` (not `connect-init`, which waits for user-service's own
  migration). Consumer group `user-service-booking-events` on `booking.events`.
- **booking-service**: `KAFKA_MEMBERSHIP_EVENTS_TOPIC`; consumer groups `booking-service-StarsRedeemed`
  and `booking-service-StarRedemptionRejected` on `membership.events`.
- **Migrations**: user-service `memberships`, `membership_bookings`, `star_redemptions`,
  `star_transactions`; booking-service nullable price and discount columns (`subtotal_minor`,
  `discount_request_id`, `discount_status`, `discount_stars`, `discount_percent`, `discount_minor`,
  `discount_reason`) with a `NOT VALID` check validated in a later file. All additive.
- **Kong**: `membership-routes` on `/api/v1/membership` (100 req/min, JWT); the discount routes sit under
  the existing `booking-routes`.

## 10. Choreography sanity check

No service knows the whole sequence. booking-service knows only that it asked and how to apply or reject
an answer; user-service knows only how to decide a request and what to return on a withdrawal or a
cancellation. The message pacts in `services/user-service/pacts/user-service-booking-service.json` feed
`StarRedemptionRequested`, `BookingConfirmed` and `BookingCancelled` to user-service's real parser.
