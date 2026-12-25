#!/usr/bin/env python3
import argparse
import base64
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

SECRET = re.compile(r"(?i)password|token|authorization|secret|cookie|signature")
HASH_PARAM = re.compile(r"(?i)((?:secure)?hash=)[0-9a-f]+")
VARIABLE = re.compile(r"\{\{(\w+)\}\}")
ROUTE = re.compile(r"^(GET|POST|PUT|PATCH|DELETE) (/\S+)(?: (\d{3}))?$")
MAX_IMAGE_BYTES = 400_000


def substitute(value, variables):
    if isinstance(value, str):
        whole = VARIABLE.fullmatch(value)
        if whole:
            return variables[whole.group(1)]
        return VARIABLE.sub(lambda m: str(variables[m.group(1)]), value)
    if isinstance(value, list):
        return [substitute(v, variables) for v in value]
    if isinstance(value, dict):
        return {k: substitute(v, variables) for k, v in value.items()}
    return value


def redact(value):
    if isinstance(value, dict):
        return {k: "<redacted>" if SECRET.search(k) else redact(v) for k, v in value.items()}
    if isinstance(value, list):
        return [redact(v) for v in value[:5]]
    return value


def pick(data, dotted):
    for part in dotted.split("."):
        if isinstance(data, list):
            data = data[int(part)] if int(part) < len(data) else None
        elif isinstance(data, dict):
            data = data.get(part)
        else:
            return None
    return data


def admin_token():
    admin, key = os.environ.get("E2E_ADMIN_USER_ID"), os.environ.get("E2E_JWT_PRIVATE_KEY_FILE")
    if not admin or not key:
        sys.exit('set the ticket environment first: eval "$(python3 scripts/ticket-env.py env <env id>)"')

    def encode(raw):
        return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

    claims = {"iss": "user-service", "sub": admin, "email": "e2e-admin@example.com", "exp": int(time.time()) + 600}
    unsigned = encode(b'{"alg":"RS256","typ":"JWT"}') + "." + encode(json.dumps(claims).encode())
    signed = subprocess.run(["openssl", "dgst", "-sha256", "-sign", key], input=unsigned.encode(), capture_output=True, check=True)
    return unsigned + "." + encode(signed.stdout)


class KeepRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def send(method, url, body, token, extra_headers=None, form=None, follow=True):
    headers = {"Accept": "application/json"}
    data = None
    if form is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
        data = urllib.parse.urlencode(form).encode()
    elif body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    headers.update(extra_headers or {})
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    opener = urllib.request.build_opener() if follow else urllib.request.build_opener(KeepRedirect)
    try:
        with opener.open(request, timeout=30) as response:
            status, raw = response.status, response.read()
    except urllib.error.HTTPError as error:
        status, raw = error.code, error.read()
    except OSError as error:
        return 0, str(error)
    try:
        return status, json.loads(raw or b"null")
    except ValueError:
        return status, raw.decode(errors="replace")[:2000]


def matches(step, status, payload, variables):
    if status != step["expect"]:
        return False
    return all(pick(payload, k) == substitute(v, variables) for k, v in step.get("match", {}).items())


def run_step(step, base, variables, pause=2.0):
    path = substitute(step["path"], variables)
    body = substitute(step.get("body"), variables)
    form = substitute(step.get("form"), variables)
    extra_headers = substitute(step.get("headers"), variables)
    follow = not step.get("no_redirect", False)
    who = step.get("as")
    token = None
    if who:
        token = admin_token() if who == "admin" else variables[who]
    deadline = time.monotonic() + step.get("within", 0)
    while True:
        status, payload = send(step["method"], base + path, body, token, extra_headers, form, follow)
        passed = matches(step, status, payload, variables)
        if passed or time.monotonic() >= deadline:
            break
        time.sleep(pause)
    missing = []
    if passed:
        for name, dotted in step.get("save", {}).items():
            variables[name] = pick(payload, dotted)
            if variables[name] is None:
                missing.append(dotted)
    return {
        "name": step["name"],
        "method": step["method"],
        "route": HASH_PARAM.sub(r"\1<redacted>", step["path"]),
        "path": HASH_PARAM.sub(r"\1<redacted>", path),
        "as": "admin" if who == "admin" else ("user" if who else "anonymous"),
        "expect": step["expect"],
        "status": status,
        "passed": passed and not missing,
        "missing": missing,
        "request": redact(form if form is not None else body),
        "response": redact(payload),
    }


def report(title, results):
    lines = [f"# {title}", "", "| Step | Request | As | Expected | Got | Result |", "|---|---|---|---|---|---|"]
    for r in results:
        mark = "✅" if r["passed"] else "❌"
        lines.append(f"| {r['name']} | `{r['method']} {r['route']}` | {r['as']} | {r['expect']} | {r['status']} | {mark} |")
    for r in results:
        exchange = json.dumps({"request": r["request"], "response": r["response"]}, indent=2)[:3000]
        lines += ["", "<details>", f"<summary>{r['name']}: {r['method']} {r['path']} → {r['status']}</summary>", "", "```json", exchange, "```", "", "</details>"]
    return "\n".join(lines) + "\n"


def cmd_run(args):
    scenario = json.loads(Path(args.scenario).read_text())
    base = os.environ.get("E2E_BASE_URL")
    if not base:
        sys.exit('set E2E_BASE_URL: eval "$(python3 scripts/ticket-env.py env <env id>)"')
    out = Path(args.out or Path(args.scenario).parent)
    out.mkdir(parents=True, exist_ok=True)
    variables = {"uid": os.environ.get("EVIDENCE_UID") or uuid.uuid4().hex[:8]}
    results = []
    for step in scenario["steps"]:
        result = run_step(step, base, variables)
        results.append(result)
        if not result["passed"]:
            break
    document = report(scenario["title"], results)
    if args.append and (out / "api.json").exists():
        document = (out / "api.md").read_text() + "\n" + document
        results_all = json.loads((out / "api.json").read_text()) + results
    else:
        results_all = results
    (out / "api.json").write_text(json.dumps(results_all, indent=2) + "\n")
    (out / "api.md").write_text(document)
    passed = sum(r["passed"] for r in results)
    print(f"{passed}/{len(scenario['steps'])} steps passed, written to {out}/api.md")
    if passed != len(scenario["steps"]):
        failed = results[-1]
        reason = f"expected {failed['expect']}, got {failed['status']}"
        if failed["missing"]:
            reason = f"the response has no {', '.join(failed['missing'])} to save"
        elif failed["status"] == failed["expect"]:
            reason = "the response does not match"
        sys.exit(f"failed: {failed['name']}: {reason}")


def sections(tasks_md):
    parts = re.split(r"(?m)^## (T\d+[a-z]?\d*(?:-fix)?)\b.*$", tasks_md)
    return {parts[i]: parts[i + 1].split("\n## ")[0] for i in range(1, len(parts), 2)}


def declared(section):
    match = re.search(r"(?ms)^- \*\*Evidence:\*\*(.*?)(?=^- \*\*|\Z)", section)
    if not match:
        return None
    if re.match(r"\s*(`none`|none(?=[\s(.,;]|$))", match.group(1)):
        return []
    return re.findall(r"`([^`]+)`", match.group(1))


def covers(result, method, route, status):
    pattern = re.sub(r"\\\{[^}]*\\\}", "[^/]+", re.escape(route))
    return (
        result["passed"]
        and result["method"] == method
        and re.fullmatch(pattern, result["path"].split("?")[0]) is not None
        and (status is None or result["status"] == int(status))
    )


def missing_evidence(items, directory):
    results = json.loads((directory / "api.json").read_text()) if (directory / "api.json").exists() else []
    problems = [f"step failed: {r['name']}" for r in results if not r["passed"]]
    for item in items:
        route = ROUTE.match(item)
        if route:
            if not any(covers(r, *route.groups()) for r in results):
                problems.append(f"no passing call for {item}")
            continue
        images = [p for p in (directory / f"{item}.jpg", directory / f"{item}.png") if p.exists()]
        if not images:
            problems.append(f"no screenshot {item}.jpg")
        elif images[0].stat().st_size > MAX_IMAGE_BYTES:
            problems.append(f"{images[0].name} is larger than {MAX_IMAGE_BYTES // 1000} kB")
    return problems


def cmd_check(args):
    base = Path(args.root) / "docs/epics" / args.epic
    tasks = sections((base / "tasks.md").read_text())
    if not any(declared(s) is not None for s in tasks.values()):
        print("this epic declares no evidence")
        return
    wanted = [args.task] if args.task else list(tasks)
    problems = []
    for task in wanted:
        if task not in tasks:
            continue
        items = declared(tasks[task])
        if items is None:
            problems.append(f"{task}: no Evidence line")
            continue
        problems += [f"{task}: {p}" for p in missing_evidence(items, base / "evidence" / task)]
    if problems:
        sys.exit("evidence missing:\n  " + "\n  ".join(problems))
    print(f"evidence complete for {', '.join(wanted)}")


def cmd_table(args):
    base = Path(args.root) / "docs/epics" / args.epic
    url = f"https://github.com/{args.repo}/blob/{args.ref}/docs/epics/{args.epic}/evidence"
    rows, pictures = ["| Task | Declared | API calls | Screenshots |", "|---|---|---|---|"], []
    for task, section in sections((base / "tasks.md").read_text()).items():
        directory = base / "evidence" / task
        items = declared(section) or []
        api = "—"
        if (directory / "api.json").exists():
            results = json.loads((directory / "api.json").read_text())
            api = f"[{sum(r['passed'] for r in results)}/{len(results)} passed]({url}/{task}/api.md)"
        images = sorted([*directory.glob("*.jpg"), *directory.glob("*.png")])
        rows.append(f"| {task} | {', '.join(f'`{i}`' for i in items) or 'none'} | {api} | {len(images) or '—'} |")
        if images:
            shots = " ".join(f'<img src="{url}/{task}/{p.name}?raw=true" width="260" alt="{task} {p.stem}">' for p in images)
            pictures += ["", "<details>", f"<summary>{task} screenshots</summary>", "", shots, "", "</details>"]
    print("\n".join(rows + pictures))


def main():
    parser = argparse.ArgumentParser(description="Run, check and publish the end-to-end evidence of an epic's tasks.")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run")
    run.add_argument("scenario")
    run.add_argument("--out")
    run.add_argument("--append", action="store_true")
    run.set_defaults(func=cmd_run)
    for name, func in (("check", cmd_check), ("table", cmd_table)):
        sub = commands.add_parser(name)
        sub.add_argument("--epic", required=True)
        sub.add_argument("--root", default=".")
        sub.set_defaults(func=func)
        if name == "check":
            sub.add_argument("--task")
        else:
            sub.add_argument("--ref", required=True)
            sub.add_argument("--repo", required=True)
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
