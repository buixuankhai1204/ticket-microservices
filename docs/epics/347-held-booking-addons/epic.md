---
id: 347-held-booking-addons
title: Order food and drinks between seat pick and payment
issue: 347
status: running
merge_policy: auto
services: [booking-service, product-service, web]
approved_by: buixuankhai1204
approved_at: 2026-12-08T05:31:23Z
approved_spec_sha: 27c257a56feafbb3e3eb232ccc753ffad65a33c9
---

# Order food and drinks between seat pick and payment

## Problem

Food and drinks can only be ordered after a booking is confirmed. product-service accepts a
product order only for a booking it has recorded from `BookingConfirmed`, and the web booking
page shows the menu only once the booking is confirmed. A buyer who has just picked seats is
held for ten minutes with nothing to do but press "Confirm booking", then has to come back for
add-ons. Epic issue: #347.

## Outcome

While their seats are held, the buyer can add food and drinks to the booking, see seats and
add-ons together, and then confirm. If the hold expires or the booking is cancelled, the add-on
order is cancelled and its stock goes back on sale.

## Scope

- **In:** a `BookingHeld` event from booking-service; product-service recording held bookings
  and accepting orders for an unexpired hold; listing a booking's add-on orders; the web booking
  page offering the menu during the hold and summarising the order next to "Confirm booking".
- **Out:** a real payment provider (the confirm step is the payment step today and stays so);
  changing the ten-minute hold or extending it when add-ons are added; menus, prices and stock
  management; analytics changes (`ProductOrderPlaced` / `ProductOrderCancelled` are already
  projected).

## Requirements

| ID | Requirement | Proven by |
|---|---|---|
| R1 | WHEN booking-service moves a booking from `pending` to `held` THE booking-service SHALL write a `BookingHeld` event (booking, owner, ticketed event, seats, hold expiry) to its outbox in the same transaction. | unit: `HoldBookingUseCase` writes one `BookingHeld` before commit, none for a duplicate or a non-pending booking; component: the event appears in `outbox_tap` |
| R2 | WHEN product-service consumes `BookingHeld` THE product-service SHALL record the booking as `held` with its hold expiry, and SHALL NOT replace a `confirmed` or `cancelled` record. | integration (repository): every arrival order of held, confirmed and cancelled ends in the highest-ranked status |
| R3 | WHEN product-service consumes `BookingConfirmed` for a booking recorded as `held` THE product-service SHALL record it as `confirmed` and keep its placed order. | integration (repository): held → confirmed upgrade; component: the order stays `placed` |
| R4 | WHEN the owner places a product order for a `held` booking before its hold expires THE product-service SHALL accept it exactly as for a confirmed booking: price it, take the stock, store it as `placed` and publish `ProductOrderPlaced`. | component (in-process): 201 and stock reduced for a held booking |
| R5 | IF the owner places a product order for a `held` booking after its hold expiry THEN THE product-service SHALL refuse it with `409 booking hold expired` and change no stock. | unit: `assertOrderableBy(user, now)` at and after the expiry; component: 409 with stock unchanged |
| R6 | WHEN `BookingCancelled` arrives for a `held` booking THE product-service SHALL cancel its placed order with reason `booking_cancelled`, return the stock and publish `ProductOrderCancelled`. | component (in-process): held booking with an order, then `BookingCancelled` (reason `hold_expired`) |
| R7 | WHEN the owner lists product orders with a `booking_id` THE product-service SHALL return only that owner's orders for that booking, in the paginated envelope. | component: another user's booking id returns an empty page; invalid id is 400 |
| R8 | WHILE a booking is `held` THE web app SHALL offer the food and drinks menu on the booking page below "Confirm booking", and show the booking's add-on order with its total there for held, confirmed and cancelled bookings. | vitest (`app/booking.test.tsx`); Playwright flow in `web/e2e/` adds a drink during the hold, confirms, and still sees the order |
| R9 | IF an order is refused with `booking not confirmed`, or with `booking hold expired` on a booking the web knows is confirmed, THEN THE web app SHALL retry with its existing waits while the order button shows it is working, and when the retries run out show "The shop has not caught up with your booking yet. Try again in a moment."; IF it is refused with `booking hold expired` on a held booking THEN THE web app SHALL show "Your seat hold has expired, so food and drinks can no longer be added." | vitest on `describeOrderError` and the retry helper |
| R10 | WHEN a held booking is cancelled or its hold expires THE web app SHALL stop offering the menu and, polling for at most one minute, show the add-on order as cancelled with its reason. | vitest (`app/booking.test.tsx`) with a fake order API that turns the order cancelled on the second read |

## Constraints

- `/api/v1/product-orders` is already routed in `kong/kong.yml` (`product-order-routes`, JWT,
  300 req/min); no gateway change.
- Every consumer of `booking.events` skips event types it does not handle and commits the offset
  (event-service `consumer.go`, analytics-service `consumer.go`, product-service
  `booking-events.ts`), so a new `BookingHeld` on that topic is safe for them.
- Saga rules from CLAUDE.md: outbox write and delete in the state change's transaction,
  `processed_events` dedupe, SQLSTATE-based retry vs dead-letter, partition key `booking_id`.
- Migrations must be safe while the old product-service runs (expand only).
- Deploy order matters: product-service before booking-service (see design, Rollout).

## Assumptions

- A1: "Payment" is the existing confirm step. There is no payment provider for bookings and this
  epic adds none.
- A2: A booking keeps at most one placed add-on order (the existing
  `product_orders_one_placed_per_booking` rule). The composer is hidden while an order is placed;
  the summary offers the existing cancel action, and the buyer orders again after cancelling.
- A3: An order placed during the hold takes stock immediately; stock comes back only through
  `BookingCancelled` or the buyer's own cancel.
- A4: The hold is not extended when add-ons are added; the order shares the booking's ten minutes.
- A5: product-service judges hold expiry with its own clock against `hold_expires_at`; the
  seconds of clock difference between services are acceptable because booking-service still
  refuses a late confirm and the reaper still cancels.
- A6: The 409 message for a booking product-service has not seen stays `booking not confirmed`,
  so web clients from before this epic keep retrying it; only the wording shown to buyers changes.

## Open questions

- none
