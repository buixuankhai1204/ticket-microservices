# payment-service

`payment-service` (Go — owns payment attempts for bookings and their refunds; epic `docs/epics/550-booking-payments`).
Clean Architecture as in `event-service`; read the root `CLAUDE.md` first. Provider secrets come from the
environment only, and the request log never carries query strings, headers, card data or signatures.
`PAYMENT_PROVIDER_MODE=stub` is refused when `PAYMENT_ENV=production`.

VNPay has no cancel API: its `ExpireSession` returns `ErrNotSupported`, expiry is enforced by `vnp_ExpireDate` alone, and callers treat that error as a no-op (a late success goes through the refund path). A VNPay duplicate-request reply (`94`) and any unlisted `vnp_TransactionStatus` are never read as a completed refund or a failed payment: the refund stays a transient error and the status stays pending.
