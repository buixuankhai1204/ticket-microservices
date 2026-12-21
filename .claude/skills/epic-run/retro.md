# Epic retro: measure the cost, then improve

Run once, after the epic PR has merged into `main`, when `docs/epics/<id>/cost.json` is not on `main`.

## 1. Measure

```bash
git fetch origin
git worktree add .claude/worktrees/retro-<id> -b chore/retro-<id> origin/main
python3 scripts/epic-cost.py <id> --root .claude/worktrees/retro-<id> --write
```

Run it from this checkout's `scripts/`. It reads this machine's transcripts and writes numbers only.
If it finds none, say so and stop: never estimate a cost.

## 2. Compare and propose

Read the new `cost.md` and the `Retro` section of the previous epic's `cost.md`.

- First judge the last retro's changes: did the metric each one named move? Propose to revert one
  that made it worse.
- Then propose at most three changes, each for the largest cost the table shows. Look at
  orchestrator context, turns per implementer run, reviews per task, and reviewers that found
  nothing across the whole epic (from the task PRs' Review tables).
- A change edits `.claude/skills/`, `.claude/agents/`, `CLAUDE.md` or `scripts/`, in a few lines.
  Prefer removing text or a step to adding one.
- Never propose dropping the verifier or the code review, loosening a merge gate or the evidence
  rule, using Opus, or touching `settings.json`, permissions or hooks. Put such an idea in the PR as
  a question for the user.
- One epic is a small sample: with no clear cause, record the numbers and change nothing.

Append to `cost.md`:

```markdown
## Retro

| Change | Metric it should move | From | Last retro's result |
|---|---|---|---|
```

## 3. Open the PR

Commit `chore(workflow): retro of epic <id>`, push, `gh pr create --base main` with the comparison
table and the Retro table as the body. **Never merge it**: the user decides which changes stay.
Comment the PR link on the epic PR, remove the worktree, and tell the user the three numbers that
moved most.
