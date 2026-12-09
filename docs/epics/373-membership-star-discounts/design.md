# Design: Membership tiers and star discounts on tickets

Epic: [epic.md](epic.md) · Tasks: [tasks.md](tasks.md)

## Overview

user-service owns stars: it earns and revokes them from `BookingConfirmed` / `BookingCancelled` and is
the only writer of balances. booking-service owns the price of a booking: event-service adds the seat
total to `SeatReserved`, and booking-service stores it when it holds the booking. Spending stars is a
choreography saga keyed by `booking_id`: booking-service records a `pending` discount and publishes
`StarRedemptionRequested`; user-service spends the stars or refuses and answers on `membership.events`;
booking-service applies or rejects the discount. Compensation is the owner's withdrawal or the
`BookingCancelled` that already exists. All booking-side messages share `booking.events` and its
partition key, so user-service sees a request, its withdrawal and the booking's end in order.

## Sequence diagrams

Every requirement appears in at least one step. Steps are cited as `D<n>.<step>`.

### D1 — A held booking gets its price

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant ES as event-service
    participant EDB as event DB
    participant K as Kafka
    participant BS as booking-service
    participant BDB as booking DB

    ES->>EDB: txn: processed_events? → SELECT seats FOR UPDATE → seats reserved + seat_reservations(held) + outbox(SeatReserved with total_price_minor)
    Note over EDB,K: Debezium tails the WAL
    ES->>K: SeatReserved (seat_reservation.events, key=booking_id)
    K->>BS: SeatReserved
    BS->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE (pending) → held, subtotal_minor = total_price_minor + outbox(BookingHeld)
    C->>BS: GET /api/v1/bookings/{id}
    BS-->>C: 200 {status: held, subtotal_minor, total_minor, discount: null}
```

### D2 — A confirmed booking earns stars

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

### D3 — The buyer reads their membership

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant US as user-service
    participant UDB as user DB

    C->>US: GET /api/v1/membership
    US->>UDB: txn: (read only) memberships by caller
    US-->>C: 200 {tier, balance, qualifying_stars, next_tier, max_discount_percent, redeem_step}
    C->>US: GET /api/v1/membership/transactions?limit=20&offset=0
    US->>UDB: txn: (read only) count and page of star_transactions by caller
    US-->>C: 200 {data, pagination}
```

### D4 — Stars are spent on a held booking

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

### D5 — booking-service refuses at once

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant BS as booking-service
    participant BDB as booking DB

    C->>BS: POST /api/v1/bookings/{id}/discount {stars}
    alt stars outside 1 to 1000, checked before any transaction
        BS-->>C: 400 invalid stars
    else stars in range
        BS->>BDB: txn: SELECT bookings FOR UPDATE by owner, rolled back on refusal
        alt not the caller's booking
            BS-->>C: 404 booking not found
        else not held, hold expired, no price, or a discount already pending or applied
            BS-->>C: 409 with the reason
        end
    end
    C->>BS: POST /api/v1/bookings/{id}/confirm
    BS->>BDB: txn: SELECT bookings FOR UPDATE (held, discount pending), rolled back
    BS-->>C: 409 discount pending
    C->>BS: DELETE /api/v1/bookings/{id}/discount
    BS->>BDB: txn: SELECT bookings FOR UPDATE by owner, rolled back on refusal
    alt not the caller's booking
        BS-->>C: 404 booking not found
    else the booking is not held
        BS-->>C: 409 booking is not held
    end
```

### D6 — user-service rejects the redemption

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
    BS->>BDB: txn: processed_events? → SELECT bookings FOR UPDATE (pending, same request id) → rejected with reason
```

### D7 — The owner removes the discount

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

### D8 — The booking is cancelled or its hold expires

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

### D9 — A replayed request arrives too late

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
        Note over BS: no pending request with that id, ignored
    end
```

## Changes by service

### event-service (Go)

| Layer | Change |
|---|---|
| domain | `SeatReservedEvent` gains `TotalPriceMinor int64` (`total_price_minor`) |
| usecase | `ReserveSeatUseCase` sums `PriceMinor` of the seats it already locked and passes it to the event |
| adapter, migrations | none: `LockSeatsForReservation` already selects `price_minor` |

### booking-service (Rust)

| Layer | Change |
|---|---|
| domain | `Booking` gains `subtotal_minor: Option<i64>` and `discount: Option<Discount>` (`request_id`, `status` pending/applied/rejected, `stars`, `percent`, `discount_minor`, `reason`); `total_minor()`, which ignores the discount on a cancelled booking, and the response then returns `discount: null`; `request_discount`, `apply_discount`, `reject_discount`, `withdraw_discount`; `confirm` refuses a pending discount; events `StarRedemptionRequested`, `StarRedemptionWithdrawn`; `SeatReserved.total_price_minor` optional |
| platform/port | `BookingRepository::update_pricing(tx, booking)` writes only the price and discount columns |
| usecase | `HoldBooking` stores the subtotal; `RequestDiscount`, `WithdrawDiscount` (owner, `find_for_update_by_user`, one transaction); `ApplyDiscount`, `RejectDiscount` (`mark_processed`, `find_for_update`) |
| adapter/http | `POST` and `DELETE /api/v1/bookings/{id}/discount`; `BookingResponse` gains `subtotal_minor`, `total_minor`, `discount` through the existing `From<&Booking>` |
| adapter/repository | select and update the new columns |
| adapter/messaging | two `SagaConsumer` handlers on `membership.events`: groups `booking-service-StarsRedeemed`, `booking-service-StarRedemptionRejected` |
| migrations | nullable `subtotal_minor`, `discount_request_id`, `discount_status`, `discount_stars`, `discount_percent`, `discount_minor`, `discount_reason`; checks added `NOT VALID`, validated in a later file |

### user-service (Rust)

| Layer | Change |
|---|---|
| domain | `Membership` (`balance`, `qualifying_stars`, `earn`, `revoke`, `redeem`, `refund`), `Tier::for_stars`, discount percent for stars and tier limit; events `StarsRedeemed`, `StarRedemptionRejected` with `aggregate_type = membership`, `aggregate_id = booking_id`; `UserError::Repository` also carries the SQLSTATE |
| platform/port | `MembershipRepository`: `mark_processed`, `lock_member` (upsert then `FOR UPDATE`), booking and redemption reads and writes, history insert and page, `write_outbox` |
| usecase | `GetMembership`, `ListStarTransactions` (read only); `RecordJoinedBooking`, `RecordCancelledBooking`, `RedeemStars`, `WithdrawRedemption` (one transaction each, member row locked first) |
| adapter/http | `GET /api/v1/membership`, `GET /api/v1/membership/transactions`, DTO mappers, `Pagination` reused |
| adapter/messaging | one consumer, group `user-service-booking-events`, on `booking.events`: handles `BookingConfirmed`, `BookingCancelled`, `StarRedemptionRequested`, `StarRedemptionWithdrawn`, skips the rest; manual commit, retry, `booking.events.dlq`, graceful shutdown |
| migrations | `memberships`, `membership_bookings`, `star_redemptions`, `star_transactions` |

One group for four types keeps the per-booking order of the partition, which four groups would lose.

### web (React)

| Area | Change |
|---|---|
| `features/membership` | API, tier card with progress, paginated history |
| `app/pages/ProfilePage.tsx` | shows the membership feature |
| `app/pages/BookingPage.tsx` | composes bookings and membership: price lines, stars selector limited by balance and tier, remove action, polling while pending, rejection reason, confirm disabled while pending |

## API

| Method | Path | Auth | Kong route and limit | Request | Responses |
|---|---|---|---|---|---|
| GET | `/api/v1/membership` | JWT | new `membership-routes`, 100/min | none | 200 `{tier, balance, qualifying_stars, next_tier: {tier, stars_needed} or null, max_discount_percent, redeem_step: {stars: 10, percent: 5}}`; 401 |
| GET | `/api/v1/membership/transactions` | JWT | `membership-routes`, 100/min | `limit`, `offset` | 200 `{data: [{id, kind, stars, booking_id, event_id, created_at}], pagination}`; 400; 401 |
| POST | `/api/v1/bookings/{id}/discount` | JWT | `booking-routes`, 300/min | `{stars}` | 202 booking; 400; 401; 404; 409 |
| DELETE | `/api/v1/bookings/{id}/discount` | JWT | `booking-routes`, 300/min | none | 200 booking, also when there was no discount; 401; 404; 409 not held |
| GET | `/api/v1/bookings`, `/api/v1/bookings/{id}` (existing) | JWT | unchanged | unchanged | adds `subtotal_minor`, `total_minor`, `discount` |
| POST | `/api/v1/bookings/{id}/confirm` (existing) | JWT | unchanged | unchanged | adds 409 `discount pending` |

## Events

| Event | aggregate_type | Topic | Key | Producer | Consumer group(s) | Delivery | Payload |
|---|---|---|---|---|---|---|---|
| `SeatReserved` (existing, new field) | `seat_reservation` | `seat_reservation.events` | `booking_id` | event-service | `booking-service-SeatReserved` | effectively once | adds `total_price_minor` int, optional for the consumer |
| `StarRedemptionRequested` (new) | `booking` | `booking.events` | `booking_id` | booking-service | `user-service-booking-events` | effectively once | `event_id` (also the request id), `booking_id`, `user_id`, `ticketed_event_id`, `stars`, `occurred_at` |
| `StarRedemptionWithdrawn` (new) | `booking` | `booking.events` | `booking_id` | booking-service | `user-service-booking-events` | effectively once | `event_id`, `booking_id`, `user_id`, `request_id`, `occurred_at` |
| `StarsRedeemed` (new) | `membership` | `membership.events` | `booking_id` | user-service | `booking-service-StarsRedeemed` | effectively once | `event_id`, `booking_id`, `user_id`, `request_id`, `stars`, `discount_percent`, `occurred_at` |
| `StarRedemptionRejected` (new) | `membership` | `membership.events` | `booking_id` | user-service | `booking-service-StarRedemptionRejected` | effectively once | `event_id`, `booking_id`, `user_id`, `request_id`, `stars`, `reason` (`invalid_amount`, `tier_limit`, `insufficient_stars`, `booking_closed`, `already_redeemed`), `occurred_at` |
| `BookingConfirmed`, `BookingCancelled` (existing) | `booking` | `booking.events` | `booking_id` | booking-service | adds `user-service-booking-events` | effectively once | unchanged |

event-service, analytics-service and product-service already skip `booking.events` types they do not
handle.

### Compensation map

| Forward step | Failure trigger | Compensation | Terminal state |
|---|---|---|---|
| discount `pending` (booking-service) | `StarRedemptionRejected` | discount `rejected` | full price |
| discount `pending` | no answer | owner withdraws, or the hold expires | cleared, or booking cancelled |
| stars spent (user-service) | `StarRedemptionWithdrawn` or `BookingCancelled` | stars refunded once | redemption `released` |
| stars earned | `BookingCancelled` | stars revoked | balance may be negative |

### Stuck saga

The only non-terminal state is a `pending` discount, and it sits on a `held` booking. It ends with the
answer, the owner's withdrawal, or booking-service's existing hold reaper. No new reaper. A booking
cannot be confirmed while pending, so stars are never spent without the booking showing the discount.

### Topic, DLQ and connector delta

New topics `membership.events` (3 partitions) and `membership.events.dlq` (1) in `kafka-init`. No new
connector: the user-service connector routes `aggregate_type = membership` to `membership.events`.
user-service gains `KAFKA_BROKERS`, `KAFKA_BOOKING_EVENTS_TOPIC`, `KAFKA_CONSUMER_MAX_ATTEMPTS` and
`depends_on` `kafka` and `kafka-init`; booking-service gains `KAFKA_MEMBERSHIP_EVENTS_TOPIC`. The saga is
written to `docs/sagas/membership-discount.md`.

## Data

1. booking-service migration A: add the seven nullable columns; add `bookings_discount_check NOT VALID`
   (status in the three values or null, amounts not negative, percent 0 to 100).
2. booking-service migration B: `VALIDATE CONSTRAINT`.
3. user-service migration: `memberships` (`user_id` PK, `balance BIGINT`, `qualifying_stars BIGINT >= 0`,
   `updated_at`); `membership_bookings` (`booking_id` PK, `user_id`, `ticketed_event_id`, `status`
   confirmed or cancelled, index `(user_id, ticketed_event_id, status)`); `star_redemptions`
   (`request_id` PK, `booking_id`, `user_id`, `stars` nullable because a withdrawal for a never-seen
   request records a row without it, `status` checked in (`redeemed`, `rejected`, `released`), unique
   partial index on `booking_id` where `status = 'redeemed'`, index `(booking_id)`);
   `star_transactions` (`id` PK, `user_id`, `booking_id`, `ticketed_event_id` nullable, `kind` checked in (`earned`, `revoked`, `redeemed`, `refunded`), signed
   `stars`, `created_at`, index `(user_id, created_at DESC, id)`).

No foreign key to `users`: rows come from an at-least-once stream. The unused `user_booking_stats`
table is left as it is.

## Failure handling

| Failure | Detected by | Response | Diagram |
|---|---|---|---|
| user-service down | discount stays `pending` | the owner removes it and confirms at full price; the request and withdrawal are consumed in order later | D7 |
| `StarRedemptionRequested` dead-lettered | DLQ alert | same as above; replay is safe | D9 |
| `StarsRedeemed` or `StarRedemptionRejected` dead-lettered | DLQ alert | booking stays `pending` until withdrawn or expired; replay | D7 |
| `BookingCancelled` or `StarRedemptionWithdrawn` dead-lettered | DLQ alert | stars stay spent until replay | D7, D8 |
| `BookingConfirmed` dead-lettered in user-service | DLQ alert | stars are not granted until replay, and replay after a cancellation grants nothing | D2 |
| duplicate delivery | `processed_events` | commit, no change | D2, D9 |
| transient database error | SQLSTATE | retry with backoff, then DLQ | all consumers |
| unparsable payload or missing `event_type` | consumer | DLQ then commit | all consumers |
| `SeatReserved` without a total | null subtotal | booking works, discount refused with 409 | D5 |

## Security

Membership reads and discount writes take the user from the JWT `sub`; no user id is accepted from the
request. A foreign booking answers 404. user-service trusts `user_id` in `booking.events` because only
booking-service writes those, and booking-service takes it from the verified token. booking-service
refuses a percent outside 0 to 100 from `StarsRedeemed` as a permanent error. Amounts are computed
server side with overflow-safe integer arithmetic.

## Observability

Existing RED metrics and access logs cover the new routes. The new consumers log `event_id`,
`aggregate_id`, group and offset. The existing DLQ alert matches every `.dlq` topic, and kafka-exporter's
group filter matches the new groups. No new alert.

## Rollout

user-service, event-service, booking-service, then web; Kong reloads for the new route. Every schema
change is additive and every payload change is optional, so old and new versions run together. While old
booking-service pods still serve, they can confirm a booking whose discount is pending; the stars are
returned only if that booking is cancelled. The web app, deployed last, is the only client that creates
discounts. Rollback is the reverse order. The columns and tables stay, and so must their migration files: `sqlx::migrate!` makes a binary that lacks an applied migration fail at startup, so a rollback reverts code, not migrations.

## Decisions

| Decision | Why | Alternatives considered |
|---|---|---|
| user-service owns stars | the requester's choice | a membership service; product-service |
| Price travels in `SeatReserved` | the seats are already locked there and no call is added | booking-service asking event-service over HTTP; a price projection |
| The client asks booking-service, not user-service | the booking owns the total and the hold, so one resource shows the result | user-service issuing vouchers |
| Confirm is blocked while pending, with withdraw as the way out | stars are never spent without a visible discount | auto-dropping the discount on confirm |
| Percent per star block | needs no price in user-service and no currency | a fixed money value per star |
| Balance may go negative | stops spending stars and then cancelling the booking that earned them | refusing the cancel; clamping at zero |

## Traceability

| Requirement | Diagram steps | Tasks |
|---|---|---|
| R1 | D1.1–D1.2 | T1, T3 |
| R2 | D1.3–D1.6 | T2, T3 |
| R3 | D2.5–D2.7 | T4, T7, T8, T9 |
| R4 | D2.6, D2.8 | T8, T9 |
| R5 | D8.6–D8.7, D8.9 | T8, T9 |
| R6 | D3.1–D3.3 | T5 |
| R7 | D3.1–D3.3 | T6 |
| R8 | D3.4–D3.6 | T6 |
| R9 | D4.1–D4.4 | T2, T12, T13 |
| R10 | D5.1–D5.5 | T12, T13 |
| R11 | D4.5–D4.7 | T10 |
| R12 | D6.1–D6.4 | T10 |
| R13 | D4.6 | T4, T10 |
| R14 | D4.8–D4.11 | T12, T14 |
| R15 | D6.5–D6.6 | T12, T14 |
| R16 | D5.6–D5.8 | T12, T13 |
| R17 | D7.1–D7.4 | T12, T13 |
| R18 | D8.5–D8.8 | T11 |
| R19 | D9.1–D9.6 | T10, T11 |
| R20 | D3.1–D3.6 | T15 |
| R21 | D4.1–D4.11, D5.1–D5.8, D6.5–D6.6, D7.1–D7.3 | T16, T17 |
| R22 | D5.9–D5.12 | T13 |
| R23 | D8.3 | T12, T13 |
| R24 | D4.9, D9.6 | T12, T14 |
| R25 | D7.5–D7.9 | T11 |
