# payment-service

`payment-service` (Go — owns payment attempts for bookings and their refunds; epic `docs/epics/550-booking-payments`).
Clean Architecture as in `event-service`; read the root `CLAUDE.md` first. Provider secrets come from the
environment only, and the request log never carries query strings, headers, card data or signatures.
`PAYMENT_PROVIDER_MODE=stub` is refused when `PAYMENT_ENV=production`.
