Closes #<issue number> · **Type:** <bug | enhancement | documentation | chore> · **Risk:** <low | medium | high>

## Summary

<Two or three sentences: what was wrong or missing, and what is true now. No file list.>

## Root cause

<For a bug: why it happened, with file:line. For anything else: write "Not a bug" and say in one line why the change is needed.>

## What changed

- **<service> · <layer>** — <behaviour change>

## Sequence diagram

<If the change alters a runtime flow: the flow after the change, by the sequence-diagrams rules, with the checker's table under it. Otherwise: "No runtime flow changes.">

```mermaid
sequenceDiagram
    autonumber
```

## Acceptance criteria

| Criterion | Evidence |
|---|---|
| <from the issue or its triage comment> | `<regression test name>` (<tier>) |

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

<Paste `scripts/pr-risk.py --format md` from origin/main, then one line on rollback.>

## Note to reviewer

<Where to look first, anything surprising, anything beyond the issue.>
