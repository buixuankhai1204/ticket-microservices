import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("epic_state", Path(__file__).with_name("epic-state.py"))
epic_state = importlib.util.module_from_spec(spec)
spec.loader.exec_module(epic_state)

TASKS = """| ID | Title | Service | Kind | Depends on | Wave | Size | Reviewers | Issue |
|---|---|---|---|---|---|---|---|---|
| T1 | First | a | web | — | 1 | S | x | #1 |
| T2 | Second | a | web | T1 | 2 | S | x | #2 |
| T3 | Third | a | web | T1, T2 | 3 | S | x | #3 |
| T4 | Fourth | a | web | — | 1 | S | x | #4 |
"""


def pr(number, head, state, labels=()):
    return {"number": number, "headRefName": f"task/e/{head}", "headRefOid": "a" * 40, "state": state, "labels": [{"name": n} for n in labels], "mergeable": "MERGEABLE", "statusCheckRollup": [{"conclusion": "SUCCESS"}]}


class EpicStateTest(unittest.TestCase):
    def test_a_task_is_ready_only_when_every_dependency_is_merged_and_no_pr_exists(self):
        rows = list(epic_state.plan_rows(TASKS))
        issues = {1: {"state": "CLOSED", "labels": []}, 2: {"state": "OPEN", "labels": []}}
        state = epic_state.summarize(rows, issues, {"T2": [pr(10, "T2", "OPEN")], "T1": [pr(9, "T1", "MERGED")]})
        self.assertEqual(state["ready"], ["T4"])
        self.assertEqual(state["waiting"], ["T3 (needs T2)"])
        self.assertEqual(state["open_prs"], ["#10 T2 aaaaaaaa checks green mergeable"])

    def test_needs_human_counts_only_for_unfinished_tasks(self):
        rows = list(epic_state.plan_rows(TASKS))
        issues = {1: {"state": "CLOSED", "labels": [{"name": "needs-human"}]}, 4: {"state": "OPEN", "labels": [{"name": "needs-human"}]}}
        self.assertEqual(epic_state.summarize(rows, issues, {})["blocked"], ["T4"])


if __name__ == "__main__":
    unittest.main()
