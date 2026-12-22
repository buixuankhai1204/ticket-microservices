import contextlib
import datetime as dt
import importlib.util
import io
import itertools
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("ticket_env", ROOT / "scripts" / "ticket-env.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)


def state(*services, env_id="t", slot=0, **changes):
    return {"id": env_id, "slot": slot, "admin_id": "admin", "checkout": str(ROOT), "gateway": True, "extras": [],
            "services": list(services), "status": "running", "branch": "issue/1-x", "pushed": True, **changes}


class Rendering(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.files = Path(tmp.name).resolve()

    def render(self, *args, **kwargs):
        return tool.render(state(*args, **kwargs), self.files)

    def test_every_selection_is_isolated_and_complete(self):
        extras = sorted(tool.MANIFEST["extras"])
        for service in tool.MANIFEST["services"]:
            for gateway in (True, False):
                with self.subTest(service=service, gateway=gateway):
                    cfg = self.render(service, gateway=gateway, extras=extras)
                    for name, svc in cfg["services"].items():
                        self.assertLessEqual(set(svc.get("depends_on", {})), set(cfg["services"]), name)

    def test_only_the_connectors_of_selected_publishers_run(self):
        self.assertEqual(set(tool.connector_defs(self.render("booking"))),
                         {"booking-service-outbox", "event-service-outbox"})
        analytics = self.render("analytics")
        self.assertFalse(set(tool.MANIFEST["cdc"]) & set(analytics["services"]))

    def test_a_port_missing_from_the_manifest_is_refused(self):
        ports = {k: v for k, v in tool.MANIFEST["ports"].items() if k != "EVENT_SERVICE"}
        with mock.patch.dict(tool.MANIFEST, ports=ports), self.assertRaises(SystemExit), \
                contextlib.redirect_stderr(io.StringIO()) as err:
            self.render("event")
        self.assertIn("event-service publishes port 8082", err.getvalue())

    def test_the_callers_shell_does_not_leak_in(self):
        with mock.patch.dict(os.environ, HOST_BIND_IP="0.0.0.0", JWT_ISSUER="someone-else", COMPOSE_PROFILES="x"):
            user = self.render("user")["services"]["user-service"]
        self.assertEqual(user["ports"][0]["host_ip"], "127.0.0.1")
        self.assertEqual(user["environment"]["JWT_ISSUER"], "user-service")


    def test_the_environment_admin_is_in_every_admin_list(self):
        cfg = self.render(*tool.MANIFEST["services"])
        lists = {(name, key): value for name, svc in cfg["services"].items()
                 for key, value in svc["environment"].items() if key.endswith("_ADMIN_USER_IDS")}
        self.assertEqual({key: "admin" for key in lists}, lists)

    def test_only_a_listed_setting_reaches_a_service(self):
        settings = tool.parse_settings(["BOOKING_REAPER_INTERVAL=2"])
        booking = self.render("booking", settings=settings)["services"]["booking-service"]
        self.assertEqual(booking["environment"]["BOOKING_REAPER_INTERVAL"], "2")
        with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
            tool.parse_settings(["HOST_BIND_IP=0.0.0.0"])

    def test_a_secret_setting_reaches_the_service_but_never_the_saved_state(self):
        secret = "run-time-value"
        given = tool.parse_settings(["PAYMENT_STUB_SECRET=" + secret, "PAYMENT_STUB_FAIL_CREATE=true"])
        self.assertIn("PAYMENT_STUB_SECRET", tool.MANIFEST["secret_vars"])
        cfg = self.render("payment", settings={"PAYMENT_STUB_FAIL_CREATE": "true"}, secret_settings={"PAYMENT_STUB_SECRET": secret})
        self.assertEqual(cfg["services"]["payment-service"]["environment"]["PAYMENT_STUB_SECRET"], secret)
        with tempfile.TemporaryDirectory() as home, mock.patch.dict(os.environ, TICKET_ENV_HOME=home):
            tool.save_state(state("payment", env_id="s", settings={"PAYMENT_STUB_FAIL_CREATE": "true"},
                                  secret_settings={"PAYMENT_STUB_SECRET": secret}))
            saved = (Path(home) / "s" / "state.json").read_text()
        self.assertNotIn(secret, saved)
        self.assertEqual(given["PAYMENT_STUB_FAIL_CREATE"], "true")

    def test_up_keeps_secret_settings_out_of_state_json_and_remembers_them_in_a_private_file(self):
        secret = "run-time-value"
        with tempfile.TemporaryDirectory() as home, mock.patch.dict(os.environ, TICKET_ENV_HOME=home):
            first = state("payment", env_id="u")
            tool.merge_settings(first, tool.parse_settings(["PAYMENT_STUB_SECRET=" + secret, "PAYMENT_STUB_FAIL_CREATE=true"]))
            self.assertEqual(first["settings"], {"PAYMENT_STUB_FAIL_CREATE": "true"})
            self.assertEqual(first["secret_settings"], {"PAYMENT_STUB_SECRET": secret})
            tool.save_state(first)
            self.assertNotIn(secret, (Path(home) / "u" / "state.json").read_text())
            self.assertEqual((Path(home) / "u" / "secrets.json").stat().st_mode & 0o777, 0o600)

            later = tool.load_state("u")
            tool.merge_settings(later, tool.parse_settings(["BOOKING_REAPER_INTERVAL=2"]))
            self.assertEqual(later["secret_settings"], {"PAYMENT_STUB_SECRET": secret})
            self.assertEqual(later["settings"], {"PAYMENT_STUB_FAIL_CREATE": "true", "BOOKING_REAPER_INTERVAL": "2"})


class Rules(unittest.TestCase):
    def test_slots_never_share_a_port(self):
        slots = [set(tool.ports_for(n).values()) for n in range(tool.MANIFEST["max_slots"])]
        for a, b in itertools.combinations(slots, 2):
            self.assertFalse(a & b)

    def test_removing_a_needed_service_is_refused(self):
        self.assertEqual(tool.without(["booking", "event", "user"], ["user"]), ["booking", "event"])
        with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
            tool.without(["booking", "event"], ["event"])

    def test_the_cap_counts_running_environments_only(self):
        with tempfile.TemporaryDirectory() as home, mock.patch.dict(os.environ, TICKET_ENV_HOME=home, TICKET_ENV_MAX="1"), \
                mock.patch.object(tool, "port_free", return_value=True), \
                mock.patch.object(tool, "running_projects", side_effect=lambda: live):
            live = set()
            tool.save_state(state("user", env_id="kept", slot=0, status="starting"))
            first = state("user", env_id="a")
            del first["slot"]
            tool.reserve(first)
            self.assertEqual(first["slot"], 1)
            live = {"tkt-a"}
            with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                tool.reserve(state("user", env_id="kept", slot=0))

    def test_gc_keeps_a_stopped_environment_until_its_branch_is_gone(self):
        def action(branch_exists, **changes):
            changes = {"updated_at": (tool.utcnow() - dt.timedelta(days=3)).isoformat(), **changes}
            return tool.gc_action(state("user", **changes), dt.timedelta(days=1), dt.timedelta(days=14), branch_exists)[0]

        self.assertIsNone(action(True, status="stopped"))
        self.assertEqual(action(False, status="stopped"), "remove")
        self.assertEqual(action(True), "stop")
        self.assertIsNone(action(None, status="stopped"), "origin unreachable is not a deleted branch")
        self.assertIsNone(action(False, status="stopped", pushed=False), "never pushed is not a deleted branch")

    def test_dead_letters_and_lag_are_summed_per_topic_and_group(self):
        self.assertEqual(tool.dead_letters([["a.dlq:0:2"], ["a.dlq:1:1"], ["b.dlq:0:0"]]), {"a.dlq": 3})
        rows = [line.split() for line in ("GROUP TOPIC PARTITION CURRENT-OFFSET LOG-END-OFFSET LAG",
                                          "x-service-E t 0 1 3 2", "x-service-E t 1 - 4 -", "ticket-connect t 0 1 9 8")]
        self.assertEqual(tool.consumer_lag(rows), {"x-service-E": 2})


class Guard(unittest.TestCase):
    def blocked(self, command, cwd):
        r = subprocess.run([str(ROOT / ".claude/hooks/ticket-env-guard.sh")], capture_output=True, text=True,
                           input=json.dumps({"tool_name": "Bash", "cwd": cwd, "tool_input": {"command": command}}))
        return r.returncode == 2

    def test_a_worktree_cannot_change_stacks_outside_ticket_env(self):
        worktree = "/repo/.claude/worktrees/task-1"
        for command in ("docker compose up -d", "cd /repo && docker compose -f docker-compose.yml down -v",
                        "docker-compose -p x restart kong", "docker volume prune -af"):
            self.assertTrue(self.blocked(command, worktree), command)
            self.assertFalse(self.blocked(command, "/repo"), command)
        for command in ("docker compose config -q", "docker compose logs kong | grep up", "docker compose ps",
                        'docker compose -f "$TICKET_ENV_COMPOSE_FILE" restart kong',
                        "python3 scripts/ticket-env.py up issue-1 --services user"):
            self.assertFalse(self.blocked(command, worktree), command)


if __name__ == "__main__":
    unittest.main()
