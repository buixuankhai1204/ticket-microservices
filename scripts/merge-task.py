#!/usr/bin/env python3
import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

BLOCKING = {"BLOCKING", "MAJOR"}
ORDER = [
    "verifier",
    "code-reviewer",
    "security-reviewer",
    "concurrency-reviewer",
    "saga-consistency-reviewer",
    "api-contract-reviewer",
    "migration-reviewer",
    "scalability-reviewer",
    "diagram-conformance-reviewer",
]


def run(*cmd, check=True):
    result = subprocess.run(cmd, capture_output=True, text=True)
    if check and result.returncode:
        sys.exit(f"{' '.join(cmd[:4])}: {(result.stderr or result.stdout).strip()}")
    return result


def load_reports(directory):
    reports = {}
    for path in sorted(Path(directory).glob("*.json")):
        reports[path.stem] = json.loads(path.read_text())
    ordered = {name: reports.pop(name) for name in ORDER if name in reports}
    ordered.update(reports)
    return ordered


def open_findings(report):
    return [f for f in report.get("findings", []) if str(f.get("severity", "")).upper() in BLOCKING]


def problems(reports, head):
    found = []
    verifier = reports.get("verifier")
    if not verifier:
        found.append("no verifier report")
    else:
        if verifier.get("verdict") != "PASS":
            found.append(f"verifier verdict is {verifier.get('verdict')}")
        if verifier.get("head") != head:
            found.append(f"verifier ran on {verifier.get('head')}, the PR head is {head}")
    if "code-reviewer" not in reports:
        found.append("no code-reviewer report")
    for name, report in reports.items():
        for finding in open_findings(report):
            found.append(f"{name}: open {finding.get('severity')} {finding.get('file', '')}:{finding.get('line', '')}")
    return found


def shorten(text, size=90):
    text = " ".join(str(text).split())
    return text if len(text) <= size else text[: size - 1].rstrip() + "…"


def table_row(name, report, notes):
    if name == "verifier":
        checks = report.get("checks", [])
        skipped = [c for c in checks if c.get("result") == "skipped"]
        passed = sum(1 for c in checks if c.get("result") == "pass")
        summary = f"{passed} checks pass" + (f", {len(skipped)} skipped" if skipped else "")
    else:
        minors = [shorten(f.get("problem", f.get("summary", ""))) for f in report.get("findings", [])]
        summary = f"{len(minors)} minor, not fixed: " + "; ".join(minors[:4]) if minors else "none"
    if name in notes:
        summary = f"{notes[name]}; {summary}" if summary != "none" else notes[name]
    return f"| {name} | {summary} | {report.get('verdict', '?')} |"


def review_section(reports, notes):
    rows = [table_row(name, report, notes) for name, report in reports.items()]
    return "## Review\n\n| Reviewer | Findings | Outcome |\n|---|---|---|\n" + "\n".join(rows) + "\n\n"


def replace_review(body, section):
    match = re.search(r"(?m)^## Review\s*\n", body)
    if match:
        end = re.search(r"(?m)^## ", body[match.end():])
        stop = match.end() + end.start() if end else len(body)
        return body[: match.start()] + section + body[stop:]
    risk = re.search(r"(?m)^## Risk", body)
    if risk:
        return body[: risk.start()] + section + body[risk.start():]
    return body.rstrip() + "\n\n" + section


def evidence_problems(head_ref, worktree):
    parts = head_ref.split("/")
    if not worktree or len(parts) != 3 or parts[0] != "task":
        return []
    check = run("python3", "scripts/evidence.py", "check", "--root", worktree, "--epic", parts[1], "--task", parts[2], check=False)
    return [] if check.returncode == 0 else [(check.stderr or check.stdout).strip()]


def main():
    parser = argparse.ArgumentParser(description="Record reviews on a task PR, wait for CI, merge it and clean up.")
    parser.add_argument("pr", type=int)
    parser.add_argument("--reports", required=True, help="directory with one <agent>.json per agent")
    parser.add_argument("--issue", type=int, required=True)
    parser.add_argument("--merge-commit", action="store_true", help="merge with a merge commit instead of squashing")
    parser.add_argument("--note", action="append", default=[], metavar="AGENT=TEXT", help="earlier rounds to mention")
    parser.add_argument("--review-worktree")
    parser.add_argument("--env")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    notes = dict(n.split("=", 1) for n in args.note)

    info = json.loads(run("gh", "pr", "view", str(args.pr), "--json", "headRefName,headRefOid,body,baseRefName").stdout)
    reports = load_reports(args.reports)
    found = problems(reports, info["headRefOid"]) + evidence_problems(info["headRefName"], args.review_worktree)
    if found:
        sys.exit("not ready to merge:\n  " + "\n  ".join(found))

    body = replace_review(info["body"], review_section(reports, notes))
    with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False) as handle:
        handle.write(body)
    check = run("python3", "scripts/check-pr-body.py", "--head", info["headRefName"], "--body-file", handle.name, check=False)
    if check.returncode:
        sys.exit("PR description check failed:\n" + (check.stdout + check.stderr).strip())
    if args.dry_run:
        print(review_section(reports, notes))
        print("dry run: description valid, nothing changed")
        return
    run("gh", "pr", "edit", str(args.pr), "--body-file", handle.name)
    run("gh", "pr", "checks", str(args.pr), "--watch", check=False)
    states = json.loads(run("gh", "pr", "checks", str(args.pr), "--json", "name,state").stdout)
    bad = [c["name"] for c in states if c["state"] not in ("SUCCESS", "SKIPPED")]
    if bad:
        sys.exit("checks not green: " + ", ".join(bad))
    run("gh", "pr", "merge", str(args.pr), "--merge" if args.merge_commit else "--squash", "--delete-branch", check=False)
    state = json.loads(run("gh", "pr", "view", str(args.pr), "--json", "state,mergeCommit").stdout)
    if state["state"] != "MERGED":
        sys.exit(f"PR is {state['state']}, not merged")
    run("gh", "issue", "close", str(args.issue), "--comment", f"Done in #{args.pr}, merged into {info['baseRefName']}.", check=False)
    if run("git", "ls-remote", "--heads", "origin", info["headRefName"]).stdout.strip():
        run("git", "push", "-q", "origin", "--delete", info["headRefName"], check=False)
    if args.review_worktree:
        run("git", "worktree", "remove", "--force", args.review_worktree, check=False)
    if args.env:
        run("python3", "scripts/ticket-env.py", "down", args.env, check=False)
    print(f"merged #{args.pr} ({state['mergeCommit']['oid'][:8]}), closed #{args.issue}")


if __name__ == "__main__":
    main()
