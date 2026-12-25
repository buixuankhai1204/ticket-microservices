#!/usr/bin/env python3
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

WEIGHTS = {"haiku": 1, "sonnet": 3, "opus": 5, "fable": 5}
TASK_ROW = re.compile(r"(?m)^\|\s*(T\d+[a-z]?\d*(?:-fix)?)\s*\|")


def project_dirs(projects, root):
    name = re.sub(r"[^A-Za-z0-9]", "-", str(root))
    return [d for d in Path(projects).glob("*") if d.name == name or d.name.startswith(name + "-")]


def records(path):
    with path.open(errors="ignore") as handle:
        for line in handle:
            try:
                yield json.loads(line)
            except ValueError:
                continue


def text_of(record):
    content = (record.get("message") or {}).get("content")
    if isinstance(content, str):
        return content
    return " ".join(b.get("text", "") for b in content or [] if isinstance(b, dict) and b.get("type") == "text")


def belongs(rows, epic, is_agent):
    prompts = [text_of(r) for r in rows if r.get("type") == "user"]
    if is_agent:
        return bool(prompts) and epic in prompts[0]
    return any("<command-name>/epic" in p and epic in p for p in prompts)


def units(usage, weight):
    return weight * (
        usage.get("input_tokens", 0)
        + 1.25 * usage.get("cache_creation_input_tokens", 0)
        + 0.1 * usage.get("cache_read_input_tokens", 0)
        + 5 * usage.get("output_tokens", 0)
    )


def collect(directories, epic):
    roles, counted = {}, set()
    for path in sorted(f for d in directories for f in d.rglob("*.jsonl")):
        meta = path.with_name(path.stem + ".meta.json")
        role = json.loads(meta.read_text()).get("agentType", "agent") if meta.exists() else "orchestrator"
        rows = list(records(path))
        if not belongs(rows, epic, meta.exists()):
            continue
        messages = {}
        for r in rows:
            message = r.get("message") or {}
            if r.get("type") == "assistant" and message.get("usage") and message.get("id") not in counted:
                messages[message.get("id")] = (message.get("model", ""), message["usage"])
        counted.update(messages)
        families = set()
        for model, usage in messages.values():
            family = next((f for f in WEIGHTS if f in model), None)
            if not family:
                continue
            families.add(family)
            row = roles.setdefault(f"{role} ({family})", {"role": role, "runs": 0, "turns": 0, "units": 0.0, "read": 0})
            row["turns"] += 1
            row["units"] += units(usage, WEIGHTS[family])
            row["read"] += usage.get("cache_read_input_tokens", 0)
        for family in families:
            roles[f"{role} ({family})"]["runs"] += 1
    return roles


def task_ids(text):
    return set(TASK_ROW.findall(text)) | set(re.findall(r"^## (T\d+-fix)\b", text, re.M))


def summarize(roles, tasks):
    total = sum(r["units"] for r in roles.values())
    of = lambda role: [r for r in roles.values() if r["role"] == role]
    implementers, orchestrator = of("implementer"), of("orchestrator")
    turns = sum(r["turns"] for r in orchestrator)
    return {
        "tasks": tasks,
        "total": round(total / 1e6, 1),
        "per_task": round(total / 1e6 / max(tasks, 1), 2),
        "orchestrator_share": round(100 * sum(r["units"] for r in orchestrator) / total) if turns else None,
        "orchestrator_read_k": round(sum(r["read"] for r in orchestrator) / turns / 1000) if turns else None,
        "implementer_turns": round(sum(r["turns"] for r in implementers) / max(sum(r["runs"] for r in implementers), 1)),
        "review_rounds": round(sum(r["runs"] for r in of("code-reviewer")) / max(tasks, 1), 2),
    }


METRICS = [
    ("total", "Total, M units"),
    ("tasks", "Tasks"),
    ("per_task", "M units per task"),
    ("orchestrator_share", "Orchestrator share, %"),
    ("orchestrator_read_k", "Orchestrator cache read per turn, k"),
    ("implementer_turns", "Turns per implementer run"),
    ("review_rounds", "Code reviews per task"),
]


def natural(epic):
    head = epic.split("-")[0]
    return (int(head) if head.isdigit() else 0, epic)


def report(epic, summary, roles, earlier):
    columns = [*sorted(earlier, key=natural)[-3:], epic]
    values = {**earlier, epic: summary}
    lines = [f"# Cost of epic {epic}", "", "Units are tokens weighted by price, for comparing runs, not money.", ""]
    lines += ["| Metric | " + " | ".join(columns) + " |", "|---" * (len(columns) + 1) + "|"]
    lines += [f"| {label} | " + " | ".join(str("—" if values[c].get(key) is None else values[c][key]) for c in columns) + " |" for key, label in METRICS]
    lines += ["", "| Agent (model) | Runs | Turns per run | M units | Cache read per turn, k |", "|---|---|---|---|---|"]
    for name, r in sorted(roles.items(), key=lambda i: -i[1]["units"]):
        lines.append(f"| {name} | {r['runs']} | {r['turns'] // max(r['runs'], 1)} | {r['units'] / 1e6:.1f} | {r['read'] // max(r['turns'], 1) // 1000} |")
    return "\n".join(lines) + "\n"


def main_checkout(root):
    out = subprocess.run(["git", "-C", root, "rev-parse", "--path-format=absolute", "--git-common-dir"], capture_output=True, text=True, check=True)
    return Path(out.stdout.strip()).parent


def main():
    parser = argparse.ArgumentParser(description="Token cost of one epic, from this machine's Claude Code transcripts.")
    parser.add_argument("epic")
    parser.add_argument("--root", default=".")
    parser.add_argument("--projects", default=str(Path.home() / ".claude/projects"))
    parser.add_argument("--write", action="store_true", help="write docs/epics/<id>/cost.json and cost.md")
    args = parser.parse_args()

    epics = Path(args.root) / "docs/epics"
    tasks_md = epics / args.epic / "tasks.md"
    if not tasks_md.exists():
        sys.exit(f"no {tasks_md}")
    roles = collect(project_dirs(args.projects, main_checkout(args.root)), args.epic)
    if not roles:
        sys.exit("no transcripts for this epic on this machine; they may have been cleaned up")
    summary = summarize(roles, len(task_ids(tasks_md.read_text())))
    earlier = {p.parent.name: json.loads(p.read_text()) for p in epics.glob("*/cost.json") if natural(p.parent.name) < natural(args.epic)}
    text = report(args.epic, summary, roles, earlier)
    print(text)
    if args.write:
        (epics / args.epic / "cost.json").write_text(json.dumps(summary, indent=2) + "\n")
        (epics / args.epic / "cost.md").write_text(text)


if __name__ == "__main__":
    main()
