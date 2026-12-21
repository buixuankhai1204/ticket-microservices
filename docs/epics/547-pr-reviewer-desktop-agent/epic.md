---
id: 547-pr-reviewer-desktop-agent
title: Desktop PR reviewer agent
issue: 547
status: in-review
merge_policy: auto
services: [pr-reviewer]
approved_by:
approved_at:
approved_spec_sha:
---

# Desktop PR reviewer agent

## Problem

Task pull requests are checked by agents that report into a table in the description, so nobody sees comments on the lines at fault. Each review starts from nothing and forgets what earlier reviews and people taught. Hidden edge cases are found late or not at all. See issue #547.

## Outcome

A Rust and Tauri desktop app, holding the user's own AI and GitHub tokens, watches the task pull requests of a repository, writes line comments that read like a colleague's, reports only problems it could back with a concrete failing scenario, and keeps a reviewed set of lessons about the project that later reviews use.

## Scope

- **In:** a new app in `apps/pr-reviewer/` (Rust core, Tauri 2 shell, React UI), its CI workflow, an eval set of seeded bugs, the CLAUDE.md row.
- **Out:** approving, requesting changes, merging or pushing code; running any code from a reviewed pull request; CI or server mode; AI providers other than Anthropic (the provider port allows them later); signed installers and Windows or Linux packaging; replacing the reviewers inside `/epic-run`.

## Requirements

| ID | Requirement | Proven by |
|---|---|---|
| R1 | WHEN the user saves an AI or GitHub token THE app SHALL check it against its provider and store it only in the OS keychain, never in its database, logs or window. | unit: saving a rejected token stores nothing, the saved token is absent from database, log and command responses |
| R2 | WHILE the app is open and a repository is watched THE app SHALL queue a review for each open pull request whose branch matches the repository's pattern (default `task/*`), whose head is in that repository or whose author has write access, and whose head commit it has not reviewed. | integration: a poll against a stub GitHub queues matching trusted heads once and skips a stranger's fork |
| R3 | THE app SHALL give the model read-only access to the repository at the pull request's head commit (read file, search, list) and SHALL NOT execute or check out anything from it. | integration: tools on a fixture repository with hooks, symlinks and `..` paths return data or an error and run nothing |
| R4 | WHEN a review runs THE app SHALL look for problems through each of these lenses: boundaries and empty input, concurrency and ordering, failure, retry and idempotency, authorisation and injection, compatibility and contracts. | unit: one hunting pass per lens against a scripted provider |
| R5 | THE app SHALL report a finding only after a separate pass that tries to disprove it confirms it with a file, a line and a scenario that triggers it. | unit: a refuted or evidence-free candidate is dropped |
| R6 | THE app SHALL write each comment in plain first-person prose saying what happens, when, and what to do, SHALL NOT repeat a point already in the pull request discussion, and SHALL put findings outside the changed lines in the review summary. | unit: anchoring, duplicate suppression and summary placement |
| R7 | THE app SHALL submit reviews only with the `COMMENT` event and SHALL end each with a line saying an AI wrote it. | integration: the posted body carries the line and the event |
| R8 | WHERE auto-post is off (the default) THE app SHALL hold the review as a draft until the user posts it, after editing or removing comments if they wish. | component: nothing is posted before the post command |
| R9 | IF the app restarts, a poll repeats or a post is retried THEN THE app SHALL post at most one review per pull request head commit. | integration: repeated and interrupted posting leaves one review |
| R10 | IF the head commit moved after the draft was written THEN THE app SHALL mark the draft stale and not post it. | unit: posting a stale draft is refused |
| R11 | IF the provider refuses, rate-limits, errors or the review exceeds its token budget THEN THE app SHALL retry what is retryable, otherwise mark the review failed with the reason and post nothing. | unit: each stop reason and error class |
| R12 | WHEN a reviewed pull request gets replies, reactions, new comments from people with write access or new commits THE app SHALL propose lessons about the project from them, each linked to its evidence, and SHALL propose first lessons from `CLAUDE.md` and `README.md` when a repository is first watched. | unit: comments from accounts without write access produce no lesson, the user's own reply does |
| R13 | THE app SHALL use a lesson in later reviews of that repository only after the user accepts it, and the user SHALL be able to edit, retire and delete lessons. | component: a proposed lesson is absent from the next prompt, an accepted one is present |
| R14 | THE project SHALL carry an eval set of at least eight changes with a planted edge-case bug and two clean changes, and a command that reports what a review found and what it raised falsely. | unit: scoring on recorded results, the real run is manual because it spends tokens |
| R15 | WHEN the user asks to review a failed pull request head again THE app SHALL queue it again. | unit: Review now is refused unless the review is failed |

## Constraints

- Clean Architecture as in CLAUDE.md: `domain`, `port`, `usecase`, `adapter`, the Tauri shell as composition root. The use case owns each database transaction, IDs are UUID, lists are paginated, responses go through one mapper.
- The official `anthropic` Rust crate (beta, needs Rust 1.94.1 or later), so pin the minor version current when T1 runs.
- SQLite migrations follow the expand and contract rule, since an older app may open a newer database after a rollback, and the migrator ignores versions it does not know, so a rolled-back app still opens it.
- The repository is public: everything read from a pull request is untrusted input.

## Assumptions

Defaults taken without asking. The reviewer can overturn any of them.

- A1: "Token AI provider" means an Anthropic API key, with model `claude-opus-5-5` changeable in settings. Another provider needs a second adapter.
- A2: The app lives in this repository under `apps/pr-reviewer/`.
- A3: "Comment like a human" is about tone and placement. The comment still says an AI wrote it, because it is posted under the user's GitHub account.
- A4: Drafts need a click to post. Auto-post is a per-repository switch.
- A5: Default budget is 1,500,000 tokens per review and 20 reviews per repository per day, both changeable.
- A6: The app scans only while open. There is no background daemon.
- A7: macOS first. The core is also tested on Linux in CI.
- A8: A fine-grained GitHub token with Contents read and Pull requests read and write is enough.
- A9: T7 and T8 are the largest tasks. An implementer that exceeds about 400 lines returns a split without changing requirements.

## Open questions

- none
