# Tasks: Desktop PR reviewer agent

Epic: [epic.md](epic.md) · Design: [design.md](design.md)

## Plan

| ID | Title | Service | Kind | Depends on | Wave | Size | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|
| T1 | Scaffold the app and its CI | pr-reviewer | infra | — | 1 | M | security-reviewer | |
| T2 | Store repositories and reviews | pr-reviewer | migration | T1 | 2 | M | migration-reviewer | |
| T4 | Read pull requests and post reviews on GitHub | pr-reviewer | endpoint | T1 | 2 | M | security-reviewer | |
| T5 | Read code from a bare git mirror | pr-reviewer | endpoint | T1 | 2 | M | security-reviewer | |
| T6 | Run a tool loop against the AI provider | pr-reviewer | endpoint | T1 | 2 | M | security-reviewer | |
| T3 | Save tokens and watch a repository | pr-reviewer | web | T2, T4, T6 | 3 | M | security-reviewer | |
| T7 | Review a pull request: hunt, disprove, write | pr-reviewer | job | T2, T4, T5, T6 | 3 | L | security-reviewer, concurrency-reviewer | |
| T8 | Show drafts and post them once | pr-reviewer | web | T3, T7 | 4 | L | security-reviewer, concurrency-reviewer | |
| T10 | Propose and use lessons | pr-reviewer | job | T7 | 4 | M | security-reviewer, migration-reviewer | |
| T9 | Scan on a timer and recover | pr-reviewer | job | T8, T10 | 5 | M | concurrency-reviewer | |
| T12 | Add the eval set | pr-reviewer | docs | T10 | 5 | M | security-reviewer | |
| T11 | Manage lessons in the window | pr-reviewer | web | T9, T10 | 6 | S | security-reviewer | |

Every task also gets the `verifier` and `code-reviewer`. Paths below are under `apps/pr-reviewer/` unless they start with `.github/`, or are the root `.gitignore` or `CLAUDE.md`. Tasks citing diagram steps also get the `diagram-conformance-reviewer`. Environment is none everywhere because no compose service is involved: screenshots are taken by Playwright on the browser-rendered UI with Tauri IPC mocked. The core package is `pr-reviewer-core`.

```mermaid
flowchart LR
    T1 --> T2 & T4 & T5 & T6
    T2 & T4 & T6 --> T3
    T2 & T4 & T5 & T6 --> T7
    T3 & T7 --> T8
    T7 --> T10
    T8 & T10 --> T9
    T10 --> T12
    T9 & T10 --> T11
```

## T1 — Scaffold the app and its CI

- **Goal:** an app that builds and opens an empty window, with every dependency and module declared so later tasks do not share files.
- **Requirements:** R1–R14 (foundation)
- **Diagram steps:** none
- **Skill:** none
- **Files:** `Cargo.toml`, `Cargo.lock`, `core/` (manifest, `lib.rs`, empty modules for every domain, port, usecase and adapter file later tasks fill), `src-tauri/`, `ui/` (with `playwright.config.ts` and `e2e/support/evidence.ts`), `CLAUDE.md`, `.github/workflows/pr-reviewer.yml`, the root `CLAUDE.md` table, the root `.gitignore`
- **Done when:**
  - [ ] the window opens with a strict content security policy and no remote content
  - [ ] CI runs fmt, clippy, tests for the core on Linux, a shell build on macOS and the UI checks
  - [ ] the app's `CLAUDE.md` states the layers and check commands
  - [ ] `ui/package.json` has `lint`, `format:check`, `typecheck`, `test`, `build` and `e2e`, and `e2e` writes screenshots to `E2E_EVIDENCE_DIR` with mocked IPC
  - [ ] `git status` is clean after a build and a test run
  - [ ] ports live in `core/src/platform/port`, and `domain/scoring.rs` and `platform/port/lesson_store.rs` are declared
- **Verify:** `npm --prefix apps/pr-reviewer/ui ci`, `npm --prefix apps/pr-reviewer/ui run build`, `npm --prefix apps/pr-reviewer/ui run lint`, `npm --prefix apps/pr-reviewer/ui run format:check`, `npm --prefix apps/pr-reviewer/ui run typecheck`, `npm --prefix apps/pr-reviewer/ui run test`, `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --locked --manifest-path apps/pr-reviewer/Cargo.toml --workspace --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml --workspace`, `npx --prefix apps/pr-reviewer/ui playwright install chromium`, `E2E_EVIDENCE_DIR="${E2E_EVIDENCE_DIR:-$PWD/docs/epics/547-pr-reviewer-desktop-agent/evidence/T1}" npm --prefix apps/pr-reviewer/ui run e2e`
- **Evidence:** `app-empty-window`
- **Environment:** none
- **Out of scope:** any behaviour, signed installers

## T2 — Store repositories and reviews

- **Goal:** the SQLite schema, domain types and store that keep one review per head.
- **Requirements:** R9, R15
- **Diagram steps:** D2.2–D2.3
- **Skill:** none
- **Files:** `core/migrations/`, `core/src/domain/{repository,review,finding,pagination}.rs`, `core/src/platform/port/store.rs`, `core/src/adapter/sqlite/`
- **Done when:**
  - [ ] a second insert for the same repository, number and head changes nothing
  - [ ] two claimers never get the same queued review
  - [ ] review state changes are methods that reject illegal transitions
  - [ ] lists are paginated
  - [ ] settings, repository pattern, auto-post, feedback mark, attempts, GitHub ids and the model that served each review are stored
  - [ ] queued is reached again only from running (restart, retry) or from failed (Review now)
  - [ ] a database with an unknown newer migration still opens
- **Verify:** `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core`
- **Evidence:** none (storage only, shown by tests)
- **Environment:** none
- **Out of scope:** lesson tables (T10)

## T4 — Read pull requests and post reviews on GitHub

- **Goal:** a `CodeHost` adapter for listing, diffs, discussion, permissions, reactions and review creation.
- **Requirements:** R6, R7, R12
- **Diagram steps:** D2.1, D2.4, D4.6, D5.4
- **Skill:** none
- **Files:** `core/src/platform/port/code_host.rs`, `core/src/adapter/github/`
- **Done when:**
  - [ ] every list follows all pages
  - [ ] a review is always sent with `COMMENT` for the given commit
  - [ ] a token check reports accepted or rejected
  - [ ] 401, 403, 404, 422 and rate limits map to distinct errors, and no error text holds the token
- **Verify:** `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core`
- **Evidence:** none (adapter, tested against a stub server)
- **Environment:** none
- **Out of scope:** deciding what to post

## T5 — Read code from a bare git mirror

- **Goal:** a `CodeReader` that serves read, search and list at a given commit.
- **Requirements:** R3
- **Diagram steps:** D2.5, D2.7–D2.9
- **Skill:** none
- **Files:** `core/src/platform/port/code_reader.rs`, `core/src/adapter/gitmirror/`
- **Done when:**
  - [ ] hooks in the fetched repository never run and submodules are not fetched
  - [ ] `..`, absolute paths, symlinks and option-like arguments cannot read outside the commit
  - [ ] results are capped with a note that they were cut
  - [ ] the token is not left in the mirror's config or in process arguments
- **Verify:** `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core`
- **Evidence:** none (adapter, tested on fixture repositories)
- **Environment:** none
- **Out of scope:** running builds or tests of the reviewed code

## T6 — Run a tool loop against the AI provider

- **Goal:** an `AiProvider` port, its `anthropic` crate adapter and the manual tool loop with a budget.
- **Requirements:** R4, R11
- **Diagram steps:** D2.7–D2.11, D3.2–D3.5
- **Skill:** none
- **Files:** `core/src/platform/port/ai_provider.rs`, `core/src/adapter/anthropic/`, `core/src/domain/budget.rs`, `core/src/usecase/agent_loop.rs`
- **Done when:**
  - [ ] every tool call gets a result, parallel calls in one message
  - [ ] a refusal or cut-off reply runs no tool
  - [ ] the loop stops at the turn limit and the token budget, counting cache tokens
  - [ ] history is append-only and the system prefix is cached
  - [ ] 429, 5xx and network errors are retried a capped number of times, a rejected key or bad request is not
  - [ ] the model that served a reply is reported, including a fallback
  - [ ] a key check reports accepted or rejected
- **Verify:** `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core`
- **Evidence:** none (tested with the crate's mock transport)
- **Environment:** none
- **Out of scope:** the review prompts (T7)

## T3 — Save tokens and watch a repository

- **Goal:** the settings screen, the keychain adapter and adding a repository.
- **Requirements:** R1, R2
- **Diagram steps:** D1.1–D1.10
- **Skill:** none
- **Files:** `core/src/platform/port/secret_store.rs`, `core/src/adapter/keychain/`, `core/src/usecase/settings.rs`, `src-tauri/src/commands/settings.rs`, `src-tauri/src/lib.rs`, `ui/src/App.tsx`, `ui/src/settings/`, `ui/e2e/`
- **Done when:**
  - [ ] a rejected token stores nothing
  - [ ] no command returns a stored token
  - [ ] adding a repository says that code is sent to the AI provider
  - [ ] model, budget, daily limit, branch pattern and auto-post are editable, and tokens can be deleted
- **Verify:** `npm --prefix apps/pr-reviewer/ui ci`, `npm --prefix apps/pr-reviewer/ui run build`, `npm --prefix apps/pr-reviewer/ui run lint`, `npm --prefix apps/pr-reviewer/ui run format:check`, `npm --prefix apps/pr-reviewer/ui run typecheck`, `npm --prefix apps/pr-reviewer/ui run test`, `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --locked --manifest-path apps/pr-reviewer/Cargo.toml --workspace --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml --workspace`, `npx --prefix apps/pr-reviewer/ui playwright install chromium`, `E2E_EVIDENCE_DIR="${E2E_EVIDENCE_DIR:-$PWD/docs/epics/547-pr-reviewer-desktop-agent/evidence/T3}" npm --prefix apps/pr-reviewer/ui run e2e`
- **Evidence:** `settings-empty`, `settings-token-rejected`, `settings-token-saved`, `settings-repository-added`, `settings-preferences`
- **Environment:** none
- **Out of scope:** scanning

## T7 — Review a pull request: hunt, disprove, write

- **Goal:** the use case that turns a claimed review into findings and a draft.
- **Requirements:** R4, R5, R6, R11
- **Diagram steps:** D2.4–D2.15, D3.2–D3.8
- **Skill:** none
- **Files:** `core/src/usecase/run_review.rs`, `core/src/usecase/prompts/`, `core/src/domain/anchoring.rs`
- **Done when:**
  - [ ] each of the five lenses gets its own pass
  - [ ] a candidate without file, line and triggering scenario, or refuted by the disprove pass, is dropped
  - [ ] points already raised in the discussion are not repeated
  - [ ] findings outside changed lines go to the summary, and `@` mentions and remote images are stripped
  - [ ] a diff too large for one pass is split by file and nothing is dropped silently
  - [ ] no transaction is open during a network call
  - [ ] a refusal, bad token, missing commit, invalid output, budget or time limit marks the review failed with reason and usage and posts nothing
  - [ ] a transient failure queues it again, and the third one fails it
  - [ ] one token budget covers all passes
- **Verify:** `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core`
- **Evidence:** none (tested with a scripted provider, shown in the window by T8)
- **Environment:** none
- **Out of scope:** lessons (T10), posting (T8)

## T8 — Show drafts and post them once

- **Goal:** the reviews screen and the post use case.
- **Requirements:** R6, R7, R8, R9, R10
- **Diagram steps:** D4.1–D4.8
- **Skill:** none
- **Files:** `core/src/usecase/post_review.rs`, `core/src/usecase/reviews.rs`, `src-tauri/src/commands/reviews.rs`, `src-tauri/src/lib.rs`, `ui/src/App.tsx`, `ui/src/reviews/`, `ui/e2e/`
- **Done when:**
  - [ ] comments can be edited or removed before posting, and nothing posts without the command when auto-post is off
  - [ ] two quick clicks, or a retry after a lost response, leave one review on GitHub
  - [ ] a moved head marks the draft stale
  - [ ] every posted body ends with the AI line
  - [ ] the GitHub review id is stored after a normal or recovered post, and every comment in that review counts as the app's own
  - [ ] a stranger's copy of the marker does not suppress posting
- **Verify:** `npm --prefix apps/pr-reviewer/ui ci`, `npm --prefix apps/pr-reviewer/ui run build`, `npm --prefix apps/pr-reviewer/ui run lint`, `npm --prefix apps/pr-reviewer/ui run format:check`, `npm --prefix apps/pr-reviewer/ui run typecheck`, `npm --prefix apps/pr-reviewer/ui run test`, `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --locked --manifest-path apps/pr-reviewer/Cargo.toml --workspace --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml --workspace`, `npx --prefix apps/pr-reviewer/ui playwright install chromium`, `E2E_EVIDENCE_DIR="${E2E_EVIDENCE_DIR:-$PWD/docs/epics/547-pr-reviewer-desktop-agent/evidence/T8}" npm --prefix apps/pr-reviewer/ui run e2e`
- **Evidence:** `reviews-empty`, `review-draft`, `review-posted`, `review-stale`, `review-post-failed`, `review-failed`
- **Environment:** none
- **Out of scope:** the timer (T9)

## T10 — Propose and use lessons

- **Goal:** turn feedback into proposed lessons and put accepted ones into later reviews.
- **Requirements:** R12, R13
- **Diagram steps:** D5.1–D5.10, D2.6
- **Skill:** none
- **Files:** `core/migrations/`, `core/src/domain/lesson.rs`, `core/src/platform/port/lesson_store.rs`, `core/src/adapter/sqlite/lessons.rs`, `core/src/usecase/learn.rs`, `core/src/usecase/lessons.rs`, `core/src/usecase/run_review.rs`
- **Done when:**
  - [ ] feedback from accounts without write access and the app's own comments teach nothing
  - [ ] each lesson links its evidence, and the same feedback read twice proposes nothing new
  - [ ] the first run proposes lessons from the repository's `CLAUDE.md` and `README.md`
  - [ ] the user's own reply teaches a lesson, and a failed pass leaves the feedback mark
  - [ ] only accepted lessons enter the prompt, chosen by path and capped in size
- **Verify:** `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core`
- **Evidence:** none (shown in the window by T11)
- **Environment:** none
- **Out of scope:** the screen (T11)

## T9 — Scan on a timer and recover

- **Goal:** poll watched repositories, queue and run reviews, collect feedback and recover after a restart.
- **Requirements:** R2, R8, R9, R11, R12, R15
- **Diagram steps:** D2.1–D2.3, D3.1, D3.6, D3.9–D3.10, D5.1, D5.4
- **Skill:** none
- **Files:** `core/src/usecase/scan.rs`, `src-tauri/src/commands/scanner.rs`, `src-tauri/src/lib.rs`, `ui/src/reviews/`, `ui/e2e/`
- **Done when:**
  - [ ] overlapping ticks and a restart never review one head twice
  - [ ] `running` returns to `queued` and `posting` to `draft` at start
  - [ ] one repository failing does not stop the others
  - [ ] the daily limit stops queueing and the window says so
  - [ ] a matching branch queues, another does not, and a fork from someone without write access does not
  - [ ] "Review now" queues a failed head again with its attempts reset and is offered for nothing else
  - [ ] each scan runs the learn pass, and a new repository gets the first one
  - [ ] auto-post on posts a fresh draft, a failed or restarted post stays a draft
  - [ ] a second app instance does not start
- **Verify:** `npm --prefix apps/pr-reviewer/ui ci`, `npm --prefix apps/pr-reviewer/ui run build`, `npm --prefix apps/pr-reviewer/ui run lint`, `npm --prefix apps/pr-reviewer/ui run format:check`, `npm --prefix apps/pr-reviewer/ui run typecheck`, `npm --prefix apps/pr-reviewer/ui run test`, `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --locked --manifest-path apps/pr-reviewer/Cargo.toml --workspace --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml --workspace`, `npx --prefix apps/pr-reviewer/ui playwright install chromium`, `E2E_EVIDENCE_DIR="${E2E_EVIDENCE_DIR:-$PWD/docs/epics/547-pr-reviewer-desktop-agent/evidence/T9}" npm --prefix apps/pr-reviewer/ui run e2e`
- **Evidence:** `scan-running`, `scan-daily-limit`, `scan-repository-error`, `scan-review-now`
- **Environment:** none
- **Out of scope:** a background daemon

## T12 — Add the eval set

- **Goal:** measure whether a change to prompts or lessons finds more and invents less.
- **Requirements:** R14
- **Diagram steps:** D2.7–D2.14
- **Skill:** none
- **Files:** `eval/cases/`, `eval/recorded/`, `core/src/domain/scoring.rs`, `core/examples/eval.rs`, `eval/README.md`
- **Done when:**
  - [ ] eight cases each plant one edge-case bug across the five lenses, and two are clean
  - [ ] the command reports found, missed, false alarms and tokens per case
  - [ ] the README says the real run spends the user's tokens, and CI scores recorded results only
- **Verify:** `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml -p pr-reviewer-core`
- **Evidence:** none (a developer command, the paid run is manual)
- **Environment:** none
- **Out of scope:** automatic prompt tuning

## T11 — Manage lessons in the window

- **Goal:** accept, edit, retire and delete lessons.
- **Requirements:** R13
- **Diagram steps:** D5.9–D5.10
- **Skill:** none
- **Files:** `src-tauri/src/commands/knowledge.rs`, `src-tauri/src/lib.rs`, `ui/src/App.tsx`, `ui/src/lessons/`, `ui/e2e/`
- **Done when:**
  - [ ] proposed lessons show their evidence and are used only after accept
  - [ ] lists are paginated and lesson text renders as text
  - [ ] edit, retire and delete work, delete asks first, and a failed action says why
- **Verify:** `npm --prefix apps/pr-reviewer/ui ci`, `npm --prefix apps/pr-reviewer/ui run build`, `npm --prefix apps/pr-reviewer/ui run lint`, `npm --prefix apps/pr-reviewer/ui run format:check`, `npm --prefix apps/pr-reviewer/ui run typecheck`, `npm --prefix apps/pr-reviewer/ui run test`, `cargo fmt --manifest-path apps/pr-reviewer/Cargo.toml --all --check`, `cargo clippy --locked --manifest-path apps/pr-reviewer/Cargo.toml --workspace --all-targets -- -D warnings`, `cargo test --locked --manifest-path apps/pr-reviewer/Cargo.toml --workspace`, `npx --prefix apps/pr-reviewer/ui playwright install chromium`, `E2E_EVIDENCE_DIR="${E2E_EVIDENCE_DIR:-$PWD/docs/epics/547-pr-reviewer-desktop-agent/evidence/T11}" npm --prefix apps/pr-reviewer/ui run e2e`
- **Evidence:** `lessons-empty`, `lessons-proposed`, `lessons-accepted`, `lessons-edit`, `lessons-retired`, `lessons-delete-confirm`, `lessons-action-failed`
- **Environment:** none
- **Out of scope:** sharing lessons between machines

## Change log

Changes after approval. Splitting a task or adding a fix task is recorded here; a change to a
requirement or a diagram needs a new approval through `/epic` and `/epic-run`.
