---
name: issues
description: Work through the issue backlog with agents — triage every untriaged open issue, then fix the ones marked status ready-for-agent, several at a time, one PR per issue, merging the low-risk ones on green and handing the rest to the user, and finish with one report. The user typing /issues is the approval to fix every issue the run lists as ready. Re-run to continue.
argument-hint: "[--triage-only] [--limit N] [label filter, e.g. \"area: booking\"]"
disable-model-invocation: true
---

# /issues — triage the backlog and fix what is ready

Arguments: `$ARGUMENTS`

## 1. Triage

Run the `issue-triage` skill for `all`. If the arguments say `--triage-only`, report its table and
stop.

## 2. Pick

Open issues labelled `status: ready-for-agent`, with no `needs-human`, no open PR, and matching
any label filter in the arguments:

```bash
gh issue list --state open --label "status: ready-for-agent" --limit 100 --json number,title,labels,createdAt
```

Order: `severity: critical` → `high` → `medium` → `low` → no severity, then oldest first. Take at
most `--limit` (default 10). Show the user the list you are about to fix before starting. Their
`/issues` command is the approval for exactly those issues; one they did not see is not covered.

Issues labelled `status: ready-for-human` are listed in the report as waiting on the user; this run
does not fix them.

## 3. Fix

For each picked issue, follow steps 2–7 of `.claude/skills/issue/SKILL.md` (read the file: that
skill is user-only, so it cannot be invoked as a tool), with up to six implementers at once, at most three of them heavy (Rust or a ticket environment). Before starting, run `python3 scripts/worktree.py gc --apply`.
Each issue gets its own environment, `issue-<n>`, with only the services its plan names; run
`python3 scripts/ticket-env.py gc` before the first one starts so idle environments free room
under the `TICKET_ENV_MAX` cap.
Two issues whose triage names the same files run one after the other, not together: the second
starts from `origin/main` after the first merges or is handed over.

A risk-high issue cannot reach this list (triage marks it `status: ready-for-human`). If the final
diff of an issue comes out high anyway, it is handed over, never merged.

## 4. Report

One table: issue, title, PR, risk, result (merged, waiting for your review, needs info, needs a
person, moved to an epic), and one line each for anything waiting on the user. Running `/issues`
again picks up where this run stopped: merged issues are closed, open PRs resume at the check step.
