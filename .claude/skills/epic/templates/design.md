# Design: <Epic title>

Epic: [epic.md](epic.md) · Tasks: [tasks.md](tasks.md)

## Overview

<One paragraph: the approach, the services involved, and why it fits this repo's architecture.>

## Sequence diagrams

Every requirement appears in at least one step. Steps are cited as `D<n>.<step>`. Conventions:
the `sequence-diagrams` skill. `python3 scripts/check-diagrams.py docs/epics/<id>/design.md`
lists what is already in the code and what this epic will build.

### D1 — <flow name: happy path>

```mermaid
sequenceDiagram
    autonumber
```

### D2 — <flow name: failure or compensation>

```mermaid
sequenceDiagram
    autonumber
```

## Changes by service

### <service>

| Layer | Change |
|---|---|
| domain | <entity, invariant, method> |
| platform/port | <port method and the transaction handle it takes> |
| usecase | <flow, transaction scope, what runs before Begin> |
| adapter/http | <handler, DTO, mapper, error → status> |
| adapter/repository | <SQL, locks, idempotency> |
| adapter/messaging | <consumer group, event_type guard, DLQ classification> |
| migrations | <file, expand/contract phase> |

## API

| Method | Path | Auth | Kong route and limit | Request | Responses |
|---|---|---|---|---|---|

## Events

| Event | aggregate_type | Topic | Key | Producer | Consumer group(s) | Delivery | Payload |
|---|---|---|---|---|---|---|---|

<For a cross-service change also: the failure sequences, the compensation map, the stuck-saga timeout and reaper policy, and the topic/DLQ/connector delta, as CLAUDE.md requires. One task updates or adds docs/sagas/<name>.md.>

## Data

<Migrations in order, expand/contract phases across deploys, indexes, backfills.>

## Failure handling

| Failure | Detected by | Response | Diagram |
|---|---|---|---|

## Security

<Who may call what, ownership checks (IDOR), input validation, secrets, what must never be logged.>

## Observability

<Metrics, alert rules, log fields this epic adds or relies on.>

## Rollout

<Deploy order across services, compatibility window while old and new versions run together, rollback.>

## Decisions

| Decision | Why | Alternatives considered |
|---|---|---|

## Traceability

| Requirement | Diagram steps | Tasks |
|---|---|---|
| R1 | D1.1–D1.4 | T1, T2 |
