import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("epic_cost", Path(__file__).with_name("epic-cost.py"))
epic_cost = importlib.util.module_from_spec(spec)
spec.loader.exec_module(epic_cost)


def lines(prompt, message_id):
    user = {"type": "user", "message": {"content": prompt}}
    reply = {"type": "assistant", "message": {"id": message_id, "model": "claude-sonnet-x", "usage": {"input_tokens": 100}}}
    return "\n".join(json.dumps(r) for r in (user, reply, reply)) + "\n"


class EpicCostTest(unittest.TestCase):
    def test_a_message_is_counted_once_and_other_work_is_left_out(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            run = "<command-name>/epic-run</command-name><command-args>7-x</command-args>"
            (directory / "a.jsonl").write_text(lines(run, "m1"))
            (directory / "b-resumed.jsonl").write_text(lines(run, "m1"))
            (directory / "c.jsonl").write_text(lines("why is epic 7-x slow?", "m2"))
            roles = epic_cost.collect([directory], "7-x")
            self.assertEqual(list(roles), ["orchestrator (sonnet)"])
            self.assertEqual(roles["orchestrator (sonnet)"]["units"], 300)
            self.assertEqual(roles["orchestrator (sonnet)"]["runs"], 1)


if __name__ == "__main__":
    unittest.main()
