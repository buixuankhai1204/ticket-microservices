# Sagas

## Implemented sagas

Implemented so far (reference these when wiring a new step): `user-service` emits two events on
`aggregate_type = "user"` → the `user.events` topic — `UserCreated` on the
`RegisterUserUseCase` transaction (which also inserts the users row) and `UserLoggedIn` on the
`LoginUserUseCase` transaction (a second, read-write txn after the credential check) — each
written+deleted via the repository `write_outbox` on that same transaction before the use case
commits; the Debezium `user-service-outbox` connector tails the WAL and routes both to
`user.events`. `analytics-service` consumes `user.events` with **two** consumer groups —
`analytics-service-UserCreated` (`RecordUserRegistrationUseCase` → `user_registrations`) and
`analytics-service-UserLoggedIn` (`RecordUserLoginUseCase` → `user_logins`) — each on its own
single transaction doing the `processed_events` check before projecting its read-model row.
Because one topic now carries two event types, each consumer **acks-and-skips** the other
group's `event_type` (guard on the header; a missing header is dead-lettered) rather than dead-lettering it; only poison of its
*own* type, permanent failures, and retry-exhausted messages go to `user.events.dlq`. Both Go
services (`event-service`, `analytics-service`) follow the usecase-owns-the-transaction shape
with the `Repository` port in `internal/platform/port/`.

`product-service` is the second publisher and the first Node consumer: it writes `ProductOrderPlaced` /
`ProductOrderCancelled` (`aggregate_type = "product_order"`, key `booking_id`) in the same transaction as the
order and stock change, and reacts to `BookingConfirmed` / `BookingCancelled` (monotonic `booking_refs`, so
`cancelled` always wins). analytics-service consumes the two order events with one group per event type and
a commutative upsert, so either arrival order converges.

The membership-discount saga (`docs/sagas/membership-discount.md`): `booking-service` records a `pending` discount
on a held booking and publishes `StarRedemptionRequested` on `booking.events`; `user-service` (the only writer of star
balances) decides it in one transaction and answers `StarsRedeemed` or `StarRedemptionRejected` on `membership.events`
(`aggregate_type = "membership"`, key `booking_id`, routed by the existing `user-service-outbox` connector, topic and DLQ
created in `kafka-init`). Its compensation is `StarRedemptionWithdrawn` or `BookingCancelled`, which refund the stars
once; the request id is the event id, and a request that arrives after its withdrawal or the booking's end deducts
nothing. The user-service consumer's one group handles four `booking.events` types, so the per-booking order of the
partition holds. booking-service consumes the two answers in groups `booking-service-StarsRedeemed` and
`booking-service-StarRedemptionRejected` (`KAFKA_MEMBERSHIP_EVENTS_TOPIC`) and applies or rejects the discount.

The booking-payment saga (`docs/sagas/booking-payment.md`, in progress): `POST /api/v1/bookings/{id}/checkout` marks a held booking
(`payment_requested_at`) and publishes `BookingPaymentRequested` with the frozen amount on `booking.events`; a later discount request
or withdrawal is refused. The publisher side is built; `payment-service` and `PaymentSucceeded` follow.

The event-reschedule emails (`docs/sagas/event-reschedule-emails.md`): `user-service` consumes `EventRescheduled` and
`EventCancelled` from `event.events` (`KAFKA_EVENT_EVENTS_TOPIC`, one group, `user-service-event-events`) and queues or
withdraws rows in `email_notifications`; it shares a per-event advisory lock with earning and revoking stars.
event-service publishes `EventRescheduled` when an edit moves the dates of an on-sale or paused event; replaying a
dead-lettered reschedule is not ordered against later ones.

The event-cancellation saga (`docs/sagas/event-cancellation.md`): an event is `draft`, `on_sale`, `paused` or
`cancelled`; only `on_sale` takes reservations, and every status change is recorded in `event_changes` in its
transaction. An admin cancels an on-sale or paused event that has not ended with a reason (1 to 500 characters), for
good; `event-service` writes `EventCancelled` (`aggregate_type = "event"`, key `ticketed_event_id`, topic
`event.events`) in that transaction. `booking-service` (group `booking-service-EventCancelled`) records the closure,
refuses new bookings and confirmations for the event, and its reaper cancels the open bookings one per transaction with
reason `event_cancelled`.

The booking-payment saga (design in `docs/epics/550-booking-payments/design.md`, written to `docs/sagas/booking-payment.md`
by a later task): `payment-service` is its own deployable unit. Its scaffold is in place: topics `payment.events` and
`payment.events.dlq` (`KAFKA_PAYMENT_EVENTS_TOPIC`), the `payment-service-outbox` connector (`aggregate_type = "payment"`)
and its database in `OUTBOX_DATABASES`. Nothing publishes or consumes yet.

The seat-reservation saga (`docs/sagas/seat-reservation.md`): `booking-service` publishes
`BookingRequested` → `event-service` reserves the seat and publishes
`SeatReserved`/`SeatReservationFailed` → `booking-service` holds the booking for 10 minutes or
compensates (cancels) it; the owner's confirm publishes `BookingConfirmed`, and a cancel or an
expired hold publishes `BookingCancelled`.
