#!/usr/bin/env python3
"""Tests for tools/ci/web_evidence.py. Run: python3 tools/ci/web_evidence_test.py

The git cases run real git on scratch repositories: a bare one, which allows filtered fetches like
GitHub, stands in for the server with its `evidence` branch. A race is staged by letting another
clone push between the publish's fetch and its push. Contact sheets are stubbed, except in one case
that runs ImageMagick when the machine has it (GitHub's runner has none outside the `web` workflow's
sheets job: docs/LIMITATIONS.md).

CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import contextlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ci_steps  # noqa: E402
import web_evidence  # noqa: E402

SHA = "0123456789abcdef0123456789abcdef01234567"
PNG = web_evidence.PNG + b"rest"
JPEG = web_evidence.JPEG + b"rest"


def clean_env(home):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(HOME=home, GIT_AUTHOR_NAME="Test", GIT_AUTHOR_EMAIL="test@example.invalid",
               GIT_COMMITTER_NAME="Test", GIT_COMMITTER_EMAIL="test@example.invalid",
               GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
    return env


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as out:
        out.write(data)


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
        write(os.path.join(repo, path), text.encode())
        self.sh("git", "add", path, cwd=repo)
        self.sh("git", "commit", "-q", "-m", path, cwd=repo)
        return self.sh("git", "rev-parse", "HEAD", cwd=repo).strip()


class Workflow(unittest.TestCase):
    """The workflow's trigger and permissions agree with this script."""

    def web_yml(self):
        with open(os.path.join(os.path.dirname(os.path.dirname(HERE)), ".github", "workflows", "web.yml"),
                  encoding="utf-8") as f:
            return f.read()

    def paths(self):
        text = self.web_yml()
        block = text[text.index("    paths:\n") + len("    paths:\n"):text.index("  workflow_dispatch:")]
        return [line.strip()[2:] for line in block.splitlines()]

    def test_every_path_the_script_reads_triggers_the_workflow(self):
        wanted = [d + "/**" for d in web_evidence.APPS.values()]
        wanted += [p + "**" if p.endswith("/") else p for p in web_evidence.SHARED]
        self.assertEqual(sorted(self.paths()), sorted(wanted))

    def test_only_the_publish_job_may_write(self):
        text = self.web_yml()
        self.assertEqual(text.count("contents: write"), 1)
        self.assertGreater(text.index("contents: write"), text.index("\n  publish:\n"))
        self.assertIn("permissions: {}", text)
        before_publish = text[:text.index("\n  publish:\n")]
        self.assertIn("contents: read", before_publish)
        self.assertNotIn(": write", before_publish)
        self.assertNotIn("secrets.", text)

    def test_the_publish_job_installs_and_reads_nothing_from_the_workspace(self):
        text = self.web_yml()
        publish = text[text.index("\n  publish:\n"):]
        for word in ("setup-node", "ci_steps.py", "pnpm", "apt-get", "imagemagick", "run: |"):
            self.assertNotIn(word, publish, word)
        self.assertIn("sparse-checkout: tools/ci", publish)
        self.assertEqual(publish.count("run: "), 1)

    def test_each_job_waits_for_the_one_before_and_nothing_runs_despite_a_failure(self):
        text = self.web_yml()
        jobs = [(job, "".join(re.findall(r"^    needs: (.*)$", body, re.M))) for job, body in
                re.findall(r"^  ([\w-]+):\n((?:    .*\n|\n)*)", text[text.index("\njobs:\n"):] + "\n", re.M)]
        self.assertEqual(jobs, [("parts", ""), ("shots", "parts"), ("sheets", "[parts, shots]"), ("publish", "sheets")])
        self.assertEqual(re.findall(r"^ +if: .*$", text, re.M), ["        if: failure()"], "a job runs only when those before it passed")
        self.assertNotIn("continue-on-error", text)

    def test_every_part_has_a_job_and_the_sheets_know_which_there_were(self):
        text = self.web_yml()
        shots = text[text.index("\n  shots:\n"):text.index("\n  sheets:\n")]
        self.assertIn("      matrix:\n        include: ${{ fromJSON(needs.parts.outputs.parts) }}\n", shots)
        self.assertIn("      fail-fast: false", shots)
        self.assertIn("          APP: ${{ matrix.app }}\n          PART: ${{ matrix.part }}\n", shots)
        self.assertIn('shoot --app "$APP" --part "$PART"', shots)
        self.assertIn("          name: web-part-${{ matrix.app }}-${{ matrix.part }}\n", shots)
        sheets = text[text.index("\n  sheets:\n"):text.index("\n  publish:\n")]
        self.assertIn("          PARTS: ${{ needs.parts.outputs.parts }}\n", sheets)
        self.assertIn("          pattern: web-part-*\n", sheets)


class TouchedApps(unittest.TestCase):
    def test_an_app_alone(self):
        self.assertEqual(web_evidence.touched_apps(["apps/studio/app/page.tsx"]), ["studio"])
        self.assertEqual(web_evidence.touched_apps(["apps/site/strings/buyer.json", "docs/JOURNAL.md"]), ["site"])

    def test_shared_paths_touch_both(self):
        for path in ("packages/domain/src/format.ts", ".github/workflows/web.yml", "tools/ci/web_evidence.py",
                     "pnpm-lock.yaml", "package.json", "tools/ci/toolchain.py"):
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
        self.assertEqual(web_evidence.evidence_path("gatesx/a", SHA), "gatesx/a/0123456/web")

    def test_refuses_what_could_leave_its_folder(self):
        for branch in ("../main", "web/../x", "/abs", "a//b", "a b", "evidence", "x/", ".", "a/./b", "ü",
                       "gates", "gates/x", "a/.git", ".hidden", "-rf", "web/-x"):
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

    def apps(self, before, head, branch="web/x", event="push"):
        return web_evidence.apps_for_run(event, branch, before, head, cwd=self.repo)

    def test_a_branch_compares_with_where_it_left_main_not_with_the_last_push(self):
        # The run for `first` may have been cancelled: the head's run still shoots both apps.
        first = self.commit(self.repo, "apps/studio/a.ts")
        head = self.commit(self.repo, "apps/site/b.ts")
        self.assertEqual(web_evidence.diff_base("web/x", first, head, cwd=self.repo), self.main)
        self.assertEqual(self.apps(first, head), ["site", "studio"])

    def test_a_merge_of_main_brings_nothing_in(self):
        mine = self.commit(self.repo, "apps/studio/a.ts")
        self.sh("git", "switch", "-q", "main", cwd=self.repo)
        later = self.commit(self.repo, "apps/site/b.ts")
        self.sh("git", "update-ref", "refs/remotes/origin/main", later, cwd=self.repo)
        self.sh("git", "switch", "-q", "web/x", cwd=self.repo)
        self.sh("git", "merge", "-q", "--no-edit", "main", cwd=self.repo)
        head = self.sh("git", "rev-parse", "HEAD", cwd=self.repo).strip()
        self.assertEqual(self.apps(mine, head), ["studio"])

    def test_a_new_branch_compares_with_main(self):
        self.commit(self.repo, "apps/site/a.ts")
        head = self.commit(self.repo, "apps/site/b.ts")
        self.assertEqual(self.apps(web_evidence.ZERO, head), ["site"])

    def test_main_compares_with_the_commit_before_the_push(self):
        self.sh("git", "switch", "-q", "main", cwd=self.repo)
        first = self.commit(self.repo, "apps/site/a.ts")
        head = self.commit(self.repo, "apps/studio/b.ts")
        self.sh("git", "update-ref", "refs/remotes/origin/main", head, cwd=self.repo)
        self.assertEqual(self.apps(first, head, branch="main"), ["studio"])
        self.assertEqual(self.apps("f" * 40, head, branch="main"), ["site", "studio"], "a before the clone lacks")
        self.assertEqual(self.apps(web_evidence.ZERO, head, branch="main"), ["site", "studio"])

    def test_by_hand_shoots_everything(self):
        head = self.commit(self.repo, "apps/studio/b.ts")
        self.assertEqual(self.apps("", head, event="workflow_dispatch"), ["site", "studio"])

    def test_no_main_shoots_everything(self):
        self.sh("git", "update-ref", "-d", "refs/remotes/origin/main", cwd=self.repo)
        head = self.commit(self.repo, "apps/studio/b.ts")
        self.assertIsNone(web_evidence.diff_base("web/x", "", head, cwd=self.repo))
        self.assertEqual(self.apps("", head), ["site", "studio"])


def run_folder(root):
    """A folder as `shoot` makes it."""
    source = os.path.join(root, "shots")
    for app, names in {"studio": ["S01-bureau-390.png", "S01-bureau-1280.png"], "site": ["site-accueil-390.png"]}.items():
        for name in names:
            write(os.path.join(source, app, name), PNG)
        write(os.path.join(source, f"contact-{app}-390.jpg"), JPEG)
    return source


class Check(Scratch):
    def setUp(self):
        super().setUp()
        self.source = run_folder(self.root)

    def test_what_shoot_makes_passes(self):
        shots, sheets = web_evidence.check(self.source)
        self.assertEqual(shots, {"site": ["site-accueil-390.png"],
                                 "studio": ["S01-bureau-1280.png", "S01-bureau-390.png"]})
        self.assertEqual(sheets, ["contact-site-390.jpg", "contact-studio-390.jpg"])

    def test_refuses_anything_else(self):
        cases = {
            "an image that is not a PNG": ("studio/S01-x-390.png", b"<svg xmlns='http://www.w3.org/2000/svg'/>"),
            "an odd name": ("studio/S01 x;390.png", PNG),
            "a hidden name": ("studio/.x-390.png", PNG),
            "a dash-led name": ("studio/-rf.png", PNG),
            "another kind of file": ("studio/notes.txt", b"x"),
            "a folder in an app's folder": ("studio/d.png/a-390.png", PNG),
            "a README": ("README.md", b"# free text"),
            "a sheet that is not a JPEG": ("contact-site-1280.jpg", PNG),
            "a sheet for no app": ("contact-other-390.jpg", JPEG),
            "a page for no app": ("contact-other-1280-p1.jpg", JPEG),
            "a page numbered 0": ("contact-site-1280-p0.jpg", JPEG),
            "a page without its letter": ("contact-site-1280-2.jpg", JPEG),
            "another folder": ("other/a-390.png", PNG),
            "a stray file": ("index.html", b"x"),
            "a file too big": ("studio/S01-big-390.png", PNG + b"0" * web_evidence.MAX_BYTES),
        }
        for label, (path, data) in cases.items():
            with self.subTest(label):
                source = os.path.join(self.root, label.replace(" ", "-"))
                shutil.copytree(self.source, source)
                write(os.path.join(source, path), data)
                with self.assertRaises(ValueError):
                    web_evidence.check(source)

    def test_takes_a_width_s_pages_in_order(self):
        for page in ("p2", "p10", "p1"):
            write(os.path.join(self.source, f"contact-studio-1280-{page}.jpg"), JPEG)
        _, sheets = web_evidence.check(self.source)
        self.assertEqual(sheets, ["contact-site-390.jpg", "contact-studio-1280-p1.jpg", "contact-studio-1280-p2.jpg",
                                  "contact-studio-1280-p10.jpg", "contact-studio-390.jpg"])

    def test_refuses_a_sheet_for_an_app_without_screenshots(self):
        shutil.rmtree(os.path.join(self.source, "studio"))
        with self.assertRaises(ValueError):
            web_evidence.check(self.source)

    def test_refuses_a_link_to_a_real_png(self):
        outside = os.path.join(self.root, "outside")
        write(os.path.join(outside, "S01-lien-390.png"), PNG)
        os.symlink(os.path.join(outside, "S01-lien-390.png"), os.path.join(self.source, "studio", "S01-lien-390.png"))
        with self.assertRaises(ValueError):
            web_evidence.check(self.source)

    def test_refuses_an_app_folder_that_is_a_link(self):
        moved = os.path.join(self.root, "elsewhere")
        shutil.move(os.path.join(self.source, "studio"), moved)
        os.symlink(moved, os.path.join(self.source, "studio"))
        with self.assertRaises(ValueError):
            web_evidence.check(self.source)

    def test_refuses_no_app(self):
        empty = os.path.join(self.root, "empty")
        os.makedirs(empty)
        with self.assertRaises(ValueError):
            web_evidence.check(empty)


class Publish(Scratch):
    def setUp(self):
        super().setUp()
        self.remote = os.path.join(self.root, "remote.git")
        self.sh("git", "init", "-q", "--bare", self.remote)
        self.sh("git", "config", "uploadpack.allowFilter", "true", cwd=self.remote)
        seed = os.path.join(self.root, "seed")
        self.sh("git", "init", "-q", "-b", "evidence", seed)
        self.commit(seed, "README.md", "evidence\n")
        self.commit(seed, "main/abcdef0/app/shot.png", "older evidence\n")
        self.sh("git", "push", "-q", self.remote, "evidence", cwd=seed)
        self.source = run_folder(self.root)
        self.waits = []
        self.real_git = web_evidence.git

    def tearDown(self):
        web_evidence.git = self.real_git
        super().tearDown()

    def run_publish(self, **kwargs):
        return web_evidence.publish(self.source, self.remote, "web/st0-web-ci", SHA, "https://example.invalid/run/1",
                                    wait=self.waits.append, **kwargs)

    def evidence(self):
        clone = os.path.join(self.root, f"clone{len(os.listdir(self.root))}")
        self.sh("git", "clone", "-q", "--branch", "evidence", self.remote, clone)
        return clone

    def spy(self, before):
        """Wraps git: before(args, cwd) runs ahead of each git command the publish runs."""
        def git(*args, **kwargs):
            before(args, kwargs.get("cwd"))
            return self.real_git(*args, **kwargs)
        web_evidence.git = git

    def test_one_commit_with_the_run_folder(self):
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
        self.assertIn("`contact-site-390.jpg`: a contact sheet.", text)
        log = self.sh("git", "log", "--format=%an|%s", "-3", cwd=clone).splitlines()
        self.assertEqual(log, ["github-actions[bot]|web/st0-web-ci 0123456: web screenshots (site, studio)",
                               "Test|main/abcdef0/app/shot.png", "Test|README.md"])
        self.assertTrue(os.path.isfile(os.path.join(clone, "README.md")), "the branch's own files stay")
        self.assertTrue(os.path.isfile(os.path.join(clone, "main/abcdef0/app/shot.png")), "older evidence stays")

    def test_only_the_run_folder_is_checked_out(self):
        seen = {}

        def before(args, cwd):
            if args[0] == "commit":
                seen["files"] = sorted(os.listdir(cwd))
                seen["index"] = self.real_git("ls-files", cwd=cwd).stdout.split()
                seen["shallow"] = self.real_git("rev-parse", "--is-shallow-repository", cwd=cwd).stdout.strip()
                seen["filter"] = self.real_git("config", "remote.origin.partialclonefilter", cwd=cwd).stdout.strip()
        self.spy(before)
        self.assertEqual(self.run_publish(), 0)
        self.assertEqual(seen["files"], [".git", "web"])
        self.assertIn("main/abcdef0/app/shot.png", seen["index"])
        self.assertEqual((seen["shallow"], seen["filter"]), ("true", "blob:none"))

    def test_the_same_run_again_changes_nothing(self):
        self.assertEqual(self.run_publish(), 0)
        before = self.sh("git", "rev-parse", "evidence", cwd=self.remote)
        self.assertEqual(self.run_publish(), 0)
        self.assertEqual(self.sh("git", "rev-parse", "evidence", cwd=self.remote), before)

    def test_a_push_refused_because_evidence_moved_starts_again_without_forcing(self):
        # Another run pushes between this publish's fetch and its first push. A forced push would
        # succeed at once and erase the other run's commit.
        other = os.path.join(self.root, "other")
        self.sh("git", "clone", "-q", "--branch", "evidence", self.remote, other)
        pushes = []

        def before(args, cwd):
            if args[0] == "push":
                pushes.append(args)
                if len(pushes) == 1:
                    self.commit(other, "web/other/abcdef0/web/README.md")
                    self.sh("git", "push", "-q", "origin", "evidence", cwd=other)
        self.spy(before)
        self.assertEqual(self.run_publish(), 0)
        self.assertEqual(len(pushes), 2)
        self.assertEqual(self.waits, [1])
        clone = self.evidence()
        self.assertTrue(os.path.isfile(os.path.join(clone, "web/other/abcdef0/web/README.md")))
        self.assertTrue(os.path.isfile(os.path.join(clone, "web/st0-web-ci/0123456/web/README.md")))
        subjects = self.sh("git", "log", "--format=%s", cwd=clone)
        self.assertIn("web/other/abcdef0/web/README.md", subjects)

    def test_a_failed_fetch_is_tried_again(self):
        fetches = []

        def before(args, cwd):
            if args[0] == "fetch":
                fetches.append(args)
                if len(fetches) == 1:
                    self.sh("git", "remote", "set-url", "origin", os.path.join(self.root, "nowhere.git"), cwd=cwd)
                else:
                    self.sh("git", "remote", "set-url", "origin", self.remote, cwd=cwd)
        self.spy(before)
        self.assertEqual(self.run_publish(), 0)
        self.assertEqual((len(fetches), self.waits), (2, [1]))

    def test_every_push_refused_fails_without_waiting_at_the_end(self):
        hook = os.path.join(self.remote, "hooks", "pre-receive")
        with open(hook, "w", encoding="utf-8") as out:
            out.write("#!/bin/sh\necho 'refused by the rules' >&2\nexit 1\n")
        os.chmod(hook, 0o755)
        printed = io.StringIO()
        with contextlib.redirect_stdout(printed):
            self.assertEqual(self.run_publish(attempts=3), 1)
        self.assertEqual(self.waits, [1, 2])
        self.assertIn("refused by the rules", printed.getvalue(), "the reason is printed")

    def test_a_folder_shoot_did_not_make_is_refused_before_any_git(self):
        write(os.path.join(self.source, "studio", "S01-x-390.png"), b"GIF89a")
        self.spy(lambda args, cwd: self.fail(f"git {args[0]} ran"))
        with self.assertRaises(ValueError):
            self.run_publish()


class Auth(unittest.TestCase):
    def test_the_token_goes_in_git_config_variables_only(self):
        env = web_evidence.auth_env("secret-token", base={})
        self.assertEqual(env["GIT_CONFIG_COUNT"], "1")
        self.assertEqual(env["GIT_CONFIG_KEY_0"], "http.https://github.com/.extraheader")
        self.assertTrue(env["GIT_CONFIG_VALUE_0"].startswith("AUTHORIZATION: basic "))
        self.assertNotIn("secret-token", env["GIT_CONFIG_VALUE_0"])
        self.assertEqual(web_evidence.auth_env(None, base={}),
                         {"GIT_TERMINAL_PROMPT": "0", "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"})

    def test_entries_already_there_stay(self):
        base = {"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "url.x.insteadOf", "GIT_CONFIG_VALUE_0": "y"}
        env = web_evidence.auth_env("t", base=base)
        self.assertEqual((env["GIT_CONFIG_COUNT"], env["GIT_CONFIG_KEY_0"], env["GIT_CONFIG_VALUE_0"]),
                         ("2", "url.x.insteadOf", "y"))
        self.assertEqual(env["GIT_CONFIG_KEY_1"], "http.https://github.com/.extraheader")


class Main(unittest.TestCase):
    ENV = {"GITHUB_SERVER_URL": "https://github.com", "GITHUB_REPOSITORY": "o/r", "GITHUB_REF_NAME": "web/x",
           "GITHUB_REF": "refs/heads/web/x", "GITHUB_REF_TYPE": "branch", "GITHUB_SHA": SHA,
           "GITHUB_RUN_ID": "7", "GITHUB_TOKEN": "t", "GITHUB_EVENT_NAME": "push", "BEFORE": web_evidence.ZERO}

    def setUp(self):
        self.saved = (dict(os.environ), web_evidence.publish, web_evidence.shoot, web_evidence.join, web_evidence.apps_for_run)
        self.calls = []
        web_evidence.publish = lambda *a, **k: self.calls.append(("publish", a, k)) or 0
        web_evidence.shoot = lambda *a, **k: self.calls.append(("shoot", a, k)) or 0
        web_evidence.join = lambda *a, **k: self.calls.append(("join", a, k)) or 0
        web_evidence.apps_for_run = lambda *a, **k: self.calls.append(("apps", a, k)) or ["studio"]

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.saved[0])
        web_evidence.publish, web_evidence.shoot, web_evidence.join, web_evidence.apps_for_run = self.saved[1:]

    def main(self, argv, **env):
        os.environ.clear()
        os.environ.update({**self.ENV, **env})
        return web_evidence.main(argv)

    def test_publish_takes_the_branch_name_the_commit_and_the_run(self):
        self.assertEqual(self.main(["publish", "--source", "/s"]), 0)
        self.assertEqual(self.calls, [("publish", ("/s", "https://github.com/o/r.git", "web/x", SHA,
                                                   "https://github.com/o/r/actions/runs/7"), {"token": "t"})])

    def test_parts_takes_the_event_the_branch_and_the_push_and_writes_the_jobs_to_run(self):
        with tempfile.TemporaryDirectory() as folder, contextlib.redirect_stdout(io.StringIO()):
            output = os.path.join(folder, "output")
            write(output, b"before=1\n")
            self.assertEqual(self.main(["parts"], GITHUB_OUTPUT=output), 0)
            with open(output, encoding="utf-8") as f:
                before, line = f.read().splitlines()
        self.assertEqual(self.calls, [("apps", ("push", "web/x", web_evidence.ZERO, SHA), {})])
        self.assertEqual(before, "before=1")
        self.assertEqual(json.loads(line.removeprefix("parts=")), web_evidence.parts_of(["studio"]))

    def test_shoot_takes_an_app_and_a_part(self):
        self.assertEqual(self.main(["shoot", "--app", "studio", "--part", "3", "--out", "/o"]), 0)
        self.assertEqual(self.calls, [("shoot", ("/o", "studio", 3), {})])

    def test_join_takes_the_parts_there_were(self):
        self.assertEqual(self.main(["join", "--source", "/s", "--out", "/o"], PARTS='[{"app":"site","part":1}]'), 0)
        self.assertEqual(self.calls, [("join", ("/s", "/o", [{"app": "site", "part": 1}]), {})])

    def test_a_tag_is_refused(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(self.main(["publish", "--source", "/s"], GITHUB_REF_TYPE="tag", GITHUB_REF_NAME="main"), 1)
        self.assertEqual(self.calls, [])


def stub_sheets(folder, app):
    name = f"contact-{app}-390.jpg"
    write(os.path.join(folder, name), JPEG)
    return [name]


class PartsOf(unittest.TestCase):
    def test_the_parts_are_ci_s_own(self):
        self.assertEqual(sorted(web_evidence.APPS.values()), sorted(ci_steps.PARTS["web-smoke"]))
        parts = web_evidence.parts_of(["site", "studio"])
        self.assertEqual([(p["app"], p["part"]) for p in parts],
                         [(app, n) for app in ("site", "studio")
                          for n in range(1, ci_steps.PARTS["web-smoke"][web_evidence.APPS[app]] + 1)])

    def test_an_app_the_branch_left_alone_has_no_job(self):
        self.assertEqual({p["app"] for p in web_evidence.parts_of(["site"])}, {"site"})


def ran(app, part, of, tests, these):
    """What a part says it ran, as ci_steps.py `part` writes it."""
    return json.dumps({"step": "web-smoke", "package": web_evidence.APPS[app], "part": part, "of": of,
                       "tests": len(tests), "digest": ci_steps.digest_of(map(ci_steps.key_of, tests)),
                       "ran": sorted(map(ci_steps.key_of, these))})


class SmokePart(unittest.TestCase):
    """`smoke_part` runs `ci`'s own step, and hands on what it says it ran."""

    def smoke(self, code, text=""):
        calls = []

        def part(steps, step, package, number):
            calls.append((step, package, number))
            if text:
                with open(steps.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
                    f.write(text)
            return code
        with mock.patch.object(ci_steps.Steps, "part", part):
            return web_evidence.smoke_part("studio", 2), calls

    def test_a_part_that_passed(self):
        self.assertEqual(self.smoke(0, 'part={"part":2}\n'), ((0, '{"part":2}\n'), [("web-smoke", "apps/studio", 2)]))

    def test_a_part_that_failed(self):
        self.assertEqual(self.smoke(1)[0], (1, None))


class Shoot(Scratch):
    def setUp(self):
        super().setUp()
        self.out = os.path.join(self.root, "out")
        self.calls = []
        self.cwd = os.getcwd()
        os.chdir(self.root)

    def tearDown(self):
        os.chdir(self.cwd)
        super().tearDown()

    def shoot(self, code=0, shot=PNG):
        def smoke(app, part):
            self.calls.append((app, part))
            for width in ("320", "390") if shot is not None else ():
                write(os.path.join("apps", app, "screens", f"{app}-state-{width}.png"), shot)
            return code, "what ran" if code == 0 else None
        with contextlib.redirect_stdout(io.StringIO()):
            return web_evidence.shoot(self.out, "studio", 2, smoke=smoke)

    def test_a_part_s_screenshots_and_what_it_ran(self):
        self.assertEqual(self.shoot(), 0)
        self.assertEqual(self.calls, [("studio", 2)])
        self.assertEqual(os.listdir(self.out), ["studio-2"])
        self.assertEqual(sorted(os.listdir("out/studio-2")), ["part.json", "screens"])
        self.assertEqual(sorted(os.listdir("out/studio-2/screens")), ["studio-state-320.png", "studio-state-390.png"])
        with open("out/studio-2/part.json", encoding="utf-8") as f:
            self.assertEqual(f.read(), "what ran")

    def test_a_part_that_failed_leaves_nothing_to_put_together(self):
        self.assertEqual(self.shoot(code=1), 1)
        self.assertFalse(os.path.exists(self.out))

    def test_a_screenshot_that_is_not_a_png_fails(self):
        with self.assertRaises(ValueError):
            self.shoot(shot=b"GIF89a")

    def test_a_part_whose_tests_take_no_screenshot_still_says_what_it_ran(self):
        self.assertEqual(self.shoot(shot=None), 0)
        self.assertEqual(os.listdir("out/studio-2/screens"), [])


class Join(Scratch):
    """The parts of a run put back together: every test and every screenshot once, or nothing."""

    TESTS = "abcde"

    def setUp(self):
        super().setUp()
        self.source, self.out = os.path.join(self.root, "parts"), os.path.join(self.root, "out")
        patcher = mock.patch.object(ci_steps, "PARTS", {"db-tests": {"tests": 2},
                                                        "web-smoke": {"apps/site": 1, "apps/studio": 2}})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.wanted = web_evidence.parts_of(["site", "studio"])
        self.part("site", 1, 1, "xy", "xy", "W01-ouvert-390.png")
        self.part("studio", 1, 2, self.TESTS, "ab", "S01-zones-390.png", "S01-zones-1280.png")
        self.part("studio", 2, 2, self.TESTS, "cde", "S02-fiches-390.png")

    def part(self, app, part, of, tests, these, *shots):
        folder = os.path.join(self.source, f"{app}-{part}")
        shutil.rmtree(folder, ignore_errors=True)
        write(os.path.join(folder, "part.json"), ran(app, part, of, tests, these).encode())
        for shot in shots:  # an artifact holds no empty folder
            write(os.path.join(folder, "screens", shot), PNG + f"{app}-{part}".encode())

    def join(self, wanted=None):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = web_evidence.join(self.source, self.out, self.wanted if wanted is None else wanted, sheets=stub_sheets)
        return code, out.getvalue()

    def refused(self, message, wanted=None):
        code, out = self.join(wanted)
        self.assertEqual(code, 1, out)
        self.assertIn(message, out)
        self.assertFalse(os.path.exists(self.out), "nothing to publish")

    def test_builds_the_run_folder_publish_accepts(self):
        self.assertEqual(self.join()[0], 0)
        self.assertEqual(web_evidence.check(self.out), (
            {"site": ["W01-ouvert-390.png"],
             "studio": ["S01-zones-1280.png", "S01-zones-390.png", "S02-fiches-390.png"]},
            ["contact-site-390.jpg", "contact-studio-390.jpg"]))

    def test_only_the_touched_apps_parts_are_wanted(self):
        shutil.rmtree(os.path.join(self.source, "site-1"))
        self.assertEqual(self.join(web_evidence.parts_of(["studio"]))[0], 0)
        self.assertEqual(sorted(os.listdir(self.out)), ["contact-studio-390.jpg", "studio"])

    def test_a_part_with_no_screenshot_is_taken_when_its_app_has_some(self):
        self.part("studio", 2, 2, self.TESTS, "cde")
        self.assertEqual(self.join()[0], 0)

    def test_a_part_missing(self):
        shutil.rmtree(os.path.join(self.source, "studio-2"))
        self.refused("the parts here are site-1, studio-1, not site-1, studio-1, studio-2")

    def test_a_part_nobody_asked_for(self):
        self.refused("not studio-1, studio-2", web_evidence.parts_of(["studio"]))

    def test_no_part_wanted(self):
        shutil.rmtree(self.source)
        os.makedirs(self.source)
        self.refused("the parts here are none, not any", [])

    def test_a_test_nobody_ran(self):
        self.part("studio", 2, 2, self.TESTS, "cd", "S02-fiches-390.png")
        self.refused("web-smoke: its parts ran 4 test(s)")

    def test_a_part_under_another_s_name(self):
        self.part("studio", 2, 2, self.TESTS, "ab", "S02-fiches-390.png")
        self.refused("(2 different) of 5")

    def test_a_split_that_isn_t_ci_s(self):
        for part, these in ((1, "ab"), (2, "cde")):
            self.part("studio", part, 3, self.TESTS, these, f"S0{part}-390.png")
        self.refused("apps/studio's web-smoke: not each of its 2 part(s) once")

    def test_a_part_that_doesn_t_say_what_it_ran(self):
        write(os.path.join(self.source, "studio-2", "part.json"), b"")
        self.refused("not each of its 2 part(s) once")

    def test_an_app_with_no_screenshot(self):
        self.part("site", 1, 1, "xy", "xy")
        self.refused("site's smoke tests wrote no screenshot")

    def test_two_parts_with_one_screenshot_s_name(self):
        self.part("studio", 2, 2, self.TESTS, "cde", "S01-zones-390.png")
        self.refused("studio's S01-zones-390.png was taken by two parts")

    def test_a_screenshot_that_is_not_a_png(self):
        write(os.path.join(self.source, "studio-2", "screens", "S02-fiches-390.png"), b"GIF89a")
        with self.assertRaises(ValueError):
            self.join()
        self.assertFalse(os.path.exists(self.out))


def png_header(path, width, height):
    """A file that starts as a PNG of this size would: all `png_size` reads."""
    with open(path, "wb") as f:
        f.write(web_evidence.PNG + (13).to_bytes(4, "big") + b"IHDR"
                + width.to_bytes(4, "big") + height.to_bytes(4, "big"))


class Pages(Scratch):
    def shots(self, *sizes):
        paths = []
        for index, (width, height) in enumerate(sizes):
            path = os.path.join(self.root, f"s{index}.png")
            png_header(path, width, height)
            paths.append(path)
        return paths

    def test_one_page_when_every_row_fits(self):
        shots = self.shots(*[(390, 400)] * 12)
        self.assertEqual(web_evidence.pages(shots, 6, budget=1000), [shots])

    def test_rows_add_up_to_where_a_page_ends(self):
        # Tiles of 440: two rows of two fit under 1000, a third row doesn't.
        shots = self.shots(*[(390, 400)] * 5)
        self.assertEqual(web_evidence.pages(shots, 2, budget=1000), [shots[:4], shots[4:]])
        # A row is as tall as its tallest tile: 440 then 640 is over 1000, so the 600 starts a page.
        mixed = self.shots((390, 400), (390, 400), (390, 600), (390, 400))
        self.assertEqual(web_evidence.pages(mixed, 2, budget=1000), [mixed[:2], mixed[2:]])
        # Short rows don't count as tall ones: 440 + 140 + 340 fits under 1000.
        rows = self.shots((390, 400), (390, 400), (390, 100), (390, 100), (390, 300), (390, 300))
        self.assertEqual(web_evidence.pages(rows, 2, budget=1000), [rows])

    def test_scales_to_the_sheet_s_width(self):
        # 1280 x 2000 at 640 wide is a tile of 1000 + 40: one row a page under 1100.
        shots = self.shots(*[(1280, 2000)] * 4)
        self.assertEqual(web_evidence.pages(shots, 3, 640, budget=1100), [shots[:3], shots[3:]])

    def test_scaled_tiles_are_all_as_tall_as_the_tallest(self):
        # Two rows of 140 fit under 1500; a 1040 makes both rows 1040 (2080), so it starts a page,
        # where rows of their own height (140 + 1040) would have fitted.
        shots = self.shots(*[(1280, 200)] * 5, (1280, 2000))
        self.assertEqual(web_evidence.pages(shots, 3, 640, budget=1500), [shots[:5], shots[5:]])
        self.assertEqual(web_evidence.sheet_height([140, 140, 140, 140, 140, 1040], 3, True), 2080)
        self.assertEqual(web_evidence.sheet_height([140, 140, 140, 140, 140, 1040], 3, False), 1180)

    def test_a_shot_taller_than_the_budget_has_a_page_of_its_own(self):
        shots = self.shots((390, 400), (390, 5000), (390, 400))
        self.assertEqual(web_evidence.pages(shots, 6, budget=1000), [[shots[0]], [shots[1]], [shots[2]]])

    def test_refuses_a_shot_no_sheet_can_hold(self):
        for size, columns, scaled in (((390, 40000), 6, None), ((6000, 400), 6, None), ((40000, 400), 3, 640)):
            with self.subTest(size=size):
                with self.assertRaises(ValueError):
                    web_evidence.pages(self.shots(size), columns, scaled)
        # Wide at 1280 is scaled to 640 before it's tiled: three columns fit.
        self.assertEqual(len(web_evidence.pages(self.shots((20000, 400)), 3, 640)), 1)

    def test_refuses_anything_but_a_png(self):
        path = os.path.join(self.root, "x.png")
        with open(path, "wb") as f:
            f.write(b"GIF89a" + b"\0" * 30)
        with self.assertRaises(ValueError):
            web_evidence.png_size(path)
        png_header(path, 0, 10)
        with self.assertRaises(ValueError):
            web_evidence.png_size(path)
        with open(path, "wb") as f:
            f.write(web_evidence.PNG + (12).to_bytes(4, "big") + b"IHDR" + b"\0\0\0\x0a" * 2)
        with self.assertRaises(ValueError):
            web_evidence.png_size(path)

    def test_a_page_s_name_is_a_sheet_s_name(self):
        for name in ("contact-studio-1280-p1.jpg", "contact-studio-390-200-p12.jpg", "contact-site-320.jpg"):
            self.assertTrue(web_evidence.SHEET.fullmatch(name), name)
        for name in ("contact-studio-1280-p0.jpg", "contact-studio-1280-p.jpg", "contact-studio-1280-2.jpg",
                     "contact-studio-1280-p100.jpg", "contact-other-390-p1.jpg"):
            self.assertFalse(web_evidence.SHEET.fullmatch(name), name)


@unittest.skipUnless(shutil.which("montage") and shutil.which("convert"), "ImageMagick is not installed")
class Sheets(Scratch):
    def test_one_labelled_sheet_per_width(self):
        folder = os.path.join(self.root, "run")
        os.makedirs(os.path.join(folder, "site"))
        for name, size in (("a-390.png", "390x300"), ("b-390.png", "390x500"), ("a-1280.png", "1280x400")):
            self.sh("convert", "-size", size, "xc:#cccccc", os.path.join(folder, "site", name))
        made = web_evidence.contact_sheets(folder, "site")
        self.assertEqual(made, ["contact-site-1280.jpg", "contact-site-390.jpg"])
        for name in made:
            with open(os.path.join(folder, name), "rb") as f:
                self.assertEqual(f.read(3), web_evidence.JPEG)
        # The labels add a row under each tile: the sheet is taller than its tallest image plus margins.
        height = int(self.sh("identify", "-format", "%h", os.path.join(folder, "contact-site-390.jpg")))
        self.assertGreater(height, 500 + 16)

    def test_a_sheet_too_tall_is_cut_into_pages_each_under_the_budget(self):
        # Seven 1280-wide shots 1000 high: tiles of 500 + 40 at 640 wide, three a row; a budget of
        # 1100 holds two rows, so six shots, then one on a second page.
        folder = os.path.join(self.root, "run")
        os.makedirs(os.path.join(folder, "site"))
        for index in range(7):
            self.sh("convert", "-size", "1280x1000", "xc:#cccccc", os.path.join(folder, "site", f"s{index}-1280.png"))
        made = web_evidence.contact_sheets(folder, "site", budget=1100)
        self.assertEqual(made, ["contact-site-1280-p1.jpg", "contact-site-1280-p2.jpg"])
        for name in made:
            self.assertTrue(web_evidence.SHEET.fullmatch(name), name)
            height = int(self.sh("identify", "-format", "%h", os.path.join(folder, name)))
            self.assertLessEqual(height, 1100)
        # Two rows on the first page, one on the second.
        first, second = (int(self.sh("identify", "-format", "%h", os.path.join(folder, name))) for name in made)
        self.assertGreater(first, second + 500)

    def test_reads_each_screenshot_as_a_png_only(self):
        # A GIF named like a screenshot: ImageMagick would read it by its content without `png:`.
        folder = os.path.join(self.root, "run")
        os.makedirs(os.path.join(folder, "site"))
        self.sh("convert", "-size", "10x10", "xc:red", "gif:" + os.path.join(folder, "site", "a-390.png"))
        # The header's check refuses it first...
        with self.assertRaises(ValueError):
            web_evidence.contact_sheets(folder, "site")
        # ...and past that check, `png:` still does.
        with mock.patch.object(web_evidence, "png_size", return_value=(10, 10)):
            with self.assertRaises(subprocess.CalledProcessError):
                web_evidence.contact_sheets(folder, "site")


if __name__ == "__main__":
    unittest.main()
