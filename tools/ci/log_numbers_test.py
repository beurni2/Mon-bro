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

    def test_a_row_with_another_number_of_cells_is_unreadable(self):
        out = self.check(2, limitations=LIMITATIONS + "| 2026-12-04 |\n")
        self.assertIn("line 7 doesn't have its header's 5 cells (it has 1)", out)
        # An unescaped pipe in the Date cell would shift the Limit column.
        out = self.check(2, limitations=LIMITATIONS + "| 2026-12-04 | a | No GraphQL | b | c | d |\n")
        self.assertIn("(it has 6)", out)

    def test_a_fence_left_open_is_unreadable(self):
        # Without this, a stray fence hides every heading after it, a repeat included.
        stray = DECISIONS.replace("## ADR-002", "```\n## ADR-002") + "\n## ADR-002 · Again\n"
        out = self.check(2, decisions=stray)
        self.assertIn("docs/DECISIONS.md: the fence at line 13 is never closed", out)

    def test_a_fence_closes_only_on_its_own_character(self):
        tilde = DECISIONS.replace("```\n## ADR-001 · <short", "```\n~~~\n## ADR-001 · <short")
        self.check(0, decisions=tilde)
        out = self.check(2, decisions=DECISIONS.replace("and why.\n```", "and why.\n~~~"))
        self.assertIn("never closed", out)

    def test_an_adr_field_twice_fails(self):
        twice = DECISIONS.replace("Context: b.", "Context: b.\nContext: b, as the other branch had it.")
        out = self.check(1, decisions=twice)
        self.assertIn("docs/DECISIONS.md: ADR-002 has 2 Context lines (lines 14, 15)", out)

    def test_an_fq_field_twice_fails(self):
        twice = QUESTIONS.replace("    - **Default:** Ouagadougou.",
                                  "    - **Default:** Ouagadougou.\n    - **Default:** Bobo-Dioulasso.")
        out = self.check(1, questions=twice)
        self.assertIn("docs/QUESTIONS.md: FQ2 has 2 Default lines (lines 13, 14)", out)

    def test_fields_count_per_item(self):
        # Each ADR has its own Context line, each FQ its own Default: no repeat across items.
        self.check(0)

    def test_a_heading_ends_an_item(self):
        # The lines under the next heading are not the last item's, even shaped like its fields.
        intro = QUESTIONS.replace("## Open\n", "## Open\n\nEach entry reads:\n    - **Default:** what's built.\n")
        self.check(0, questions=intro)

    def test_a_bold_fq_in_a_sub_bullet_isn_t_an_entry(self):
        nested = QUESTIONS.replace("    - **Default:** Ouagadougou.",
                                   "    - **Default:** Ouagadougou.\n    - **FQ1. Is related.**")
        self.check(0, questions=nested)

    def test_runs_from_the_command_line(self):
        result = subprocess.run([sys.executable, "-I", os.path.join(HERE, "log_numbers.py")],
                                cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("each written once", result.stdout)


class UnionMergeTest(unittest.TestCase):
    """The cases the guard exists for: two branches change the logs, and a local merge under the
    repository's own .gitattributes keeps both sides instead of conflicting."""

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

    def change(self, path, edit, message):
        full = os.path.join(self.work, path)
        with open(full, encoding="utf-8") as handle:
            text = handle.read()
        with open(full, "w", encoding="utf-8") as handle:
            handle.write(edit(text))
        self.git("commit", "-q", "-am", message)

    def merged(self, path, edit_a, edit_b):
        """Lane A's branch changes path with edit_a, main with edit_b; lane A merges main."""
        self.git("checkout", "-q", "-b", "lane-a")
        self.change(path, edit_a, "lane A")
        self.git("checkout", "-q", "main")
        self.change(path, edit_b, "lane B")
        self.git("checkout", "-q", "lane-a")
        self.git("merge", "-q", "--no-edit", "main")  # no conflict: merge=union
        return run_guard(self.work)

    def test_two_branches_taking_one_number_merge_and_then_fail(self):
        def adr(title):
            return lambda text: text + f"\n## ADR-003 · {title} · 2026-12-10 · proposed\nContext: {title}.\n"
        code, out = self.merged(ln.DECISIONS, adr("Lane A's choice"), adr("Lane B's choice"))
        self.assertEqual(code, 1, out)
        self.assertIn("ADR-003 is written 2 times", out)

    def test_two_branches_changing_one_default_merge_and_then_fail(self):
        def default(words):
            return lambda text: text.replace("the spec's (FQ2 says more).", words)
        code, out = self.merged(ln.QUESTIONS, default("Lane A's words."), default("Lane B's words."))
        self.assertEqual(code, 1, out)
        self.assertIn("FQ1 has 2 Default lines", out)

    def test_two_branches_changing_one_status_merge_and_then_fail(self):
        def status(words):
            return lambda text: text.replace("| REST | Confirmed |", f"| REST | {words} |")
        code, out = self.merged(ln.LIMITATIONS, status("Lane A's check"), status("Lane B's check"))
        self.assertEqual(code, 1, out)
        self.assertIn("«No GraphQL» is written 2 times", out)


if __name__ == "__main__":
    unittest.main()
