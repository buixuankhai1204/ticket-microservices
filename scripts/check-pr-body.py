#!/usr/bin/env python3
import argparse
import os
import re
import sys
from pathlib import Path

TASK_HEADINGS = [
    "Summary",
    "What changed",
    "Sequence diagram",
    "Acceptance criteria",
    "Verification",
    "Review",
    "Risk and rollback",
]
ISSUE_HEADINGS = [
    "Summary",
    "Root cause",
    "What changed",
    "Sequence diagram",
    "Acceptance criteria",
    "Verification",
    "Review",
    "Risk and rollback",
]
EPIC_SPEC_HEADINGS = ["Summary", "Requirements", "Sequence diagrams", "Tasks", "How to approve"]
EPIC_READY_HEADINGS = [
    "Summary",
    "Requirements",
    "Sequence diagrams",
    "Tasks",
    "Verification",
    "Review",
    "Decisions",
    "Risk, rollout and rollback",
    "Not verified",
]
HTML_TAGS = {
    "a", "b", "i", "p", "br", "hr", "em", "strong", "code", "pre", "sub", "sup", "kbd", "img", "div",
    "span", "table", "thead", "tbody", "tr", "td", "th", "ul", "ol", "li", "details", "summary",
    "picture", "source", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "dl", "dt", "dd", "ins", "del",
}
ANGLE = re.compile(r"<(/?)([A-Za-z][^<>\n]{0,300})>")
MARKERS = re.compile(r"\bTODO\b|\{\{[^}]*\}\}")


def placeholders(body):
    prose = re.sub(r"^```.*?^```[ \t]*$", "", body, flags=re.S | re.M)
    prose = re.sub(r"`[^`\n]*`", "", prose)
    prose = re.sub(r"<!--.*?-->", "", prose, flags=re.S)
    found = []
    for m in ANGLE.finditer(prose):
        word = re.split(r"[\s/>]", m.group(2), maxsplit=1)[0].lower()
        if word in HTML_TAGS or m.group(2).startswith(("http://", "https://")):
            continue
        found.append(m.group(0))
    found.extend(m.group(0) for m in MARKERS.finditer(prose))
    return found


def declares_evidence(head):
    parts = head.split("/")
    if len(parts) < 2 or parts[0] not in ("epic", "task"):
        return False
    tasks = Path("docs/epics") / parts[1] / "tasks.md"
    return tasks.is_file() and "**Evidence:**" in tasks.read_text(encoding="utf-8")


def headings(body):
    return {m.group(1).strip().lower() for m in re.finditer(r"^##\s+(.+?)\s*$", body, re.M)}


def main():
    parser = argparse.ArgumentParser(
        description="Check that an agent-written PR description has the sections a reviewer relies on. "
        "Reads PR_BODY, PR_HEAD and PR_DRAFT from the environment unless given as options."
    )
    parser.add_argument("--body-file")
    parser.add_argument("--head", default=os.environ.get("PR_HEAD", ""))
    parser.add_argument("--draft", default=os.environ.get("PR_DRAFT", "false"))
    args = parser.parse_args()

    if args.body_file:
        with open(args.body_file, encoding="utf-8") as fh:
            body = fh.read()
    else:
        body = os.environ.get("PR_BODY", "")

    head = args.head
    draft = str(args.draft).lower() == "true"
    present = headings(body)
    if head.startswith("task/"):
        required, kind = TASK_HEADINGS, "task"
    elif head.startswith("issue/"):
        required, kind = ISSUE_HEADINGS, "issue"
    elif head.startswith("epic/"):
        spec = draft and ("how to approve" in present or "verification" not in present)
        required, kind = (EPIC_SPEC_HEADINGS, "epic spec") if spec else (EPIC_READY_HEADINGS, "epic")
    else:
        print(f"{head or 'this branch'} is not an epic/, task/ or issue/ branch; nothing to check")
        return 0

    problems = []
    if kind == "epic" and "how to approve" in present:
        print("This epic PR is still at the spec stage, so it is not ready to merge.")
        print("Approve the spec with /epic-run <epic id> in Claude Code instead of marking this PR ready or")
        print("merging it: the agents build the epic on this branch and merge the PR when it is done.")
        return 1
    if kind in ("task", "epic") and declares_evidence(head):
        required = [*required, "Evidence"]
    for h in required:
        if h.lower() not in present:
            problems.append(f"missing section '## {h}'")
    if kind == "issue":
        if "```mermaid" not in body and "no runtime flow changes" not in body.lower():
            problems.append("the Sequence diagram section needs a diagram or the words \"No runtime flow changes\"")
        if not re.search(r"(?i)\b(closes|fixes|resolves) #\d+", body):
            problems.append("no \"Closes #<issue>\" line, so the issue would stay open after the merge")
    elif "```mermaid" not in body:
        problems.append("no Mermaid sequence diagram; copy the diagram(s) this PR implements from design.md")
    for text in placeholders(body)[:10]:
        problems.append(f"unfilled template text: {text[:80]}")
    if kind == "task" and not re.search(r"\bT\d+\b", body):
        problems.append("the task id (T<n>) is not mentioned")

    if problems:
        print(f"PR description for this {kind} PR is not ready for review:")
        for p in problems:
            print(f"- {p}")
        print("Templates: .claude/skills/pr-writeup/templates/")
        return 1
    print(f"PR description has every section this {kind} PR needs")
    return 0


if __name__ == "__main__":
    sys.exit(main())
