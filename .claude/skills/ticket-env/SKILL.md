---
name: ticket-env
description: How a ticket (an epic task or an issue) gets its own isolated runtime — a separate Docker Compose project with its own Postgres databases, Kafka, JWT key pair, admin id and host ports, running only the services the ticket needs, which can be added or removed later. Load it before running a ticket's e2e, web e2e, saga or manual checks against a running stack.
user-invocable: false
---

# Per-ticket environments

`scripts/ticket-env.py` gives every ticket its own copy of the stack, built from the ticket's own
worktree, so parallel tickets never share ports, data or images they changed.

| Isolated per environment | Shared on purpose |
|---|---|
| Compose project `tkt-<env>`: containers, network, every named volume (one Postgres per service, Kafka log, JWT keys) | images of services the ticket did not change (tagged by a hash of the build context) |
| host ports: slot `n` adds `30000 + 100·n` to every `*_HOST_PORT` | the Docker daemon, the build cache |
| a fresh admin UUID in every `*_ADMIN_USER_IDS`, a private key copy for signing test tokens | |

## Environment ids

- Epic task: `<epic-id>-t<k>` (for example `373-membership-t4`, lowercase, at most 50 characters).
- Epic integration: `<epic-id>-epic`. Issue: `issue-<n>`.

The orchestrator names the id and the services in the prompt (`Env: … services: …`). Use that id
only. Never start, stop, change or remove another ticket's environment, and never the default
`docker compose up` stack: it belongs to the user.

## Commands

Run from your worktree (the environment builds that checkout):

```bash
python3 scripts/ticket-env.py plan --services booking            # what would start, starts nothing
python3 scripts/ticket-env.py up <env> --services booking,user   # create, or update to the current code
eval "$(python3 scripts/ticket-env.py env <env> --for booking)"  # ports, URLs, admin id, key, TEST_*
python3 scripts/ticket-env.py add <env> analytics                # start one more service and its database
python3 scripts/ticket-env.py remove <env> analytics             # stop it, delete its database volume
python3 scripts/ticket-env.py stop <env>                         # free CPU and memory, keep the data
python3 scripts/ticket-env.py start <env>
python3 scripts/ticket-env.py down <env>                         # delete it with its data
python3 scripts/ticket-env.py ls
python3 scripts/ticket-env.py gc [--ttl 24h] [--dry-run]         # drop envs whose upstream is gone or idle, and unused images
```

- Services: `user`, `event`, `booking`, `product`, `analytics`, `web`. Their flow dependencies are
  added for you from `scripts/ticket-env.json` (`booking` brings `event`; `product` brings
  `booking`; `web` brings `user` and `event`). Kafka, topics and JWT keys are always there; Kafka
  Connect and Debezium only when a selected service publishes through the outbox; Kong unless
  `--no-gateway` (a route to a service that is not running answers 503). `--with monitoring` adds
  Prometheus and Grafana, `--with redis` adds Redis.
- `up` is idempotent: run it again after a new commit and only the images whose build context
  changed are rebuilt and recreated. It waits until every container is healthy or finished.
- The data is created by the services' own migrations. Seed what a test needs through the API,
  as the env admin (`E2E_ADMIN_USER_ID`, tokens signed with `E2E_JWT_PRIVATE_KEY_FILE`).
- `env` prints `E2E_BASE_URL` (Kong), every published `*_HOST_PORT`, `TEST_KAFKA_BROKERS`,
  `TEST_DATABASE_URL_<SERVICE>`, the e2e admin ids and the key file. `--for <service>` also sets
  `TEST_DATABASE_URL`, which `scripts/run-tests.sh` reuses.
- At most `TICKET_ENV_MAX` environments exist at once (default 3, the same as the implementer
  cap). If `up` refuses, report it; do not remove someone else's environment to make room.

## Which checks need one

| Check | Environment |
|---|---|
| unit, contract | none |
| integration, component | none needed: they start their own Testcontainers; use the env's database with `env --for <svc>` only when Docker is short on memory |
| e2e tier (`scripts/run-tests.sh e2e <svc>`) | yes, with `eval "$(… env <env>)"` |
| a saga across services, a manual curl through Kong | yes |
| web Playwright flow | yes, `web` selected; run `npx playwright test` with `E2E_BASE_URL` from `env` |

Start with the fewest services the check needs and `add` more when a check shows you need them;
say in the PR's Verification section which environment and services each runtime check used.
