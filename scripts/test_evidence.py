import json
import tempfile
import unittest
from pathlib import Path

import evidence

TASKS = """# Tasks

## T1 — Book a seat

- **Goal:** book
- **Evidence:** `POST /api/v1/bookings 201`, `GET /api/v1/bookings/{id}`,
  `seat-step`
- **Verify:** none

## Change log
"""


def call(method, path, status, passed=True):
    return {"name": path, "method": method, "path": path, "status": status, "passed": passed}


class EvidenceTest(unittest.TestCase):
    def test_declared_items_are_read_across_wrapped_lines(self):
        items = evidence.declared(evidence.sections(TASKS)["T1"])
        self.assertEqual(items, ["POST /api/v1/bookings 201", "GET /api/v1/bookings/{id}", "seat-step"])

    def test_none_declares_nothing_with_or_without_backticks(self):
        for line in ("`none` (a migration)", "none (a migration)", "`none` (only adds the `seats` table)"):
            section = f"- **Evidence:** {line}\n- **Verify:** none\n"
            self.assertEqual(evidence.declared(section), [], line)
        self.assertEqual(evidence.declared("- **Evidence:** `none-found`\n"), ["none-found"])

    def test_a_wrong_status_or_a_missing_screenshot_is_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            results = [call("POST", "/api/v1/bookings", 409), call("GET", "/api/v1/bookings/abc?x=1", 200)]
            (directory / "api.json").write_text(json.dumps(results))
            items = evidence.declared(evidence.sections(TASKS)["T1"])
            self.assertEqual(
                evidence.missing_evidence(items, directory),
                ["no passing call for POST /api/v1/bookings 201", "no screenshot seat-step.jpg"],
            )

    def test_secrets_never_reach_the_report(self):
        shown = evidence.redact({"password": "p", "data": {"access_token": "t", "id": "1"}})
        self.assertEqual(shown, {"password": "<redacted>", "data": {"access_token": "<redacted>", "id": "1"}})

    def test_a_whole_variable_keeps_its_type(self):
        self.assertEqual(evidence.substitute({"n": "{{n}}", "s": "a-{{n}}"}, {"n": 2}), {"n": 2, "s": "a-2"})


if __name__ == "__main__":
    unittest.main()
