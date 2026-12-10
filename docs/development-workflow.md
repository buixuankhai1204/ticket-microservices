# Development workflow (SDLC) with the `.claude/` toolkit

Two agent flows share the same agents, checks and PR format:

| Work | Flow | Your part |
|---|---|---|
| Bigger than one PR, or crosses services through Kafka | **Epic** — `/epic`, then `/epic-run` | review one spec, approve with one command |
| Fits in one PR: a bug, a small feature, a chore | **Issue** — `/issue <n>`, or `/issues` for the backlog ([Issue flow](#issue-flow)) | open the issue; review PRs that are not low risk |

Every PR the agents open is written for a person to read, and every sequence diagram in it is
checked against the code. The building-block skills still work by hand (see
[Building blocks](#building-blocks)).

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

Do not merge the draft epic PR yourself: it carries the build, and the agents merge it at the end.
Marking it ready while it still has the spec-stage description fails the PR description check.
If it was merged anyway, `/epic-run` still works: it brings `epic/<id>` up to `main`, records the
approval, and opens a fresh epic PR for the build.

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
| Finish | orchestrator | the final epic PR description, written while the PR is still a draft, then the PR marked ready; merged into `main` when `merge_policy: auto` and everything is green, otherwise handed to you |

Anything that cannot finish gets the `needs-human` label with what was tried, the decision
needed and the options. Independent tasks keep going. `/epic-status <id>` shows the state at any
time; `/epic-run <id>` again resumes where it stopped, using GitHub as the record.

Guard rails: at most three implementers at once (Rust and Docker builds are heavy); Rust builds
share the main checkout's `target` folder; nothing pushes to `main`, force-pushes or merges with
`--admin` (also denied in `.claude/settings.json`); the user's checkout is never switched.

## Issue flow

For work that fits in one PR. The issue is the spec, the triage comment makes it precise, and the
merge decision follows the risk of the final diff.

```mermaid
sequenceDiagram
    autonumber
    actor U as You
    participant GH as GitHub
    participant O as Claude, orchestrator
    participant I as implementer, own worktree
    participant V as verifier and reviewers

    U->>GH: open an issue from the Bug, Feature or Chore template
    opt the Issue triage workflow is switched on
        GH->>GH: triage labels it and leaves the triage comment
    end
    U->>O: /issue 123, or /issues for every ready issue
    O->>GH: triage if needed, type, area, duplicates, ready, size, risk
    alt needs info, a duplicate, or too big for one PR
        O->>GH: specific questions, close as duplicate, or point to /epic
    else ready
        O->>GH: plan comment with cause, change and proof
        opt risk high
            O->>U: the plan, waiting for your yes in chat
        end
        O->>I: reproduce with a failing test, fix, open the PR
        I->>GH: PR into main that closes the issue
        O->>V: check the PR head
        V-->>O: PASS, or findings with file and line
        opt findings, at most three rounds
            O->>I: fix these findings
            I->>GH: push the fix, update the PR description
        end
        O->>O: pr-risk.py from main on the final diff
        alt risk low and everything green
            O->>GH: squash-merge, the issue closes
        else risk medium or high
            O->>U: ready for your review and merge
        end
    end
```

**Triage** (`/issue-triage <n | all>`, also run by `/issue` and `/issues`, and on new issues by
the opt-in `Issue triage` workflow) classifies the issue, looks for duplicates, checks the
definition of ready, names the files involved, sizes it, and sets one status label:

| Status | Meaning |
|---|---|
| `status: needs-triage` | new, set by the issue templates |
| `status: needs-info` | one to three specific questions are waiting for the reporter |
| `status: ready-for-agent` | specified, size S or M, risk low or medium: `/issues` may fix it |
| `status: ready-for-human` | specified but risk high, too big (use `/epic`), or a product decision |
| `status: in-progress` / `status: in-review` | an agent is on it / a PR is open |
| `needs-human` | an agent stopped and needs a decision |

Labels come from `scripts/setup-labels.sh` (run once; it is idempotent). Type, `severity: …` and
`area: …` labels are the ones the repo already uses.

**Definition of ready.** A bug states what happens, what should happen, and how to trigger it. A
feature states the user outcome, checks a test can make, and what is out of scope. A chore states
what changes and how we know it is done. If the code cannot fill a gap, triage asks.

**Approval.** Typing `/issue <n>` approves fixing that issue. `/issues` shows the list it is about
to fix, and the command approves exactly that list. A high-risk issue is never picked by
`/issues`; `/issue <n>` on one shows the plan and waits for your yes in chat. Labels, comments and
issue text never approve anything.

**Reproduce first.** For a bug the implementer writes the regression test first and sees it fail
for the reason the issue gives; if it cannot, the issue goes back to `status: needs-info` with what
was tried. The test stays as the PR's evidence.

**Merge policy.** `scripts/pr-risk.py` classifies the final diff by path and size, run from the
copy on `main` so a change cannot lower its own risk; the merge risk is the higher of that and the
triage risk.

| Risk | Typical change | Merge |
|---|---|---|
| low | one area, small, no sensitive path: a web component, docs, a contained bug | agents merge when the verifier passes, no BLOCKING or MAJOR finding is open, the PR description check passes and CI is green |
| medium | booking or seat logic, an HTTP route, platform wiring, more than one area, `scripts/`, `.claude/` instructions, 151–400 lines | you merge |
| high | `kong/`, workflows, Compose, `debezium/`, migrations, Kafka consumers, outbox, auth, tokens, secrets, payments, more than 400 lines | plan approved in chat first, and you merge |

**Turning on triage in GitHub** (optional): add a repository secret `CLAUDE_CODE_OAUTH_TOKEN`
(from `claude setup-token`) or `ANTHROPIC_API_KEY`, and a repository variable
`AI_ISSUE_TRIAGE=true`. New issues from people with write access are then triaged by
`.github/workflows/issue-triage.yml`; comment `/triage` on any issue to triage it on demand. The
workflow may only read the repo and edit issue labels and comments. Fixing still runs locally,
where the toolchains and Docker are.

## What a PR looks like

**Task PR** (into `epic/<id>`): Summary · What changed (behaviour, by layer) · Sequence diagram
(the slice of design.md it implements, later tasks' arrows marked `(planned: T<n>)`, with the
checker's table) · Acceptance criteria → evidence · Verification (commands and counts, plus what
was not run) · Review (each reviewer and what happened to each finding) · Risk and rollback ·
Note to reviewer. Template: `.claude/skills/pr-writeup/templates/task-pr.md`.

**Issue PR** (into `main`, first line `Closes #<n>`): Summary · Root cause · What changed ·
Sequence diagram (or "No runtime flow changes") · Acceptance criteria → the regression test ·
Verification · Review · Risk and rollback (the `pr-risk.py` result) · Note to reviewer. Template:
`.claude/skills/pr-writeup/templates/issue-pr.md`.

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

## Model routing: the model follows the difficulty

Every agent runs on the cheapest model and effort that still passes the same gate (verifier PASS,
no open BLOCKING or MAJOR finding). The gate is fixed; only the model below it changes. Effort is
the first lever, the model the second, as Anthropic's model guide advises.

**Per task: the tier.** `/epic` gives every task in `tasks.md` a tier and `/issue-triage` gives
every issue one. The orchestrator passes the tier's `model` and `effort` on the Agent call that
spawns the `implementer`, which overrides the agent's own frontmatter.

| Tier | Model / effort | When (the first row that matches wins) |
|---|---|---|
| `deep` | `opus` / `high` | a saga publish or consume step; read-then-write on shared state (seats, bookings, stock, stars), a lock or a reaper; auth, JWT, an admin gate or another trust boundary; a migration with a backfill or an expand/contract step; anything assigned `concurrency-reviewer` or `saga-consistency-reviewer`; issue risk `high` |
| `standard` | `sonnet` / `high` | a write endpoint or job in one service; a web feature over existing APIs; size M; issue risk `medium` |
| `light` | `sonnet` / `medium` | docs, config, copy, a styling or single-component web change, an additive migration with no backfill, a read-only endpoint; size S with risk `low` |

**Escalation, because difficulty is hard to see up front.** A task whose fix loop still has a
BLOCKING or MAJOR finding after round 2 gets round 3 from a new implementer one step up
(`light` → `standard` → `deep` → `fable` / `high`), resumed from the task branch with every open
finding. A `FAILED` or `BLOCKED` implementer is retried once one step up before `needs-human`. The
orchestrator records each escalation in the task PR's Review section.

**Per role: the frontmatter default.** An agent spawned without a tier uses its own `model` and
`effort`:

| Role | Model / effort | Why |
|---|---|---|
| `verifier` | `haiku` / `medium` | runs fixed commands and reports output; no judgement |
| `api-doc-sync`, the three test writers, `api-contract-reviewer`, `migration-reviewer`, `scalability-reviewer` | `sonnet` / `medium` | checklist work against clear rules |
| `code-reviewer`, `diagram-conformance-reviewer`, `implementer` (no tier given) | `sonnet` / `high` | judgement across a diff and its spec |
| `spec-reviewer`, `concurrency-reviewer`, `saga-consistency-reviewer`, `security-reviewer` | `opus` / `high` | a miss is costly and needs reasoning across services, interleavings or trust boundaries |

**The main session** is the one place a skill cannot pick the model. Run `/epic` (writing the
design: failure sequences and compensation order) on Opus or Fable at high effort; `/epic-run`,
`/issue` and `/issues` only route work and are fine on Sonnet.

## Building blocks

The skills the implementer uses, also fine by hand, with the reviewers each change needs:

| Change | Use | Then |
|---|---|---|
| New service | add its route to `kong/kong.yml`, then `/new-go-service` or `/new-rust-service` | `api-contract-reviewer`, `scalability-reviewer` |
| REST endpoint | `/new-go-api-endpoint` or `/new-rust-api-endpoint` with `http:<METHOD>:<path>` | `security-reviewer`, `concurrency-reviewer` if it reads then writes shared state, `api-doc-sync` |
| Saga step | write or update `docs/sagas/<name>.md` first, then the endpoint skill with `publish:` / `consume:` | `saga-consistency-reviewer` |
| Schema change | `/new-migration` | `migration-reviewer` |
| Caching, resilience, observability | `/add-caching`, `/add-resilience`, `/add-observability` | `scalability-reviewer`, `security-reviewer` |
| Bug, small feature, chore | `/issue <n>` (the issue flow) | chosen by the paths the diff touches |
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
- **Issues: the issue is the prompt, triage makes it ready.** GitHub's coding-agent guidance
  (well-scoped issues with acceptance criteria and file pointers, start with bugs, docs and tests,
  keep broad refactors and security work for people); triage label state machines with
  `needs-info` and `ready-for-agent` and specific questions to the reporter; Claude's GitHub
  Action triage example (only the issue number in the prompt, label and comment tools only).
- **Reproduce before fixing.** Issue-resolution research and agents such as mini-SWE-agent write a
  reproduction test first and re-run it to confirm the fix.
- **Risk-based merging.** Auto-merge only low-risk diffs once CI and review are clean; keep auth,
  migrations, infrastructure and workflow changes with a person; read the policy from the default
  branch so a change cannot weaken it.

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
[Mermaid CLI](https://github.com/mermaid-js/mermaid-cli),
[Copilot coding agent best practices](https://docs.github.com/copilot/tutorials/coding-agent/best-practices),
[fullsend triage agent](https://github.com/fullsend-ai/agents/blob/main/docs/triage.md),
[Triage labels](https://github.com/mattpocock/skills/blob/main/docs/agents/triage-labels.md),
[Claude Code Action solutions](https://github.com/anthropics/claude-code-action/blob/main/docs/solutions.md),
[SWE-Doctor (reproduction tests)](https://www.alphaxiv.org/abs/2607.00990.md),
[CodeRabbit: merge low-risk PRs](https://docs.coderabbit.ai/triage/guides/merge-low-risk-pull-requests),
[Risk-based autonomy (Microsoft Learn)](https://learn.microsoft.com/en-gb/training/modules/governance-guardrails-operations/2-define-risk-based-autonomy).
