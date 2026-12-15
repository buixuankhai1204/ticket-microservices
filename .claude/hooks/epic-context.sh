#!/bin/bash
set -uo pipefail

INPUT=$(cat)
EVENT=$(printf '%s' "$INPUT" | python3 -c "import sys,json; print(json.load(sys.stdin).get('hook_event_name',''))" 2>/dev/null || true)
ROOT="${CLAUDE_PROJECT_DIR:-.}"
[ -f "$ROOT/scripts/epic-state.py" ] || exit 0
RUNNING=$(python3 "$ROOT/scripts/epic-state.py" --running --root "$ROOT" 2>/dev/null | paste -sd, - || true)
[ -n "$RUNNING" ] || exit 0

case "$EVENT" in
  PreCompact)
    cat <<EOF
Epics running: $RUNNING. Their state lives on GitHub and in docs/epics/<id>/, not in this chat.
Keep in the summary: the epic ids, decisions the user made in this session (with the reason), what is
waiting on the user, and the one next step. Drop agent reports, command output, diffs, PR bodies and
logs: every one of them can be read again. End the summary with: run
"python3 scripts/epic-state.py <id>" before doing anything else.
EOF
    ;;
  SessionStart)
    python3 -c "
import json, sys
text = 'Epics running: ' + sys.argv[1] + '. If this session continues one, run python3 scripts/epic-state.py <id> before anything else; GitHub holds the state.'
print(json.dumps({'hookSpecificOutput': {'hookEventName': 'SessionStart', 'additionalContext': text}}))
" "$RUNNING"
    ;;
esac
exit 0
