# payment-service

`payment-service` (Go — owns payment attempts for bookings and their refunds; epic `docs/epics/550-booking-payments`).
Clean Architecture as in `event-service`; read the root `CLAUDE.md` first. Provider secrets come from the
environment only, and the request log never carries query strings, headers, card data or signatures.
`PAYMENT_PROVIDER_MODE=stub` is refused when `PAYMENT_ENV=production`.

VNPay adapter behaviour: `QueryStatus` maps transaction status `00` to paid, `02` to failed, and `01`, `05`, `06` and response `91` to pending; every other status is a transient `ProviderError`. `ExpireSession` returns `ErrNotSupported` when configured (VNPay has no cancel API; expiry is enforced by `vnp_ExpireDate`). A duplicate refund reply (`94`) is a transient error and never success.

Stripe adapter behaviour: sessions are Checkout Sessions in `mode=payment` with `Idempotency-Key` equal to the payment id, the amount sent as is (VND is zero-decimal) and a lifetime clamped to Stripe's 30 minute to 24 hour window. `ParseWebhook` checks `Stripe-Signature` (HMAC-SHA256 over `t.body`, any matching `v1`, 5 minute tolerance, constant-time compare) before any lookup and keys the event on the Stripe event id; session events of other types are returned as `pending` with no payment id. `QueryStatus` maps `complete`+`paid` to paid, `open` and `complete`+`unpaid` to pending, `expired` to expired and an empty `provider_ref` to expired; anything else is a transient `ProviderError`. `ExpireSession` returns `ErrSessionCompleted` for a session that already completed. `Refund` is success only when Stripe answers `succeeded` (idempotency key `refund-<payment id>`); `pending`, `requires_action`, unknown statuses and a 409 are transient, `failed`, `canceled` and other 4xx are permanent. An empty `STRIPE_SECRET_KEY` or `STRIPE_WEBHOOK_SECRET` returns `ErrNotConfigured` from every method.
