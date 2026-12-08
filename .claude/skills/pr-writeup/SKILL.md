---
name: pr-writeup
description: Write a pull request description a human can review in minutes — built from the diff and the check output, never from memory or commit messages — with the sequence diagram the change implements, acceptance criteria tied to evidence, verification results, review outcome and risk. Templates for task PRs and epic PRs; also fine for any hand-made PR.
argument-hint: "[PR number to rewrite, or nothing for the current branch]"
---

# Writing the PR description

The reader is the repo owner deciding whether to trust an agent's work. Every sentence either
tells them what changed in behaviour, shows the evidence, or tells them where to look.

## Sources, in this order

1. **The diff** — `git diff <base>...HEAD` (base: `gh pr view --json baseRefName`, else
   `origin/main`). The diff is the truth; commit messages are not.
2. **The spec** — the task section in `docs/epics/<id>/tasks.md`, the requirements it cites in
   `epic.md`, the diagram steps it cites in `design.md`.
3. **Check output** — commands actually run and their results (the verifier's report when one
   exists), and `scripts/check-diagrams.py --format md` for the diagram.
4. **Review output** — reviewer findings and what was done with each.

If the "why" is not in any of these, do not invent one: say what is unknown.

## Rules

- **Title**: imperative, under 70 characters. Task PRs: `[<id>/T<n>] <title>`. Epic PRs:
  `Epic: <title>`. Issue PRs: the fix in plain words; the body's first line is `Closes #<n>`.
- **What changed** lists behaviour, not files: "a held booking can be confirmed once; a second
  confirm returns 200 with the same body", not "edit confirm.rs". Group by layer or service.
- **Sequence diagram**: copy the diagram(s) the PR implements from `design.md`, keep `autonumber`
  and step numbers, and mark arrows a later task builds with `(planned: T<m>)`. Paste the
  checker's table below it. A PR with no runtime flow (docs, dependency bump) says
  "No runtime flow changes" instead and still needs the heading.
- **Acceptance criteria**: one row per Done-when criterion or requirement, each with evidence a
  reviewer can rerun: a test name, a command, a query.
- **Verification**: the exact commands and results with counts. Anything not run is listed under
  "Not run" with the reason. Never write "all tests pass" without the command.
- **Review**: each reviewer, the findings it raised, and whether each was fixed, disputed (with
  the reason) or left as minor.
- **Risk and rollback**: deploy order, migration reversibility, compatibility window. "Revert the
  PR" is fine when it is true.
- **Note to reviewer**: where to look first, anything surprising, anything the PR does beyond its
  task.
- Plain words, short sentences, no marketing, no emoji except the checker's table. No placeholder
  text may remain: `scripts/check-pr-body.py` fails on template text left in.
- End with the attribution line for pull requests that this session's instructions give.

## Templates

- Task PR into an epic branch: [templates/task-pr.md](templates/task-pr.md)
- Issue PR into `main`: [templates/issue-pr.md](templates/issue-pr.md)
- Epic PR into `main` (spec phase and final): [templates/epic-pr.md](templates/epic-pr.md)
- A hand-made PR with neither: use the issue template and drop the `Closes` line if there is no
  issue.

## Checking before you publish

```bash
python3 scripts/check-pr-body.py --head <branch> --draft <true|false> --body-file <file>
python3 scripts/check-diagrams.py --stdin pr.md < <file>
gh pr create ... --body-file <file>      # or: gh pr edit <n> --body-file <file>
```
