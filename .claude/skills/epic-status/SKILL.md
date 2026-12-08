---
name: epic-status
description: Show where an epic stands — spec approval, each task's issue, PR, checks and review state, anything waiting on the user, and the next step /epic-run would take. Read-only. Use when asked how an epic is going, or before resuming one.
argument-hint: "[epic id, or nothing to list every epic]"
allowed-tools: Read Grep Glob Bash(git fetch *) Bash(git show *) Bash(git log *) Bash(git branch *) Bash(gh issue view *) Bash(gh issue list *) Bash(gh pr view *) Bash(gh pr list *) Bash(gh pr checks *)
---

# /epic-status

Epic: `$ARGUMENTS`

Read-only: change nothing on GitHub or in git.

## No id given

`git fetch origin --quiet`, list `origin/epic/*` branches, and for each print one line: id,
`status` from its `epic.md` (`git show origin/epic/<id>:docs/epics/<id>/epic.md`), the epic PR
number and state, and how many task issues are open.

## One epic

1. Read `epic.md` front matter and `tasks.md` from `origin/epic/<id>`.
2. For every task row: the issue state and labels (`gh issue view <n> --json state,labels`), the
   PR for `task/<id>/T<k>` (`gh pr list --head task/<id>/T<k> --state all --json number,state,url`),
   and its checks (`gh pr checks <pr>` when open).
3. The epic PR: draft or ready, checks, `needs-human`.
4. Print:

```text
Epic <id> — <title>          status: <status>   merge policy: <policy>
Spec approved by <login> at <sha> on <date>       (or: waiting for /epic-run)
Epic PR #<m> <draft|ready> checks: <green|red|pending>

| Task | Wave | Status | Issue | PR | Checks |
...

Waiting on you: <each needs-human item with its link, or "nothing">
Next step: <what /epic-run would do now>
```
