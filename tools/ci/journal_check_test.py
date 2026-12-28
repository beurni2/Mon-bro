#!/usr/bin/env python3
"""Tests for tools/ci/journal_check.py. Run: python3 tools/ci/journal_check_test.py

Each test makes a scratch clone whose origin/main holds the journal as it was before ADR-037's split
(tools/ci/testdata/JOURNAL-before-split.md, a copy of docs/JOURNAL.md at ef82f6f, frozen), works
on branches the way the lanes would, and runs the check there.
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

import journal_check

HERE = os.path.dirname(os.path.abspath(__file__))
CHECK = os.path.join(HERE, "journal_check.py")
# The one-file journal as it stood just before ADR-037's split, frozen: the old mode's tests need
# its blocks 1.1 to 1.4 and sections 3.1 to 3.4, which the hub no longer has after the split.
JOURNAL = os.path.join(HERE, "testdata", "JOURNAL-before-split.md")
LOG_SECTIONS = {"shared": "### 3.1 Shared and Stage 0\n\n", "api": "### 3.2 api lane\n\n",
                "app": "### 3.3 app lane\n\n", "web": "### 3.4 web lane\n\n"}
STATE_BLOCKS = {"shared": "### 1.1 ", "api": "### 1.2 ", "app": "### 1.3 ", "web": "### 1.4 "}


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def as_the_handoff_wrote_it(text):
    """The pack's journal before any session's commit: no log entry but the handoff's, every block
    "Updated" by the handoff. The repository's own journal has moved on since."""
    text = re.sub(r"^#### \d{4}-\d{2}-\d{2}(?: \d{2}:\d{2} UTC)? · (?!handoff · ).*\n(?:(?!#{2,4} |---$).*\n)*", "", text,
                  flags=re.M)
    return re.sub(r"^\*\*Updated:\*\* .*$", "**Updated:** 2026-12-05, by the handoff.", text, flags=re.M)


def entry(n, lane="shared", drop=None, empty=None, heading=None, extra=None):
    fields = {"Did": "Added the workspace (`package.json`, `pnpm-workspace.yaml`).",
              "Why": "Stage 0's first slice.",
              "Verified": "`pnpm test`: 3 tests passed.",
              "Not verified": "None.",
              "Decisions and questions": "None.",
              "Next": "Write the contract: `packages/contracts/openapi.json`."}
    if extra:
        fields.update(extra)
    lines = [heading or f"#### 2026-12-06 {10 + n // 60:02d}:{n % 60:02d} UTC · {lane} · {lane}/st0-slice · PR none"]
    for name, text in fields.items():
        if name == drop:
            continue
        lines.append(f"**{name}:**" + ("" if name == empty else " " + text))
    return "\n".join(lines) + "\n\n"


class Clone:
    def __init__(self, with_journal=True):
        self.root = tempfile.mkdtemp(prefix="journal-check-")
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        self.env.update(GIT_AUTHOR_NAME="Claude", GIT_AUTHOR_EMAIL="noreply@anthropic.com",
                        GIT_COMMITTER_NAME="Claude", GIT_COMMITTER_EMAIL="noreply@anthropic.com",
                        GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1", GIT_EDITOR="true")
        self.origin = os.path.join(self.root, "origin.git")
        self.work = os.path.join(self.root, "work")
        self.run("git", "init", "-q", "--bare", "-b", "main", self.origin, cwd=self.root)
        self.run("git", "clone", "-q", self.origin, self.work, cwd=self.root)
        self.write("README.md", "mon-bro\n")
        if with_journal:
            self.write("docs/JOURNAL.md", read(JOURNAL))
        self.commit("main")
        self.run("git", "push", "-q", "origin", "HEAD:main")
        self.run("git", "fetch", "-q", "origin")
        self.run("git", "checkout", "-q", "-b", "feature")
        self.counter = 0

    def run(self, *args, cwd=None, env=None, check=True):
        result = subprocess.run(args, cwd=cwd or self.work, env=env or self.env,
                                capture_output=True, text=True)
        if check and result.returncode != 0:
            raise AssertionError(f"{args} failed: {result.stderr}")
        return result

    def path(self, rel):
        return os.path.join(self.work, rel)

    def write(self, rel, text):
        os.makedirs(os.path.dirname(self.path(rel)) or ".", exist_ok=True)
        with open(self.path(rel), "w", encoding="utf-8") as f:
            f.write(text)

    def journal(self):
        return read(self.path("docs/JOURNAL.md"))

    def edit_journal(self, old, new):
        text = self.journal()
        assert old in text, old
        self.write("docs/JOURNAL.md", text.replace(old, new, 1))

    def touch_state(self, lane="shared"):
        """Rewrites the first Updated line of the lane's state block."""
        lines = self.journal().split("\n")
        start = next(i for i, l in enumerate(lines) if l.startswith(STATE_BLOCKS[lane]))
        k = next(i for i in range(start, len(lines)) if lines[i].startswith("**Updated:**"))
        self.counter += 1
        lines[k] = f"**Updated:** 2026-12-06 {self.counter:02d}:00 UTC, {lane}/st0-slice"
        self.write("docs/JOURNAL.md", "\n".join(lines))

    def add_entry(self, text, lane="shared"):
        self.edit_journal(LOG_SECTIONS[lane], LOG_SECTIONS[lane] + text)

    def commit(self, message, web=False):
        env = dict(self.env)
        if web:
            env.update(GIT_COMMITTER_NAME="GitHub", GIT_COMMITTER_EMAIL="noreply@github.com")
        self.run("git", "add", "-A", env=env)
        self.run("git", "commit", "-q", "--allow-empty", "-m", message, env=env)

    def work_commit(self, n, lane="shared", **entry_options):
        """One ordinary commit: a code change, the lane's state rewritten, one new entry."""
        self.write(f"src/{lane}-{n}.txt", f"{n}\n")
        self.touch_state(lane)
        self.add_entry(entry(n, lane, **entry_options), lane)
        self.commit(f"{lane} commit {n}")

    def squash_merge(self, branch, message):
        """What GitHub's squash and merge does: one commit on main with the branch's tree."""
        self.run("git", "fetch", "-q", "origin")
        self.run("git", "checkout", "-q", "-B", "squash-tmp", "origin/main")
        self.run("git", "merge", "-q", "--squash", branch)
        self.run("git", "commit", "-q", "-m", message, env=dict(self.env, GIT_COMMITTER_NAME="GitHub",
                                                             GIT_COMMITTER_EMAIL="noreply@github.com"))
        self.run("git", "push", "-q", "origin", "HEAD:main")
        self.run("git", "fetch", "-q", "origin")

    def check(self, mode="--branch"):
        result = subprocess.run([sys.executable, "-I", CHECK, mode], cwd=self.work, env=self.env,
                                capture_output=True, text=True)
        return result.returncode, result.stderr

    def cleanup(self):
        shutil.rmtree(self.root, ignore_errors=True)


class JournalCheckTest(unittest.TestCase):
    def setUp(self):
        self.c = Clone()

    def tearDown(self):
        self.c.cleanup()

    def assertPasses(self):
        code, err = self.c.check()
        self.assertEqual(code, 0, err)

    def assertFails(self, words):
        code, err = self.c.check()
        self.assertEqual(code, 1, err)
        self.assertIn(words, err)

    # What passes
    def test_one_commit_one_entry(self):
        self.c.work_commit(1)
        self.assertPasses()

    def test_two_commits_two_entries(self):
        self.c.work_commit(1)
        self.c.work_commit(2)
        self.assertPasses()

    def test_no_commits_of_its_own(self):
        self.assertPasses()

    def test_web_commits_need_no_entry(self):
        self.c.work_commit(1)
        self.c.write(".github/workflows/ci.yml", "name: ci\n")
        self.c.commit("Create ci.yml", web=True)
        self.assertPasses()

    def test_fields_with_code_blocks_and_lists(self):
        self.c.work_commit(1, extra={
            "Verified": "\n```\n$ pnpm test\n## not a heading: inside the block\n3 passed\n```",
            "Did": "\n- `package.json`;\n- `pnpm-workspace.yaml`."})
        self.assertPasses()
        code, err = self.c.check("--all")
        self.assertEqual(code, 0, err)

    def test_template_can_change(self):
        self.c.edit_journal("Newest first within each section.", "Newest first within each lane's section.")
        self.c.work_commit(1)
        self.assertPasses()

    def test_revert_without_its_journal_change(self):
        self.c.work_commit(1)
        bad = self.c.run("git", "rev-parse", "HEAD").stdout.strip()
        self.c.run("git", "revert", "--no-commit", bad)
        self.c.run("git", "checkout", "HEAD", "--", "docs/JOURNAL.md")
        self.c.touch_state()
        self.c.add_entry(entry(2, extra={"Did": f"Reverted {bad[:7]}, because it broke the build."}))
        self.c.commit("Revert the workspace")
        self.assertPasses()

    def test_lanes_in_parallel_and_a_merge_from_main(self):
        c = self.c
        c.work_commit(1, lane="app")
        # Meanwhile main takes in the api lane's PR.
        c.run("git", "checkout", "-q", "-b", "api-work", "origin/main")
        c.work_commit(2, lane="api")
        c.squash_merge("api-work", "api: first slice (#2)")
        c.run("git", "checkout", "-q", "feature")
        merge = c.run("git", "merge", "-q", "--no-edit", "origin/main", check=False)
        self.assertEqual(merge.returncode, 0, "the lanes' journal edits should merge without a conflict")
        self.assertPasses()

    def test_branch_from_a_branch_that_was_squashed(self):
        c = self.c
        c.work_commit(1)
        c.work_commit(2)
        c.run("git", "checkout", "-q", "-b", "second")
        c.work_commit(3)
        c.squash_merge("feature", "shared: first slice (#1)")
        c.run("git", "checkout", "-q", "second")
        merge = c.run("git", "merge", "-q", "--no-edit", "origin/main", check=False)
        if merge.returncode != 0:
            # Resolved by the journal's rules: every entry from both sides, each once (this branch
            # already holds main's), and this branch's block rewritten.
            conflicted = c.run("git", "diff", "--name-only", "--diff-filter=U").stdout.split()
            self.assertEqual(conflicted, ["docs/JOURNAL.md"])
            c.run("git", "checkout", "--ours", "docs/JOURNAL.md")
            c.run("git", "add", "docs/JOURNAL.md")
            c.run("git", "commit", "-q", "--no-edit")
        self.assertPasses()

    def test_three_lanes_pr_rows_merge_cleanly(self):
        c = self.c
        head = "\n\n| PR | Branch | What it changed | Review findings | Evidence |\n|---|---|---|---|---|\n"
        api_table = "### 4.1 Pull requests: the one session, then the api lane" + head
        app_table = "### 4.2 Pull requests: the app lane" + head
        web_table = "### 4.3 Pull requests: the web lane" + head
        c.edit_journal(app_table, app_table + "| to open | app/st1-welcome | B01 | | |\n")
        c.work_commit(1, lane="app")
        c.run("git", "checkout", "-q", "-b", "api-work", "origin/main")
        c.edit_journal(api_table, api_table + "| #3 | api/st1-zones | zones | none | |\n")
        c.work_commit(2, lane="api")
        c.squash_merge("api-work", "api: zones (#3)")
        c.run("git", "checkout", "-q", "-b", "web-work", "origin/main")
        c.edit_journal(web_table, web_table + "| #4 | web/st1-studio-zones | S01 | none | |\n")
        c.work_commit(3, lane="web")
        c.squash_merge("web-work", "web: S01 (#4)")
        c.run("git", "checkout", "-q", "feature")
        merge = c.run("git", "merge", "-q", "--no-edit", "origin/main", check=False)
        self.assertEqual(merge.returncode, 0, "PR rows in the lanes' own tables should merge cleanly")
        self.assertPasses()

    def test_web_lane_alone(self):
        self.c.work_commit(1, lane="web")
        self.assertPasses()

    # What fails
    def test_two_commits_one_entry(self):
        self.c.work_commit(1)
        self.c.write("src/extra.txt", "x\n")
        self.c.touch_state()
        self.c.commit("commit without an entry")
        self.assertFails("2 commit(s) of its own but its log gained 1")

    def test_missing_field(self):
        self.c.work_commit(1, drop="Not verified")
        self.assertFails("**Not verified:** is missing")

    def test_empty_field(self):
        self.c.work_commit(1, empty="Next")
        self.assertFails("**Next:** is empty")

    def test_bad_heading(self):
        self.c.work_commit(1, heading="#### Monday · api · branch")
        self.assertFails("heading doesn't follow the template")

    def test_heading_without_its_time(self):
        self.c.work_commit(1, heading="#### 2026-12-06 · shared · shared/st0-slice · PR none")
        self.assertFails("heading doesn't follow the template")

    def test_main_entry_changed(self):
        self.c.edit_journal("**Why:** To start Stage 0 with the specs", "**Why:** To start Stage 0, with the specs")
        self.c.work_commit(1)
        self.assertFails("changed or removed an earlier log line")

    def test_branch_entry_changed_later(self):
        self.c.work_commit(1)
        self.c.edit_journal("**Why:** Stage 0's first slice.", "**Why:** The first slice of Stage 0.")
        self.c.work_commit(2)
        self.assertFails("changed or removed an earlier log line")

    def test_plain_revert_removes_an_entry(self):
        self.c.work_commit(1)
        self.c.run("git", "revert", "--no-edit", "HEAD")
        self.assertFails("changed or removed an earlier log line")

    def test_audit_row_deleted(self):
        row = next(l for l in self.c.journal().splitlines() if l.startswith("| T60 "))
        self.c.edit_journal(row + "\n", "")
        self.c.work_commit(1)
        self.assertFails("audit-map rows were deleted: T60")

    def test_spec_row_swapped(self):
        c = self.c
        header = "| Section | Code | Tests | Status | Notes |\n|---|---|---|---|---|\n"
        c.edit_journal(header, header + "| spec §6 Le Prix du Jour | domain | t | built | |\n")
        c.work_commit(1)
        c.squash_merge("feature", "shared: spec §6 (#1)")
        c.run("git", "checkout", "-q", "-B", "next", "origin/main")
        c.edit_journal("| spec §6 Le Prix du Jour | domain | t | built | |", "| spec §14 Reservations | api | t | built | |")
        c.work_commit(2)
        self.assertFails("audit-map rows were deleted: spec §6")

    def test_state_not_rewritten(self):
        self.c.write("src/file.txt", "1\n")
        self.c.add_entry(entry(1))
        self.c.commit("no state")
        self.assertFails("block's \"Updated\" line didn't change")

    def test_other_lanes_block_rewritten(self):
        self.c.write("src/file.txt", "1\n")
        self.c.touch_state("api")
        self.c.add_entry(entry(1, "app"), "app")
        self.c.commit("app entry, api block")
        self.assertFails("the app block's \"Updated\" line didn't change")

    def test_journal_unchanged(self):
        self.c.write("src/file.txt", "1\n")
        self.c.commit("code only")
        self.assertFails("has no change on this branch")

    def test_no_origin_main(self):
        self.c.work_commit(1)
        self.c.run("git", "update-ref", "-d", "refs/remotes/origin/main")
        self.assertFails("origin/main is missing")

    def test_all_mode(self):
        code, err = self.c.check("--all")
        self.assertEqual(code, 0, err)
        self.c.add_entry(entry(1, drop="Why"))
        code, err = self.c.check("--all")
        self.assertEqual(code, 1)
        self.assertIn("**Why:** is missing", err)
        self.c.edit_journal("## 5. How to audit this project", "## 5. Auditing")
        code, err = self.c.check("--all")
        self.assertIn("'## 5. How to audit this project' is missing", err)

    def test_usage(self):
        code, _ = self.c.check("--nothing")
        self.assertEqual(code, 2)


class BloblessCheckoutTest(unittest.TestCase):
    """As ci's guards check out: `filter: blob:none`, the whole history. Older journals are fetched
    on demand; where a fetch fails, the check fails rather than skipping that journal."""

    kit = staticmethod(lambda: Clone())

    def setUp(self):
        self.c = self.kit()
        self.c.run("git", "config", "uploadpack.allowFilter", "true", cwd=self.c.origin)
        self.clone = os.path.join(self.c.root, "blobless")

    def tearDown(self):
        self.c.cleanup()

    def blobless_check(self, origin_gone=False, missing="docs/JOURNAL.md"):
        self.c.run("git", "push", "-q", "origin", "feature")
        self.c.run("git", "clone", "-q", "--filter=blob:none", "-b", "feature", "file://" + self.c.origin,
                   self.clone, cwd=self.c.root)
        if origin_gone:
            os.rename(self.c.origin, self.c.origin + ".gone")
            self.assertNotEqual(self.c.run("git", "cat-file", "-e", f"origin/main:{missing}",
                                           cwd=self.clone, check=False).returncode, 0)
        result = subprocess.run([sys.executable, "-I", CHECK, "--branch"], cwd=self.clone, env=self.c.env,
                                capture_output=True, text=True)
        return result.returncode, result.stderr

    def test_a_good_branch_passes(self):
        self.c.work_commit(1)
        self.c.work_commit(2)
        code, err = self.blobless_check()
        self.assertEqual(code, 0, err)

    def test_a_changed_log_line_is_found(self):
        self.c.edit_journal("**Why:** To start Stage 0 with the specs", "**Why:** To start Stage 0, with the specs")
        self.c.work_commit(1)
        code, err = self.blobless_check()
        self.assertEqual(code, 1, err)
        self.assertIn("changed or removed an earlier log line", err)

    def test_a_journal_it_cannot_fetch_fails_the_check(self):
        self.c.edit_journal("**Why:** To start Stage 0 with the specs", "**Why:** To start Stage 0, with the specs")
        self.c.work_commit(1)
        code, err = self.blobless_check(origin_gone=True)
        self.assertEqual(code, 1, err)
        self.assertIn("git show", err)


class FirstPullRequestTest(unittest.TestCase):
    """The starter-pack PR: main has only GitHub's README, and the founder's upload is a web commit."""

    def setUp(self):
        self.c = Clone(with_journal=False)
        self.c.write("mon-bro-starter-pack.zip", "zip\n")
        self.c.commit("Add files via upload", web=True)
        self.c.write("docs/JOURNAL.md", as_the_handoff_wrote_it(read(JOURNAL)))
        os.remove(self.c.path("mon-bro-starter-pack.zip"))

    def tearDown(self):
        self.c.cleanup()

    def test_unpack_with_its_entry(self):
        self.c.touch_state()
        self.c.add_entry(entry(1))
        self.c.commit("docs: unpack the starter pack")
        code, err = self.c.check()
        self.assertEqual(code, 0, err)

    def test_unpack_without_an_entry(self):
        self.c.commit("docs: unpack the starter pack")
        code, err = self.c.check()
        self.assertEqual(code, 1, err)
        self.assertIn("1 commit(s) of its own but its log gained 0", err)

    def test_state_left_as_the_handoff_wrote_it(self):
        self.c.add_entry(entry(1))
        self.c.commit("docs: unpack the starter pack")
        code, err = self.c.check()
        self.assertEqual(code, 1, err)
        self.assertIn("\"Updated\" line didn't change", err)


# ---------------------------------------------------------------------------------------------
# The lanes' layout (ADR-037)

PORT = os.path.join(HERE, "journal_port.py")


def lane_file(lane, updated="2026-12-09 19:00 UTC, main", rows=("| T1 Server time decides | x | y | planned | |",)):
    return (f"# Journal: {lane}\n\n## 1. State\n\n**Updated:** {updated}\n\nWhere the lane is.\n\n"
            "## 2. Audit map\n\n| Rule | Enforced in | Tested by | Status | Notes |\n|---|---|---|---|---|\n"
            + "".join(r + "\n" for r in rows) +
            "\n## 4. Pull requests\n\n| PR | Branch | What it changed | Review findings | Evidence |\n"
            "|---|---|---|---|---|\n")


def entry_name(n, lane="api"):
    return f"docs/journal/log/{lane}/2026-12-06-{10 + n // 60:02d}{n % 60:02d}-{lane}-st0-slice.md"


class SplitClone(Clone):
    """A clone whose main already has the lanes' layout, with one entry file."""

    def __init__(self, split_main=True):
        super().__init__()
        if split_main:
            self.run("git", "checkout", "-q", "main")
            self.make_split()
            self.write(entry_name(0, "shared"), entry(0, "shared"))
            self.commit("split")
            self.run("git", "push", "-q", "origin", "HEAD:main")
            self.run("git", "fetch", "-q", "origin")
            self.run("git", "checkout", "-q", "-B", "feature", "origin/main")

    def make_split(self):
        for lane in ("shared", "api", "app", "web"):
            self.write(f"docs/journal/{lane}.md", lane_file(lane))

    def touch_lane(self, lane="api"):
        self.counter += 1
        text = read(self.path(f"docs/journal/{lane}.md"))
        text = re.sub(r"^\*\*Updated:\*\* .*$", f"**Updated:** 2026-12-09 {self.counter:02d}:00 UTC, {lane}/x",
                      text, count=1, flags=re.M)
        self.write(f"docs/journal/{lane}.md", text)

    def split_commit(self, n, lane="api", touch=True, **entry_options):
        self.write(f"src/{lane}-{n}.txt", f"{n}\n")
        if touch:
            self.touch_lane(lane)
        self.write(entry_name(n, lane), entry(n, lane, **entry_options))
        self.commit(f"{lane} commit {n}")


class BloblessSplitCheckoutTest(BloblessCheckoutTest):
    """The same with the lanes' layout: the log's files, all read by one git process, are fetched too."""

    kit = staticmethod(lambda: SplitClone())

    def test_a_good_branch_passes(self):
        self.c.split_commit(1)
        self.c.split_commit(2)
        code, err = self.blobless_check()
        self.assertEqual(code, 0, err)

    def test_a_changed_log_line_is_found(self):
        path = entry_name(0, "shared")
        self.c.write(path, read(self.c.path(path)).replace("3 tests passed", "4 tests passed"))
        self.c.split_commit(1)
        code, err = self.blobless_check()
        self.assertEqual(code, 1, err)
        self.assertIn("changed or deleted the entry file", err)

    def test_a_journal_it_cannot_fetch_fails_the_check(self):
        path = entry_name(0, "shared")
        self.c.write(path, read(self.c.path(path)).replace("3 tests passed", "4 tests passed"))
        self.c.split_commit(1)
        code, err = self.blobless_check(origin_gone=True, missing=path)
        self.assertEqual(code, 1, err)
        self.assertIn("git cat-file --batch", err)


class TextsAtTest(unittest.TestCase):
    """The log's files, read by one git process, are what `git show` answers for each."""

    def setUp(self):
        self.c = SplitClone()
        self.here = os.getcwd()
        os.chdir(self.c.work)

    def tearDown(self):
        os.chdir(self.here)
        self.c.cleanup()

    def test_each_file_is_read_whole(self):
        texts = {"a.md": "one line\n", "b/empty.md": "", "b/é.md": "« Payer » · 15\u202f000\nno end", "c d.md": "\n\n"}
        for path, text in texts.items():
            self.c.write(path, text)
        self.c.commit("files")
        self.assertEqual(journal_check.texts_at("HEAD", list(texts)), texts)

    def test_no_file_asks_nothing(self):
        self.assertEqual(journal_check.texts_at("HEAD", []), {})

    def test_a_file_that_is_not_there_fails(self):
        with self.assertRaisesRegex(RuntimeError, "nowhere.md"):
            journal_check.texts_at("HEAD", [entry_name(0, "shared"), "nowhere.md"])

    def test_a_revision_that_is_not_there_fails(self):
        with self.assertRaisesRegex(RuntimeError, "docs/JOURNAL.md"):
            journal_check.texts_at("0" * 40, ["docs/JOURNAL.md"])


class SplitLayoutTest(unittest.TestCase):
    def setUp(self):
        self.c = SplitClone()

    def tearDown(self):
        self.c.cleanup()

    def assertPasses(self, mode="--branch"):
        code, err = self.c.check(mode)
        self.assertEqual(code, 0, err)

    def assertFails(self, words, mode="--branch"):
        code, err = self.c.check(mode)
        self.assertEqual(code, 1, err)
        self.assertIn(words, err)

    def test_one_commit_one_entry_file(self):
        self.c.split_commit(1)
        self.assertPasses()
        self.assertPasses("--all")

    def test_two_lanes_never_touch_the_same_file(self):
        self.c.split_commit(1, "api")
        self.c.run("git", "checkout", "-q", "-b", "other", "origin/main")
        self.c.split_commit(2, "web")
        self.c.squash_merge("feature", "api (#1)")
        self.c.run("git", "checkout", "-q", "other")
        merged = self.c.run("git", "merge", "--no-edit", "origin/main", check=False)
        self.assertEqual(merged.returncode, 0, merged.stdout + merged.stderr)
        self.assertPasses()

    def test_entry_in_the_hub_fails(self):
        self.c.write("src/a.txt", "a\n")
        self.c.touch_lane("api")
        self.c.add_entry(entry(1, "api"), "api")
        self.c.commit("api commit in the hub")
        self.assertFails("each entry is its own file")

    def test_entry_file_changed_fails(self):
        path = entry_name(0, "shared")
        self.c.write(path, read(self.c.path(path)).replace("3 tests passed", "4 tests passed"))
        self.c.split_commit(1)
        self.assertFails("changed or deleted the entry file")

    def test_entry_file_deleted_fails(self):
        os.remove(self.c.path(entry_name(0, "shared")))
        self.c.split_commit(1)
        self.assertFails("was deleted")

    def test_lane_state_left_alone_fails(self):
        self.c.split_commit(1, touch=False)
        self.assertFails("didn't change")

    def test_other_lanes_file_doesnt_count(self):
        self.c.touch_lane("web")
        self.c.split_commit(1, "api", touch=False)
        self.assertFails("docs/journal/api.md didn't change")

    def test_commit_without_entry_fails(self):
        self.c.split_commit(1)
        self.c.write("src/b.txt", "b\n")
        self.c.touch_lane("api")
        self.c.commit("no entry")
        self.assertFails("2 commit(s) of its own but its log gained 1")

    def test_missing_field_fails(self):
        self.c.split_commit(1, drop="Next")
        self.assertFails("**Next:** is missing")

    def test_entry_in_the_wrong_folder_fails(self):
        self.c.write("src/a.txt", "a\n")
        self.c.touch_lane("api")
        self.c.write(entry_name(1, "web"), entry(1, "api"))
        self.c.commit("misfiled")
        self.assertFails("isn't the folder's")

    def test_file_name_must_match_heading_time(self):
        self.c.write("src/a.txt", "a\n")
        self.c.touch_lane("api")
        self.c.write("docs/journal/log/api/2026-12-06-0959-api-st0-slice.md", entry(1, "api"))
        self.c.commit("wrong time")
        self.assertFails("aren't the file name's")

    def test_file_name_must_carry_the_heading_branch(self):
        self.c.write("src/a.txt", "a\n")
        self.c.touch_lane("api")
        self.c.write("docs/journal/log/api/2026-12-06-1001-web-st0-slice.md", entry(1, "api"))
        self.c.commit("wrong branch")
        self.assertFails("the file name's branch isn't the heading's")

    def test_a_numbered_name_for_two_entries_in_one_minute(self):
        self.c.write("src/a.txt", "a\n")
        self.c.touch_lane("api")
        self.c.write("docs/journal/log/api/2026-12-06-1001-api-st0-slice-2.md", entry(1, "api"))
        self.c.commit("second in the minute")
        self.assertPasses()

    def test_two_entries_in_one_file_fail(self):
        self.c.write("src/a.txt", "a\n")
        self.c.touch_lane("api")
        self.c.write(entry_name(1, "api"), entry(1, "api") + entry(2, "api"))
        self.c.commit("two in one")
        self.assertFails("exactly one entry")

    def test_audit_row_deleted_from_lane_file_fails(self):
        path = "docs/journal/app.md"
        self.c.write(path, read(self.c.path(path)).replace("| T1 Server time decides | x | y | planned | |\n", ""))
        self.c.split_commit(1)
        self.assertFails("audit-map rows were deleted from docs/journal/app.md: T1")

    def test_ai_and_catalog_keys_survive_a_reworded_row(self):
        c = self.c
        path = "docs/journal/shared.md"
        rows = ("| AI-04 Validation | a | b | planned | |\n| CAT-03 Eligibility | a | b | planned | |\n"
                "| ai §7.2 Sessions | a | b | planned | |\n| cat §8.1 Mes produits | a | b | planned | |\n")
        text = read(c.path(path))
        anchor = "| T1 Server time decides | x | y | planned | |\n"
        self.assertIn(anchor, text)
        c.write(path, text.replace(anchor, anchor + rows))
        c.commit("rows on main")
        c.run("git", "push", "-q", "origin", "HEAD:main")
        c.run("git", "fetch", "-q", "origin")
        c.run("git", "checkout", "-q", "-B", "reword", "origin/main")
        text = read(c.path(path))
        for old, new in (("AI-04 Validation", "AI-04 Validation of model output"),
                         ("CAT-03 Eligibility", "CAT-03 Strict eligibility"),
                         ("ai §7.2 Sessions", "ai §7.2 Guided sessions"),
                         ("cat §8.1 Mes produits", "cat §8.1 Mes produits (Espace Pro)")):
            text = text.replace("| " + old + " |", "| " + new + " |")
        c.write(path, text)
        c.split_commit(1, "shared")
        self.assertPasses()
        text = read(c.path(path)).replace("| ai §7.2 Guided sessions |", "| ai §7.3 Guided sessions |")
        c.write(path, text)
        c.split_commit(2, "shared")
        self.assertFails("audit-map rows were deleted from docs/journal/shared.md: ai §7.2")

    def test_hub_log_stays_append_only(self):
        self.c.edit_journal("### 3.2 api lane\n", "### 3.2 the api lane\n")
        self.c.split_commit(1)
        self.assertFails("changed or removed an earlier log line")

    def test_branch_without_the_layout_fails(self):
        self.c.run("git", "checkout", "-q", "-B", "old", "origin/main~1")
        self.c.work_commit(1)
        self.c.run("git", "merge", "-q", "--no-edit", "-s", "ours", "origin/main")
        self.assertFails("is on main but not on this branch")

    def test_all_flags_a_bad_entry_file(self):
        self.c.write("docs/journal/log/api/notes.md", "hello\n")
        self.assertFails("an entry file is named", "--all")


class SplitMigrationTest(unittest.TestCase):
    def setUp(self):
        self.c = SplitClone(split_main=False)

    def tearDown(self):
        self.c.cleanup()

    def test_the_split_itself(self):
        self.c.make_split()
        self.c.touch_lane("shared")
        self.c.write(entry_name(1, "shared"), entry(1, "shared"))
        self.c.commit("split")
        code, err = self.c.check()
        self.assertEqual(code, 0, err)

    def test_a_branch_from_before_the_split_ports_its_entries(self):
        self.c.work_commit(1, "app")
        self.c.work_commit(2, "app")
        self.c.run("git", "checkout", "-q", "-b", "split", "origin/main")
        self.c.make_split()
        self.c.touch_lane("shared")
        self.c.write(entry_name(5, "shared"), entry(5, "shared"))
        hub = self.c.journal()
        start, end = hub.index("### 1.1 "), hub.index("## 2. Audit map")
        self.c.write("docs/JOURNAL.md", hub[:start] + "Each lane's state is in docs/journal/<lane>.md.\n\n" + hub[end:])
        self.c.commit("split")
        self.c.squash_merge("split", "split (#2)")
        self.c.run("git", "checkout", "-q", "feature")
        merged = self.c.run("git", "merge", "--no-commit", "origin/main", check=False)
        self.assertNotEqual(merged.returncode, 0, "the hub should conflict")
        ported = subprocess.run([sys.executable, "-I", PORT], cwd=self.c.path("docs"),
                                env=self.c.env, capture_output=True, text=True)
        self.assertEqual(ported.returncode, 0, ported.stderr)
        self.assertIn("docs/journal/log/app/", ported.stdout)
        self.assertIn("'## 1. State of the project'", ported.stdout)  # the state lines to carry
        self.c.touch_lane("app")
        self.c.run("git", "add", "-A")
        self.c.run("git", "commit", "-q", "--no-edit")
        code, err = self.c.check()
        self.assertEqual(code, 0, err)
        # and the moved entries can't be edited afterwards
        moved = sorted(os.listdir(self.c.path("docs/journal/log/app")))
        path = "docs/journal/log/app/" + moved[0]
        self.c.write(path, read(self.c.path(path)).replace("3 tests", "5 tests"))
        self.c.split_commit(9, "app")
        code, err = self.c.check()
        self.assertEqual(code, 1, err)

    def test_port_without_a_conflict(self):
        self.c.write("src/a.txt", "a\n")
        self.c.add_entry(entry(1, "app"), "app")
        self.c.commit("entry only")
        self.c.run("git", "checkout", "-q", "-b", "split", "origin/main")
        self.c.make_split()
        self.c.write(entry_name(5, "shared"), entry(5, "shared"))
        self.c.commit("split")
        self.c.squash_merge("split", "split (#2)")
        self.c.run("git", "checkout", "-q", "feature")
        self.c.run("git", "merge", "-q", "--no-commit", "origin/main")
        ported = subprocess.run([sys.executable, "-I", PORT], cwd=self.c.work, env=self.c.env,
                                capture_output=True, text=True)
        self.assertEqual(ported.returncode, 0, ported.stderr)
        self.c.touch_lane("app")
        self.c.run("git", "add", "-A")
        self.c.run("git", "commit", "-q", "--no-edit")
        code, err = self.c.check()
        self.assertEqual(code, 0, err)

    def test_an_entry_it_cant_name_changes_nothing(self):
        self.c.write("src/a.txt", "a\n")
        self.c.add_entry(entry(1, "app", heading="#### 2026-12-06 · app · app/x · PR none"), "app")
        self.c.commit("a malformed heading")
        self.c.run("git", "checkout", "-q", "-b", "split", "origin/main")
        self.c.make_split()
        self.c.write(entry_name(5, "shared"), entry(5, "shared"))
        self.c.commit("split")
        self.c.squash_merge("split", "split (#2)")
        self.c.run("git", "checkout", "-q", "feature")
        self.c.run("git", "merge", "-q", "--no-commit", "origin/main")
        before = self.c.journal()
        ported = subprocess.run([sys.executable, "-I", PORT], cwd=self.c.work, env=self.c.env,
                                capture_output=True, text=True)
        self.assertEqual(ported.returncode, 1)
        self.assertIn("Nothing was changed", ported.stderr)
        self.assertEqual(self.c.journal(), before)
        self.assertFalse(os.path.isdir(self.c.path("docs/journal/log/app")))

    def test_unported_branch_fails(self):
        self.c.work_commit(1, "app")
        self.c.run("git", "checkout", "-q", "-b", "split", "origin/main")
        self.c.make_split()
        self.c.touch_lane("shared")
        self.c.write(entry_name(5, "shared"), entry(5, "shared"))
        self.c.commit("split")
        self.c.squash_merge("split", "split (#2)")
        self.c.run("git", "checkout", "-q", "feature")
        self.c.run("git", "merge", "-q", "--no-edit", "origin/main")
        self.c.touch_lane("app")
        self.c.commit("state")
        code, err = self.c.check()
        self.assertEqual(code, 1, err)
        self.assertIn("journal_port.py", err)


if __name__ == "__main__":
    unittest.main(verbosity=1)
