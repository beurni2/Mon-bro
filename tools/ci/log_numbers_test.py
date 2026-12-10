#!/usr/bin/env python3
"""Tests for tools/ci/log_numbers.py. Run: python3 tools/ci/log_numbers_test.py

CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import io
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import log_numbers as ln  # noqa: E402

DECISIONS = """# Decisions

Format:

```
## ADR-001 · <short title> · <date> · <status>
Context: what needed deciding and why.
```

## ADR-001 · The stack · 2026-12-02 · decided
Context: a.

## ADR-002 · The journal · 2026-12-02 · decided
Context: b.
"""

QUESTIONS = """# Open questions for the founder

FQ25 gathers the operating values.

## Decided

- **FQ1. The stack.**
    - **Default:** the spec's (FQ2 says more).

## Open

- **FQ2. The pilot's zones.**
    - **Default:** Ouagadougou.
"""

LIMITATIONS = """# Limitations

| Date | Limit | Evidence | Workaround | Status |
|---|---|---|---|---|
| 2026-12-02 | No GraphQL | 403 | REST | Confirmed |
| 2026-12-02 | The hook lets a commit through \\| sometimes | seen | run it by hand | Tadayo |
"""


def write_logs(root, decisions=DECISIONS, questions=QUESTIONS, limitations=LIMITATIONS):
    """Writes the three logs under root/docs, leaving out each one given as None."""
    os.makedirs(os.path.join(root, "docs"), exist_ok=True)
    for path, text in [(ln.DECISIONS, decisions), (ln.QUESTIONS, questions),
                       (ln.LIMITATIONS, limitations)]:
        if text is not None:
            with open(os.path.join(root, path), "w", encoding="utf-8") as handle:
                handle.write(text)


def run_guard(root):
    out = io.StringIO()
    with redirect_stdout(out):
        code = ln.main(["log_numbers.py", root])
    return code, out.getvalue()


class LogNumbersTest(unittest.TestCase):
    def check(self, expected_code, **logs):
        root = tempfile.mkdtemp(prefix="log-numbers-test-")
        try:
            write_logs(root, **logs)
            code, out = run_guard(root)
        finally:
            shutil.rmtree(root, ignore_errors=True)
        self.assertEqual(code, expected_code, out)
        return out

    def test_the_repository_s_logs_pass(self):
        code, out = run_guard(ROOT)
        self.assertEqual(code, 0, out)

    def test_distinct_items_pass_and_are_counted(self):
        out = self.check(0)
        self.assertIn("2 ADRs, 2 FQs, 2 limitations, each written once", out)

    def test_the_format_s_example_in_a_code_block_doesn_t_count(self):
        # DECISIONS has `## ADR-001` both in its fenced format and as a real heading.
        self.check(0)
        unfenced = DECISIONS.replace("```\n", "\n")
        self.check(1, decisions=unfenced)

    def test_an_adr_number_twice_fails_with_its_lines(self):
        twice = DECISIONS + "\n## ADR-002 · Another branch's ADR · 2026-12-03 · proposed\n"
        out = self.check(1, decisions=twice)
        self.assertIn("docs/DECISIONS.md: ADR-002 is written 2 times (lines 13, 16)", out)

    def test_numbers_compare_as_numbers(self):
        out = self.check(1, decisions=DECISIONS + "\n### ADR-2 · Unpadded\n")
        self.assertIn("ADR-002 is written 2 times", out)

    def test_an_fq_in_decided_and_open_fails(self):
        moved = QUESTIONS.replace("## Open", "- **FQ2. The pilot's zones.**\n    - x\n\n## Open")
        out = self.check(1, questions=moved)
        self.assertIn("docs/QUESTIONS.md: FQ2 is written 2 times", out)

    def test_an_fq_mentioned_in_text_doesn_t_count(self):
        # "FQ25 gathers" and "(FQ2 says more)" are mentions, not entries.
        self.check(0)

    def test_a_limitation_twice_fails_even_with_another_status(self):
        twice = LIMITATIONS + "| 2026-12-02 | No GraphQL | 403 | REST | Tadayo; confirm here |\n"
        out = self.check(1, limitations=twice)
        self.assertIn("docs/LIMITATIONS.md: the limitation «No GraphQL» is written 2 times "
                      "(lines 5, 7)", out)

    def test_an_escaped_pipe_stays_inside_its_cell(self):
        # The second row's Limit holds `\\|`; split there, its Limit would be "The hook lets a
        # commit through \\" and its Evidence " sometimes".
        twice = LIMITATIONS + ("| 2026-12-09 | The hook lets a commit through \\| sometimes | "
                               "again | none | Mon Bro |\n")
        out = self.check(1, limitations=twice)
        self.assertIn("«The hook lets a commit through \\| sometimes» is written 2 times", out)

    def test_limits_differing_only_in_spacing_are_the_same(self):
        twice = LIMITATIONS + "| 2026-12-03 |  No  GraphQL | x | y | z |\n"
        self.check(1, limitations=twice)

    def test_a_missing_log_is_unreadable(self):
        for log in ["decisions", "questions", "limitations"]:
            with self.subTest(log=log):
                out = self.check(2, **{log: None})
                self.assertIn("can't read it", out)

    def test_a_table_without_a_limit_column_is_unreadable(self):
        out = self.check(2, limitations="| Date | What |\n|---|---|\n| a | b |\n")
        self.assertIn("docs/LIMITATIONS.md: the table at line 1 has no Limit column", out)

    def test_a_row_without_a_limit_cell_is_unreadable(self):
        out = self.check(2, limitations=LIMITATIONS + "| 2026-12-04 |\n")
        self.assertIn("line 7 has no Limit cell", out)

    def test_runs_from_the_command_line(self):
        result = subprocess.run([sys.executable, "-I", os.path.join(HERE, "log_numbers.py")],
                                cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("each written once", result.stdout)


class UnionMergeTest(unittest.TestCase):
    """The case the guard exists for: two branches each append ADR-003, and a local merge under
    the repository's own .gitattributes keeps both instead of conflicting."""

    def git(self, *args):
        result = subprocess.run(["git", *args], cwd=self.work, env=self.env,
                                capture_output=True, text=True)
        if result.returncode != 0:
            raise AssertionError(f"git {args} failed: {result.stderr}")
        return result.stdout

    def setUp(self):
        self.work = tempfile.mkdtemp(prefix="log-numbers-merge-")
        self.addCleanup(shutil.rmtree, self.work, True)
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        self.env.update(GIT_AUTHOR_NAME="Claude", GIT_AUTHOR_EMAIL="noreply@anthropic.com",
                        GIT_COMMITTER_NAME="Claude", GIT_COMMITTER_EMAIL="noreply@anthropic.com",
                        GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
        self.git("init", "-q", "-b", "main")
        shutil.copy(os.path.join(ROOT, ".gitattributes"), os.path.join(self.work, ".gitattributes"))
        write_logs(self.work)
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "logs")

    def append(self, title):
        with open(os.path.join(self.work, ln.DECISIONS), "a", encoding="utf-8") as handle:
            handle.write(f"\n## ADR-003 · {title} · 2026-12-10 · proposed\nContext: {title}.\n")
        self.git("commit", "-q", "-am", title)

    def test_two_branches_taking_one_number_merge_and_then_fail(self):
        self.git("checkout", "-q", "-b", "lane-a")
        self.append("Lane A's choice")
        self.git("checkout", "-q", "main")
        self.append("Lane B's choice")
        self.git("checkout", "-q", "lane-a")
        self.git("merge", "-q", "--no-edit", "main")  # no conflict: merge=union
        code, out = run_guard(self.work)
        self.assertEqual(code, 1, out)
        self.assertIn("ADR-003 is written 2 times", out)


if __name__ == "__main__":
    unittest.main()
