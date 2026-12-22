# payment-service

`payment-service` (Go — owns payment attempts for bookings and their refunds; epic `docs/epics/550-booking-payments`).
Clean Architecture as in `event-service`; read the root `CLAUDE.md` first. Provider secrets come from the
environment only, and the request log never carries query strings, headers, card data or signatures.
`PAYMENT_PROVIDER_MODE=stub` is refused when `PAYMENT_ENV=production`.

VNPay adapter behaviour: `QueryStatus` maps transaction status `00` to paid, `02` to failed, and `01`, `05`, `06` and response `91` to pending; every other status is a transient `ProviderError`. `ExpireSession` returns `ErrNotSupported` when configured (VNPay has no cancel API; expiry is enforced by `vnp_ExpireDate`). A duplicate refund reply (`94`) is a transient error and never success.
