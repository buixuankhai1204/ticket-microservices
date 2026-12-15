#!/usr/bin/env python3
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

TASK_ID = re.compile(r"T\d+[a-z]?\d*(?:-fix)?")


def gh(*args):
    result = subprocess.run(["gh", *args], capture_output=True, text=True)
    if result.returncode:
        sys.exit(f"gh {' '.join(args[:3])}: {result.stderr.strip()}")
    return json.loads(result.stdout or "[]")


def frontmatter(text):
    block = text.split("---", 2)[1] if text.startswith("---") else ""
    return dict(line.split(": ", 1) for line in block.strip().splitlines() if ": " in line)


def plan_rows(tasks_md):
    for line in tasks_md.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
        if len(cells) >= 9 and TASK_ID.fullmatch(cells[0]):
            yield cells[0], cells[1], TASK_ID.findall(cells[4]), cells[8]


def checks_summary(pr):
    states = [c.get("conclusion") or c.get("state") or "" for c in pr.get("statusCheckRollup") or []]
    if any(s in ("FAILURE", "ERROR", "TIMED_OUT", "CANCELLED") for s in states):
        return "red"
    if any(s in ("", "PENDING", "IN_PROGRESS", "QUEUED") for s in states):
        return "pending"
    return "green"


def summarize(rows, issues, prs):
    merged, open_prs, blocked, status = set(), [], [], []
    for task, title, deps, issue_cell in rows:
        number = int(issue_cell.lstrip("#")) if issue_cell.lstrip("#").isdigit() else None
        issue = issues.get(number, {})
        pr = max(prs.get(task, []), key=lambda p: p["number"], default=None)
        done = issue.get("state") == "CLOSED" or bool(pr and pr["state"] == "MERGED")
        if done:
            merged.add(task)
        labels = {l["name"] for l in (pr or {}).get("labels", []) + issue.get("labels", [])}
        if not done and "needs-human" in labels:
            blocked.append(task)
        if pr and pr["state"] == "OPEN":
            open_prs.append(f"#{pr['number']} {task} {pr['headRefOid'][:8]} checks {checks_summary(pr)} {str(pr.get('mergeable', '')).lower()}")
        status.append((task, deps, done, pr))
    ready = [t for t, deps, done, pr in status if not done and not pr and all(d in merged for d in deps)]
    waiting = [f"{t} (needs {', '.join(d for d in deps if d not in merged)})" for t, deps, done, pr in status if not done and not pr and any(d not in merged for d in deps)]
    return {"merged": merged, "open_prs": open_prs, "ready": ready, "waiting": waiting, "blocked": blocked, "total": len(rows)}


def running(root):
    heads = subprocess.run(["git", "-C", root, "for-each-ref", "--format=%(refname:short)", "refs/remotes/origin/epic"], capture_output=True, text=True).stdout.split()
    for head in heads:
        epic_id = head.split("/", 2)[-1]
        text = subprocess.run(["git", "-C", root, "show", f"{head}:docs/epics/{epic_id}/epic.md"], capture_output=True, text=True).stdout
        status = frontmatter(text).get("status", "")
        if status in ("running", "integrating"):
            print(f"{epic_id} ({status})")


def natural(task):
    return [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", task)]


def main():
    parser = argparse.ArgumentParser(description="Compact state of an epic, read from the spec and GitHub.")
    parser.add_argument("epic_id", nargs="?")
    parser.add_argument("--root", default=".")
    parser.add_argument("--running", action="store_true", help="list the epics whose branch says running or integrating")
    args = parser.parse_args()
    if args.running:
        return running(args.root)
    if not args.epic_id:
        parser.error("an epic id or --running is required")
    base = Path(args.root) / "docs/epics" / args.epic_id
    meta = frontmatter((base / "epic.md").read_text())
    rows = list(plan_rows((base / "tasks.md").read_text()))
    issues = {i["number"]: i for i in gh("issue", "list", "--state", "all", "--label", "task", "--search", f"{args.epic_id} in:title", "--json", "number,state,labels", "--limit", "300")}
    prs = {}
    for pr in gh("pr", "list", "--state", "all", "--base", f"epic/{args.epic_id}", "--json", "number,headRefName,headRefOid,state,labels,isDraft,mergeable,statusCheckRollup", "--limit", "300"):
        prs.setdefault(pr["headRefName"].rsplit("/", 1)[-1], []).append(pr)
    state = summarize(rows, issues, prs)
    print(f"epic {args.epic_id}: status {meta.get('status', '?')}, {len(state['merged'])}/{state['total']} tasks merged")
    print(f"merged: {', '.join(sorted(state['merged'], key=natural)) or 'none'}")
    print("open PRs: " + ("; ".join(state["open_prs"]) or "none"))
    print(f"ready to start: {', '.join(state['ready']) or 'none'}")
    print(f"waiting on dependencies: {', '.join(state['waiting']) or 'none'}")
    if state["blocked"]:
        print(f"needs-human: {', '.join(state['blocked'])}")


if __name__ == "__main__":
    main()
