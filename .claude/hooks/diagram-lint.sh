#!/bin/bash
set -uo pipefail

INPUT=$(cat)
FILE=$(printf '%s' "$INPUT" | python3 -c "import sys,json; print(json.load(sys.stdin).get('tool_input',{}).get('file_path',''))" 2>/dev/null || true)

case "$FILE" in
  *.md) ;;
  *) exit 0 ;;
esac
[ -f "$FILE" ] || exit 0
grep -q '```mermaid' "$FILE" || exit 0

ROOT=$(git -C "$(dirname "$FILE")" rev-parse --show-toplevel 2>/dev/null || true)
SCRIPT="${ROOT:+$ROOT/scripts/check-diagrams.py}"
if [ -z "$SCRIPT" ] || [ ! -f "$SCRIPT" ]; then
  SCRIPT="${CLAUDE_PROJECT_DIR:-.}/scripts/check-diagrams.py"
fi
[ -f "$SCRIPT" ] || exit 0

OUT=$(python3 "$SCRIPT" --lint "$FILE" 2>&1)
STATUS=$?
if [ "$STATUS" -ne 0 ]; then
  echo "Sequence diagram problems in $FILE (rules: the sequence-diagrams skill):" >&2
  echo "$OUT" >&2
  exit 2
fi
exit 0
