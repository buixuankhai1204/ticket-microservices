# user-service

Rust (axum) service on port 8081: register, login, profile, subscriptions and the renewal jobs.

## Who can read users

`GET /api/v1/users/{id}` answers the user themself and the ids in `USER_ADMIN_USER_IDS`
(comma-separated, empty by default); anyone else gets `404`. `GET /api/v1/users` is for
those admins only and answers `403` to others. The service verifies the token itself, so
this also holds on port 8081.

## Registration and login rules

- Email addresses are trimmed and lower-cased, must look like `local@domain.tld`, and are
  matched without regard to case.
- Passwords are 8 to 128 characters.
- After 10 attempts for one email within 15 minutes without a success, login answers `429`
  until that window has passed. A successful login resets the count.

## Kafka

The service consumes `booking.events` in group `user-service-booking-events` (`BookingConfirmed` earns
stars, `BookingCancelled` revokes them) and `event.events` in group `user-service-event-events`
(`EventRescheduled` queues emails to ticket holders, `EventCancelled` withdraws the pending ones; see
`docs/sagas/event-reschedule-emails.md`). `KAFKA_BROKERS` is required; `KAFKA_BOOKING_EVENTS_TOPIC`
defaults to `booking.events`, `KAFKA_EVENT_EVENTS_TOPIC` to `event.events` and
`KAFKA_CONSUMER_MAX_ATTEMPTS` to `20`.

## Testing

| Tier | Where | Real | Faked | Docker |
|---|---|---|---|---|
| Unit | `src/**` (`#[cfg(test)]`) | domain and use cases | repositories, hasher, token issuer, gateways (`mockall`) and the transaction | no |
| Integration, repositories | `tests/integration_repository.rs` | the Postgres repositories (Testcontainers) | nothing | yes |
| Integration, gateways | `tests/integration_gateways.rs` | `HttpPaymentGateway`, `HttpEmailGateway` | the providers (in-process `wiremock`) | no |
| Component, in-process | `tests/component_in_process.rs` | `app::App` over real HTTP and Postgres | payment and email providers | yes |
| Component, out-of-process | `tests/component_out_of_process.rs` | the compiled binary, real Postgres and Kafka | payment and email providers (`wiremock`) | yes |
| Contract | `tests/contract_consumer.rs` (writes `pacts/`) | the HTTP gateways | the providers, as Pact | no |
| End-to-end | `tests/e2e.rs` | a running stack through Kong | nothing | stack |

```bash
cargo test                                      # unit, gateways, contract: no Docker
cargo test --test integration_repository -- --ignored
cargo test --test component_in_process -- --ignored
cargo test --test component_out_of_process -- --ignored
E2E_BASE_URL=http://localhost:8000 cargo test --test e2e -- --ignored
```

Set `TEST_DATABASE_URL` to reuse a Postgres instead of starting a container. Each test gets its
own throwaway database. Outbox rows are read back through an `outbox_tap` trigger table that the
test helpers install.
