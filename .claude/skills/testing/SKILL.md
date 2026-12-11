---
name: testing
description: How tests are written in this repo — which tier a change needs (unit, integration, component), where each file lives, what each tier fakes, and the rules that keep suites small and high-value. Load it before writing or reviewing tests in any service.
user-invocable: false
---

# Testing in this repo

The layout follows github.com/buixuankhai1204/testing-in-microservices: unit tests next to the
code, every other tier one file per type in the service's `tests/` folder (`integration_repository`,
`integration_kafka`, `component_in_process`, `component_out_of_process`, `contract_consumer`,
`e2e`, shared helpers in `tests/common`; booking-service adds `integration_seat_lock`, user-service
`integration_gateways`). Run a tier with `scripts/run-tests.sh <tier> <service>`.

## Which tier a change needs

| You changed | Write |
|---|---|
| a `domain` rule or a use case | unit |
| a repository, a Kafka consumer adapter, an outbound HTTP gateway, the Redis adapter | integration |
| a handler, use-case wiring, consumer wiring, a background job | component |
| an event payload another service parses | contract (only when a pact already covers that pair) |

## Rules for every tier

- **Few and high-value.** Test logic that is easy to get wrong and hard to see by hand:
  arithmetic, boundaries, scheduling, idempotency, commit/rollback order, a bug just found. Skip
  plain state changes, single-`if` guards, field-copying constructors, constants and mappings.
  Merge same-shape cases into one table or scenario. Keep each suite about the size of the
  reference project's.
- **If a domain test is hard to write, the domain code is the problem.** A method whose result
  depends on the clock takes `now` as a parameter; the use case passes `time.Now().UTC()` /
  `Utc::now()`. No time-freezing crates, no mocks in domain tests.
- **The `Transactor` port is the only production seam.** Do not restructure production code for a
  test; if something needs more, cover it a tier up.
- Test names are sentences about behaviour. No comments in test code.
- Look at a neighbour service's tests first and copy their shape.

## Unit — next to the code, never Docker

Go `*_test.go`; Rust inline `#[cfg(test)]`; Node `*.spec.ts` beside the file.

- `domain`: no mocks. Entity constructors, methods and invariants, called and asserted.
- `usecase`: mocked `Repository` + fake transaction (Go: `FakeDB` in
  `internal/usecase/fakedb_test.go` and the gomock `MockRepository` from
  `go generate ./internal/usecase/`; Rust: the `#[cfg(test)] testing` helpers in
  `src/platform/port.rs` and the mockall mocks). Assert begin → repository calls (all handed the
  same transaction) → commit last; no commit when a step fails; a duplicate event commits and does
  nothing else; non-DB work that fails never opens a transaction.
- Also fair game: existing pure helpers such as the SQLSTATE retry classification and event wire
  parsers.

Finish with `go vet` + `gofmt` / `cargo clippy --all-targets -- -D warnings` + `cargo fmt`, then
`scripts/run-tests.sh unit <service>`.

## Integration — our adapter against the real component

Opt-in (Go build tag `integration`; Rust `#[ignore]`). Proves the adapter works, not the business
rules.

- **Repository vs Postgres**: one container per test binary, a throwaway database per test with
  the real migrations. Cover what SQL decides: idempotency keys (`processed_events`,
  `ON CONFLICT`), row locking (a rival waits), `SKIP LOCKED` claims, conditional updates, ordering
  and pagination, errors keeping their SQLSTATE, a rolled-back transaction leaving nothing.
- **Kafka consumer vs a broker** (`TEST_KAFKA_BROKERS` or Testcontainers, auto-create off): offset
  committed only after the use case ran; another group's event type skipped but committed; a
  poison message lands on `<topic>.dlq` with the original key, value and `x-dlq-*` headers while
  the next message gets through; a permanent failure is dead-lettered without retries; a
  transient one is retried; **no message is ever committed past one that could not be
  dead-lettered**.
- **HTTP gateways vs a stub server** (in-process `wiremock`, no Docker): status → saga-arm mapping,
  the `Idempotency-Key` header, timeouts, malformed bodies.

Unique topics and databases per test; a scripted use case drives the consumer. Product-service's
Kafka integration tests run only when the task's Verify list names them.

## Component — one service from its edges

Opt-in (Go build tag `component`; Rust `#[ignore]`), so the default test run stays Docker-free.

- **`component_in_process`**: production wiring behind a real HTTP listener on port 0, a real
  Postgres (a throwaway database per test from `tests/common`), Kafka stubbed by handing events
  straight to the parse function and use case. Assert HTTP responses, resulting state, and
  published events read through the `outbox_tap` table (because `WriteOutbox` deletes its row).
  Cover happy path, a refusal, idempotent redelivery, an out-of-order event, bad requests, the
  database being gone. About eight tests per service.
- **`component_out_of_process`**: the compiled binary with production-like env vars against real
  Postgres and Kafka, driven only from outside. One saga journey, a poison message ending in the
  DLQ while the service keeps serving, the background job wired only in `main`, refusing to start
  without required config. Two or three tests; stop the process gracefully.

Poll with an `eventually` helper, never fixed sleeps.

## Gotchas

- `cargo test` in user-service rewrites `services/user-service/pacts/*.json`; restore them
  (`git checkout -- services/user-service/pacts`) unless the change is about the contract.
- Generated gomock files are git-ignored; run `go generate ./internal/usecase/` first.
- The Go contract tests need the Pact FFI library (`pact-go install -d ~/.pact/lib`,
  `CGO_LDFLAGS="-L$HOME/.pact/lib"`).
- A developer's compose stack may be running: Docker tiers use their own containers and ports.
- The e2e tier and anything else that needs the whole stack runs in the ticket's own environment
  (`scripts/ticket-env.py`, the `ticket-env` skill), never in the developer's stack:
  `eval "$(python3 scripts/ticket-env.py env <env>)"` sets `E2E_BASE_URL`, the admin ids,
  `E2E_JWT_PRIVATE_KEY_FILE` and `TEST_*` for that environment.
