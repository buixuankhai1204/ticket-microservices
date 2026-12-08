# Development workflow (SDLC) with the `.claude/` toolkit

Anything bigger than one pull request goes through the **epic workflow**: you describe the
epic, review one spec, approve it with one command, and agents do the rest — build, verify,
review, merge. Every PR they open is written for a human to read, and every sequence diagram in
it is checked against the code.

Single-PR changes can still use the building-block skills directly (see
[Without an epic](#without-an-epic)).

## The flow

```mermaid
sequenceDiagram
    autonumber
    actor U as You
    participant O as Claude, orchestrator
    participant SR as spec-reviewer
    participant GH as GitHub
    participant I as implementer, one worktree per task
    participant V as verifier and reviewers

    Note over U,V: Phase 1 — spec (/epic)
    U->>O: /epic 341 (an issue number, or a description)
    O->>O: write epic.md, design.md, tasks.md on epic/341-seat-waitlist
    O->>SR: cross-check requirements, diagrams, task plan
    SR-->>O: findings, fixed for up to three rounds
    O->>GH: draft epic PR with requirements, diagrams, task plan
    U->>GH: review the spec, comment, revise with /epic 341-seat-waitlist

    Note over U,V: Phase 2 — build (/epic-run)
    U->>O: /epic-run 341-seat-waitlist — this is the approval
    O->>GH: record the approval, one sub-issue per task
    loop each wave, up to three tasks at once
        O->>I: build task T3 from the spec
        I->>GH: task PR into epic/341-seat-waitlist
        O->>V: check the PR head
        V-->>O: PASS, or findings with file and line
        opt findings, at most three rounds
            O->>I: fix these findings
            I->>GH: push the fix, update the PR description
        end
        O->>GH: squash-merge the task PR, close its sub-issue
    end
    O->>V: integration checks, diagrams in conform mode
    V-->>O: PASS, or fix tasks that go through the loop again
    O->>GH: final epic PR description, ready for review
    alt merge_policy auto and everything green
        O->>GH: merge the epic PR into main
    else something needs you, or merge_policy human
        O->>U: what is waiting on you, with links
    end
```

Steps 1–6 are `/epic`; step 6 is your only gate; steps 7–20 are `/epic-run`.

## Phase 1 — the spec (`/epic`)

`/epic <issue number | issue URL | description>` (the [Epic issue template](../.github/ISSUE_TEMPLATE/epic.yml)
is a good start) works in `.claude/worktrees/epic-<id>` on branch `epic/<id>` and writes:

| File | What it holds |
|---|---|
| `docs/epics/<id>/epic.md` | Problem, outcome, scope, **requirements in EARS form** (`WHEN … THE <service> SHALL …`) each with how it will be proven, constraints, assumptions taken, open questions, `merge_policy` |
| `docs/epics/<id>/design.md` | **One sequence diagram per flow** (happy path, each failure, each compensation, each timeout) under `### D<n>` headings, changes per service and layer, API, events, data, failure handling, security, observability, rollout, decisions, a requirement → diagram step → task table |
| `docs/epics/<id>/tasks.md` | One PR per task, one service each, about 400 lines at most, in dependency waves, each citing requirements and diagram steps, the skill to use, the commands that prove it, and the reviewers it needs |

`scripts/check-diagrams.py` runs on the design: arrows that already exist must match the code,
and the "new" list must be exactly what the tasks build. The `spec-reviewer` agent cross-checks
the three files against each other, CLAUDE.md and `kong/kong.yml`. Then a **draft epic PR**
opens with the requirements, the rendered diagrams, the task plan and its flowchart.

## Your review — the only gate

On the draft epic PR, look at: the requirements (is this what you want?), the diagrams (is this
how it should work, including failures?), the task plan (sensible order and size?), and the
assumptions (any you disagree with?).

- To change something: comment on the PR, then run `/epic <id>`. Only your own comments are
  acted on.
- To approve: run `/epic-run <id>` in Claude Code. Nothing else counts as approval — not a PR
  approval, label or comment.

After approval, requirements and diagrams are frozen. If an agent finds the design cannot work,
the run stops at that point, explains the change it needs on the epic PR, and waits for a new
`/epic` + `/epic-run`.

## Phase 2 — the build (`/epic-run`)

| Stage | Who | Output |
|---|---|---|
| Approval | orchestrator | `approved_by`, `approved_at`, `approved_spec_sha` in epic.md; a comment on the epic PR |
| Task issues | orchestrator | one sub-issue of the epic issue per task |
| Build | `implementer`, its own worktree | code + tests + docs for one task, checks run, PR into `epic/<id>` |
| Check | `verifier` | every build, lint, format and test command with pass/fail/skipped |
| Review | `code-reviewer`, `diagram-conformance-reviewer`, plus the task's domain reviewers (`security`, `concurrency`, `saga-consistency`, `migration`, `api-contract`, `scalability`) | findings with severity, file:line and a fix; a step-by-step diagram evidence table |
| Fix loop | implementer, at most three rounds | fixes, or disputes backed by evidence |
| Merge task | orchestrator | squash-merge into `epic/<id>` once the verifier passes, nothing BLOCKING or MAJOR is open, the PR description check passes and GitHub checks are green |
| Integrate | `verifier` (all touched services, component tier), `diagram-conformance-reviewer` (every arrow now built), whole-repo reviewers, `api-doc-sync` | fix tasks if needed (two rounds at most) |
| Finish | orchestrator | the final epic PR description; merged into `main` when `merge_policy: auto` and everything is green, otherwise handed to you |

Anything that cannot finish gets the `needs-human` label with what was tried, the decision
needed and the options. Independent tasks keep going. `/epic-status <id>` shows the state at any
time; `/epic-run <id>` again resumes where it stopped, using GitHub as the record.

Guard rails: at most three implementers at once (Rust and Docker builds are heavy); Rust builds
share the main checkout's `target` folder; nothing pushes to `main`, force-pushes or merges with
`--admin` (also denied in `.claude/settings.json`); the user's checkout is never switched.

## What a PR looks like

**Task PR** (into `epic/<id>`): Summary · What changed (behaviour, by layer) · Sequence diagram
(the slice of design.md it implements, later tasks' arrows marked `(planned: T<n>)`, with the
checker's table) · Acceptance criteria → evidence · Verification (commands and counts, plus what
was not run) · Review (each reviewer and what happened to each finding) · Risk and rollback ·
Note to reviewer. Template: `.claude/skills/pr-writeup/templates/task-pr.md`.

**Epic PR** (into `main`): Summary · Requirements with status and evidence · every design
diagram with the checker's table · Tasks with PR links and the dependency flowchart ·
Verification · Review · Decisions · Risk, rollout and rollback · Not verified. Template:
`.claude/skills/pr-writeup/templates/epic-pr.md`.

## How diagrams are kept honest

| Layer | What it catches |
|---|---|
| `sequence-diagrams` skill | One flow per diagram, `autonumber`, declared participants, exact routes and event names, `txn:` arrows, `alt` for failures, `(planned)` for unbuilt arrows |
| `diagram-lint.sh` hook | On every Markdown write: undeclared participants, Mermaid keywords as ids, unclosed `alt`/`loop` |
| `scripts/check-diagrams.py` | Every HTTP arrow names a route the target service serves; every Kafka arrow names an event the publishing or consuming service handles; topics exist; saga events with no diagram are warned about |
| `diagram-conformance-reviewer` | What a script cannot see: transaction contents and order, locks, outbox writes, failure branches, and code effects the diagram leaves out |
| CI `Diagrams` workflow | Runs the checker on docs and on epic/task PR descriptions, checks those descriptions have every section, and renders every Mermaid block with `mmdc` to catch syntax errors |

Run it yourself: `python3 scripts/check-diagrams.py` (all docs), `--format md` for a table,
`--mode conform` to treat unbuilt arrows as errors.

## Without an epic

For a change that fits one PR, use the building blocks and the same review agents:

| Change | Use | Then |
|---|---|---|
| New service | add its route to `kong/kong.yml`, then `/new-go-service` or `/new-rust-service` | `api-contract-reviewer`, `scalability-reviewer` |
| REST endpoint | `/new-go-api-endpoint` or `/new-rust-api-endpoint` with `http:<METHOD>:<path>` | `security-reviewer`, `concurrency-reviewer` if it reads then writes shared state, `api-doc-sync` |
| Saga step | write or update `docs/sagas/<name>.md` first, then the endpoint skill with `publish:` / `consume:` | `saga-consistency-reviewer` |
| Schema change | `/new-migration` | `migration-reviewer` |
| Caching, resilience, observability | `/add-caching`, `/add-resilience`, `/add-observability` | `scalability-reviewer`, `security-reviewer` |
| Bug | `/bug-fix-teammate` | the reviewers for what it touched |
| Tests | `unit-test-writer`, `integration-test-writer`, `component-test-writer` (rules: the `testing` skill) | `scripts/run-tests.sh <tier> <service>` |

Write the PR description with `/pr-writeup`. Use plan mode (`Shift+Tab`) before a saga step or a
new service.

## Hooks and settings

| Hook | Fires on | Blocks when |
|---|---|---|
| `pre-commit-check.sh` | `git commit` | `gofmt`/`go vet`, `cargo fmt --check`/`cargo clippy -D warnings`, or `npm run lint`/`format:check`/`typecheck` fails for a service with staged changes |
| `clean-architecture-check.sh` | `Write`/`Edit` under a service's layers | an import breaks the dependency rule |
| `migration-safety-check.sh` | `Write`/`Edit` of a migration | a rolling-deploy hazard (`NOT NULL` without default, `DROP COLUMN`, type change, `RENAME`, validated constraint, `CONCURRENTLY` in a transaction) |
| `diagram-lint.sh` | `Write`/`Edit` of Markdown with Mermaid | a malformed sequence diagram |

`.claude/settings.json` also denies reading `.env` and `.jwt/`, force-pushes, pushes to `main`
and `gh pr merge --admin`. Hooks only gate what Claude does in a session, not your own terminal.

Running unattended: `/epic-run` needs `gh auth status` to pass and will run `git push`,
`gh issue create`, `gh pr create`, `gh pr merge` and `gh api`. Claude Code asks before each of
those unless you allow them in your own settings or permission mode; that choice stays yours.

## Run and verify locally

```bash
docker compose up -d
docker compose ps
curl -s localhost:8083/connectors/user-service-outbox/status
docker compose exec kafka kafka-topics.sh --bootstrap-server localhost:9092 --list
```

Drive it through Kong (`http://localhost:8000`), never a service port; `docs/curl-examples.md`
has the requests. `docker compose down -v && docker compose up -d` resets everything after a
non-additive migration.

## Why this shape

It combines what held up across current agentic development practice, adapted to this repo:

- **Spec before code, with a human gate.** GitHub Spec Kit (specify → plan → tasks → implement,
  with an analyze step for consistency) and AWS Kiro (EARS requirements, a design with sequence
  diagrams, tasks run in dependency waves). Here the gate is one review of one PR.
- **Epic → issues → parallel agents in worktrees.** CCPM's model: GitHub issues as the record,
  one worktree per task, dependencies and parallel waves declared up front.
- **One PR per task into an epic branch, reviewers that judge against acceptance criteria, a
  capped correction loop, then a person.** The "from epic to merge" pattern; it also means each
  task PR stays small enough to read.
- **Give the agent a check, and separate the writer from the reviewer.** Anthropic's Claude Code
  best practices: verification commands, independent reviewer agents, hooks for rules with no
  exceptions, worktrees for parallel work.
- **Diagrams as checkable claims.** Diagram-drift tooling generates or verifies diagrams
  deterministically instead of trusting a model's redraw; here a script checks routes and events
  and an agent checks the rest.

Sources: [GitHub Spec Kit](https://github.github.com/spec-kit/),
[Spec-driven development with AI (GitHub blog)](https://github.blog/ai-and-ml/generative-ai/spec-driven-development-with-ai-get-started-with-a-new-open-source-toolkit/),
[Kiro specs](https://kiro.dev/docs/specs/),
[CCPM](https://github.com/automazeio/ccpm),
[From Epic to Merge](https://wpnews.pro/news/from-epic-to-merge-an-end-to-end-workflow-for-software-development-with-ai),
[Claude Code best practices](https://code.claude.com/docs/en/best-practices),
[Claude Code subagents](https://code.claude.com/docs/en/sub-agents),
[Claude Code hooks](https://code.claude.com/docs/en/hooks),
[Architectural drift and diagrams](https://dev.to/deepcodersinc/agentic-coding-architectural-drift-heres-what-i-built-to-fix-it-4h2j),
[PR descriptions from the diff](https://dev.to/peterverse180/your-ai-writes-pr-descriptions-from-your-commit-messages-thats-the-bug-795),
[Mermaid CLI](https://github.com/mermaid-js/mermaid-cli).
