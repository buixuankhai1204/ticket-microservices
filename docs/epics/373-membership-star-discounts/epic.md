---
id: 373-membership-star-discounts
title: Membership tiers and star discounts on tickets
issue: 373
status: integrating
merge_policy: auto
services: [event-service, booking-service, user-service, web]
approved_by: buixuankhai1204
approved_at: 2026-12-09T03:22:57Z
approved_spec_sha: 66a92b1b4a0bc0bf1d0761fbc7793004ba96f52a
---

# Membership tiers and star discounts on tickets

## Problem

A buyer who comes back for event after event gets nothing for it: there is no loyalty record, no
tier and no discount. A booking also has no price: seats carry `price_minor` in event-service, but
booking-service stores only seat ids, so there is no total a discount could apply to. Epic issue: #373.

## Outcome

A buyer earns stars for each event they book and confirm, sees their tier (bronze, silver, gold,
platinum), star balance and history, and can spend stars while their seats are held to lower the
booking's total. Stars spent on a booking that ends cancelled come back.

## Scope

- **In:** the seat total on a held booking; stars, tiers and their history in user-service; applying,
  removing and rejecting a star discount on a held booking; the web profile and booking pages.
- **Out:** charging money (there is no payment provider for bookings); discounts on food, drink and
  add-on orders; admin screens or configurable tier rules; star expiry; check-in or attendance
  tracking; analytics read models for stars.

## Rules

| Tier | Qualifying stars | Largest discount per booking |
|---|---|---|
| bronze | 0 | 10% (20 stars) |
| silver | 50 | 15% (30 stars) |
| gold | 150 | 20% (40 stars) |
| platinum | 300 | 25% (50 stars) |

One joined event grants 10 stars. 10 spent stars give 5% off the booking's seat total. The discount in
minor units is `floor(subtotal * percent / 100)`.

## Requirements

| ID | Requirement | Proven by |
|---|---|---|
| R1 | WHEN event-service reserves a booking's seats THE event-service SHALL put `total_price_minor`, the sum of those seats' prices, in `SeatReserved`. | unit: `ReserveSeatUseCase` with seats of different prices and the serialized field name; contract: booking-service's `SeatReserved` pact carries the field |
| R2 | WHEN booking-service holds a booking from `SeatReserved` THE booking-service SHALL store the total as the booking's subtotal and return `subtotal_minor` and `total_minor` on booking reads, both null when the event carried no total. | unit: hold with and without a total; component (in-process): GET returns the amounts |
| R3 | WHEN user-service consumes `BookingConfirmed` and the user has no other confirmed booking for that event THE user-service SHALL add 10 stars to the balance and to the qualifying stars and record one `earned` history entry. | component (in-process): first confirm grants 10 |
| R4 | IF the event is a redelivery, the user already has a confirmed booking for that event, or the booking is already recorded as cancelled THEN THE user-service SHALL grant nothing. | unit: earn use case, one case each |
| R5 | WHEN `BookingCancelled` removes the user's last confirmed booking for an event THE user-service SHALL take 10 stars from the balance and the qualifying stars and record a `revoked` entry, letting the balance go below zero if the stars were spent. | unit: revoke with a spent balance; component: two bookings for one event, cancel both |
| R6 | THE user-service SHALL derive the tier from qualifying stars using the thresholds in Rules, so spending stars never lowers a tier. | unit: each threshold and one below it |
| R7 | WHEN a signed-in user requests `GET /api/v1/membership` THE user-service SHALL return their tier, balance, qualifying stars, next tier with the stars still needed, largest discount percent and redemption step, as bronze with zero stars for a user with no history. | component (in-process): new user and a silver user |
| R8 | WHEN a signed-in user requests `GET /api/v1/membership/transactions` THE user-service SHALL return only their own history, newest first, in the paginated envelope. | component: two users, pagination bounds |
| R9 | WHEN the owner of a held, unexpired booking with a subtotal above zero sends `POST /api/v1/bookings/{id}/discount` with a positive number of stars THE booking-service SHALL mark the discount `pending`, write `StarRedemptionRequested` in the same transaction and answer `202`. | component (in-process): 202 and the event in `outbox_tap` |
| R10 | IF the booking is not the caller's, is not held, has an expired hold, has no subtotal above zero or already has a `pending` or `applied` discount, or the stars are not between 1 and 1000, THEN THE booking-service SHALL answer `404`, `409` or `400` and change nothing. | unit: domain method, each refusal |
| R11 | WHEN user-service consumes `StarRedemptionRequested` for an open booking, with a multiple of 10 stars within the user's balance and tier limit, THE user-service SHALL deduct the stars, record the redemption and write `StarsRedeemed` in the same transaction. | unit: use case; component: balance drops and the event is written |
| R12 | IF the amount is not a multiple of 10, exceeds the tier limit or the balance, or the booking is already confirmed, cancelled or holding redeemed stars, THEN THE user-service SHALL deduct nothing and write `StarRedemptionRejected` with the reason. | unit: one case per reason |
| R13 | THE user-service SHALL never let two redemptions for one user together spend more than the balance. | integration (repository): two concurrent redemptions of the last 20 stars, one succeeds |
| R14 | WHEN booking-service consumes `StarsRedeemed` for the pending request of a held booking THE booking-service SHALL mark the discount `applied` and set the total to the subtotal minus `floor(subtotal * percent / 100)`. | unit: rounding; component: GET shows the new total |
| R15 | WHEN booking-service consumes `StarRedemptionRejected` for the pending request THE booking-service SHALL mark the discount `rejected` with the reason, leave the total at the subtotal and allow confirming or a new request. | unit: domain method |
| R16 | IF the owner confirms a booking whose discount is `pending` THEN THE booking-service SHALL answer `409 discount pending` and keep the booking held. | unit: `confirm`; component: 409 |
| R17 | WHEN the owner sends `DELETE /api/v1/bookings/{id}/discount` on a held booking THE booking-service SHALL clear any discount and write `StarRedemptionWithdrawn` for a pending or applied one in the same transaction. | unit: withdraw in each discount state; component: the event in `outbox_tap` |
| R18 | WHEN `BookingCancelled` arrives for a booking with redeemed stars THE user-service SHALL return them exactly once. | component: redeem, cancel, redeliver |
| R19 | IF `StarRedemptionRequested` is processed after its withdrawal or after the booking's cancellation THEN THE user-service SHALL deduct nothing. | unit: both orders |
| R20 | THE web app SHALL show the signed-in user's tier, balance, progress to the next tier and star history on the profile page. | vitest: profile with a fake membership API |
| R21 | WHILE a booking is held THE web app SHALL show its price, let the buyer apply and remove stars, follow a pending discount until it is applied or rejected, and keep "Confirm booking" disabled while it is pending. | vitest (`app/booking.test.tsx`); Playwright flow in `web/e2e/` applies stars to a second event's booking |
| R22 | IF `DELETE /api/v1/bookings/{id}/discount` names a booking that is not the caller's, or one that is not held, THEN THE booking-service SHALL answer `404` or `409` and change nothing. | component (in-process): another user's booking is 404, a confirmed one is 409, no event written |
| R23 | WHILE a booking is cancelled THE booking-service SHALL return `discount` as null and `total_minor` equal to the subtotal. | unit: response mapping of a cancelled booking with a discount |
| R24 | IF `StarsRedeemed` or `StarRedemptionRejected` matches no pending request of a held booking THEN THE booking-service SHALL change nothing. | unit: stale request id, confirmed and cancelled bookings |
| R25 | WHEN user-service consumes `StarRedemptionWithdrawn` for a request that redeemed stars THE user-service SHALL return those stars exactly once. | component: redeem, withdraw, redeliver |

## Constraints

- A new Kong route `/api/v1/membership` (user-service, JWT with `exp`, `limit_by: ip`). The discount
  routes sit under the existing `booking-routes`.
- No synchronous call between services. Each state change that another service needs goes through the
  transactional outbox and is consumed with `processed_events` dedupe and the SQLSTATE retry rule.
- Migrations are expand only, and the running versions must keep working beside the new ones.
- This is user-service's first Kafka consumer; it follows the consumer contract in CLAUDE.md.

## Assumptions

Defaults taken without asking. The reviewer can overturn any of them.

- A1: The tier names, thresholds, 10 stars per event and 5% per 10 stars are constants in code. Changing them is a code change.
- A2: A discount lowers the total shown and stored. Nothing is charged, today or by this epic.
- A3: Seat prices are in USD, as the web app already assumes. No currency field is added.
- A4: "Joining" an event is holding at least one confirmed booking for it, however many seats or bookings.
- A5: Cancelling a booking after the event also takes the stars back, because booking-service allows that cancel today.
- A6: A new consumer group reads `booking.events` from the earliest retained offset, so confirmed bookings still on the topic earn stars. There is no database backfill.
- A7: Bookings held before the rollout have no subtotal and cannot take a discount.
- A8: One discount per booking at a time. To change the amount, remove it and apply again.
- A9: The epic has 17 tasks, above the usual cap of 12. The requester chose one epic with small pull requests over two epics.

## Open questions

- none
