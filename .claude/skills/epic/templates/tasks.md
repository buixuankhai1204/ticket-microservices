# Tasks: <Epic title>

Epic: [epic.md](epic.md) · Design: [design.md](design.md)

## Plan

| ID | Title | Service | Kind | Depends on | Wave | Size | Tier | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|---|
| T1 | <imperative title> | <service> | migration | — | 1 | S | light | migration-reviewer | |
| T2 | <imperative title> | <service> | endpoint | T1 | 2 | M | deep | security-reviewer, concurrency-reviewer | |

Kinds: `migration`, `endpoint`, `saga-step`, `consumer`, `job`, `web`, `infra`, `docs`.
Every task also gets the `verifier` and `code-reviewer`, and the `diagram-conformance-reviewer`
when it cites diagram steps.

Tiers pick the implementer's model (`docs/development-workflow.md`, "Model routing"): `deep`
(`opus`/`high`), `standard` (`sonnet`/`high`), `light` (`sonnet`/`medium`).

```mermaid
flowchart LR
    T1 --> T2
```

## T1 — <imperative title>

- **Goal:** <one sentence>
- **Requirements:** R1
- **Diagram steps:** D1.2–D1.3
- **Skill:** `/new-migration`
- **Tier:** light — additive migration, no backfill
- **Files:** `services/<service>/migrations/<timestamp>_<name>.sql`
- **Done when:**
  - [ ] <observable criterion>
- **Verify:** `scripts/run-tests.sh unit <service>`
- **Out of scope:** <what a reader might expect here but belongs elsewhere>

## T2 — <imperative title>

- **Goal:**
- **Requirements:**
- **Diagram steps:**
- **Skill:**
- **Tier:**
- **Files:**
- **Done when:**
  - [ ]
- **Verify:**
- **Out of scope:**

## Change log

Changes after approval. Splitting a task or adding a fix task is recorded here; a change to a
requirement or a diagram needs a new approval through `/epic` and `/epic-run`.
