**Epic:** <Epic title> (#<epic issue>) · **Task:** T<n> of <N> · **Resolves:** #<task issue> · **Base:** `epic/<id>`

## Summary

<Two or three sentences: the behaviour this PR adds and why, in plain words. No file list.>

## What changed

- **<service> · <layer>** — <behaviour change>
- **<service> · <layer>** — <behaviour change>

## Sequence diagram

Implements D<n>.<a>–D<n>.<b> of [design.md](../blob/epic/<id>/docs/epics/<id>/design.md).

```mermaid
sequenceDiagram
    autonumber
```

<Paste the output of: python3 scripts/check-diagrams.py --stdin pr.md --format md --title "Diagram vs code">

## Acceptance criteria

| Criterion | Evidence |
|---|---|
| R<n>: <requirement, short> | `<test name>` (<tier>) |

## Evidence

<Delete this section when the epic declares no evidence. Otherwise: each Evidence item, a link to `docs/epics/<id>/evidence/T<k>/api.md`, and the screenshots as <img src="https://github.com/<owner>/<repo>/blob/<head sha>/docs/epics/<id>/evidence/T<k>/<name>.jpg?raw=true" width="260">.>

## Verification

| Check | Result |
|---|---|
| `<command>` | ✅ <count> passed |

Not run: <tier and reason, or "nothing">.

## Review

| Reviewer | Findings | Outcome |
|---|---|---|
| code-reviewer | <n> | <fixed / disputed with reason / minor left> |
| verifier | — | <PASS / FAIL> |

## Risk and rollback

<Deploy order, migration reversibility, compatibility window, or "Revert this PR; nothing else depends on it yet.">

## Note to reviewer

<Where to look first, anything surprising, anything beyond the task.>
