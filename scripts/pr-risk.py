#!/usr/bin/env python3
import argparse
import fnmatch
import json
import re
import subprocess
import sys

LEVELS = ["low", "medium", "high"]

HIGH_PATHS = [
    ("kong/*", "gateway routing, auth and rate limits"),
    (".github/workflows/*", "CI and automation"),
    (".claude/settings.json", "agent permissions and hooks"),
    (".claude/hooks/*", "agent permissions and hooks"),
    ("docker-compose*.yml", "runtime topology"),
    ("debezium/*", "outbox connectors"),
    ("services/*/migrations/*", "database migration"),
    ("services/*/src/migrations/*", "database migration"),
    ("services/*/src/adapter/messaging/*", "Kafka consumer or dead-letter handling"),
    ("services/*/internal/adapter/messaging/*", "Kafka consumer or dead-letter handling"),
    ("scripts/gen-jwt-keys.sh", "signing keys"),
]
HIGH_WORDS = re.compile(r"(auth|jwt|token|password|secret|payment|crypto|outbox)", re.I)

MEDIUM_PATHS = [
    ("services/booking-service/src/domain/*", "booking and seat state"),
    ("services/booking-service/src/usecase/*", "booking and seat state"),
    ("services/event-service/internal/domain/*", "booking and seat state"),
    ("services/event-service/internal/usecase/*", "booking and seat state"),
    ("services/*/src/adapter/http/*", "HTTP surface"),
    ("services/*/internal/adapter/http/*", "HTTP surface"),
    ("services/*/src/platform/*", "service platform wiring"),
    ("services/*/internal/platform/*", "service platform wiring"),
    ("services/*/src/main.rs", "service composition root"),
    ("services/*/cmd/*", "service composition root"),
    ("services/*/src/app.module.ts", "service composition root"),
    ("services/*/src/modules/*", "service composition root"),
    (".claude/*", "agent instructions"),
    ("scripts/*", "repository scripts"),
    ("monitoring/*", "alerts and dashboards"),
]

NOT_COUNTED = [
    "*.lock", "*/go.sum", "go.sum", "*/package-lock.json", "package-lock.json",
    "services/*/docs/*", "services/*/pacts/*", "pacts/*",
]


def git(repo, *args):
    return subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True, text=True).stdout


def area_of(path):
    parts = path.split("/")
    if parts[0] == "services" and len(parts) > 1:
        return parts[1]
    if parts[0] in ("docs", "README.md", "CLAUDE.md"):
        return None
    if parts[0] == "web":
        return "web"
    return parts[0]


def matches(path, pattern):
    return fnmatch.fnmatch(path, pattern) or fnmatch.fnmatch(path, pattern.rstrip("*") + "**")


def classify(repo, base, head):
    numstat = git(repo, "diff", "--numstat", f"{base}...{head}")
    files = []
    counted = []
    lines = 0
    doc_lines = 0
    for row in numstat.splitlines():
        added, deleted, path = row.split("\t", 2)
        if " => " in path:
            path = re.sub(r"\{[^}]*=> ([^}]*)\}", r"\1", path).split(" => ")[-1]
        files.append(path)
        if added == "-" or any(fnmatch.fnmatch(path, p) for p in NOT_COUNTED):
            continue
        counted.append(path)
        if path.startswith("docs/") or path.endswith(".md"):
            doc_lines += int(added) + int(deleted)
        else:
            lines += int(added) + int(deleted)

    level = 0
    reasons = []

    def raise_to(lvl, why):
        nonlocal level
        level = max(level, LEVELS.index(lvl))
        if all(why != r for _, r in reasons):
            reasons.append((LEVELS.index(lvl), why))

    for path in files:
        is_test = bool(re.search(r"(^|/)(tests?|e2e|testing)/|_test\.go$|\.spec\.ts$|\.test\.tsx?$", path))
        hit = next((why for pat, why in HIGH_PATHS if matches(path, pat)), None)
        if hit:
            raise_to("high", f"{hit}: `{path}`")
            continue
        if path.startswith("services/") and not is_test and HIGH_WORDS.search(path.split("/")[-1]):
            raise_to("high", f"security- or delivery-sensitive file: `{path}`")
            continue
        if is_test:
            continue
        hit = next((why for pat, why in MEDIUM_PATHS if matches(path, pat)), None)
        if hit:
            raise_to("medium", f"{hit}: `{path}`")

    areas = sorted({area_of(f) for f in counted if not f.endswith(".md") and area_of(f)})
    if len(areas) > 1:
        raise_to("medium", f"touches more than one area: {', '.join(areas)}")

    if lines > 400:
        size = "L"
        raise_to("high", f"{lines} changed lines is more than one reviewable PR")
    elif lines > 150:
        size = "M"
        raise_to("medium", f"{lines} changed lines")
    else:
        size = "S"

    ordered = [why for _, why in sorted(reasons, key=lambda r: -r[0])]
    if not ordered:
        ordered.append("no sensitive path, one area, small change")
    return {"risk": LEVELS[level], "size": size, "lines": lines, "doc_lines": doc_lines,
            "files": len(files), "areas": areas, "reasons": ordered}


def main():
    parser = argparse.ArgumentParser(
        description="Classify a change's merge risk from the paths and size of its diff. "
        "Run it from the default branch's copy so a change cannot lower its own risk.",
    )
    parser.add_argument("--repo", default=".", help="checkout to diff in (default: current directory)")
    parser.add_argument("--base", default="origin/main")
    parser.add_argument("--head", default="HEAD")
    parser.add_argument("--format", choices=("text", "json", "md"), default="text")
    args = parser.parse_args()

    result = classify(args.repo, args.base, args.head)
    if args.format == "json":
        print(json.dumps(result, indent=2))
    elif args.format == "md":
        print(f"**Risk: {result['risk']}** · size {result['size']} ({result['lines']} changed code lines, {result['doc_lines']} doc lines, {result['files']} files)")
        print()
        for r in result["reasons"]:
            print(f"- {r}")
    else:
        print(f"risk: {result['risk']}")
        print(f"size: {result['size']} ({result['lines']} code lines, {result['doc_lines']} doc lines, {result['files']} files, areas: {', '.join(result['areas']) or '-'})")
        for r in result["reasons"]:
            print(f"- {r}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
