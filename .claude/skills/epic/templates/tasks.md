# Tasks: <Epic title>

Epic: [epic.md](epic.md) · Design: [design.md](design.md)

## Plan

| ID | Title | Service | Kind | Depends on | Wave | Size | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|
| T1 | <imperative title> | <service> | migration | — | 1 | S | migration-reviewer | |
| T2 | <imperative title> | <service> | endpoint | T1 | 2 | M | security-reviewer, concurrency-reviewer | |

Kinds: `migration`, `endpoint`, `saga-step`, `consumer`, `job`, `web`, `infra`, `docs`.
Every task also gets the `verifier` and `code-reviewer`, and the `diagram-conformance-reviewer`
when it cites diagram steps.

```mermaid
flowchart LR
    T1 --> T2
```

## T1 — <imperative title>

- **Goal:** <one sentence>
- **Requirements:** R1
- **Diagram steps:** D1.2–D1.3
- **Skill:** `/new-migration`
- **Files:** `services/<service>/migrations/<timestamp>_<name>.sql`
- **Done when:**
  - [ ] <observable criterion>
- **Verify:** `scripts/run-tests.sh unit <service>`
- **Evidence:** `none` (a migration shows no behaviour)
- **Environment:** none
- **Out of scope:** <what a reader might expect here but belongs elsewhere>

## T2 — <imperative title>

- **Goal:**
- **Requirements:**
- **Diagram steps:**
- **Skill:**
- **Files:**
- **Done when:**
  - [ ]
- **Verify:**
- **Evidence:** `POST /api/v1/<route> 201`, `POST /api/v1/<route> 409`, `<screenshot-name>`
- **Environment:** services: <user, event, booking, product, analytics, web> | none
- **Out of scope:**

## Change log

Changes after approval. Splitting a task or adding a fix task is recorded here; a change to a
requirement or a diagram needs a new approval through `/epic` and `/epic-run`.
