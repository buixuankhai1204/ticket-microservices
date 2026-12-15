#!/bin/bash
set -uo pipefail

python3 -c '
import json, re, sys

data = json.load(sys.stdin)
command = data.get("tool_input", {}).get("command", "")
if data.get("tool_name") != "Bash" or "/.claude/worktrees/" not in data.get("cwd", "") + "/":
    sys.exit(0)

start = r"(?:^|[;&|(\n])\s*"
options = r"(?:\s+-\S+(?:[ =]+(?!-)\S+)??)*"
compose = re.compile(start + r"docker[ -]compose" + options + r"\s+(?:up|down|start|stop|restart|rm|kill|create|run|build)\b")
prune = re.compile(start + r"docker\s+(?:system|volume|container|image|network|builder)\s+prune\b")

for match in [*compose.finditer(command), *prune.finditer(command)]:
    if "TICKET_ENV_COMPOSE_FILE" not in match.group(0) and "/.ticket-envs/" not in match.group(0):
        print("Blocked: from a ticket worktree this would collide with the user stack or delete other tickets data.\n"
              "Use your own environment: python3 scripts/ticket-env.py up|stop|down <env> (the ticket-env skill),\n"
              "or docker compose -f \"$TICKET_ENV_COMPOSE_FILE\" ... inside it.", file=sys.stderr)
        sys.exit(2)
'
