# Design: Desktop PR reviewer agent

Epic: [epic.md](epic.md) · Tasks: [tasks.md](tasks.md)

## Overview

A self-contained desktop app in `apps/pr-reviewer/`. `core/` is a Rust library in Clean Architecture with no Tauri dependency, so it is tested without a window. `src-tauri/` wires adapters into use cases and exposes commands. `ui/` is React and Vite. State is a local SQLite database, tokens live in the OS keychain, code is read from a bare git mirror, and the model is reached through an `AiProvider` port implemented with the `anthropic` crate. It touches no service, route or Kafka topic.

## Sequence diagrams

### D1 — Set up tokens and a repository

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as app window
    participant APP as reviewer core
    participant KC as OS keychain
    participant PP as AI provider
    participant GH as GitHub
    participant ADB as app DB

    U->>UI: enter AI key and GitHub token
    UI->>APP: save token
    APP->>PP: check the key
    APP->>GH: check the token
    alt accepted
        APP->>KC: store token
        APP-->>UI: saved, token not returned
    else rejected
        APP-->>UI: reason, nothing stored
    end
    U->>UI: watch owner and repository
    UI->>APP: add repository
    APP->>ADB: txn: insert repository(pattern, auto_post off)
```

### D2 — Scan and review

```mermaid
sequenceDiagram
    autonumber
    participant APP as reviewer core
    participant GH as GitHub
    participant ADB as app DB
    participant M as git mirror
    participant PP as AI provider

    APP->>GH: list open pull requests, keep matching branches with a trusted head
    APP->>ADB: txn: insert review(queued) unless repository, number and head exist, within daily limit
    APP->>ADB: txn: claim one queued review as running
    APP->>GH: read pull request, diff and discussion
    APP->>M: fetch head commit
    APP->>ADB: txn: read accepted lessons
    loop each lens
        APP->>PP: hunt, with read-only tools
        PP-->>APP: tool call read_file, search or list
        APP->>M: read at head commit
        APP->>PP: tool result
        PP-->>APP: candidate findings
    end
    APP->>PP: try to disprove each candidate
    PP-->>APP: confirmed findings with scenario
    APP->>PP: write the comments
    APP->>ADB: txn: save findings, usage, review draft
```

### D3 — Failure, retry and restart

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant APP as reviewer core
    participant ADB as app DB
    participant GH as GitHub
    participant M as git mirror
    participant PP as AI provider

    APP->>ADB: txn: at start, running reviews back to queued and posting back to draft
    APP->>GH: read pull request
    APP->>M: fetch head commit
    APP->>PP: request
    alt rate limit, overload or network error from any of them
        APP->>APP: retry with capped backoff
        APP->>ADB: txn: retries exhausted, attempts plus one, queued again, failed after three
    else refusal, rejected token, bad request, missing commit or invalid output
        APP->>ADB: txn: review failed with reason, nothing posted
    else token budget, turn limit or one hour passed
        APP->>ADB: txn: review failed with reason and usage
    end
    U->>APP: review now on a failed review
    APP->>ADB: txn: failed back to queued, attempts reset
```

### D4 — Post a review

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant APP as reviewer core
    participant ADB as app DB
    participant GH as GitHub

    U->>APP: post the draft (or auto-post)
    APP->>ADB: txn: draft to posting
    APP->>GH: read head commit and existing reviews
    alt head moved
        APP->>ADB: txn: review stale
    else marker for this head already posted
        APP->>ADB: txn: review posted
    else
        APP->>GH: create review for the reviewed commit_id, event COMMENT, line comments, hidden marker, AI line
        alt accepted
            APP->>ADB: txn: review posted with GitHub ids
        else rejected or unreachable
            APP->>ADB: txn: review back to draft with reason
        end
    end
```

A restart turns `posting` back into `draft` (D3.1), and the marker check stops a second post. A marker counts only on a review written by the token's own account. With auto-post on, a fresh draft goes straight to D4.2, and a failed or restarted post stays a draft for the user.

### D5 — Learn the project

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant APP as reviewer core
    participant M as git mirror
    participant GH as GitHub
    participant ADB as app DB
    participant PP as AI provider

    APP->>M: first scan of a repository, read CLAUDE.md and README.md
    APP->>PP: propose first lessons about the project
    APP->>ADB: txn: insert lessons(proposed) with evidence
    APP->>GH: each scan, read replies, reactions, comments and commits on posted reviews
    APP->>APP: keep people with write access, drop the app's own comments by stored id
    APP->>PP: propose lessons from this feedback
    alt pass succeeds
        APP->>ADB: txn: insert lessons(proposed) with evidence, move the feedback mark
    else pass fails
        APP->>APP: leave the mark, try on the next scan
    end
    U->>APP: accept, edit, retire or delete
    APP->>ADB: txn: change lesson
```

## Changes by service

### pr-reviewer (`apps/pr-reviewer/`)

| Layer | Change |
|---|---|
| domain | `Repository`, `Review` (queued, running, draft, posting, posted, stale, failed), `Finding`, `Lesson`, anchoring, budget, pagination |
| platform/port | `Store`, `LessonStore` and `Transactor`, `AiProvider` and `CodeHost` (each with a token check), `CodeReader`, `SecretStore` |
| usecase | settings, scan, run review, post review, learn, manage lessons, each owning its transaction, no network call inside one |
| adapter | `sqlite`, `keychain`, `github`, `gitmirror`, `anthropic` |
| src-tauri | composition root, commands, the scan timer |
| ui | settings, reviews and drafts, lessons |
| migrations | `settings` (model, token budget, daily limit), `repositories` (pattern, auto_post, feedback mark), `reviews` (unique on repository, number, head, with attempts and GitHub ids), `findings`, `lessons`, all additive |

### Model use

Each pass is a manual tool loop with adaptive thinking, effort `high`, structured output for findings, server-side `fallbacks` on so a safety refusal can be served by another model, which the review records (a refusal that remains fails the review), and a cached system prefix holding the review rules and the accepted lessons. History is append-only. A refusal or a cut-off reply runs no tool. The SDK's own retries cover 429 and 5xx, with a capped second layer only for dropped streams. The token budget is shared by all passes of one review.

## API

Not applicable: no HTTP route is added. The window talks to the core through Tauri commands.

## Events

Not applicable: no Kafka event.

## Data

One SQLite file in the app data directory, migrated by `sqlx::migrate!` at start with unknown newer versions ignored. Only one app instance runs. Indexes on each foreign key, on `reviews(status)` and on `lessons(repository_id, status)`.

## Failure handling

| Failure | Detected by | Response | Diagram |
|---|---|---|---|
| Token rejected on save | provider or GitHub 401 or 403 | nothing stored, reason shown | D1.7 |
| Rate limit, overload, network (provider, GitHub, git) | error class | capped backoff, queued again, failed after three attempts | D3.5–D3.6 |
| Refusal, bad token, missing commit, invalid output | stop reason, error class | failed with reason, nothing posted | D3.7 |
| Budget, turn limit, one hour | counter and clock | failed with reason and usage | D3.8 |
| Learn pass fails | error | feedback mark unmoved | D5.8 |
| App closed mid-review | `running` at start | queued again | D3.1 |
| Head moved before posting | head comparison | stale | D4.4 |
| Post accepted but not recorded | marker on GitHub | marked posted, no second review | D4.5 |
| Post rejected (line not in diff) | GitHub 422 | draft with reason | D4.8 |

## Security

- Tokens: OS keychain only, held in a secret type that does not print, never sent to the window. Requests go only to `api.anthropic.com`, `api.github.com` and `github.com`.
- Prompt injection: pull request text, diffs, files and comments go to the model as quoted data. The model's tools only read the mirror, so the worst outcome is a wrong comment, and drafts are reviewed by default.
- Posted text: the app strips `@` mentions and remote images from model output, so a review cannot notify people or leak data through an image address.
- Forks: a pull request from a fork is reviewed only when its author has write access, so a stranger cannot spend tokens or steer a post.
- Own comments are told apart by stored ids, not by author, since the app posts as the user.
- Git: bare mirror, `core.hooksPath` disabled, no submodules, no checkout, arguments passed as a list after `--`, commit ids checked as hex.
- Memory poisoning: lessons come only from people with write access and need the user's acceptance.
- Code leaves the machine for the AI provider. The settings screen says so when a repository is added.
- The window has a strict content security policy and renders comments as text.

## Observability

Structured `tracing` logs to a local file with review id, pass, turns, tokens and outcome, never tokens or file contents. Each review stores its token usage and shows it in the app.

## Rollout

New directory and a new CI workflow. Nothing deployed changes. Rollback is removing the app; uninstalling leaves the SQLite file and two keychain entries, which the settings screen can delete.

## Decisions

| Decision | Why | Alternatives considered |
|---|---|---|
| Core crate apart from the Tauri shell | tests run without a window or WebKit | one crate |
| Official `anthropic` crate behind a port | typed requests and retries | raw HTTP, a multi-provider library |
| Bare git mirror for reading | `git grep` at the exact head, nothing executed | GitHub search API, which only covers the default branch |
| Hunt per lens, then disprove | finds more edge cases and drops false alarms | one long review prompt |
| Lessons as accepted database rows | visible, editable, safe from poisoning | model-managed memory, embeddings |

## Traceability

| Requirement | Diagram steps | Tasks |
|---|---|---|
| R1 | D1.1–D1.7 | T3, T4, T6 |
| R2 | D1.8–D1.10, D2.1–D2.3 | T3, T9 |
| R3 | D2.5, D2.7–D2.9 | T5 |
| R4 | D2.7–D2.11 | T6, T7 |
| R5 | D2.12–D2.13 | T7 |
| R6 | D2.4, D2.14 | T4, T7, T8 |
| R7 | D4.6 | T4, T8 |
| R8 | D4.1–D4.2, D2.15 | T8, T9 |
| R9 | D4.3, D4.5–D4.7, D2.2, D3.1 | T2, T8, T9 |
| R10 | D4.4 | T8 |
| R11 | D3.2–D3.8 | T6, T7, T9 |
| R12 | D5.1–D5.8 | T4, T9, T10 |
| R13 | D5.9–D5.10, D2.6 | T10, T11 |
| R14 | D2.7–D2.14 | T12 |
| R15 | D3.9–D3.10 | T2, T9 |
