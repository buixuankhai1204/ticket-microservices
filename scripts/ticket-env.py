#!/usr/bin/env python3
import argparse
import base64
import contextlib
import datetime as dt
import fcntl
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
MANIFEST = json.loads((HERE / "ticket-env.json").read_text())
ENV_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,49}$")
PREFIX = "tkt-"
PROJECT_LABEL = "com.docker.compose.project"
PASSED_ENV = re.compile(r"^(PATH|HOME|USER|TMPDIR|LANG|SSH_AUTH_SOCK|https?_proxy|no_proxy|"
                        r"HTTPS?_PROXY|NO_PROXY|DOCKER_.*|BUILDX_.*|BUILDKIT_.*)$")


def die(msg):
    print(f"ticket-env: {msg}", file=sys.stderr)
    sys.exit(1)


def clean_env():
    return {k: v for k, v in os.environ.items() if PASSED_ENV.match(k)}


def run(cmd, **kwargs):
    return subprocess.run(cmd, text=True, env=kwargs.pop("env", None) or clean_env(), **kwargs)


def output(cmd, what):
    r = run(cmd, capture_output=True)
    if r.returncode != 0:
        die(f"{what}: {r.stderr.strip()}")
    return r.stdout.strip()


def git(cwd, *args):
    return output(["git", "-C", str(cwd), *args], f"git {args[0]} failed")


def toplevel(path):
    return Path(git(path, "rev-parse", "--show-toplevel"))


def state_root():
    common = Path(git(HERE, "rev-parse", "--path-format=absolute", "--git-common-dir"))
    root = Path(os.environ.get("TICKET_ENV_HOME", common.parent / ".ticket-envs")).resolve()
    (root / ".locks").mkdir(parents=True, exist_ok=True)
    return root


@contextlib.contextmanager
def lock(name, wait=True):
    with open(state_root() / ".locks" / name, "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            if not wait:
                yield False
                return
            print(f"ticket-env: waiting for another command on '{name}'", file=sys.stderr)
            fcntl.flock(f, fcntl.LOCK_EX)
        yield True


def env_lock(env_id, wait=True):
    return lock(f"env-{env_id}", wait)


def utcnow():
    return dt.datetime.now(dt.timezone.utc)


def env_dir(env_id):
    return state_root() / env_id


def load_state(env_id):
    f = env_dir(env_id) / "state.json"
    return json.loads(f.read_text()) if f.exists() else None


def require_state(env_id):
    return load_state(env_id) or die(f"no environment '{env_id}'; start one with: up {env_id} --services <list>")


def write_json(path, value):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, indent=2) + "\n")
    tmp.replace(path)


def save_state(state, **changes):
    state.update(changes)
    state["updated_at"] = utcnow().isoformat(timespec="seconds")
    env_dir(state["id"]).mkdir(parents=True, exist_ok=True)
    saved = {k: v for k, v in state.items() if k != "secret_settings"}
    write_json(env_dir(state["id"]) / "state.json", saved)


def all_states():
    return [json.loads(f.read_text()) for f in sorted(state_root().glob("*/state.json"))]


def compose_file(env_id):
    return env_dir(env_id) / "compose.json"


def current_cfg(env_id):
    f = compose_file(env_id)
    return json.loads(f.read_text()) if f.exists() else None


def project(env_id):
    return PREFIX + env_id


def ports_for(slot):
    offset = MANIFEST["port_base"] + MANIFEST["port_step"] * slot
    return {k: v + offset for k, v in MANIFEST["ports"].items()}


def port_free(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


def running_projects():
    fmt = '{{.Label "' + PROJECT_LABEL + '"}}'
    return set(output(["docker", "ps", "--format", fmt], "docker ps").split())


def live_status(state, running):
    if project(state["id"]) in running:
        return "failed" if state["status"] == "failed" else "running"
    return "failed" if state["status"] == "failed" else "stopped"


def busy(env_id):
    with env_lock(env_id, wait=False) as free:
        return not free


def reserve(state):
    with lock("slots"):
        others = [s for s in all_states() if s["id"] != state["id"]]
        running = running_projects()
        active = [s["id"] for s in others if project(s["id"]) in running or busy(s["id"])]
        limit = int(os.environ.get("TICKET_ENV_MAX", "3"))
        if len(active) >= limit:
            die(f"{len(active)} environments are running ({', '.join(active)}) and TICKET_ENV_MAX is {limit}; "
                "stop one of yours, run 'gc', or raise TICKET_ENV_MAX")
        if "slot" not in state:
            taken = {s["slot"] for s in others}
            free = (n for n in range(MANIFEST["max_slots"])
                    if n not in taken and all(port_free(p) for p in ports_for(n).values()))
            slot = next(free, None)
            if slot is None:
                die("no free port slot; remove an environment with 'down' or 'gc'")
            state["slot"] = slot
        save_state(state, status="starting")


def closure(names):
    svcs = MANIFEST["services"]
    out, todo = set(), list(names)
    while todo:
        n = todo.pop()
        if n not in svcs:
            die(f"unknown service '{n}'; known: {', '.join(svcs)}")
        if n not in out:
            out.add(n)
            todo.extend(svcs[n]["needs"])
    return sorted(out)


def parse_list(value):
    return [x.strip().removesuffix("-service") for x in (value or "").split(",") if x.strip()]


def files_hash(base, files):
    base, h = Path(base), hashlib.sha256()
    for f in sorted(files):
        p = base / f
        if p.is_file():
            h.update(f"{f}\0{p.stat().st_mode & 0o111}\0".encode())
            h.update(hashlib.sha256(p.read_bytes()).digest())
    return h.hexdigest()[:16]


def context_hash(checkout, context):
    rel = os.path.relpath(context, checkout)
    listed = git(checkout, "ls-files", "-co", "--exclude-standard", "-z", "--", rel)
    return files_hash(checkout, [f for f in listed.split("\0") if f])


def snapshot(source, files_dir):
    source = Path(source)
    if not source.exists():
        die(f"{source} is mounted by docker-compose.yml but does not exist")
    if source.is_dir():
        digest = files_hash(source, [str(p.relative_to(source)) for p in source.rglob("*")])
    else:
        digest = files_hash(source.parent, [source.name])
    dest = files_dir / digest / source.name
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        if source.is_dir():
            shutil.copytree(source, dest)
        else:
            shutil.copy2(source, dest)
    return dest


def parse_settings(pairs):
    settings = {}
    for pair in pairs or []:
        name, sep, value = pair.partition("=")
        if not sep or name not in MANIFEST["settable_vars"]:
            die(f"--set takes NAME=value with NAME from: {', '.join(MANIFEST['settable_vars'])}")
        settings[name] = value
    return settings


def secrets_file(env_id):
    return env_dir(env_id) / "secrets.json"


def load_secrets(env_id):
    f = secrets_file(env_id)
    return json.loads(f.read_text()) if f.exists() else {}


def merge_settings(state, given):
    secret = {k: v for k, v in given.items() if k in MANIFEST["secret_vars"]}
    state["settings"] = {**state.get("settings", {}), **{k: v for k, v in given.items() if k not in secret}}
    state["secret_settings"] = {**load_secrets(state["id"]), **secret}
    if secret:
        env_dir(state["id"]).mkdir(parents=True, exist_ok=True)
        fd = os.open(secrets_file(state["id"]), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as out:
            json.dump(state["secret_settings"], out)


def compose_config(state):
    checkout = state["checkout"]
    env = clean_env()
    env["COMPOSE_PROJECT_NAME"] = project(state["id"])
    env.update({f"{k}_HOST_PORT": str(p) for k, p in ports_for(state["slot"]).items()})
    env.update({var: state["admin_id"] for var in MANIFEST["admin_vars"]})
    env.update(state.get("settings", {}))
    env.update({**load_secrets(state["id"]), **state.get("secret_settings", {})})
    r = run(["docker", "compose", "--env-file", os.devnull, "-f", f"{checkout}/docker-compose.yml",
             "--project-directory", checkout, "config", "--format", "json"], capture_output=True, env=env)
    if r.returncode != 0:
        die(f"docker compose config failed: {r.stderr.strip()}")
    return json.loads(r.stdout)


def check_isolated(cfg, state, files_dir):
    allowed = {str(p) for p in ports_for(state["slot"]).values()}
    name = project(state["id"])
    problems = []
    for svc_name, svc in cfg["services"].items():
        for p in svc.get("ports", []):
            if str(p.get("published")) not in allowed:
                problems.append(f"{svc_name} publishes port {p.get('published')}, which is not in scripts/ticket-env.json")
        if svc.get("container_name"):
            problems.append(f"{svc_name} sets container_name")
        if svc.get("network_mode"):
            problems.append(f"{svc_name} sets network_mode")
        for v in svc.get("volumes", []):
            if v["type"] == "bind" and not Path(v["source"]).is_relative_to(files_dir):
                problems.append(f"{svc_name} mounts {v['source']} from the host")
    for kind in ("volumes", "networks"):
        for key, spec in cfg.get(kind, {}).items():
            if spec.get("external") or not spec.get("name", "").startswith(f"{name}_"):
                problems.append(f"{kind} '{key}' is shared outside the environment")
    if problems:
        die("docker-compose.yml cannot be isolated: " + "; ".join(problems))


def render(state, files_dir):
    cfg = compose_config(state)
    svcs = MANIFEST["services"]
    apps = [svcs[a] for a in closure(state["services"])]
    app_names = {a["compose"] for a in apps}
    publishers = [a for a in apps if a["connector"]]
    publisher_dbs = {a["db"] for a in publishers}
    roots = app_names | {a["db"] for a in apps if a["db"]} | set(MANIFEST["always"])
    if state["gateway"]:
        roots.add(MANIFEST["gateway"])
    for extra in state["extras"]:
        roots.update(MANIFEST["extras"][extra])
    if publishers:
        roots.update(MANIFEST["cdc"])

    base = cfg["services"]
    for name in sorted(roots - base.keys()):
        die(f"scripts/ticket-env.json names '{name}', which is not in docker-compose.yml")
    for name, svc in base.items():
        deps = svc.get("depends_on") or {}
        if name in MANIFEST["fan_in"]:
            deps = {k: v for k, v in deps.items() if k in app_names or k in MANIFEST["always"]}
        elif name in MANIFEST["cdc"]:
            deps = {k: v for k, v in deps.items() if k in publisher_dbs or not k.startswith("postgres-")}
        if not publishers:
            deps = {k: v for k, v in deps.items() if k not in MANIFEST["cdc"]}
        svc["depends_on"] = deps

    keep, todo = set(), list(roots)
    while todo:
        n = todo.pop()
        if n not in keep:
            keep.add(n)
            todo.extend(base[n]["depends_on"])

    cfg["services"] = {name: base[name] for name in sorted(keep)}
    memory = MANIFEST["memory"]
    for name, svc in cfg["services"].items():
        env = svc.get("environment") or {}
        if name == "outbox-ready":
            wanted = {a["compose"] for a in publishers}
            env["OUTBOX_DATABASES"] = " ".join(
                e for e in env["OUTBOX_DATABASES"].split() if e.split("=", 1)[0] in wanted)
        if name == "connect-init":
            env["CONNECTORS"] = " ".join(a["connector"] for a in publishers)
        env.update(MANIFEST["lean_env"].get(name, {}))
        svc["environment"] = env
        if name in MANIFEST["healthcheck"]:
            svc["healthcheck"] = MANIFEST["healthcheck"][name]
        svc["mem_limit"] = memory.get(name, memory["default"])
        if "build" in svc:
            svc["image"] = f"ticket-env/{name}:{context_hash(state['checkout'], svc['build']['context'])}"
            svc["pull_policy"] = "never"
        for v in svc.get("volumes", []):
            if v["type"] == "bind" and Path(v["source"]).is_relative_to(state["checkout"]):
                v["source"] = str(snapshot(v["source"], files_dir))

    used = {v["source"] for s in cfg["services"].values() for v in s.get("volumes", []) if v["type"] == "volume"}
    cfg["volumes"] = {k: v for k, v in cfg.get("volumes", {}).items() if k in used}
    check_isolated(cfg, state, files_dir)
    return cfg


def compose(env_id, *args, capture=False):
    cmd = ["docker", "compose", "-p", project(env_id)]
    if compose_file(env_id).exists():
        cmd += ["-f", str(compose_file(env_id))]
    return run([*cmd, *args], capture_output=capture, cwd="/")


def must_compose(env_id, *args):
    if compose(env_id, *args).returncode != 0:
        die(f"docker compose {args[0]} failed for {env_id}")


def build_missing(env_id, cfg):
    missing = [name for name, svc in cfg["services"].items() if "build" in svc
               and run(["docker", "image", "inspect", svc["image"]], capture_output=True).returncode != 0]
    if missing:
        must_compose(env_id, "build", *missing)


def http(method, url, body=None):
    req = urllib.request.Request(url, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except OSError:
        return 0, b""


def connect_url(state):
    return f"http://127.0.0.1:{ports_for(state['slot'])['KAFKA_CONNECT']}/connectors"


def mounted(cfg, container_path):
    for v in cfg["services"]["connect-init"]["volumes"]:
        if container_path.startswith(v["target"] + "/"):
            return Path(v["source"]) / container_path[len(v["target"]) + 1:]
    die(f"connect-init does not mount {container_path}")


def connector_defs(cfg):
    if not cfg or "connect-init" not in cfg["services"]:
        return {}
    paths = cfg["services"]["connect-init"]["environment"]["CONNECTORS"].split()
    defs = (json.loads(mounted(cfg, p).read_text()) for p in paths)
    return {d["name"]: d["config"] for d in defs}


def drop_connectors(state, names):
    for name in names:
        url = f"{connect_url(state)}/{name}"
        http("PUT", f"{url}/stop")
        code = 0
        for _ in range(30):
            code, _ = http("DELETE", f"{url}/offsets")
            if code in (200, 404):
                break
            time.sleep(1)
        if code != 200 and code != 404:
            die(f"could not reset connector {name} (HTTP {code}); its service was not removed")
        code, _ = http("DELETE", url)
        if code not in (204, 404):
            die(f"could not delete connector {name} (HTTP {code}); its service was not removed")


def sync_connectors(state, cfg):
    for name, wanted in connector_defs(cfg).items():
        url = f"{connect_url(state)}/{name}/config"
        code, body = http("GET", url)
        if code == 200 and {k: v for k, v in json.loads(body).items() if k != "name"} == wanted:
            continue
        code, body = http("PUT", url, wanted)
        if code not in (200, 201):
            die(f"connector {name} rejected (HTTP {code}): {body.decode()[:300]}")


def connector_problems(state, cfg):
    names = connector_defs(cfg)
    if not names:
        return []
    code, body = http("GET", f"{connect_url(state)}?expand=status")
    if code != 200:
        return ["kafka-connect is not answering"]
    found, problems = json.loads(body), []
    for name in names:
        status = found.get(name, {}).get("status", {})
        tasks = status.get("tasks", [])
        states = [status.get("connector", {}).get("state"), *(t["state"] for t in tasks)]
        if tasks and all(s == "RUNNING" for s in states):
            continue
        trace = next((t["trace"].splitlines()[0] for t in tasks if t.get("trace")), "")
        problems.append(f"connector {name} is {'/'.join(str(s) for s in states)} {trace}".strip())
        if "FAILED" in states:
            http("POST", f"{connect_url(state)}/{name}/restart?includeTasks=true&onlyFailed=true")
    return problems


def http_problems(state, cfg):
    ports, problems = ports_for(state["slot"]), []
    for name, (port, path) in MANIFEST["ready"].items():
        if name in cfg["services"] and http("GET", f"http://127.0.0.1:{ports[port]}{path}")[0] != 200:
            problems.append(f"{name} {path} is not ready")
    if MANIFEST["gateway"] in cfg["services"] and http("GET", f"http://127.0.0.1:{ports['KONG_PROXY']}/")[0] == 0:
        problems.append("the gateway is not answering")
    return problems


def container_states(env_id):
    r = compose(env_id, "ps", "-a", "--format", "json", capture=True)
    if r.returncode != 0:
        die(f"docker compose ps failed for {env_id}: {r.stderr.strip()}")
    rows = [json.loads(line) for line in r.stdout.splitlines() if line.strip()]
    return {row["Service"]: row for row in rows}


def container_problems(env_id, cfg):
    rows = container_states(env_id)
    pending, failed = [], []
    for name, svc in cfg["services"].items():
        row, one_shot = rows.get(name), svc.get("restart") == "no"
        if row is None or row["State"] not in ("running", "exited"):
            pending.append(f"{name} is not running")
        elif row["State"] == "exited":
            if not one_shot or row["ExitCode"] != 0:
                failed.append((name, f"{name} exited with {row['ExitCode']}"))
        elif row["Health"] == "unhealthy":
            failed.append((name, f"{name} is unhealthy"))
        elif one_shot or row["Health"] not in ("", "healthy"):
            pending.append(f"{name} is starting")
    return pending, failed


def wait_ready(state, cfg):
    env_id = state["id"]
    deadline = time.time() + int(os.environ.get("TICKET_ENV_WAIT", "300"))
    synced = False
    while True:
        pending, failed = container_problems(env_id, cfg)
        for name, _ in failed:
            compose(env_id, "logs", "--no-color", "--tail", "30", name)
        if failed:
            die(f"{env_id}: {'; '.join(text for _, text in failed)}")
        if not pending:
            if not synced:
                sync_connectors(state, cfg)
                synced = True
            pending = http_problems(state, cfg) + connector_problems(state, cfg)
        if not pending:
            return
        if time.time() > deadline:
            die(f"{env_id}: timed out: {'; '.join(pending)}")
        time.sleep(2)


def copy_private_key(state, cfg):
    volume = cfg["volumes"]["jwt_private_key"]["name"]
    key = output(["docker", "run", "--rm", "--user", "0:0", "--entrypoint", "cat", "-v", f"{volume}:/k:ro",
                  cfg["services"]["jwt-keys"]["image"], "/k/jwt-private.pem"], "could not read the signing key")
    dest = env_dir(state["id"]) / "jwt-private.pem"
    dest.unlink(missing_ok=True)
    with open(os.open(dest, os.O_WRONLY | os.O_CREAT, 0o600), "w") as f:
        f.write(key + "\n")


def drop_unused_snapshots(cfg, files_dir):
    used = {Path(v["source"]).relative_to(files_dir).parts[0]
            for s in cfg["services"].values() for v in s.get("volumes", []) if v["type"] == "bind"}
    for d in files_dir.iterdir():
        if d.name not in used:
            shutil.rmtree(d)


@contextlib.contextmanager
def marks_failure(state):
    try:
        yield
    except BaseException:
        save_state(state, status="failed")
        raise


def apply(state):
    env_id, files_dir = state["id"], env_dir(state["id"]) / "files"
    with marks_failure(state), lock("boot"):
        old = current_cfg(env_id)
        cfg = render(state, files_dir)
        old_services = set(old["services"]) if old else set()
        drop_connectors(state, connector_defs(old).keys() - connector_defs(cfg).keys())
        write_json(compose_file(env_id), cfg)
        build_missing(env_id, cfg)
        must_compose(env_id, "up", "-d", "--remove-orphans")
        if old and old_services != set(cfg["services"]) and state["gateway"]:
            must_compose(env_id, "restart", MANIFEST["gateway"])
        wait_ready(state, cfg)
        for key in (old or {}).get("volumes", {}).keys() - cfg["volumes"].keys():
            output(["docker", "volume", "rm", "-f", old["volumes"][key]["name"]], "could not remove a volume")
        copy_private_key(state, cfg)
        drop_unused_snapshots(cfg, files_dir)
    save_state(state, status="running")
    print_summary(state, cfg)


def exports(state, cfg):
    ports = ports_for(state["slot"])
    out = {
        "TICKET_ENV": state["id"],
        "TICKET_ENV_COMPOSE_FILE": compose_file(state["id"]),
        "E2E_ADMIN_USER_ID": state["admin_id"],
        "E2E_EVENT_ADMIN_USER_ID": state["admin_id"],
        "E2E_USER_ADMIN_USER_ID": state["admin_id"],
        "E2E_ANALYTICS_ADMIN_USER_ID": state["admin_id"],
        "E2E_JWT_PRIVATE_KEY_FILE": env_dir(state["id"]) / "jwt-private.pem",
    }
    if MANIFEST["gateway"] in cfg["services"]:
        out["E2E_BASE_URL"] = f"http://127.0.0.1:{ports['KONG_PROXY']}"
    published = {str(p["published"]) for s in cfg["services"].values() for p in s.get("ports", [])}
    out.update({f"TICKET_ENV_{k}_PORT": p for k, p in ports.items() if str(p) in published})
    return out


def test_exports(state, cfg, service):
    spec = MANIFEST["services"].get(service)
    if not spec or not spec["db"] or spec["compose"] not in cfg["services"]:
        die(f"{service} has no database in {state['id']}")
    ports = ports_for(state["slot"])
    url = cfg["services"][spec["compose"]]["environment"]["DATABASE_URL"]
    port = ports[MANIFEST["db_ports"][spec["db"]]]
    return {
        "TEST_DATABASE_URL": url.replace(f"@{spec['db']}:5432", f"@127.0.0.1:{port}"),
        "TEST_KAFKA_BROKERS": f"localhost:{ports['KAFKA_EXTERNAL']}",
    }


def print_summary(state, cfg):
    print(f"\nenvironment {state['id']} ({project(state['id'])}) is up")
    print(f"  services:   {', '.join(closure(state['services']))}")
    print(f"  containers: {len(cfg['services'])}")
    if state["gateway"]:
        print(f"  gateway:    http://127.0.0.1:{ports_for(state['slot'])['KONG_PROXY']}")
    print(f"  load it:    eval \"$(python3 scripts/ticket-env.py env {state['id']})\"")


def on_origin(branch):
    r = run(["git", "-C", str(HERE), "ls-remote", "--exit-code", "origin", f"refs/heads/{branch}"],
            capture_output=True)
    return {0: True, 2: False}.get(r.returncode)


def remove_containers(env_id):
    name = project(env_id)
    if compose(env_id, "down", "-v", "--remove-orphans").returncode != 0:
        die(f"could not remove {env_id}; its state is kept, run 'down {env_id}' again")
    for kind in ("volume", "network"):
        left = output(["docker", kind, "ls", "-q", "--filter", f"label={PROJECT_LABEL}={name}"], f"docker {kind} ls")
        if left:
            output(["docker", kind, "rm", *left.split()], f"could not remove a {kind} of {env_id}")


def remove_env(env_id):
    remove_containers(env_id)
    shutil.rmtree(env_dir(env_id), ignore_errors=True)
    print(f"{env_id} removed with its data")


def cmd_up(a):
    if not ENV_ID.match(a.id):
        die("environment id must be lowercase letters, digits and dashes, at most 50 characters")
    checkout = toplevel(a.checkout or Path.cwd())
    with env_lock(a.id):
        state = load_state(a.id)
        if state is None:
            if not a.services:
                die("a new environment needs --services")
            state = {"id": a.id, "admin_id": str(uuid.uuid4()), "created_at": utcnow().isoformat(timespec="seconds"),
                     "services": [], "extras": [], "gateway": True, "branch": None, "pushed": False}
        state["services"] = closure(state["services"] + parse_list(a.services))
        state["extras"] = sorted({*state["extras"], *(a.with_ or [])})
        merge_settings(state, parse_settings(a.set_))
        if a.gateway is not None:
            state["gateway"] = a.gateway
        state["checkout"] = str(checkout)
        branch = git(checkout, "rev-parse", "--abbrev-ref", "HEAD")
        if branch not in ("HEAD", "main", state["branch"]):
            state.update(branch=branch, pushed=False)
        reserve(state)
        if a.fresh:
            with marks_failure(state):
                remove_containers(a.id)
                compose_file(a.id).unlink(missing_ok=True)
        apply(state)


def change_services(a, pick):
    with env_lock(a.id):
        state = require_state(a.id)
        if live_status(state, running_projects()) == "stopped":
            die(f"{a.id} is stopped; run 'start {a.id}' first")
        if not Path(state["checkout"]).exists():
            die(f"{state['checkout']} is gone; run 'up {a.id}' from a checkout first")
        state["services"] = pick(state["services"], [n for x in a.services for n in parse_list(x)])
        apply(state)


def cmd_add(a):
    change_services(a, lambda have, names: closure(have + names))


def without(have, names):
    closure(names)
    left = [s for s in have if s not in names]
    blocked = sorted(set(names) & set(closure(left)))
    if blocked:
        die(f"{', '.join(blocked)} is still needed by the remaining services; remove those too")
    if not left:
        die("that would leave no services; use 'down' instead")
    return left


def cmd_remove(a):
    change_services(a, without)


def cmd_plan(a):
    with tempfile.TemporaryDirectory() as tmp:
        state = {"id": "plan", "slot": 0, "admin_id": str(uuid.UUID(int=0)), "checkout": str(toplevel(Path.cwd())),
                 "services": closure(parse_list(a.services)), "extras": a.with_ or [], "gateway": a.gateway is not False}
        cfg = render(state, Path(tmp).resolve())
    print(f"services: {', '.join(state['services'])}")
    print(f"containers ({len(cfg['services'])}): {', '.join(cfg['services'])}")


def cmd_env(a):
    with env_lock(a.id):
        state = require_state(a.id)
        status = live_status(state, running_projects())
        if status != "running":
            die(f"{a.id} is {status}, not running")
        save_state(state)
    cfg = current_cfg(a.id)
    values = exports(state, cfg)
    if a.for_:
        values.update(test_exports(state, cfg, a.for_.removesuffix("-service")))
    for k, v in values.items():
        print(f"export {k}='{v}'")


def base64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def sign_token(key_file, claims):
    unsigned = ".".join(base64url(json.dumps(part).encode()) for part in ({"alg": "RS256", "typ": "JWT"}, claims))
    r = subprocess.run(["openssl", "dgst", "-sha256", "-sign", str(key_file)], input=unsigned.encode(),
                       capture_output=True, env=clean_env())
    if r.returncode != 0:
        die(f"could not sign the token: {r.stderr.decode().strip()}")
    return f"{unsigned}.{base64url(r.stdout)}"


def cmd_token(a):
    state = require_state(a.id)
    issuer = MANIFEST["token_issuer"]
    print(sign_token(env_dir(a.id) / "jwt-private.pem", {
        "iss": issuer, "sub": str(a.sub or state["admin_id"]), "email": f"{a.id}@example.com",
        "exp": int(time.time()) + 3600}))


def cmd_logs(a):
    require_state(a.id)
    cfg = current_cfg(a.id) or die(f"{a.id} never started")
    names = [MANIFEST["services"].get(n, {}).get("compose", n) for n in a.services]
    names = names or [n for n, svc in cfg["services"].items() if "build" in svc]
    unknown = sorted(set(names) - set(cfg["services"]))
    if unknown:
        die(f"{', '.join(unknown)} is not in {a.id}; it has: {', '.join(cfg['services'])}")
    r = compose(a.id, "logs", "--no-color", "--timestamps", "--since", a.since, *names, capture=True)
    if r.returncode != 0:
        die(f"docker compose logs failed for {a.id}: {r.stderr.strip()}")
    lines = [line for line in r.stdout.splitlines() if not a.grep or a.grep in line]
    lines.sort(key=lambda line: line.partition("| ")[2])
    print("\n".join(lines[-a.tail:]) or "no matching lines")


def kafka(env_id, script, *args):
    r = compose(env_id, "exec", "-T", "kafka", script, "--bootstrap-server", "localhost:9092", *args, capture=True)
    if r.returncode != 0:
        die(f"{script} failed for {env_id}: {r.stderr.strip()[:300]}")
    return [line.split() for line in r.stdout.splitlines() if line.strip()]


def dead_letters(rows):
    totals = {}
    for row in rows:
        topic, _, offset = row[0].split(":")
        totals[topic] = totals.get(topic, 0) + int(offset or 0)
    return {t: n for t, n in totals.items() if n}


def consumer_lag(rows):
    lag = {}
    for row in rows:
        if len(row) > 5 and row[0] != "GROUP" and "-service-" in row[0] and row[5].isdigit():
            lag[row[0]] = lag.get(row[0], 0) + int(row[5])
    return {g: n for g, n in lag.items() if n}


def cmd_status(a):
    state = require_state(a.id)
    status = live_status(state, running_projects())
    if status == "stopped":
        die(f"{a.id} is stopped")
    cfg = current_cfg(a.id)
    pending, failed = container_problems(a.id, cfg)
    problems = pending + [text for _, text in failed] + http_problems(state, cfg) + connector_problems(state, cfg)
    letters = dead_letters(kafka(a.id, "kafka-get-offsets.sh", "--topic", r".*\.dlq"))
    lag = consumer_lag(kafka(a.id, "kafka-consumer-groups.sh", "--describe", "--all-groups"))
    print(f"{a.id}: {len(cfg['services'])} containers, services {', '.join(state['services'])}")
    print(f"problems:     {'; '.join(problems) or 'none'}")
    print(f"dead letters: {', '.join(f'{t} {n}' for t, n in letters.items()) or 'none'}")
    print(f"consumer lag: {', '.join(f'{g} {n}' for g, n in lag.items()) or 'none'}")
    if problems or letters:
        sys.exit(1)


def stop(state):
    must_compose(state["id"], "stop")
    save_state(state, status="stopped")
    print(f"{state['id']} stopped; data kept. 'start {state['id']}' resumes it.")


def cmd_stop(a):
    with env_lock(a.id):
        state = load_state(a.id)
        if state is None:
            print(f"no environment '{a.id}', nothing to stop")
            return
        stop(state)


def cmd_start(a):
    with env_lock(a.id):
        state = require_state(a.id)
        cfg = current_cfg(a.id) or die(f"{a.id} never started; run 'up {a.id}'")
        reserve(state)
        with marks_failure(state), lock("boot"):
            must_compose(a.id, "up", "-d")
            wait_ready(state, cfg)
        save_state(state, status="running")
        print_summary(state, cfg)


def cmd_down(a):
    with env_lock(a.id):
        if load_state(a.id) is None and a.id not in orphans():
            print(f"no environment '{a.id}', nothing to remove")
            return
        remove_env(a.id)


def orphans():
    listed = json.loads(output(["docker", "compose", "ls", "-a", "--format", "json"], "docker compose ls") or "[]")
    root = str(state_root())
    ids = [p["Name"].removeprefix(PREFIX) for p in listed
           if p["Name"].startswith(PREFIX) and root in p.get("ConfigFiles", "")]
    return [i for i in ids if load_state(i) is None]


def idle(state):
    return utcnow() - dt.datetime.fromisoformat(state["updated_at"])


def cmd_ls(a):
    rows = [("ID", "STATUS", "SLOT", "GATEWAY", "SERVICES", "IDLE", "BRANCH")]
    running = running_projects()
    for s in all_states():
        gateway = f"127.0.0.1:{ports_for(s['slot'])['KONG_PROXY']}" if s["gateway"] else "-"
        rows.append((s["id"], live_status(s, running), str(s["slot"]), gateway, ",".join(s["services"]),
                     str(idle(s)).split(".")[0], s["branch"] or "-"))
    widths = [max(len(r[i]) for r in rows) for i in range(len(rows[0]))]
    for r in rows:
        print("  ".join(c.ljust(w) for c, w in zip(r, widths)).rstrip())


def duration(value):
    m = re.fullmatch(r"(\d+)([hd])", value)
    if not m:
        raise argparse.ArgumentTypeError("use hours or days, like 24h or 14d")
    return dt.timedelta(hours=int(m[1])) if m[2] == "h" else dt.timedelta(days=int(m[1]))


def gc_action(state, stop_after, keep, branch_exists):
    if state["pushed"] and branch_exists is False:
        return "remove", f"branch {state['branch']} is gone from origin"
    if state["status"] == "stopped":
        return ("remove", f"stopped for more than {keep}") if idle(state) > keep else (None, "")
    return ("stop", f"idle for more than {stop_after}") if idle(state) > stop_after else (None, "")


def cmd_gc(a):
    for env_id in orphans():
        with env_lock(env_id, wait=False) as free:
            if free and load_state(env_id) is None:
                print(f"{env_id}: containers without a state file")
                if not a.dry_run:
                    remove_env(env_id)
    running = running_projects()
    for env_id in [s["id"] for s in all_states()]:
        with env_lock(env_id, wait=False) as free:
            state = load_state(env_id) if free else None
            if state is None:
                continue
            exists = on_origin(state["branch"]) if state["branch"] else None
            action, reason = gc_action({**state, "status": live_status(state, running)}, a.stop_after, a.keep, exists)
            if exists and not state["pushed"]:
                state["pushed"] = True
                write_json(env_dir(env_id) / "state.json", state)
            if action:
                print(f"{env_id}: {reason} -> {action}")
            if action and not a.dry_run:
                remove_env(env_id) if action == "remove" else stop(state)
    prune_images(a.keep, a.dry_run)


def prune_images(keep, dry_run):
    used = {svc["image"] for s in all_states() for svc in (current_cfg(s["id"]) or {"services": {}})["services"].values()}
    tags = output(["docker", "image", "ls", "--filter", "reference=ticket-env/*", "--format",
                   "{{.Repository}}:{{.Tag}}"], "docker image ls").split()
    for tag in set(tags) - used:
        created = output(["docker", "image", "inspect", tag, "--format", "{{.Created}}"], "docker image inspect")
        if utcnow() - dt.datetime.fromisoformat(created[:19] + "+00:00") > keep:
            print(f"image {tag}: unused for more than {keep} -> remove")
            if not dry_run:
                run(["docker", "image", "rm", tag], capture_output=True)


def parser():
    p = argparse.ArgumentParser(prog="ticket-env", description="One isolated Compose stack per ticket.")
    sub = p.add_subparsers(dest="cmd", required=True)

    def command(name, fn, help_text, with_id=True):
        sp = sub.add_parser(name, help=help_text)
        if with_id:
            sp.add_argument("id")
        sp.set_defaults(fn=fn)
        return sp

    def selection(sp, required):
        sp.add_argument("--services", required=required, help=f"comma list from: {', '.join(MANIFEST['services'])}")
        sp.add_argument("--with", dest="with_", action="append", choices=sorted(MANIFEST["extras"]))
        sp.add_argument("--gateway", action=argparse.BooleanOptionalAction, default=None, help="run Kong (default: yes)")

    selection(command("plan", cmd_plan, "show what an environment would contain, start nothing", with_id=False), True)
    up = command("up", cmd_up, "create an environment, or bring it to this checkout's code")
    selection(up, False)
    up.add_argument("--set", dest="set_", action="append", metavar="NAME=VALUE",
                    help=f"keep this value in the environment; NAME from: {', '.join(MANIFEST['settable_vars'])}")
    up.add_argument("--fresh", action="store_true", help="delete its data first")
    up.add_argument("--checkout", help="worktree to build from (default: the current one)")
    command("add", cmd_add, "start more services").add_argument("services", nargs="+")
    command("remove", cmd_remove, "stop services and delete their data").add_argument("services", nargs="+")
    env = command("env", cmd_env, "print export lines for tests")
    env.add_argument("--for", dest="for_", metavar="SERVICE", help="also set TEST_DATABASE_URL and TEST_KAFKA_BROKERS")
    token = command("token", cmd_token, "print a one-hour token signed with the environment's key")
    token.add_argument("--sub", type=uuid.UUID, help="user id (default: the environment's admin)")
    command("status", cmd_status, "readiness, connectors, dead letters and consumer lag; exit 1 on a problem")
    logs = command("logs", cmd_logs, "logs of the repo's services in time order")
    logs.add_argument("services", nargs="*", help="limit to these services or containers")
    logs.add_argument("--grep", help="only lines with this text, e.g. a request id or booking id")
    logs.add_argument("--since", default="1h")
    logs.add_argument("--tail", type=int, default=100)
    command("stop", cmd_stop, "free CPU and memory, keep the data")
    command("start", cmd_start, "resume a stopped environment")
    command("down", cmd_down, "delete an environment with its data")
    command("ls", cmd_ls, "list environments", with_id=False)
    gc = command("gc", cmd_gc, "stop idle environments, remove finished ones", with_id=False)
    gc.add_argument("--stop-after", type=duration, default="24h", help="stop a running one idle this long")
    gc.add_argument("--keep", type=duration, default="14d", help="remove a stopped one, or an unused image, after this")
    gc.add_argument("--dry-run", action="store_true")
    return p


def main():
    a = parser().parse_args()
    if shutil.which("docker") is None:
        die("docker is not installed")
    a.fn(a)


if __name__ == "__main__":
    main()
