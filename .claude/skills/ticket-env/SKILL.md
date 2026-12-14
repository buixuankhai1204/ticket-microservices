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
python3 scripts/ticket-env.py status <env>                       # readiness, connectors, dead letters, lag
python3 scripts/ticket-env.py logs <env> --grep <id>             # follow one request or booking across services
python3 scripts/ticket-env.py token <env> [--sub <user id>]      # one-hour token, the env admin by default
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
  Prometheus and Grafana (`$TICKET_ENV_PROMETHEUS_PORT`, `$TICKET_ENV_GRAFANA_PORT`) for a task with a
  latency or metrics criterion.
- `up` is idempotent and only ever adds services; `remove` is the one way to drop one. It returns
  when every container is healthy, every service answers `/readyz` and every outbox connector is
  `RUNNING`, and fails with the logs otherwise.
- The databases start empty, with only the services' own migrations. Create what a check needs
  through the API with the requests in `docs/curl-examples.md`, `GATEWAY_URL=$E2E_BASE_URL` and
  `JWT_TOKEN=$(python3 scripts/ticket-env.py token <env>)`.
- After editing a migration that already ran in the environment, use `--fresh`: a changed file
  no longer matches what the database recorded.
- `docker compose -f "$TICKET_ENV_COMPOSE_FILE" exec …` reaches a container. Plain `docker compose
  up`, `down` and the like, and every `docker … prune`, are blocked in a worktree by
  `ticket-env-guard.sh`: they would hit the user's stack or delete other tickets' data.

## Lifecycle

Destroy an environment as soon as the work it served is done: `down` removes its containers, networks
and volumes. A stopped environment still holds containers and disk, so `stop` is only for a ticket a
person has to pick up.

| Who | Does |
|---|---|
| implementer | `up`, checks, `down` before returning |
| verifier | `up --fresh`, checks, `down` |
| orchestrator | `down` after the merge and at the end of the run, for anything left; `stop` only on `needs-human` or a hand-over, so a person keeps the data |
| `gc`, before each wave or run | stops one idle for 24 h (`--stop-after`); removes one whose branch is gone from origin, or that sat stopped for 14 days (`--keep`), and images unused that long |

At most `TICKET_ENV_MAX` environments run at once (default 3, the same as the implementer cap);
stopped ones do not count. If `up` refuses, report it; do not stop someone else's to make room.
They boot one at a time, so `up` may say it is waiting on 'boot'. Run it in the background when it has
to wait or build a Rust image: a killed `up` has to start over.

## Which checks need one

| Check | Environment |
|---|---|
| unit, contract | none |
| integration, component | none needed: they start their own Testcontainers. `env <env> --for <service>` points them at the environment's Postgres and Kafka instead; use it only when Docker is short on memory |
| e2e tier (`scripts/run-tests.sh e2e <svc>`) | yes, with `eval "$(… env <env>)"` |
| a saga across services, a manual curl through Kong | yes |
| web Playwright flow | `E2E_ENV=<env> scripts/run-web-e2e.sh`, which brings `web` and `product` up in your environment and leaves it running |

Start with the fewest services the check needs and `add` more when a check shows you need them;
say in the PR's Verification section which environment and services each runtime check used.
