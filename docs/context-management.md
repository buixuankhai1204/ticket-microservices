# Keeping a long run's context small

A long epic is cheap or expensive depending on the orchestrator's context, because every turn
re-reads all of it. In the 425 run the main chat averaged 467k tokens a turn and peaked at 986k, and
it was about two thirds of the whole cost. What filled it (measured on that session's transcript):
user and system messages 39% (agent hand-backs and notifications, two per agent), shell calls and
their output 28%, agent results 9%, the model's own text 4%.

## The standard, in order

1. **State lives outside the chat.** GitHub (issues, PRs, labels), `docs/epics/<id>/`, and the agents'
   report files hold everything a run needs. `python3 scripts/epic-state.py <id>` prints the state in
   five lines: merged, open PRs with head and CI, ready to start, waiting, `needs-human`. A session
   that starts, resumes or compacts runs it first and loses nothing.
2. **Keep growth small.** Agent prompts carry ids and paths. Agents write their JSON to a
   `Report file` and reply in one line. `merge-task.py` does the whole merge in one call. While a PR's
   reports are still coming in, reply in one line and run nothing. `bashOutputMaxChars` (10000 in
   `.claude/settings.json`) saves longer shell output to a file and returns a preview.
3. **One session per few merges.** After six merges, start no new task, let the running ones finish,
   and continue in a fresh session with `/epic-run <id>`: it costs one `epic-state` call, no summary
   is written, and the history is empty. This is the way to avoid a compaction.
4. **Compaction is the safety net, set early.** Auto-compact is a per-model setting
   (`autoCompactWindow`, in tokens, at least 100000; `/autocompact` writes it). Hooks make it safe:
   `SessionStart` and `PreCompact` (`.claude/hooks/epic-context.sh`) name the running epics and tell the
   summary to keep decisions and the next step and to drop reports, output and diffs. Both are silent
   when no epic is running.

## The window setting

Your user settings had `autoCompactWindow: 1000000` for every model, so a session was compacted only
near a million tokens and every turn up to then re-read a very large prefix. A smaller window costs
less even counting the compactions: a compaction is one summary of about 10k tokens plus a rewrite of
the prefix, while each turn at 467k reads about four times what it would at 120k. As a model of the
425 session: about 55M weighted tokens became about 16M with a 250k window (an estimate; compactions
also lose detail, which the points above make cheap). 250k to 300k is a sensible value:

```text
/autocompact 300k
```

It is a personal setting, so it is not forced from the repository.

## Not worth doing

Hiding unused skills and agents saves almost nothing: a description is a few tokens, read from the
cache at a tenth of the price. Per-turn fixed context matters for a fresh agent (its first request is
written to the cache at 1.25 times the price), which is why agents carry only the tools they use and
`CLAUDE.md` stays short.
