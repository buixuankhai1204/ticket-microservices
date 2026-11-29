# Load testing "view event"

Many users open the same event page at the same time. `tests/stress/view-event.js` is a
[k6](https://k6.io) script that simulates them and measures how `event-service` holds up.

## The API under test

One "page view" is two public requests, no token needed:

| Request | Returns | Database work per call |
|---|---|---|
| `GET /api/v1/events/{eventID}` | event details | 1 query in a read-only transaction |
| `GET /api/v1/events/{eventID}/seats?limit=100` | first page of the seat map | 3 queries (exists, count, page) in a read-only transaction |

Neither is cached, so every view reaches Postgres through a pool of 20 connections
(`EVENT_DB_MAX_CONNS`).

## Steps

Run every command from the repository root.

1. Install k6.

```bash
brew install k6
```

2. Start `event-service` and what it depends on.

```bash
docker compose up -d --build event-service
```

3. Create the test event with 500 seats. Running it twice is harmless.

```bash
docker compose exec -T postgres-event psql -U event_service -d event_service -v ON_ERROR_STOP=1 < tests/stress/seed-view-event.sql
```

4. Check that one user can view it.

```bash
curl -i http://localhost:8082/api/v1/events/7e57e7e0-0000-4000-8000-000000000001
```

5. Run the test: 500 users view the event at the same moment.

```bash
k6 run tests/stress/view-event.js
```

## Other traffic shapes

| `STRESS_PROFILE` | Traffic | Question it answers | Runs for |
|---|---|---|---|
| `same-time` (default) | 500 users, one view each, all at once | Does a single burst succeed? | seconds |
| `load` | ramp to 500 users, hold 2 minutes | Are the targets met at normal peak? | about 3 min |
| `spike` | 50 users, then 2,000 within 10 s, then back | Does it survive and recover from a surge? | about 2.5 min |
| `stress` | 100, 200, 400, 800, 1600 views per second, 30 s each | Where does it break? | about 3 min |
| `soak` | 100 users for 1 hour | Does anything leak or creep upward? | about 1 hour |

In `load`, `spike` and `soak` each user pauses 1 to 3 seconds between views. `stress` fixes the
arrival rate instead, so a slow server cannot slow the traffic down.

```bash
k6 run -e STRESS_PROFILE=load tests/stress/view-event.js
```

```bash
k6 run -e STRESS_PROFILE=spike tests/stress/view-event.js
```

```bash
k6 run -e STRESS_PROFILE=stress tests/stress/view-event.js
```

```bash
k6 run -e STRESS_PROFILE=soak tests/stress/view-event.js
```

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `STRESS_USERS` | same-time 500, load 500, spike 2000, soak 100 | Concurrent users (peak users for `spike`) |
| `STRESS_DURATION` | load `2m`, soak `1h` | Length of the steady phase |
| `STRESS_RATE` | `100` | First `stress` step in views per second; later steps are 2, 4, 8 and 16 times it |
| `STRESS_P95_MS` | `300` | p95 latency target per request |
| `STRESS_EVENT_ID` | the seeded event | Event to view |
| `STRESS_EVENT_URL` | `http://localhost:8082` | Where to send traffic |

## Reading the result

A run passes when p95 latency is under 300 ms for each request, fewer than 1% of requests fail and
more than 99% of checks succeed. k6 marks each target ✓ or ✗ and exits non-zero (99) if any fails.

| Line in the summary | Meaning |
|---|---|
| `http_req_duration{name:get_event}` / `{name:list_seats}` | Latency per request; read p95 and p99, not the average |
| `http_req_failed` | Share of requests that failed |
| `http_reqs` | Throughput in requests per second |
| `dropped_iterations` (`stress`) | Views k6 could not start on time: responses got too slow, or k6 itself ran out of capacity |
| `rate_limited_429` | Requests rejected by a rate limit |

For `stress`, find the first step marked ✗. The breaking point lies between that rate and the step
below it. Each view is two requests.

## Finding the bottleneck

Watch the server while the test runs.

```bash
docker stats
```

```bash
curl -s http://localhost:8082/metrics | grep '^db_pool'
```

| What you see | Likely cause | What to try |
|---|---|---|
| `db_pool_empty_acquires_total` and its wait seconds climbing fast | requests queue for a database connection | raise `EVENT_DB_MAX_CONNS`, shorten queries |
| `postgres-event` CPU high | the database is the limit; the seat count query is a candidate | cache event details and seat pages |
| `event-service` CPU high | JSON encoding and per-request logging | run more instances |
| k6 CPU high, servers idle | the load generator is the limit | lower the load or run k6 on another machine |

Change one thing, run the same profile again and compare.

For graphs, run `docker compose up -d prometheus grafana`, which also starts the other services,
and open the "Service RED Metrics" dashboard at <http://localhost:3000>.

## Through the gateway

```bash
k6 run -e STRESS_EVENT_URL=http://localhost:8000 tests/stress/view-event.js
```

Kong limits `GET /api/v1/events` to 1000 requests per minute, so a large run through it is expected
to fail with many `rate_limited_429`. That shows the limit works. Measure service capacity directly
on port 8082.

## Cautions

- k6 and the services share one machine, so compare runs with each other; the numbers are not
  production capacity.
- Run this only against your local stack or an environment you are allowed to load.
