# Claude Code tooling reference

Moved out of CLAUDE.md so that it is read only when needed.

### Per-ticket environments (parallel tickets, isolated runtime)

Every ticket (an epic task, an epic's integration, an issue) that needs a running stack gets its
own environment from `scripts/ticket-env.py` (the `ticket-env` skill): a separate Compose project
`tkt-<env>` rendered from `docker-compose.yml` and built from the ticket's worktree, with its own
Postgres per service, Kafka, JWT key pair, admin id (in every `*_ADMIN_USER_IDS`), host ports
(slot `n` adds `30000 + 100·n`), memory limits and a copy of the mounted config. It holds only the
dependency closure of the services the ticket names (`scripts/ticket-env.json`: `booking` brings
`event`, `product` brings `booking`, `web` brings `user` and `event`; Kafka Connect only with an
outbox publisher; monitoring only on request); `add` / `remove` change that set later.
State lives in the main checkout's git-ignored `.ticket-envs/`.

- **A new service, port, connector or mount in `docker-compose.yml` goes into
  `scripts/ticket-env.json` in the same PR.** The tool refuses to render anything that would be
  shared with the host or another ticket, and `scripts/test_ticket_env.py` (CI: `ticket-env.yml`)
  checks every selection.
- Ids: `<epic-id>-t<k>`, `<epic-id>-epic`, `issue-<n>`. The spec names the services: an
  `Environment` line per task in `tasks.md`, and in the triage and plan comments of an issue.
- Lifecycle: the implementer runs `up` when a runtime check needs it and `stop` when done; the
  verifier runs `up --fresh`, so it proves the change on clean data; the orchestrator runs `down`
  after the merge and leaves it stopped, data kept, on `needs-human` or a hand-over. `gc` before each
  wave or run stops idle ones and removes those whose branch is gone from origin.
- Evidence: `status` (readiness, connectors, dead letters, consumer lag; exit 1 on a problem),
  `logs --grep <request or booking id>` across services, `token` for API calls. The verifier answers
  `INCOMPLETE` when a check that needs the environment did not run, and nothing merges on that.
- At most `TICKET_ENV_MAX` (default 3, the heavy-implementer cap) run at once. An agent touches only
  its own environment; `ticket-env-guard.sh` blocks plain `docker compose up`/`down` and
  `docker … prune` from a worktree.
- Unit, contract, integration and component tiers need no environment (Testcontainers already
  isolates them); the e2e tier, sagas across services, requests through Kong and the web
  Playwright flow do. `connect-init` reads its connector list from `CONNECTORS` (default: all four).

### Skills (`.claude/skills/`, invoked as `/name`)

| Skill | Use for |
|---|---|
| `epic` | Epic → spec (requirements, sequence diagrams, task plan) on a draft epic PR; run again to revise |
| `epic-run` | Approve the spec and let agents build, verify, review and merge it; run again to resume |
| `epic-status` | Read-only progress of one epic, or a list of all of them |
| `pr-writeup` | A PR description built from the diff and check output: diagram, evidence, review, risk |
| `sequence-diagrams` | Loaded by agents: diagram conventions the checker understands |
| `testing` | Loaded by agents: which test tier a change needs, where it lives, the rules for each |
| `ticket-env` | Loaded by agents: one isolated Compose stack per ticket with only the services it needs; up, env, add, remove, stop, down, gc |
| `new-go-service` / `new-rust-service` | Scaffold a new service in Clean Architecture, with pooling, health, graceful shutdown, request-ID logging, OTel tracing, `/metrics`, and the migrations runner wired in |
| `issue-triage` | Triage one issue or the backlog: type, duplicates, definition of ready, files, size, risk, status label, one triage comment |
| `issue` | One issue to one reviewed PR: plan comment, reproduce-first fix by the implementer, verifier and reviewers, merge on green if low risk |
| `issues` | Triage the backlog, then fix every `status: ready-for-agent` issue, several at a time, with one report |
| `new-go-api-endpoint` / `new-rust-api-endpoint` | Wire one operation through the layers: a REST endpoint (`http:`), a saga step (`publish:` / `consume:`), or both |
| `new-migration` | Author a timestamped SQL migration, expand/contract-safe, indexed, reversible |
| `add-caching` | Cache-aside Redis behind a `domain` port on a hot read path — TTL+jitter, fail-open, per-user keys, invalidation |
| `add-resilience` | Timeout + capped retry-with-jitter + circuit breaker + bulkhead on an outbound `domain` port |
| `add-observability` | Retrofit request-ID logs + OTel traces + `traceparent` across the outbox→Kafka→consumer hop + RED/consumer metrics |
| `scalability-review` | Read-only audit: statelessness, pool sizing, N+1, missing caching/metrics, tx scope, shutdown |
| `review-concurrency` | Read-only audit: race conditions, oversell/double-booking, tx ownership |

### Subagents (`.claude/agents/`, invoked via the Agent tool or by name)

| Agent | Use for |
|---|---|
| `implementer` | Builds one epic task or one issue in its own worktree (a bug is reproduced with a failing test first), runs the checks, opens its PR, fixes review findings |
| `verifier` | Runs build, lint, test and diagram checks for a task or a whole epic and reports pass/fail/skipped; never edits |
| `code-reviewer` | Read-only: a task PR against its Done-when criteria, requirements, CLAUDE.md conventions, test value, scope and PR honesty |
| `diagram-conformance-reviewer` | Read-only: sequence diagrams vs code in both directions, with a step-by-step evidence table |
| `spec-reviewer` | Read-only: epic.md / design.md / tasks.md coverage and consistency before the user reviews |
| `concurrency-reviewer` / `scalability-reviewer` | Read-only: the `review-concurrency` / `scalability-review` checklists as agents, so they run in parallel on a task |
| `security-reviewer` | Read-only: injection, secrets, JWT trust boundary, IDOR, unsafe consumers, log/trace leakage, Kong footguns |
| `api-contract-reviewer` | Read-only, whole-repo: HTTP routes vs `kong.yml` (path, method, port, auth, rate-limit plausibility) |
| `saga-consistency-reviewer` | Read-only, whole-repo: the choreography graph — orphan events, missing topics/DLQs/connectors, missing compensations, non-idempotent consumers, partition-wedge risk, stuck sagas |
| `migration-reviewer` | Read-only: migration files for rolling-deploy safety — lock-heavy DDL, breaking changes without expand/contract, `CONCURRENTLY` in a txn, missing indexes |
| `api-doc-sync` | Writer: keeps `docs/openapi/*.yaml`, the Postman collection, and `docs/curl-examples.md` in sync with handler code (code wins) |
| `unit-test-writer` | Writer (rules in the `testing` skill): unit tests next to the code — `domain` rules with no mocks, use cases against a mocked `Repository` and a fake transaction; few and high-value |
| `component-test-writer` | Writer (rules in the `testing` skill): component tests in `tests/` — one service in-process over real HTTP and Postgres with Kafka stubbed, or its compiled binary as a child process with real Postgres and Kafka |
| `integration-test-writer` | Writer (rules in the `testing` skill): integration tests in `tests/` for the adapters that wrap an external component — the Postgres repository and the Kafka consumer + dead-letter adapter against Testcontainers, the payment/email HTTP adapters against an in-process stub server |

`api-doc-sync` documents the HTTP surface only; the Kafka contract is the
`docs/sagas/` artifact, checked by `saga-consistency-reviewer`. `api-contract-reviewer`
checks code against `kong.yml`, not against the API docs — the two don't overlap.

`/new-*-api-endpoint` bootstraps `swaggo`/`utoipa` on a service's first endpoint (live
Swagger UI at `/swagger/` for Go, `/swagger-ui` for Rust). `api-doc-sync` still generates
from source, not by curling that live endpoint — ask before changing that.

Tests follow github.com/buixuankhai1204/testing-in-microservices: six types, **unit tests next
to the code and one file per other type in the service's `tests/` folder** (`integration_repository`,
`integration_kafka`, `component_in_process`, `component_out_of_process`, `contract_consumer`,
`e2e`, with shared helpers in `tests/common`; `booking-service` adds `integration_seat_lock` for
its Redis adapter).

| Type | Real | Faked | Run |
|---|---|---|---|
| Unit | the code under test | its collaborators: mocked `Repository` (gomock / mockall), fake transaction | `go test ./...` / `cargo test` |
| Integration | our adapter + a real Postgres / Kafka started with Testcontainers | nothing else (the payment/email HTTP adapters use an in-process stub server) | `-tags integration` / `--ignored` |
| Component, in-process | the wiring over real HTTP and a real Postgres (throwaway DB per test) | Kafka: events go straight to the code the consumer calls | `-tags component` / `--ignored` |
| Component, out-of-process | the compiled binary, real Postgres and Kafka | the other services (the test produces their events) | `-tags component` / `--ignored` |
| Contract | our event parsing / outbound HTTP client | the other side, as Pact messages or interactions (pacts committed in `pacts/`) | `-tags contract` / `cargo test` |
| E2E | the running stack through Kong | nothing | `-tags e2e` / `--ignored`, with `E2E_BASE_URL`; suites that create events also need `E2E_EVENT_ADMIN_USER_ID`, the user and analytics suites `E2E_USER_ADMIN_USER_ID` / `E2E_ANALYTICS_ADMIN_USER_ID`, (listed in the stack's `EVENT_ADMIN_USER_IDS`); suites that sign an admin token need `E2E_JWT_PRIVATE_KEY_FILE`, a copy of the stack's private key (`docker compose cp user-service:/run/jwt-private/jwt-private.pem <file>`) |

`scripts/run-tests.sh [unit|integration|component|contract|e2e] [analytics|event|booking|user|all]`
runs a tier for one or all services. Docker tiers start their own containers, or reuse
`TEST_DATABASE_URL` / `TEST_KAFKA_BROKERS`. Generated gomock files are git-ignored: run
`go generate ./internal/usecase/` before the Go unit tests. The Go contract tests need the Pact
FFI library (`pact-go install -d ~/.pact/lib`, then `CGO_LDFLAGS="-L$HOME/.pact/lib"`). The only
production change testing asks for is the `Transactor` port; do not restructure a service for a
test. `WriteOutbox` deletes the row it inserts, so component tests read published events through
a test-only trigger that copies each outbox row into an `outbox_tap` table. Use
`unit-test-writer` after a `domain` or use-case change, `integration-test-writer` after changing
a repository, a Kafka consumer adapter or an outbound HTTP gateway, and `component-test-writer`
after changing a handler or consumer wiring.

`scripts/test-infra.sh up|env|down` runs one shared Postgres and Kafka for the Docker test tiers
(`TEST_DATABASE_URL`, `TEST_KAFKA_BROKERS`); tests make their own databases and topics, and two
suites ran at once against it without interfering. `scripts/merge-task.py` merges a task PR from the
agents' report files, and `scripts/worktree.py` seeds and cleans worktrees.

Stress tests are a separate, manual thing: `scripts/run-stress.sh [--direct] [--keep-rate-limits]
<smoke|contention|soak>` runs the k6 scenarios in `tests/stress/` against the running compose
stack (see `docs/stress-testing.md`). For the run it lifts Kong's per-route rate limits by mounting
a sed-rewritten copy of `kong/kong.yml` (never edit the real one) and restores them on exit; the
seat-contention and soak scenarios assert the saga invariants (no oversold or double-confirmed
seat, nothing stuck `pending`, held seats released) rather than only latency.

A consumer adapter must never commit past a message it has not fully resolved. A handler
failure — in practice a failed dead-letter write — retries **the same message in place**; it
does not move on to the next one (a later commit would silently commit past it and lose it).
An empty payload is poison and goes to the DLQ like any other undeserializable message.

Two rules govern those tests. **If a domain test is hard to write, the domain code is the
problem** — refactor it (no mocks, no time-freezing crates) rather than work around it: a
domain method whose result is derived from the clock (a schedule, a deadline, a backoff)
takes `now` as a parameter and `usecase` passes `Utc::now()` / `time.Now().UTC()`, while pure
audit stamps and a UUID minted in the constructor stay as they are. And **write only
high-value tests** — logic that is easy to get wrong and hard to see by hand (arithmetic,
boundaries, scheduling, idempotency, a bug just found), not plain state changes, single-`if`
guards, field-copying constructors, constants or mappings. Keep each suite about the size
of the reference project's — merge same-shape tests into one scenario.

### Hooks (`.claude/settings.json` + `.claude/hooks/`)

- `pre-commit-check.sh` (`PreToolUse` on `Bash`) — only acts on a `git commit`. Lints/formats
  the Go, Rust and TypeScript services with staged changes (`gofmt`/`go vet`,
  `cargo fmt --check`/`cargo clippy -- -D warnings`, and for a staged `.ts`/`package.json`
  `npm run lint` + `format:check` + `typecheck`), scoped to each service's own
  `go.mod`/`Cargo.toml`/`package.json`; blocks the commit (exit 2) on failure. Missing toolchains
  (or an uninstalled `node_modules`) are skipped, not failed.
- `ticket-env-guard.sh` (`PreToolUse` on `Bash`) — only in a worktree under `.claude/worktrees/`.
  Blocks `docker compose up/down/start/stop/restart/rm/kill/create/run/build` outside the ticket's own
  compose file, and every `docker … prune`, so one ticket cannot touch the user's stack or another
  ticket's data.
- `clean-architecture-check.sh` (`PostToolUse` on `Write`/`Edit`) — for a file under a
  service's `domain/`, `platform/port/`, `usecase/`, `adapter/http/`, `adapter/repository/`,
  `adapter/cache/`, or `adapter/messaging/`, greps for imports that break the dependency rule
  (`domain/` importing a driver/framework or `platform/port`; `platform/port/` importing
  `usecase/`/`adapter/`; `usecase/` importing `adapter/`; `adapter/http/` or
  `adapter/cache/` reaching into `adapter/repository/`); for TypeScript it also forbids
  `@nestjs/*`/`typeorm`/`pg` in `domain/`, a value-import of `typeorm`/`pg` in `platform/port/`,
  and anything but `@nestjs/common` in `usecase/`. `cmd/main.go` / `main.rs` / the Nest modules
  (the composition root) are exempt.
- `migration-safety-check.sh` (`PostToolUse` on `Write`/`Edit`) — for a just-written
  `services/*/migrations/*.sql` (or a TypeORM `services/*/src/migrations/*.ts`, `down()` ignored), flags the grep-obvious rolling-deploy hazards (`ADD COLUMN
  … NOT NULL` with no `DEFAULT`, `DROP COLUMN`, `ALTER COLUMN … TYPE`, `RENAME`,
  `ADD CONSTRAINT` without `NOT VALID`, `CONCURRENTLY` without the `-- +migrate
  NoTransaction` marker) with the expand/contract fix. `migration-reviewer` covers the rest.
- `diagram-lint.sh` (`PostToolUse` on `Write`/`Edit`) — for a Markdown file with a Mermaid
  block, runs `scripts/check-diagrams.py --lint` (declared participants, no Mermaid keyword as an
  id, balanced `alt`/`end`) and surfaces problems with exit 2.

`settings.json` also denies reading `.env` and `.jwt/`, force-pushes, pushes to `main`, and
`gh pr merge --admin`. `scripts/pr-risk.py` is the merge-risk policy the issue flow applies (paths
and size of the final diff, always run from `main`'s copy).

`PostToolUse` hooks can't undo the write, but exit 2 surfaces the issue to Claude in the same
turn. All five only gate actions Claude takes inside a Claude Code session — not edits or
commits made directly in a terminal; a real `.git/hooks/pre-commit` would be needed for that
and hasn't been added.

`verifier`, `code-reviewer`, `security-reviewer` and `concurrency-reviewer` run on Haiku (`model: haiku`
in their definitions) to keep usage down; the other agents, `spec-reviewer` included, run on Sonnet or keep their own
setting. No step uses Opus. `/epic-run` picks the implementer's effort per task (easy `low`, medium and hard
`medium`) and runs security and concurrency review of hard tasks on Sonnet at `low`.

What the choice rests on, measured on the transcripts of epics 347, 373, 425 and 510 (tokens weighted
by price, relative units): implementers are the largest agent cost, then the orchestrator; in 425 a
Haiku implementer took 88 turns against Sonnet's 43 and cost about as much per task. In 510, 14 of 17
`code-reviewer` rows carried a major finding and some PRs went three rounds, so the implementer checks
for the recurring misses before pushing and later review rounds look only at the fix.

There is deliberately no "service builder" subagent — the scaffold skills already cover
guided generation with the repo's conventions as context.

## Cost per epic

`scripts/epic-cost.py <id> --write` turns this machine's transcripts into
`docs/epics/<id>/cost.json` and `cost.md`, compared with earlier epics. After an epic merges,
`/epic-run` follows `.claude/skills/epic-run/retro.md`: measure, judge the last retro's changes, and
open a PR with at most three new ones, which only the user merges. Transcripts are cleaned up over
time, so record an epic soon after it ends.

## Observability: what is implemented

What is implemented today:

- **One structured JSON access-log line per request** with `request_id`, `method`, `path`,
  `status`, `duration_ms` — not just process start/stop. An inbound `X-Request-Id` is reused
  (only when it matches `[A-Za-z0-9._-]{1,128}`), otherwise a UUID is generated,
  and it is echoed on the response. Go: `adapter/http/middleware.go`. Node: `nestjs-pino`
  (`platform/logger`). Rust: `adapter/http/request_log.rs`, a hand-rolled axum middleware that
  also puts `request_id` on a `request` span so handler logs carry it (`span.request_id`) and
  that skips `/healthz`, `/readyz`, `/metrics`. Never logs the `Authorization` header, a raw
  JWT, or a PII/payment body.
- **Kong stamps every request with an `X-Request-Id`** (global `correlation-id` plugin,
  generator `uuid`, reuses an inbound value, echoed downstream, exposed through CORS), so the id
  the client sees is the id in every service's log line for that request.
- **Consumers log per message with the event identity.** Go consumers add `event_id` + the
  domain id (`LogFields`) and the offset; the Rust consumer (`booking-service`) runs each
  message under a `consume` span carrying `group`, `topic`, `partition`, `offset`, `event_id`
  (the Debezium `event_id` header) and `aggregate_id` (the Kafka key).
- **Prometheus `/metrics` on all five services**: RED — `http_requests_total` /
  `http_requests_duration_seconds` labeled `method`/`path`/`status` with the same names and
  labels on every stack (Go: `prometheus/client_golang`; Rust: `metrics` +
  `metrics-exporter-prometheus`, with a hand-rolled middleware rather than `axum-prometheus`;
  Node: the Prometheus client) —
  plus `db_pool_*` gauges and the invariant gauges `bookings_oversold_seats`,
  `bookings_stuck_pending` and `bookings_open_for_cancelled_events` (`booking-service`),
  `seat_reservations_stuck_held` (`event-service`), and `email_notifications_overdue` (pending more
  than 15 minutes past due) and `email_notifications_failed` (`user-service`, dashboard panels, no
  alert).
- **`kafka-exporter` and `blackbox-exporter`** report consumer-group lag, DLQ offsets and each
  Debezium connector's status. Prometheus + Grafana OSS run in the dev `docker-compose.yml` (config
  under `monitoring/`) with the provisioned "Service RED Metrics" dashboard and eleven Grafana alert
  rules (`monitoring/grafana/provisioning/alerting/`: 5xx and p95 on the booking and login routes,
  DB pool saturation, new dead letters, consumer lag, oversold seats, stuck pending bookings, stuck
  seat holds, open bookings of cancelled events not draining, repeating booking reaper errors,
  Debezium connector down). Kong doesn't
  front either; they're reached directly on their own host ports (`${PROMETHEUS_HOST_PORT:-9090}`,
  `${GRAFANA_HOST_PORT:-3000}`). Compose publishes every port on `127.0.0.1` (`HOST_BIND_IP`, and
  `KONG_PROXY_BIND_IP` for the proxy) and does not publish the Kong admin API; keep both rules for
  any new service.
