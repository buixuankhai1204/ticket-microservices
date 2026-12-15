import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("merge_task", Path(__file__).with_name("merge-task.py"))
merge_task = importlib.util.module_from_spec(spec)
spec.loader.exec_module(merge_task)

HEAD = "abc123"
GOOD = {
    "verifier": {"verdict": "PASS", "head": HEAD, "checks": [{"result": "pass"}, {"result": "skipped"}]},
    "code-reviewer": {"verdict": "APPROVE", "findings": [{"severity": "MINOR", "problem": "a naming nit"}]},
}


class MergeTaskTest(unittest.TestCase):
    def test_a_clean_set_of_reports_is_ready(self):
        self.assertEqual(merge_task.problems(GOOD, HEAD), [])

    def test_a_stale_verifier_an_open_major_or_a_missing_reviewer_blocks_the_merge(self):
        stale = {**GOOD, "verifier": {**GOOD["verifier"], "head": "old"}}
        self.assertTrue(any("PR head" in p for p in merge_task.problems(stale, HEAD)))
        major = {**GOOD, "security-reviewer": {"verdict": "CHANGES_REQUESTED", "findings": [{"severity": "major", "file": "a.rs", "line": 3}]}}
        self.assertTrue(any("open major" in p for p in merge_task.problems(major, HEAD)))
        self.assertTrue(any("code-reviewer" in p for p in merge_task.problems({"verifier": GOOD["verifier"]}, HEAD)))

    def test_the_review_section_replaces_the_old_one_and_keeps_its_neighbours(self):
        body = "## Verification\n\nx\n\n## Review\n\n| old |\n\n## Risk and rollback\n\nfine\n"
        out = merge_task.replace_review(body, merge_task.review_section(GOOD, {"code-reviewer": "round 1: one MAJOR, fixed"}))
        self.assertIn("1 checks pass, 1 skipped", out)
        self.assertIn("round 1: one MAJOR, fixed; 1 minor, not fixed: a naming nit", out)
        self.assertNotIn("| old |", out)
        self.assertTrue(out.index("## Verification") < out.index("## Review") < out.index("## Risk and rollback"))


if __name__ == "__main__":
    unittest.main()
