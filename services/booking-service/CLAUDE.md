# booking-service

`booking-service` (Rust/axum — creates a pending booking, then holds or cancels it from `SeatReserved` / `SeatReservationFailed`, lets the owner confirm a held one within 10 minutes, lets the owner start checkout (`POST /api/v1/bookings/{id}/checkout`, which freezes the amount and publishes `BookingPaymentRequested`; `PAYMENTS_ENABLED` and `PAYMENT_CURRENCY`), reaps stale pending ones and expired holds, lets the owner cancel, caps one user at 10 seats per event, and lets the admins in `BOOKING_ADMIN_USER_IDS` list and read any booking and summarise an event's bookings)
