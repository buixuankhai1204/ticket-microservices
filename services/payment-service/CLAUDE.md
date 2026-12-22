# payment-service

`payment-service` (Go — owns payment attempts for bookings and their refunds; epic `docs/epics/550-booking-payments`).
Clean Architecture as in `event-service`; read the root `CLAUDE.md` first. Provider secrets come from the
environment only, and the request log never carries query strings, headers, card data or signatures.
`PAYMENT_PROVIDER_MODE=stub` is refused when `PAYMENT_ENV=production`.

VNPay has no cancel API: its `ExpireSession` returns `ErrNotSupported` and expiry is enforced by `vnp_ExpireDate` alone. Callers must not treat that error as a failure. A success arriving for a locally expired attempt is a requirement for T9 to reconcile, with a test there. A VNPay duplicate-request reply (`94`) is a transient error and is never read as a completed refund. `QueryStatus` maps transaction status `00` to paid, `02` to failed and `01`, `05`, `06` and response `91` to pending; any other status returns a transient error. Requirement for T9/T11: the reconcile job (T11) must back off on this transient error and cap attempts for unmapped statuses, then settle or alert after the budget. Status `04` (reversed) is permanent at VNPay but is reported as a transient error here, so that budget matters.
