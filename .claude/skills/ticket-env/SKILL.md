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
| Compose project `tkt-<env>`: containers, network, volumes (one Postgres per service, the JWT key pair); Kafka's log lives in its container | images, tagged by a hash of the build context, so a service no ticket changed is built once |
| host ports, all on 127.0.0.1: slot `n` adds `30000 + 100·n` | the Docker daemon, its kernel and build cache |
| a memory limit per container (`memory` in `scripts/ticket-env.json`) | CPU |
| mounted config (`kong/`, `debezium/`, …), copied into the environment | |
| a fresh admin UUID in every `*_ADMIN_USER_IDS`; the root `.env` and your shell's variables are not read | |

The tool refuses to start an environment whose compose file would break this (a port missing from
`scripts/ticket-env.json`, a `container_name`, an external volume or network, a host mount). If
you add a service, port or mount to `docker-compose.yml`, add it to the manifest in the same PR;
`python3 -B scripts/test_ticket_env.py` checks every selection, and CI runs it.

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
python3 scripts/ticket-env.py up <env> --services booking,user   # create, or bring to the current code
python3 scripts/ticket-env.py up <env> --fresh                   # the same, from empty databases
eval "$(python3 scripts/ticket-env.py env <env>)"                # gateway URL, ports, admin id, key
python3 scripts/ticket-env.py add <env> analytics                # start one more service and its database
python3 scripts/ticket-env.py remove <env> analytics             # stop it and delete its data
python3 scripts/ticket-env.py stop <env>                         # free CPU, memory and the cap; keep data
python3 scripts/ticket-env.py start <env>                        # resume, even if the worktree is gone
python3 scripts/ticket-env.py down <env>                         # delete it with its data
python3 scripts/ticket-env.py ls
python3 scripts/ticket-env.py gc [--dry-run]                     # see Lifecycle
```

- Services: `user`, `event`, `booking`, `product`, `analytics`, `web`. Their flow dependencies are
  added for you from `scripts/ticket-env.json` (`booking` brings `event`; `product` brings
  `booking`; `web` brings `user` and `event`). Kafka, topics and JWT keys are always there; Kafka
  Connect and Debezium only when a selected service publishes through the outbox; Kong unless
  `--no-gateway` (a route to a service that is not running answers 503). `--with monitoring` adds
  Prometheus and Grafana, `--with redis` adds Redis.
- `up` is idempotent and only ever adds services; `remove` is the one way to drop one. It returns
  when every container is healthy, every service answers `/readyz` and every outbox connector is
  `RUNNING`, and fails with the logs otherwise.
- The data is created by the services' own migrations. Seed what a test needs through the API,
  as the env admin (`E2E_ADMIN_USER_ID`, tokens signed with `E2E_JWT_PRIVATE_KEY_FILE`).
- After editing a migration that already ran in the environment, use `--fresh`: a changed file
  no longer matches what the database recorded.
- `docker compose -f "$TICKET_ENV_COMPOSE_FILE" logs <service>` reads its logs. Do not run plain
  `docker compose` commands from a checkout: those are the user's stack.

## Lifecycle

| Who | Does |
|---|---|
| implementer | `up`, checks, `stop` before returning |
| verifier | `up --fresh`, checks, `stop` |
| orchestrator | `down` after the merge; leaves it stopped for a person on `needs-human` or a hand-over |
| `gc`, before each wave or run | stops one idle for 24 h (`--stop-after`); removes one whose branch is gone from origin, or that sat stopped for 14 days (`--keep`), and images unused that long |

At most `TICKET_ENV_MAX` environments run at once (default 3, the same as the implementer cap);
stopped ones do not count. If `up` refuses, report it; do not stop someone else's to make room.

## Which checks need one

| Check | Environment |
|---|---|
| unit, contract | none |
| integration, component | none needed: they start their own Testcontainers. `env <env> --for <service>` points them at the environment's Postgres and Kafka instead; use it only when Docker is short on memory |
| e2e tier (`scripts/run-tests.sh e2e <svc>`) | yes, with `eval "$(… env <env>)"` |
| a saga across services, a manual curl through Kong | yes |
| web Playwright flow | yes, `web` selected; run `npx playwright test` with `E2E_BASE_URL` from `env` |

Start with the fewest services the check needs and `add` more when a check shows you need them;
say in the PR's Verification section which environment and services each runtime check used.
