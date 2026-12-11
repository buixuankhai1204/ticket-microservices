#!/usr/bin/env python3
import argparse
import contextlib
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import time
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
MANIFEST = json.loads((HERE / "ticket-env.json").read_text())
ENV_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,49}$")


def die(msg, code=1):
    print(f"ticket-env: {msg}", file=sys.stderr)
    sys.exit(code)


def git(args, cwd, check=True):
    r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True)
    if check and r.returncode != 0:
        die(f"git {' '.join(args)} failed: {r.stderr.strip()}")
    return r.stdout.strip()


def toplevel(path):
    return Path(git(["rev-parse", "--show-toplevel"], path))


def state_root():
    common = Path(git(["rev-parse", "--path-format=absolute", "--git-common-dir"], HERE))
    root = Path(os.environ.get("TICKET_ENV_HOME", common.parent / ".ticket-envs"))
    root.mkdir(parents=True, exist_ok=True)
    return root


@contextlib.contextmanager
def lock(root):
    path = root / ".lock"
    deadline = time.time() + 120
    while True:
        try:
            path.mkdir()
            break
        except FileExistsError:
            if time.time() > deadline:
                die(f"timed out waiting for {path}; remove it if no ticket-env is running")
            time.sleep(0.5)
    try:
        yield
    finally:
        path.rmdir()


def now():
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()


def env_dir(root, env_id):
    return root / env_id


def load_state(root, env_id, must=True):
    f = env_dir(root, env_id) / "state.json"
    if not f.exists():
        if must:
            die(f"no environment '{env_id}'; start one with: up {env_id} --services <list>")
        return None
    return json.loads(f.read_text())


def save_state(root, state):
    d = env_dir(root, state["id"])
    d.mkdir(parents=True, exist_ok=True)
    state["updated_at"] = now()
    (d / "state.json").write_text(json.dumps(state, indent=2) + "\n")


def all_states(root):
    out = []
    for f in sorted(root.glob("*/state.json")):
        out.append(json.loads(f.read_text()))
    return out


def port_free(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


def ports_for(slot):
    offset = MANIFEST["port_base"] + MANIFEST["port_step"] * slot
    return {k: v + offset for k, v in MANIFEST["ports"].items()}


def pick_slot(root):
    taken = {s["slot"] for s in all_states(root)}
    limit = int(os.environ.get("TICKET_ENV_MAX", "3"))
    if len(taken) >= limit:
        die(f"{len(taken)} environments exist and TICKET_ENV_MAX is {limit}; "
            "run 'ls', then 'down' or 'gc' one, or raise TICKET_ENV_MAX")
    for slot in range(MANIFEST["max_slots"]):
        if slot not in taken and all(port_free(p) for p in ports_for(slot).values()):
            return slot
    die("no free port slot")


def closure(names):
    svcs = MANIFEST["services"]
    out, todo = [], list(names)
    while todo:
        n = todo.pop()
        if n not in svcs:
            die(f"unknown service '{n}'; known: {', '.join(svcs)}")
        if n not in out:
            out.append(n)
            todo.extend(svcs[n]["needs"])
    return sorted(out)


def parse_list(value):
    return [x.strip().removesuffix("-service") for x in value.split(",") if x.strip()] if value else []


def context_hash(checkout, context):
    rel = os.path.relpath(context, checkout)
    files = git(["ls-files", "-co", "--exclude-standard", "-z", "--", rel], checkout).split("\0")
    h = hashlib.sha256()
    for f in sorted(x for x in files if x):
        p = checkout / f
        if p.is_file():
            h.update(f.encode() + b"\0")
            h.update(p.read_bytes())
    return h.hexdigest()[:16]


def compose_config(state):
    checkout = Path(state["checkout"])
    d = env_dir(state_root(), state["id"])
    empty_env = d / "empty.env"
    empty_env.write_text("")
    env = {k: v for k, v in os.environ.items() if not k.endswith("_HOST_PORT")}
    env["COMPOSE_PROJECT_NAME"] = project(state)
    for k, p in ports_for(state["slot"]).items():
        env[f"{k}_HOST_PORT"] = str(p)
    for var in MANIFEST["admin_vars"]:
        env[var] = state["admin_id"]
    r = subprocess.run(
        ["docker", "compose", "--env-file", str(empty_env), "-f", str(checkout / "docker-compose.yml"),
         "--project-directory", str(checkout), "config", "--format", "json"],
        capture_output=True, text=True, env=env)
    if r.returncode != 0:
        die(f"docker compose config failed: {r.stderr.strip()}")
    return json.loads(r.stdout)


def render(state):
    cfg = compose_config(state)
    svcs = MANIFEST["services"]
    apps = closure(state["services"])
    app_names = {svcs[a]["compose"] for a in apps}
    dbs = {svcs[a]["db"] for a in apps if svcs[a]["db"]}
    publishers = [a for a in apps if svcs[a]["connector"]]
    publisher_dbs = {svcs[a]["db"] for a in publishers}
    roots = set(app_names) | dbs | set(MANIFEST["always"])
    if state.get("gateway", True):
        roots.add(MANIFEST["gateway"])
    for extra in state.get("extras", []):
        roots.update(MANIFEST["extras"][extra])
    if publishers:
        roots.update(MANIFEST["cdc"])

    base = cfg["services"]
    for name, svc in base.items():
        deps = svc.get("depends_on") or {}
        if name in MANIFEST["fan_in"]:
            deps = {k: v for k, v in deps.items() if k in app_names or k in MANIFEST["always"]}
        elif name in ("kafka-connect", "outbox-ready"):
            deps = {k: v for k, v in deps.items() if k in publisher_dbs or not k.startswith("postgres-")}
        if not publishers:
            deps = {k: v for k, v in deps.items() if k not in MANIFEST["cdc"]}
        svc["depends_on"] = deps

    keep, todo = set(), list(roots)
    while todo:
        n = todo.pop()
        if n in keep or n not in base:
            continue
        keep.add(n)
        todo.extend(base[n]["depends_on"].keys())

    services = {}
    checkout = Path(state["checkout"])
    for name in sorted(keep):
        svc = base[name]
        if not svc["depends_on"]:
            svc.pop("depends_on")
        if name == "outbox-ready":
            entries = svc["environment"]["OUTBOX_DATABASES"].split()
            wanted = {svcs[a]["compose"] for a in publishers}
            svc["environment"]["OUTBOX_DATABASES"] = " ".join(
                e for e in entries if e.split("=", 1)[0] in wanted)
        if name == "connect-init":
            svc.setdefault("environment", {})["CONNECTORS"] = " ".join(
                svcs[a]["connector"] for a in publishers)
        for k, v in MANIFEST["lean_env"].get(name, {}).items():
            svc.setdefault("environment", {})[k] = v
        if "build" in svc:
            svc["image"] = f"ticket-env/{name}:{context_hash(checkout, svc['build']['context'])}"
        services[name] = svc

    used_volumes = {
        v["source"] for s in services.values() for v in s.get("volumes", []) if v.get("type") == "volume"}
    cfg["services"] = services
    cfg["volumes"] = {k: v for k, v in cfg.get("volumes", {}).items() if k in used_volumes}
    cfg["name"] = project(state)
    return cfg


def project(state):
    return f"tkt-{state['id']}"


def compose_file(state):
    return env_dir(state_root(), state["id"]) / "compose.json"


def compose(state, *args, check=True, capture=False):
    cmd = ["docker", "compose", "-p", project(state), "-f", str(compose_file(state)), *args]
    r = subprocess.run(cmd, capture_output=capture, text=True)
    if check and r.returncode != 0:
        if capture:
            sys.stderr.write(r.stderr)
        die(f"{' '.join(args[:2])} failed for {state['id']}")
    return r


def apply(root, state, old_cfg=None):
    cfg = render(state)
    compose_file(state).write_text(json.dumps(cfg, indent=2) + "\n")
    compose(state, "up", "-d", "--remove-orphans")
    gateway = MANIFEST["gateway"]
    if old_cfg and gateway in cfg["services"] and set(old_cfg["services"]) != set(cfg["services"]):
        compose(state, "restart", gateway)
    wait_ready(state, cfg)
    if old_cfg:
        gone = set(old_cfg.get("volumes", {})) - set(cfg["volumes"])
        for v in gone:
            name = old_cfg["volumes"][v].get("name", f"{project(state)}_{v}")
            subprocess.run(["docker", "volume", "rm", "-f", name], capture_output=True)
    copy_private_key(state, cfg)
    state["status"] = "running"
    save_state(root, state)
    print_summary(state, cfg)


def container_states(state):
    r = compose(state, "ps", "-a", "--format", "json", check=False, capture=True)
    rows = []
    for line in r.stdout.splitlines():
        line = line.strip()
        if line.startswith("["):
            rows.extend(json.loads(line))
        elif line:
            rows.append(json.loads(line))
    return {row["Service"]: row for row in rows}


def wait_ready(state, cfg):
    deadline = time.time() + int(os.environ.get("TICKET_ENV_WAIT", "900"))
    while True:
        rows = container_states(state)
        pending, failed = [], []
        for name, svc in cfg["services"].items():
            row = rows.get(name)
            one_shot = svc.get("restart") == "no"
            if row is None:
                pending.append(name)
            elif row["State"] == "exited":
                if not (one_shot and row.get("ExitCode") == 0):
                    failed.append(f"{name} exited with {row.get('ExitCode')}")
            elif row.get("Health") == "unhealthy":
                failed.append(f"{name} is unhealthy")
            elif row["State"] != "running" or row.get("Health") not in ("", "healthy") or one_shot:
                pending.append(name)
        if failed:
            for name in [f.split()[0] for f in failed]:
                compose(state, "logs", "--no-color", "--tail", "30", name, check=False)
            die(f"{state['id']}: {'; '.join(failed)}")
        if not pending:
            return
        if time.time() > deadline:
            die(f"{state['id']}: timed out waiting for {', '.join(sorted(pending))}")
        time.sleep(3)


def copy_private_key(state, cfg):
    vol = cfg.get("volumes", {}).get("jwt_private_key")
    if not vol:
        return
    dest = env_dir(state_root(), state["id"]) / "jwt-private.pem"
    r = subprocess.run(
        ["docker", "run", "--rm", "--user", "0:0", "--entrypoint", "cat", "-v", f"{vol['name']}:/k:ro",
         cfg["services"]["jwt-keys"]["image"], "/k/jwt-private.pem"],
        capture_output=True)
    if r.returncode == 0 and r.stdout:
        dest.write_bytes(r.stdout)
        dest.chmod(0o600)


def exports(state, cfg):
    ports = ports_for(state["slot"])
    out = {
        "TICKET_ENV": state["id"],
        "COMPOSE_PROJECT_NAME": project(state),
        "TICKET_ENV_COMPOSE_FILE": str(compose_file(state)),
        "E2E_ADMIN_USER_ID": state["admin_id"],
        "E2E_EVENT_ADMIN_USER_ID": state["admin_id"],
        "E2E_USER_ADMIN_USER_ID": state["admin_id"],
        "E2E_ANALYTICS_ADMIN_USER_ID": state["admin_id"],
        "TEST_KAFKA_BROKERS": f"localhost:{ports['KAFKA_EXTERNAL']}",
    }
    key = env_dir(state_root(), state["id"]) / "jwt-private.pem"
    if key.exists():
        out["E2E_JWT_PRIVATE_KEY_FILE"] = str(key)
    if MANIFEST["gateway"] in cfg["services"]:
        out["E2E_BASE_URL"] = f"http://127.0.0.1:{ports['KONG_PROXY']}"
    for name, svc in cfg["services"].items():
        for p in svc.get("ports", []):
            for var, value in ports.items():
                if str(value) == str(p.get("published")):
                    out[f"{var}_HOST_PORT"] = str(value)
    for a in closure(state["services"]):
        spec = MANIFEST["services"][a]
        if spec["db"] and spec["compose"] in cfg["services"]:
            url = cfg["services"][spec["compose"]]["environment"]["DATABASE_URL"]
            port = ports[MANIFEST["db_ports"][spec["db"]]]
            out[f"TEST_DATABASE_URL_{a.upper()}"] = url.replace(f"@{spec['db']}:5432", f"@127.0.0.1:{port}")
    return out


def print_summary(state, cfg):
    ex = exports(state, cfg)
    print(f"\nenvironment {state['id']} ({project(state)}) is up")
    print(f"  services: {', '.join(closure(state['services']))}")
    print(f"  containers: {len(cfg['services'])}")
    if "E2E_BASE_URL" in ex:
        print(f"  gateway:  {ex['E2E_BASE_URL']}")
    print(f"  load it:  eval \"$(python3 scripts/ticket-env.py env {state['id']})\"")


def current_cfg(state):
    f = compose_file(state)
    return json.loads(f.read_text()) if f.exists() else None


def cmd_up(a):
    root = state_root()
    if not ENV_ID.match(a.id):
        die("environment id must be lowercase letters, digits and dashes, at most 50 characters")
    checkout = toplevel(Path(a.checkout).resolve() if a.checkout else Path.cwd())
    with lock(root):
        state = load_state(root, a.id, must=False)
        if state is None:
            if not a.services:
                die("a new environment needs --services")
            state = {
                "id": a.id,
                "slot": pick_slot(root),
                "admin_id": str(uuid.uuid4()),
                "created_at": now(),
            }
        old = current_cfg(state) if "checkout" in state else None
        state["checkout"] = str(checkout)
        state["branch"] = git(["rev-parse", "--abbrev-ref", "HEAD"], checkout, check=False)
        if a.services:
            state["services"] = closure(parse_list(a.services))
        state["extras"] = sorted(set(state.get("extras", [])) | set(a.with_ or []))
        state["gateway"] = not a.no_gateway
        save_state(root, state)
    apply(root, state, old)


def change(a, add):
    root = state_root()
    with lock(root):
        state = load_state(root, a.id)
        names = [n for x in a.services for n in parse_list(x)]
        if add:
            state["services"] = closure(state["services"] + names)
        else:
            left = [s for s in state["services"] if s not in names]
            needed = closure(left)
            blocked = sorted(set(names) & set(needed))
            if blocked:
                die(f"{', '.join(blocked)} is still needed by the remaining services; remove those too")
            if not left:
                die("that would leave no services; use 'down' instead")
            state["services"] = needed
        old = current_cfg(state)
        save_state(root, state)
    apply(root, state, old)


def cmd_plan(a):
    state = {"id": "plan", "slot": 0, "admin_id": "00000000-0000-0000-0000-000000000000",
             "checkout": str(toplevel(Path.cwd())), "services": closure(parse_list(a.services)),
             "extras": a.with_ or [], "gateway": not a.no_gateway}
    env_dir(state_root(), "plan").mkdir(parents=True, exist_ok=True)
    try:
        cfg = render(state)
    finally:
        shutil.rmtree(env_dir(state_root(), "plan"), ignore_errors=True)
    print(f"services: {', '.join(state['services'])}")
    print(f"containers ({len(cfg['services'])}): {', '.join(cfg['services'])}")
    print(f"volumes: {', '.join(sorted(cfg['volumes'])) or '-'}")


def cmd_env(a):
    root = state_root()
    state = load_state(root, a.id)
    cfg = current_cfg(state)
    if cfg is None:
        die(f"{a.id} has not been started")
    ex = exports(state, cfg)
    if a.for_:
        key = f"TEST_DATABASE_URL_{a.for_.removesuffix('-service').upper()}"
        if key not in ex:
            die(f"{a.for_} has no database in {a.id}")
        ex["TEST_DATABASE_URL"] = ex[key]
    for k, v in ex.items():
        print(f"export {k}='{v}'")


def cmd_stop(a):
    state = load_state(state_root(), a.id)
    compose(state, "stop")
    state["status"] = "stopped"
    save_state(state_root(), state)
    print(f"{a.id} stopped; data kept. 'start {a.id}' resumes it.")


def cmd_start(a):
    root = state_root()
    state = load_state(root, a.id)
    compose(state, "start")
    wait_ready(state, current_cfg(state))
    state["status"] = "running"
    save_state(root, state)
    print_summary(state, current_cfg(state))


def down(root, state):
    if compose_file(state).exists():
        compose(state, "down", "-v", "--remove-orphans", check=False)
    shutil.rmtree(env_dir(root, state["id"]), ignore_errors=True)
    print(f"{state['id']} removed with its data")


def cmd_down(a):
    root = state_root()
    with lock(root):
        down(root, load_state(root, a.id))


def running_count(state):
    if not compose_file(state).exists():
        return 0
    r = compose(state, "ps", "-q", check=False, capture=True)
    return len([x for x in r.stdout.split() if x])


def age(state):
    t = dt.datetime.fromisoformat(state["updated_at"])
    return dt.datetime.now(dt.timezone.utc) - t


def cmd_ls(a):
    root = state_root()
    rows = [("ID", "SLOT", "GATEWAY", "SERVICES", "RUNNING", "STATUS", "IDLE", "BRANCH")]
    for s in all_states(root):
        gw = f"127.0.0.1:{ports_for(s['slot'])['KONG_PROXY']}" if s.get("gateway", True) else "-"
        idle = str(age(s)).split(".")[0]
        rows.append((s["id"], str(s["slot"]), gw, ",".join(s.get("services", [])),
                     str(running_count(s)), s.get("status", "?"), idle, s.get("branch", "")))
    widths = [max(len(r[i]) for r in rows) for i in range(len(rows[0]))]
    for r in rows:
        print("  ".join(c.ljust(w) for c, w in zip(r, widths)))


def parse_ttl(value):
    m = re.fullmatch(r"(\d+)([hd])", value)
    if not m:
        die("ttl looks like 24h or 2d")
    n = int(m.group(1))
    return dt.timedelta(hours=n) if m.group(2) == "h" else dt.timedelta(days=n)


def gone_reason(state, ttl):
    checkout = Path(state.get("checkout", ""))
    if not checkout.exists():
        return "its checkout no longer exists"
    branch = state.get("branch", "")
    if branch and branch != "HEAD" and branch != "main":
        remote = git(["config", f"branch.{branch}.remote"], checkout, check=False)
        merge = git(["config", f"branch.{branch}.merge"], checkout, check=False)
        if remote and merge:
            r = subprocess.run(["git", "ls-remote", "--exit-code", remote, merge],
                               cwd=checkout, capture_output=True)
            if r.returncode == 2:
                return f"its upstream {merge.removeprefix('refs/heads/')} is gone from {remote}"
    if age(state) > ttl:
        return f"idle for more than {ttl}"
    return None


def cmd_gc(a):
    root = state_root()
    ttl = parse_ttl(a.ttl)
    with lock(root):
        for s in all_states(root):
            reason = gone_reason(s, ttl)
            if reason:
                print(f"{s['id']}: {reason}")
                if not a.dry_run:
                    down(root, s)
        in_use = set()
        for s in all_states(root):
            cfg = current_cfg(s)
            if cfg:
                in_use.update(svc["image"] for svc in cfg["services"].values() if "image" in svc)
        r = subprocess.run(["docker", "image", "ls", "--filter", "reference=ticket-env/*",
                            "--format", "{{.Repository}}:{{.Tag}}"], capture_output=True, text=True)
        stale = [i for i in r.stdout.split() if i not in in_use]
        for image in stale:
            print(f"image {image}: no environment uses it")
        if stale and not a.dry_run:
            subprocess.run(["docker", "image", "rm", *stale], capture_output=True)


def main():
    p = argparse.ArgumentParser(prog="ticket-env", description="One isolated Compose stack per ticket.")
    sub = p.add_subparsers(dest="cmd", required=True)

    up = sub.add_parser("up", help="create or update an environment")
    up.add_argument("id")
    up.add_argument("--services", help=f"comma list from: {', '.join(MANIFEST['services'])}")
    up.add_argument("--with", dest="with_", action="append", choices=sorted(MANIFEST["extras"]))
    up.add_argument("--no-gateway", action="store_true")
    up.add_argument("--checkout", help="worktree to build from (default: the current one)")
    up.set_defaults(fn=cmd_up)

    pl = sub.add_parser("plan", help="show what an environment would contain, start nothing")
    pl.add_argument("--services", required=True)
    pl.add_argument("--with", dest="with_", action="append", choices=sorted(MANIFEST["extras"]))
    pl.add_argument("--no-gateway", action="store_true")
    pl.set_defaults(fn=cmd_plan)

    for name, add in (("add", True), ("remove", False)):
        sp = sub.add_parser(name, help=f"{name} services")
        sp.add_argument("id")
        sp.add_argument("services", nargs="+")
        sp.set_defaults(fn=lambda a, add=add: change(a, add))

    e = sub.add_parser("env", help="print export lines for tests")
    e.add_argument("id")
    e.add_argument("--for", dest="for_", help="also set TEST_DATABASE_URL to this service's database")
    e.set_defaults(fn=cmd_env)

    for name, fn in (("stop", cmd_stop), ("start", cmd_start), ("down", cmd_down)):
        sp = sub.add_parser(name)
        sp.add_argument("id")
        sp.set_defaults(fn=fn)

    sub.add_parser("ls").set_defaults(fn=cmd_ls)

    g = sub.add_parser("gc", help="remove environments whose branch is gone or that sat idle")
    g.add_argument("--ttl", default="24h")
    g.add_argument("--dry-run", action="store_true")
    g.set_defaults(fn=cmd_gc)

    a = p.parse_args()
    if shutil.which("docker") is None:
        die("docker is not installed")
    a.fn(a)


if __name__ == "__main__":
    main()
