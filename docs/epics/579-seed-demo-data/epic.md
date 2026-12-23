---
id: 579-seed-demo-data
title: Seed meaningful demo data into the local stack
issue: 579
status: integrating
merge_policy: auto
services: [scripts]
approved_by: buixuankhai1204
approved_at: 2026-12-23T03:42:44Z
approved_spec_sha: e3b029c02c9a649af4a82c3dacb0f42c0b044034
---

# Seed meaningful demo data into the local stack

## Problem

A freshly started local stack is empty. The web app, the admin console, analytics and the Grafana
panels have nothing to show until someone creates events, products, bookings and orders by hand
with `curl` (`docs/running-locally.md`). Epic issue: #579.

## Outcome

One command, `python3 scripts/seed-demo.py`, fills a running local stack with a realistic catalog
and customer activity, and running it again adds nothing.

## Scope

- **In:** a standard-library Python script that uses only the public HTTP API through Kong, its
  tests, and a section in `docs/running-locally.md`. Default gateway `http://localhost:8000`.
- **Out:** service code, migrations, direct database writes, new routes, past-dated events (an
  ended event cannot be paused or cancelled), payments, subscriptions, membership discounts,
  seeding on stack start, and any non-local environment.

## Requirements

| ID | Requirement | Proven by |
|---|---|---|
| R1 | WHEN the script runs with an admin credential THE script SHALL create the 8 events of design.md Data set, ending with 5 `on_sale`, 1 `draft`, 1 `paused` and 1 `cancelled` with a reason. | script test: requests and final statuses against a fake gateway, live run: `GET /api/v1/admin/events` |
| R2 | WHEN the events exist THE script SHALL create the 10 products and set stock for 5 of them on each `on_sale` and `paused` event. | script test: product and inventory requests, live run: event menu |
| R3 | WHEN the catalog exists THE script SHALL register or log in 5 demo customers and, by the end of a first run, leave 12 bookings on `on_sale` events: 8 `confirmed`, 2 `held` and 2 `cancelled`. | script test: booking calls per state, live run: `GET /api/v1/bookings` |
| R4 | WHEN a demo booking is confirmed THE script SHALL place an add-on order on 5 of the confirmed bookings. | script test: order requests, live run: `GET /api/v1/product-orders` |
| R5 | WHEN the script runs again on a stack it already seeded THE script SHALL create no new record for an event name, SKU, customer, (customer, event) booking or order booking that already exists. | script test: a second run sends no creating write apart from the register calls that answer 400, live run: totals unchanged |
| R6 | IF the admin credential is not allowed to administer events or products THEN THE script SHALL exit with code 2 before any catalog write and print the admin user id and the `.env` variables to set. | script test: 403 gives exit 2, no POST or PUT after it |
| R7 | IF the gateway URL is not a loopback address THEN THE script SHALL exit non-zero without sending a request. | script test: zero requests received |
| R8 | WHEN any call answers 429, other than the login throttle `too many login attempts, try again later`, or an order answers 409 `booking not confirmed`, THE script SHALL retry with a capped wait that honours `Retry-After`. | script test: 429 then success on a login and a write, login throttle not retried, late booking reference then success |
| R9 | IF the retries run out, a booking is not held in time, or any other call fails unexpectedly THEN THE script SHALL exit non-zero naming the method, route and status, with no password or token in that output. | script test: persistent failure output has no secret |

## Constraints

- Only Kong routes, so auth and rate limits apply: `/api/v1/auth` 60 req/min, event writes 60
  req/min, product admin writes 60 req/min. The script must survive 429.
- No secrets in the repository other than the documented demo-customer password, which only works
  against a local stack.
- No code comments.

## Assumptions

- A1: The admin is either an existing account (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`,
  registered if missing) or a ready token (`SEED_ADMIN_TOKEN`, used by ticket environments). The
  script never edits `.env` or restarts containers, so a first run by a new admin stops with
  instructions (R6).
- A2: Demo customers are `demo.<name>@example.com` with one fixed password, printed in the summary
  and overridable with `SEED_CUSTOMER_PASSWORD`, so you can log in and look around.
- A3: "Meaningful" means the data set in R1 to R4: a cinema, concert, theatre, sports and
  conference mix. No images, since events have no image field.
- A4: A `held` booking expires after 10 minutes and then shows as `cancelled`, so R3's counts hold at
  the end of the first run only. A rerun leaves it as it is and does not replace it: any existing
  booking for that customer and event is left alone unless it is still `pending`, or `held` and
  planned as `confirmed` or `cancelled`.
- A5: Epic #550 is adding payments behind `PAYMENTS_ENABLED`, off by default. The script does not
  handle payment. With payments on, confirming would fail and the script stops (R9).
- A6: A rerun recognises events by name, products by SKU, bookings by customer and event, and
  orders by booking. Renaming a seeded event makes the next run create it again.

## Open questions

- none
