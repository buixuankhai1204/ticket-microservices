---
id: <issue number>-<kebab-title>
title: <Epic title>
issue: <epic issue number>
status: draft
merge_policy: auto
services: [<service>, <service>]
approved_by:
approved_at:
approved_spec_sha:
---

# <Epic title>

## Problem

<Who is affected today, what goes wrong for them, and how we know. Two to four sentences. Link the epic issue.>

## Outcome

<What is observably true when this epic is done.>

## Scope

- **In:** <what this epic changes>
- **Out:** <what it deliberately does not change, and why>

## Requirements

Each requirement is one testable sentence in EARS form, with the evidence that will prove it.

| ID | Requirement | Proven by |
|---|---|---|
| R1 | WHEN <trigger> THE <service> SHALL <observable behaviour>. | <tier>: <what the test asserts> |
| R2 | IF <unwanted condition> THEN THE <service> SHALL <response>. | <tier>: <what the test asserts> |

EARS forms: `THE <system> SHALL …` (always), `WHEN <event> THE … SHALL …`, `WHILE <state> THE … SHALL …`,
`IF <unwanted condition> THEN THE … SHALL …`, `WHERE <feature is present> THE … SHALL …`.

## Constraints

<Repo rules this epic must respect: gateway route, auth and rate limit from kong/kong.yml; saga delivery rules; migration rules; deploy order; anything from CLAUDE.md that bites here.>

## Assumptions

Defaults taken without asking. The reviewer can overturn any of them.

- A1: <assumption and its consequence>

## Open questions

Only questions whose answer changes the design. `/epic-run` refuses to start while one is unanswered.

- none
