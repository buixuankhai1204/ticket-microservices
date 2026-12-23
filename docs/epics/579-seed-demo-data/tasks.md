# Tasks: Seed meaningful demo data into the local stack

Epic: [epic.md](epic.md) · Design: [design.md](design.md)

## Plan

| ID | Title | Service | Kind | Depends on | Wave | Size | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|
| T1 | Seed the demo catalog | scripts | infra | — | 1 | M | security-reviewer | #581 |
| T2 | Seed demo customers, bookings and orders | scripts | infra | T1 | 2 | M | security-reviewer | #582 |

```mermaid
flowchart LR
    T1 --> T2
```

## T1 — Seed the demo catalog

- **Goal:** `scripts/seed-demo.py` authenticates the admin and creates the events, products and stock, safely and rerunnably.
- **Requirements:** R1, R2, R5, R6, R7, R8, R9
- **Diagram steps:** D1.1–D1.19, D3.1–D3.6
- **Skill:** none
- **Files:** `scripts/seed-demo.py`, `scripts/test_seed_demo.py`, `docs/running-locally.md`
- **Done when:**
  - [ ] A run against a stack with an allowed admin leaves the events of R1 and the products and stock of R2
  - [ ] A second run creates nothing, and a run stopped half way completes on the next one, including a missed pause or cancel
  - [ ] A not-allowed admin gets exit 2 with the user id and variable names, and a non-loopback URL sends nothing
  - [ ] A 429 is retried with a capped wait, and a lasting failure exits non-zero naming method, route and status, without a secret
  - [ ] At most about 250 lines of script, plus tests
- **Verify:** `python3 -m unittest discover -s scripts -p test_seed_demo.py`, a live run of the script twice in the task's environment
- **Evidence:** `POST /api/v1/auth/register 201`, `POST /api/v1/auth/register 400`, `POST /api/v1/auth/login 200`, `GET /api/v1/admin/events 200`, `GET /api/v1/admin/events 403`, `GET /api/v1/products/events/{eventID}/inventory 200`, `GET /api/v1/products/events/{eventID}/inventory 403`, `POST /api/v1/events 201`, `POST /api/v1/admin/events/{eventID}/pause 200`, `POST /api/v1/admin/events/{eventID}/cancel 200`, `GET /api/v1/products 200`, `POST /api/v1/products 201`, `POST /api/v1/products 409`, `PUT /api/v1/products/events/{eventID}/inventory/{productId} 200` (429 is shown by the script test)
- **Environment:** services: user, event, product
- **Out of scope:** customers, bookings and orders

## T2 — Seed demo customers, bookings and orders

- **Goal:** the same command adds demo customers with bookings in three states and add-on orders.
- **Requirements:** R3, R4, R5, R8, R9
- **Diagram steps:** D2.1–D2.21, D3.7–D3.9
- **Skill:** none
- **Files:** `scripts/seed-demo.py`, `scripts/test_seed_demo.py`, `docs/running-locally.md`
- **Done when:**
  - [ ] A run leaves 8 confirmed, 2 held and 2 cancelled bookings and 5 orders
  - [ ] A second run creates nothing, and an interrupted run is finished from each booking's status
  - [ ] A booking that never holds, or a refused confirm, ends the run non-zero, and a late booking reference is retried
  - [ ] A rerun after the holds expired creates nothing and succeeds
- **Verify:** `python3 -m unittest discover -s scripts -p test_seed_demo.py`, a live run of the script twice in the task's environment
- **Evidence:** `POST /api/v1/auth/login 200`, `GET /api/v1/events/{eventID}/seats 200`, `POST /api/v1/bookings 202`, `GET /api/v1/bookings/{id} 200`, `POST /api/v1/bookings/{id}/confirm 200`, `POST /api/v1/bookings/{id}/cancel 200`, `GET /api/v1/bookings 200`, `GET /api/v1/products/events/{eventID}/menu 200`, `POST /api/v1/product-orders 201`, `POST /api/v1/product-orders 409`, `GET /api/v1/product-orders 200`
- **Environment:** services: user, event, booking, product
- **Out of scope:** paying through the payment stub, stars redemption, subscriptions

## Change log

Changes after approval. Splitting a task or adding a fix task is recorded here; a change to a
requirement or a diagram needs a new approval through `/epic` and `/epic-run`.

- Design corrected after integration to match the services: two quoted error messages, the login and
  booking refusal branches, the product-service 403, and notes on which bookings get orders and which
  events confirm and cancel write. No code change. Needs a new approval.
