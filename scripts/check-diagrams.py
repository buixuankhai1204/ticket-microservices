#!/usr/bin/env python3
import argparse
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

RESERVED_IDS = {
    "loop", "alt", "else", "opt", "par", "and", "critical", "option", "break", "rect",
    "end", "note", "activate", "deactivate", "autonumber", "participant", "actor", "box",
    "create", "destroy", "over", "left", "right", "of", "links", "link", "title",
}
BLOCK_OPENERS = ("alt", "opt", "loop", "par", "critical", "break", "rect", "box")
METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")
SKIP_DIRS = {"target", "node_modules", "dist", "coverage", "tests", "test", "docs", "vendor", ".git"}

HEADING = re.compile(r"^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$")
FENCE_OPEN = re.compile(r"^\s*```+\s*mermaid\s*$")
FENCE_CLOSE = re.compile(r"^\s*```+\s*$")
DECL = re.compile(r"^\s*(?:create\s+)?(participant|actor)\s+([^\s]+?)(?:\s+as\s+(.+?))?\s*$")
ARROW = re.compile(
    r"^\s*([^\s:+\-<>]+?)\s*(<<-->>|<<->>|-->>|->>|-->|->|--x|-x|--\)|-\))\s*[+-]?\s*([^\s:+\-<>]+?)\s*:\s*(.*?)\s*$"
)
HTTP_LABEL = re.compile(r"^(" + "|".join(METHODS) + r")\s+(/[^\s?{]*(?:\{[^}\s]*\}[^\s?{]*)*)")
EVENT_LABEL = re.compile(r"^([A-Z][a-z0-9]+(?:[A-Z][A-Za-z0-9]*)+)\b")
TOPIC_LABEL = re.compile(r"\(\s*([a-z0-9_]+\.events)\b")
EVENT_LITERAL = re.compile(r"[\"'`]([A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+)[\"'`]")
CATALOG_ROW = re.compile(r"^\s*\|\s*`([A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+)`")
PLANNED = re.compile(r"\(planned\b", re.I)
D_ID = re.compile(r"\bD(\d+)\b")


def rel(path):
    try:
        return str(Path(path).resolve().relative_to(ROOT))
    except ValueError:
        return str(path)


def normalize_path(path):
    path = path.split("?", 1)[0].rstrip("/") or "/"
    parts = []
    for seg in path.split("/"):
        if seg.startswith(":") or (seg.startswith("{") and seg.endswith("}")) or (seg.startswith("<") and seg.endswith(">")):
            parts.append("{}")
        else:
            parts.append(seg)
    return "/".join(parts)


def source_files(base, suffixes):
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS and not d.startswith(".")]
        for name in filenames:
            if not name.endswith(suffixes):
                continue
            if name.endswith("_test.go") or name.endswith(".spec.ts") or name.endswith(".test.ts"):
                continue
            yield Path(dirpath) / name


def line_of(text, index):
    return text.count("\n", 0, index) + 1


class CodeIndex:
    def __init__(self, root):
        self.root = root
        self.services = sorted(
            p.name for p in (root / "services").iterdir() if p.is_dir() and (p.name.endswith("-service"))
        ) if (root / "services").is_dir() else []
        self._routes = {}
        self._events = {}
        self._topics = None
        self._kong_paths = None

    def routes(self, service):
        if service in self._routes:
            return self._routes[service]
        found = {}
        base = self.root / "services" / service
        for path in source_files(base, (".go",)):
            text = path.read_text(errors="ignore")
            for m in re.finditer(r'"(' + "|".join(METHODS) + r') (/[^"]*)"', text):
                found.setdefault((m.group(1), normalize_path(m.group(2))), f"{rel(path)}:{line_of(text, m.start())}")
        for path in source_files(base, (".rs",)):
            text = path.read_text(errors="ignore")
            starts = [m.start() for m in re.finditer(r"\.route\(", text)]
            for i, start in enumerate(starts):
                end = starts[i + 1] if i + 1 < len(starts) else len(text)
                chunk = text[start:end]
                semi = chunk.find(";")
                if semi != -1:
                    chunk = chunk[:semi]
                pm = re.search(r'"(/[^"]*)"', chunk)
                if not pm:
                    continue
                for mm in re.finditer(r"\b(get|post|put|patch|delete)\(", chunk[pm.end():]):
                    key = (mm.group(1).upper(), normalize_path(pm.group(1)))
                    found.setdefault(key, f"{rel(path)}:{line_of(text, start + pm.start())}")
        prefix, default_version = "", None
        for path in source_files(base, (".ts",)):
            text = path.read_text(errors="ignore")
            gp = re.search(r"setGlobalPrefix\(\s*'([^']+)'", text)
            if gp:
                prefix = "/" + gp.group(1).strip("/")
            dv = re.search(r"defaultVersion:\s*'([^']+)'", text)
            if dv:
                default_version = dv.group(1)
        for path in source_files(base, (".ts",)):
            text = path.read_text(errors="ignore")
            for cm in re.finditer(r"@Controller\(([^)]*)\)", text):
                arg = cm.group(1)
                if "VERSION_NEUTRAL" in arg and "path" not in arg:
                    continue
                pm = re.search(r"path:\s*'([^']*)'", arg) or re.match(r"\s*'([^']*)'", arg)
                if not pm:
                    continue
                vm = re.search(r"version:\s*'([^']+)'", arg)
                version = vm.group(1) if vm else default_version
                ctrl = (prefix + (f"/v{version}" if version else "") + "/" + pm.group(1).strip("/")).rstrip("/")
                body_end = text.find("@Controller(", cm.end())
                body = text[cm.end(): body_end if body_end != -1 else len(text)]
                for mm in re.finditer(r"@(Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)')?\s*\)", body):
                    sub = (mm.group(2) or "").strip("/")
                    full = ctrl + ("/" + sub if sub else "")
                    key = (mm.group(1).upper(), normalize_path(full))
                    found.setdefault(key, f"{rel(path)}:{line_of(text, cm.end() + mm.start())}")
        self._routes[service] = found
        return found

    def events(self, service):
        if service in self._events:
            return self._events[service]
        found = {}
        base = self.root / "services" / service
        for path in source_files(base, (".go", ".rs", ".ts")):
            text = path.read_text(errors="ignore")
            for m in EVENT_LITERAL.finditer(text):
                found.setdefault(m.group(1), f"{rel(path)}:{line_of(text, m.start())}")
        self._events[service] = found
        return found

    def all_events(self):
        names = set()
        for svc in self.services:
            names.update(self.events(svc).keys())
        return names

    def topics(self):
        if self._topics is None:
            self._topics = set()
            compose = self.root / "docker-compose.yml"
            if compose.is_file():
                text = compose.read_text(errors="ignore")
                self._topics.update(re.findall(r":-([a-z0-9_]+\.events)\}", text))
                self._topics.update(re.findall(r"--topic\s+([a-z0-9_]+\.events)\b", text))
        return self._topics

    def kong_paths(self):
        if self._kong_paths is None:
            self._kong_paths = []
            kong = self.root / "kong" / "kong.yml"
            if kong.is_file():
                self._kong_paths = re.findall(r"^\s*-\s*(/api/[^\s#]+)", kong.read_text(errors="ignore"), re.M)
        return self._kong_paths


def kind_of(alias, services):
    low = alias.lower()
    if "kafka" in low:
        return "kafka", None
    if "kong" in low or "gateway" in low:
        return "gateway", None
    if re.search(r"\b(db|database|postgres|redis)\b", low):
        return "store", None
    for svc in services:
        if re.search(r"(?<![a-z0-9-])" + re.escape(svc) + r"(?![a-z0-9-])", low):
            return "service", svc
    return "other", None


class Report:
    def __init__(self):
        self.items = []

    def add(self, level, file, line, diagram, message, step=None):
        self.items.append({
            "level": level, "file": file, "line": line, "diagram": diagram, "step": step, "message": message,
        })

    def count(self, level):
        return sum(1 for i in self.items if i["level"] == level)


def extract_blocks(text):
    lines = text.splitlines()
    headings = []
    blocks = []
    i = 0
    while i < len(lines):
        h = HEADING.match(lines[i])
        if h:
            level = len(h.group(1))
            headings = [x for x in headings if x[0] < level] + [(level, h.group(2))]
        if FENCE_OPEN.match(lines[i]):
            start = i + 1
            j = start
            while j < len(lines) and not FENCE_CLOSE.match(lines[j]):
                j += 1
            body = lines[start:j]
            first = next((b.strip() for b in body if b.strip() and not b.strip().startswith("%%")), "")
            if first.startswith("sequenceDiagram"):
                blocks.append({
                    "start": start + 1,
                    "lines": [(start + 1 + k, body[k]) for k in range(len(body))],
                    "heading": headings[-1][1] if headings else "",
                    "headings": [x[1] for x in headings],
                })
            i = j
        i += 1
    return blocks


def epic_status(design_path):
    epic = design_path.parent / "epic.md"
    if not epic.is_file():
        return None
    text = epic.read_text(errors="ignore")
    m = re.match(r"^---\s*\n(.*?)\n---", text, re.S)
    if not m:
        return None
    sm = re.search(r"^status:\s*([A-Za-z_-]+)", m.group(1), re.M)
    return sm.group(1).lower() if sm else None


def is_epic_design(path):
    parts = Path(rel(path)).parts
    return len(parts) == 4 and parts[0] == "docs" and parts[1] == "epics" and parts[3] == "design.md"


def check_block(block, name, file, mode, lint_only, index, report, require_d_id, seen_ids, diagram_events):
    if require_d_id:
        dm = D_ID.search(block["heading"])
        if not dm:
            report.add("error", file, block["start"] - 1, name, "a diagram in an epic design needs a heading like '### D1 — <flow>'")
        elif dm.group(0) in seen_ids:
            report.add("error", file, block["start"] - 1, name, f"diagram id {dm.group(0)} is used twice")
        else:
            seen_ids.add(dm.group(0))
    participants = {}
    depth = 0
    step = 0
    numbered = False
    for lineno, raw in block["lines"]:
        line = raw.strip()
        if not line or line.startswith("%%") or line.startswith("sequenceDiagram"):
            continue
        if ";" in re.sub(r"#\w+;", "", line):
            report.add("error", file, lineno, name, "';' ends a Mermaid statement and breaks rendering; use ',' or '#59;'")
        if line.startswith("autonumber"):
            numbered = True
            continue
        dm = DECL.match(line)
        if dm:
            pid, alias = dm.group(2), (dm.group(3) or dm.group(2)).strip()
            if pid.lower() in RESERVED_IDS:
                report.add("error", file, lineno, name, f"participant id '{pid}' is a Mermaid keyword; rename it")
            participants[pid] = alias
            continue
        first = line.split()[0].lower()
        if first in BLOCK_OPENERS:
            depth += 1
            continue
        if first == "end":
            depth -= 1
            if depth < 0:
                report.add("error", file, lineno, name, "'end' without an open alt/opt/loop/par/critical/break/rect/box")
                depth = 0
            continue
        am = ARROW.match(line)
        if not am:
            continue
        step += 1
        src, dst, label = am.group(1), am.group(3), am.group(4)
        arrow_mode = "plan" if PLANNED.search(label) else mode
        for pid in (src, dst):
            if pid not in participants:
                report.add("error", file, lineno, name, f"participant '{pid}' is not declared; add 'participant {pid} as <name>'", step)
                participants[pid] = pid
        if lint_only or src == dst:
            continue
        src_kind, src_svc = kind_of(participants[src], index.services)
        dst_kind, dst_svc = kind_of(participants[dst], index.services)
        hm = HTTP_LABEL.match(label)
        if hm and dst_kind in ("service", "gateway"):
            method, path = hm.group(1), normalize_path(hm.group(2))
            if dst_kind == "service":
                where = index.routes(dst_svc).get((method, path))
                owner = dst_svc
            else:
                where, owner = None, "any service"
                for svc in index.services:
                    where = index.routes(svc).get((method, path))
                    if where:
                        break
            if where:
                report.add("ok", file, lineno, name, f"{method} {hm.group(2)} → {where}", step)
            elif arrow_mode == "plan":
                report.add("new", file, lineno, name, f"{method} {hm.group(2)} is not implemented in {owner} yet", step)
            else:
                report.add("error", file, lineno, name, f"{method} {hm.group(2)} is drawn but {owner} has no such route", step)
            continue
        if src_kind == "kafka" or dst_kind == "kafka":
            em = EVENT_LABEL.match(label)
            if not em:
                continue
            event = em.group(1)
            diagram_events.add(event)
            tm = TOPIC_LABEL.search(label)
            if tm and tm.group(1) not in index.topics():
                level = "new" if arrow_mode == "plan" else "error"
                report.add(level, file, lineno, name, f"topic {tm.group(1)} is not created in docker-compose.yml kafka-init", step)
            svc = src_svc if dst_kind == "kafka" else dst_svc
            role = "publish" if dst_kind == "kafka" else "consume"
            roles = role + "es" if role == "publish" else role + "s"
            if not svc:
                continue
            where = index.events(svc).get(event)
            if where:
                report.add("ok", file, lineno, name, f"{svc} {roles} {event} → {where}", step)
            elif arrow_mode == "plan":
                report.add("new", file, lineno, name, f"{svc} does not {role} {event} yet", step)
            else:
                report.add("error", file, lineno, name, f"diagram says {svc} {roles} {event}, but {svc} never names {event}", step)
    if depth != 0:
        report.add("error", file, block["lines"][-1][0] if block["lines"] else block["start"], name, f"{depth} alt/opt/loop/par block(s) are never closed with 'end'")
    if not numbered:
        report.add("warn", file, block["start"], name, "add 'autonumber' so tasks and PRs can cite steps as D<n>.<step>")


def check_text(text, file, args, index, report, is_design=False, status=None):
    blocks = extract_blocks(text)
    seen_ids = set()
    diagram_events = set()
    for n, block in enumerate(blocks, 1):
        dm = D_ID.search(block["heading"])
        name = dm.group(0) if dm else (block["heading"] or f"diagram {n}")
        if args.mode != "auto":
            mode = args.mode
        elif is_design:
            mode = "conform" if status == "done" else "plan"
        elif any(re.search(r"\(planned\)|not wired", h, re.I) for h in block["headings"]):
            mode = "plan"
        else:
            mode = "conform"
        check_block(block, name, file, mode, args.lint, index, report, is_design, seen_ids, diagram_events)
    if blocks and not args.lint and not is_design and file.startswith("docs/sagas/"):
        known = index.all_events()
        documented = {m.group(1) for m in map(CATALOG_ROW.match, text.splitlines()) if m} & known
        for event in sorted(documented - diagram_events):
            report.add("warn", file, 1, "-", f"{event} is part of this saga but appears in no sequence diagram (draw its failure/compensation path)")
    return len(blocks)


def default_files():
    files = []
    readme = ROOT / "README.md"
    if readme.is_file():
        files.append(readme)
    docs = ROOT / "docs"
    if docs.is_dir():
        files.extend(sorted(docs.rglob("*.md")))
    return files


def extract_all(text, name, out_dir):
    lines = text.splitlines()
    written = 0
    i = 0
    stem = re.sub(r"[^A-Za-z0-9]+", "-", name).strip("-") or "doc"
    while i < len(lines):
        if FENCE_OPEN.match(lines[i]):
            j = i + 1
            while j < len(lines) and not FENCE_CLOSE.match(lines[j]):
                j += 1
            written += 1
            (out_dir / f"{stem}-{written}.mmd").write_text("\n".join(lines[i + 1:j]) + "\n")
            i = j
        i += 1
    return written


def render_md(report, scanned, title):
    out = [f"### {title}", ""]
    errors, warns, news, oks = (report.count(x) for x in ("error", "warn", "new", "ok"))
    verdict = "❌ diagrams disagree with the code" if errors else "✅ every checked arrow matches the code"
    out.append(f"{verdict} — {oks} arrows verified, {news} not built yet, {errors} errors, {warns} warnings, {scanned} diagram(s).")
    out.append("")
    rows = [i for i in report.items if i["level"] in ("error", "new", "warn")]
    if rows:
        out += ["| | Diagram | Step | Finding | Where |", "|---|---|---|---|---|"]
        icon = {"error": "❌", "new": "🆕", "warn": "⚠️"}
        for i in rows:
            out.append(f"| {icon[i['level']]} | {i['diagram']} | {i['step'] or ''} | {i['message']} | `{i['file']}:{i['line']}` |")
        out.append("")
    oks_rows = [i for i in report.items if i["level"] == "ok"]
    if oks_rows:
        out += ["<details><summary>Verified arrows</summary>", "", "| Diagram | Step | Evidence |", "|---|---|---|"]
        for i in oks_rows:
            out.append(f"| {i['diagram']} | {i['step']} | {i['message']} |")
        out += ["", "</details>"]
    return "\n".join(out)


def main():
    parser = argparse.ArgumentParser(
        description="Check Mermaid sequence diagrams in Markdown against the code: declared participants, "
        "balanced blocks, HTTP routes that exist in the target service, and Kafka events that the "
        "publishing and consuming services actually name.",
    )
    parser.add_argument("files", nargs="*", help="Markdown files (default: README.md and docs/**/*.md)")
    parser.add_argument("--mode", choices=("auto", "plan", "conform"), default="auto",
                        help="plan: unbuilt routes/events are reported as new; conform: they are errors; "
                        "auto: epic designs are plan until the epic is done, '(planned)' headings and arrow labels are plan, "
                        "the rest conform")
    parser.add_argument("--lint", action="store_true", help="structure only, no code lookups")
    parser.add_argument("--stdin", metavar="NAME", help="read one Markdown document from stdin, reported as NAME")
    parser.add_argument("--format", choices=("text", "md", "json"), default="text")
    parser.add_argument("--title", default="Sequence diagrams vs code")
    parser.add_argument("--strict", action="store_true", help="treat warnings as errors")
    parser.add_argument("--extract", metavar="DIR", help="write every Mermaid block to DIR/*.mmd for a syntax check and exit")
    args = parser.parse_args()

    if args.extract:
        out_dir = Path(args.extract)
        out_dir.mkdir(parents=True, exist_ok=True)
        total = 0
        if args.stdin:
            total += extract_all(sys.stdin.read(), args.stdin, out_dir)
        else:
            for f in [Path(p) for p in args.files] or default_files():
                if f.is_file() and f.suffix.lower() == ".md":
                    total += extract_all(f.read_text(errors="ignore"), rel(f), out_dir)
        print(f"{total} Mermaid block(s) written to {out_dir}")
        return 0

    index = CodeIndex(ROOT)
    report = Report()
    scanned = 0
    if args.stdin:
        scanned += check_text(sys.stdin.read(), args.stdin, args, index, report)
    else:
        for f in [Path(p) for p in args.files] or default_files():
            if not f.is_file() or f.suffix.lower() != ".md":
                continue
            design = is_epic_design(f)
            scanned += check_text(f.read_text(errors="ignore"), rel(f), args, index, report, design,
                                  epic_status(f.resolve()) if design else None)

    if args.format == "json":
        print(json.dumps({"diagrams": scanned, "items": report.items}, indent=2, ensure_ascii=False))
    elif args.format == "md":
        print(render_md(report, scanned, args.title))
    else:
        for i in report.items:
            if i["level"] == "ok":
                continue
            step = f" step {i['step']}" if i["step"] else ""
            print(f"{i['file']}:{i['line']}: {i['level']}: [{i['diagram']}{step}] {i['message']}")
        print(f"{scanned} diagram(s): {report.count('ok')} arrows verified, {report.count('new')} new, "
              f"{report.count('error')} errors, {report.count('warn')} warnings")

    failed = report.count("error") > 0 or (args.strict and report.count("warn") > 0)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
