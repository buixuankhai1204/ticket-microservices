# payment-service

Go microservice for booking payments (VNPay, Stripe cards, Visa). Container port **8087**, host `127.0.0.1:8088`,
database `postgres-payment` on `127.0.0.1:5438`. Gateway prefixes: `/api/v1/payments` (JWT) and
`/api/v1/payment-webhooks` (no JWT, provider signature).

This scaffold serves `/healthz`, `/readyz` and `/metrics`, applies migrations and holds the configuration.
Payment tables, consumers, handlers and provider adapters arrive in later tasks of epic 550.

## Configuration

| Variable | Meaning |
|---|---|
| `DATABASE_URL`, `DB_MAX_CONNS` | Postgres |
| `KAFKA_BROKERS`, `KAFKA_BOOKING_EVENTS_TOPIC`, `KAFKA_PAYMENT_EVENTS_TOPIC`, `KAFKA_CONSUMER_MAX_ATTEMPTS` | Kafka |
| `PAYMENT_ENV` | stub mode starts only when this is `development` or `test`; unset, empty, `production` or any other value refuses it (compose sets `development`) |
| `PAYMENT_PROVIDER_MODE` | `stub` (default outside production) or `live` (default in production) |
| `PAYMENT_CURRENCY`, `PAYMENT_RETURN_URL` | currency (default `VND`), where the provider sends the customer back |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET` | provider secrets, read only from the environment and never logged |

## Tests

`scripts/run-tests.sh unit payment`. Integration, component and e2e files go in `tests/` behind their build tags.
