#!/usr/bin/env python3
"""Tests for tools/ci/web_evidence.py. Run: python3 tools/ci/web_evidence_test.py

The git cases run real git on scratch repositories: a bare one stands in for GitHub, with its
`evidence` branch, and a pre-receive hook refuses a push when a case needs `evidence` to move under
the publish. Contact sheets are stubbed: GitHub's runner has no ImageMagick outside the publish job
(docs/LIMITATIONS.md).

CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import web_evidence  # noqa: E402

SHA = "0123456789abcdef0123456789abcdef01234567"


def clean_env(home):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(HOME=home, GIT_AUTHOR_NAME="Test", GIT_AUTHOR_EMAIL="test@example.invalid",
               GIT_COMMITTER_NAME="Test", GIT_COMMITTER_EMAIL="test@example.invalid",
               GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
    return env


class Scratch(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = self.tmp.name
        self.saved = dict(os.environ)
        os.environ.clear()
        os.environ.update(clean_env(self.root))

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.saved)
        self.tmp.cleanup()

    def sh(self, *args, cwd=None):
        return subprocess.run(args, cwd=cwd, check=True, capture_output=True, text=True).stdout

    def commit(self, repo, path, text="x"):
        full = os.path.join(repo, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as out:
            out.write(text)
        self.sh("git", "add", path, cwd=repo)
        self.sh("git", "commit", "-q", "-m", path, cwd=repo)
        return self.sh("git", "rev-parse", "HEAD", cwd=repo).strip()


class Workflow(unittest.TestCase):
    """The workflow's trigger and permissions agree with this script."""

    def web_yml(self):
        with open(os.path.join(os.path.dirname(os.path.dirname(HERE)), ".github", "workflows", "web.yml"),
                  encoding="utf-8") as f:
            return f.read()

    def test_every_path_the_script_reads_triggers_the_workflow(self):
        text = self.web_yml()
        paths = text[text.index("    paths:\n"):text.index("  workflow_dispatch:")]
        wanted = [d + "/**" for d in web_evidence.APPS.values()]
        wanted += [p + "**" if p.endswith("/") else p for p in web_evidence.SHARED]
        for path in wanted:
            self.assertIn(f"      - {path}\n", paths, path)

    def test_only_the_publish_job_may_write(self):
        text = self.web_yml()
        self.assertEqual(text.count("contents: write"), 1)
        self.assertGreater(text.index("contents: write"), text.index("\n  publish:\n"))
        self.assertIn("permissions: {}", text)
        shots = text[text.index("\n  shots:\n"):text.index("\n  publish:\n")]
        self.assertIn("contents: read", shots)
        self.assertNotIn("secrets.", text)


class TouchedApps(unittest.TestCase):
    def test_an_app_alone(self):
        self.assertEqual(web_evidence.touched_apps(["apps/studio/app/page.tsx"]), ["studio"])
        self.assertEqual(web_evidence.touched_apps(["apps/site/strings/buyer.json", "docs/JOURNAL.md"]), ["site"])

    def test_shared_paths_touch_both(self):
        for path in ("packages/domain/src/format.ts", ".github/workflows/web.yml", "tools/ci/web_evidence.py"):
            self.assertEqual(web_evidence.touched_apps([path, "apps/site/x.ts"]), ["site", "studio"], path)

    def test_nothing_known_means_both(self):
        self.assertEqual(web_evidence.touched_apps([]), ["site", "studio"])
        self.assertEqual(web_evidence.touched_apps(["docs/JOURNAL.md"]), ["site", "studio"])

    def test_a_lookalike_folder_is_not_the_app(self):
        self.assertEqual(web_evidence.touched_apps(["apps/studio-old/x.ts"]), ["site", "studio"])


class EvidencePath(unittest.TestCase):
    def test_a_branch_and_its_short_sha(self):
        self.assertEqual(web_evidence.evidence_path("web/st0-web-ci", SHA), "web/st0-web-ci/0123456/web")
        self.assertEqual(web_evidence.evidence_path("main", SHA), "main/0123456/web")

    def test_refuses_what_could_leave_its_folder(self):
        for branch in ("../main", "web/../x", "/abs", "a//b", "a b", "evidence", "x/", ".", "a/./b", "ü"):
            with self.assertRaises(ValueError, msg=branch):
                web_evidence.evidence_path(branch, SHA)
        with self.assertRaises(ValueError):
            web_evidence.evidence_path("main", "HEAD")


class States(unittest.TestCase):
    def test_each_state_once_whatever_its_widths(self):
        files = ["S01-bureau-1280.png", "S01-bureau-390.png", "S01-bureau-390-200.png", "S01-bureau-320.png",
                 "S01-connexion-code-390.png", "site-accueil-1280.png"]
        self.assertEqual(web_evidence.states(files), ["S01-bureau", "S01-connexion-code", "site-accueil"])


class Base(Scratch):
    def setUp(self):
        super().setUp()
        self.repo = os.path.join(self.root, "repo")
        self.sh("git", "init", "-q", "-b", "main", self.repo)
        self.main = self.commit(self.repo, "README.md")
        self.sh("git", "update-ref", "refs/remotes/origin/main", self.main, cwd=self.repo)
        self.sh("git", "switch", "-q", "-c", "web/x", cwd=self.repo)

    def test_the_commit_before_the_push(self):
        first = self.commit(self.repo, "apps/site/a.ts")
        head = self.commit(self.repo, "apps/studio/b.ts")
        self.assertEqual(web_evidence.diff_base(first, head, cwd=self.repo), first)
        self.assertEqual(web_evidence.apps_for_run("push", first, head, cwd=self.repo), ["studio"])

    def test_a_new_branch_compares_with_where_it_left_main(self):
        self.commit(self.repo, "apps/site/a.ts")
        head = self.commit(self.repo, "apps/site/b.ts")
        self.assertEqual(web_evidence.diff_base(web_evidence.ZERO, head, cwd=self.repo), self.main)
        self.assertEqual(web_evidence.apps_for_run("push", web_evidence.ZERO, head, cwd=self.repo), ["site"])

    def test_a_before_the_clone_lacks_falls_back_to_main(self):
        head = self.commit(self.repo, "apps/studio/b.ts")
        self.assertEqual(web_evidence.diff_base("f" * 40, head, cwd=self.repo), self.main)

    def test_by_hand_shoots_everything(self):
        head = self.commit(self.repo, "apps/studio/b.ts")
        self.assertEqual(web_evidence.apps_for_run("workflow_dispatch", "", head, cwd=self.repo), ["site", "studio"])

    def test_no_main_and_no_before_shoots_everything(self):
        self.sh("git", "update-ref", "-d", "refs/remotes/origin/main", cwd=self.repo)
        head = self.commit(self.repo, "apps/studio/b.ts")
        self.assertIsNone(web_evidence.diff_base("", head, cwd=self.repo))
        self.assertEqual(web_evidence.apps_for_run("push", "", head, cwd=self.repo), ["site", "studio"])


def stub_sheets(folder, app):
    name = f"contact-{app}-390.jpg"
    with open(os.path.join(folder, name), "w", encoding="utf-8") as out:
        out.write("sheet")
    return [name]


class Publish(Scratch):
    def setUp(self):
        super().setUp()
        self.remote = os.path.join(self.root, "remote.git")
        self.sh("git", "init", "-q", "--bare", self.remote)
        seed = os.path.join(self.root, "seed")
        self.sh("git", "init", "-q", "-b", "evidence", seed)
        self.commit(seed, "README.md", "evidence\n")
        self.sh("git", "push", "-q", self.remote, "evidence", cwd=seed)
        self.source = os.path.join(self.root, "shots")
        for app, names in {"studio": ["S01-bureau-390.png", "S01-bureau-1280.png"], "site": ["site-accueil-390.png"]}.items():
            os.makedirs(os.path.join(self.source, app))
            for name in names:
                with open(os.path.join(self.source, app, name), "wb") as out:
                    out.write(name.encode())
        self.waits = []

    def run_publish(self, **kwargs):
        return web_evidence.publish(self.source, self.remote, "web/st0-web-ci", SHA, "https://example.invalid/run/1",
                                    sheets=stub_sheets, wait=self.waits.append, **kwargs)

    def evidence(self):
        clone = os.path.join(self.root, f"clone{len(os.listdir(self.root))}")
        self.sh("git", "clone", "-q", "--branch", "evidence", self.remote, clone)
        return clone

    def test_one_commit_with_the_shots_the_sheets_and_a_readme(self):
        self.assertEqual(self.run_publish(), 0)
        clone = self.evidence()
        folder = os.path.join(clone, "web/st0-web-ci/0123456/web")
        self.assertEqual(sorted(os.listdir(folder)),
                         ["README.md", "contact-site-390.jpg", "contact-studio-390.jpg", "site", "studio"])
        self.assertEqual(sorted(os.listdir(os.path.join(folder, "studio"))), ["S01-bureau-1280.png", "S01-bureau-390.png"])
        with open(os.path.join(folder, "README.md"), encoding="utf-8") as f:
            text = f.read()
        self.assertIn("`studio/`: 2 screenshots of 1 states.", text)
        self.assertIn("https://example.invalid/run/1", text)
        log = self.sh("git", "log", "--format=%an|%s", "-2", cwd=clone).splitlines()
        self.assertEqual(log[0], "github-actions[bot]|web/st0-web-ci 0123456: web screenshots (site, studio)")
        self.assertTrue(os.path.isfile(os.path.join(clone, "README.md")), "the branch's own files stay")

    def test_the_same_shots_again_change_nothing(self):
        self.assertEqual(self.run_publish(), 0)
        before = self.sh("git", "rev-parse", "evidence", cwd=self.remote)
        self.assertEqual(self.run_publish(), 0)
        self.assertEqual(self.sh("git", "rev-parse", "evidence", cwd=self.remote), before)

    def test_a_refused_push_starts_again_from_the_new_tip_without_forcing(self):
        # The first push is refused, and meanwhile another run puts its own folder on evidence.
        other = os.path.join(self.root, "other")
        self.sh("git", "clone", "-q", "--branch", "evidence", self.remote, other)
        marker = os.path.join(self.root, "refused-once")
        hook = os.path.join(self.remote, "hooks", "pre-receive")
        with open(hook, "w", encoding="utf-8") as out:
            out.write(f"#!/bin/sh\nif [ ! -e '{marker}' ]; then touch '{marker}'; exit 1; fi\nexit 0\n")
        os.chmod(hook, 0o755)

        def wait(seconds):
            self.waits.append(seconds)
            self.commit(other, "web/other/abcdef0/web/README.md")
            self.sh("git", "push", "-q", "origin", "evidence", cwd=other)

        result = web_evidence.publish(self.source, self.remote, "web/st0-web-ci", SHA, "https://example.invalid/run/1",
                                      sheets=stub_sheets, wait=wait)
        self.assertEqual(result, 0)
        self.assertEqual(self.waits, [1])
        clone = self.evidence()
        self.assertTrue(os.path.isfile(os.path.join(clone, "web/other/abcdef0/web/README.md")))
        self.assertTrue(os.path.isfile(os.path.join(clone, "web/st0-web-ci/0123456/web/README.md")))
        # The other run's commit is still in the history: nothing was forced over it.
        subjects = self.sh("git", "log", "--format=%s", cwd=clone)
        self.assertIn("web/other/abcdef0/web/README.md", subjects)

    def test_every_push_refused_fails(self):
        hook = os.path.join(self.remote, "hooks", "pre-receive")
        with open(hook, "w", encoding="utf-8") as out:
            out.write("#!/bin/sh\nexit 1\n")
        os.chmod(hook, 0o755)
        self.assertEqual(self.run_publish(attempts=3), 1)
        self.assertEqual(self.waits, [1, 2, 4])

    def test_no_shots_is_an_error(self):
        empty = os.path.join(self.root, "empty")
        os.makedirs(empty)
        with self.assertRaises(ValueError):
            web_evidence.publish(empty, self.remote, "main", SHA, "u", sheets=stub_sheets, wait=self.waits.append)


class Auth(unittest.TestCase):
    def test_the_token_goes_in_git_config_variables_only(self):
        env = web_evidence.auth_env("secret-token", base={})
        self.assertEqual(env["GIT_CONFIG_COUNT"], "1")
        self.assertEqual(env["GIT_CONFIG_KEY_0"], "http.https://github.com/.extraheader")
        self.assertTrue(env["GIT_CONFIG_VALUE_0"].startswith("AUTHORIZATION: basic "))
        self.assertNotIn("secret-token", env["GIT_CONFIG_VALUE_0"])
        self.assertEqual(web_evidence.auth_env(None, base={}), {"GIT_TERMINAL_PROMPT": "0"})

    def test_entries_already_there_stay(self):
        base = {"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "url.x.insteadOf", "GIT_CONFIG_VALUE_0": "y"}
        env = web_evidence.auth_env("t", base=base)
        self.assertEqual((env["GIT_CONFIG_COUNT"], env["GIT_CONFIG_KEY_0"], env["GIT_CONFIG_VALUE_0"]),
                         ("2", "url.x.insteadOf", "y"))
        self.assertEqual(env["GIT_CONFIG_KEY_1"], "http.https://github.com/.extraheader")


class Shoot(Scratch):
    def test_runs_each_touched_apps_smoke_tests_and_keeps_their_shots(self):
        repo = os.path.join(self.root, "repo")
        self.sh("git", "init", "-q", "-b", "main", repo)
        main = self.commit(repo, "README.md")
        self.sh("git", "update-ref", "refs/remotes/origin/main", main, cwd=repo)
        head = self.commit(repo, "apps/studio/app/page.tsx")
        calls = []

        def run(command):
            calls.append(command)
            os.makedirs(os.path.join(repo, "apps/studio/screens"), exist_ok=True)
            with open(os.path.join(repo, "apps/studio/screens/S01-bureau-390.png"), "wb") as out:
                out.write(b"png")
            return subprocess.CompletedProcess(command, 0)

        out = os.path.join(self.root, "out")
        cwd = os.getcwd()
        os.chdir(repo)
        try:
            self.assertEqual(web_evidence.shoot(out, "push", web_evidence.ZERO, head, run=run), 0)
        finally:
            os.chdir(cwd)
        self.assertEqual(calls, [["pnpm", "--filter", "./apps/studio", "run", "test:smoke"]])
        self.assertEqual(os.listdir(os.path.join(out, "studio")), ["S01-bureau-390.png"])

    def test_failing_smoke_tests_fail(self):
        repo = os.path.join(self.root, "repo")
        self.sh("git", "init", "-q", "-b", "main", repo)
        head = self.commit(repo, "README.md")
        cwd = os.getcwd()
        os.chdir(repo)
        try:
            result = web_evidence.shoot(os.path.join(self.root, "out"), "workflow_dispatch", "", head,
                                        run=lambda c: subprocess.CompletedProcess(c, 1))
        finally:
            os.chdir(cwd)
        self.assertEqual(result, 1)


if __name__ == "__main__":
    unittest.main()
