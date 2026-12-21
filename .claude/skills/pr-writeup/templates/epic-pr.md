**Epic issue:** #<epic issue> · **Stage:** <Spec in review | Running | Ready to merge> · **Spec:** [epic.md](../blob/epic/<id>/docs/epics/<id>/epic.md) · [design.md](../blob/epic/<id>/docs/epics/<id>/design.md) · [tasks.md](../blob/epic/<id>/docs/epics/<id>/tasks.md) · **Merge policy:** <auto | human>

## Summary

<Three to five sentences: the problem, the approach, what is true for users once this merges.>

## Requirements

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| R1 | <EARS sentence> | <planned / built / not built (why)> | <test or command, filled when built> |

## Sequence diagrams

<Copy every D<n> diagram from design.md, each under its "### D<n> — <flow>" heading.>

<Paste: python3 scripts/check-diagrams.py docs/epics/<id>/design.md --format md --title "Design diagrams vs code">

## Tasks

| Task | Title | Service | Wave | Issue | PR | Status |
|---|---|---|---|---|---|---|
| T1 | <title> | <service> | 1 | #<n> | #<n> | <planned / merged / needs-human> |

```mermaid
flowchart LR
    T1 --> T2
```

## Assumptions and open questions

<Copy from epic.md. Spec stage: what the reviewer should challenge. Final stage: what was assumed and still holds.>

## How to approve

<Spec stage only:> Comment on this PR (line comments on the docs work best), then run `/epic <id>` in Claude Code to revise. When the spec is right, run `/epic-run <id>`: that command is the approval, and agents take it from there to the merge. Please do not merge this PR yourself: it carries the build and the agents merge it at the end. <Final stage: delete this section.>

## Evidence

<Final stage: the output of `python3 scripts/evidence.py table --epic <id> --ref <sha> --repo <owner>/<repo>`. Spec stage: delete; the tasks' Evidence lines are the plan.>

## Verification

| Scope | Check | Result |
|---|---|---|
| <service> | `<command>` | ✅ <count> passed |

## Review

| Reviewer | Scope | Outcome |
|---|---|---|
| diagram-conformance-reviewer | design.md D1–D<n> | <conform / findings> |

## Decisions

| Decision | Why | Alternatives |
|---|---|---|

## Risk, rollout and rollback

<Deploy order across services, migrations and their reversibility, compatibility window, rollback steps.>

## Not verified

<Anything not run or not provable here, with the reason. "Nothing" only when true.>
