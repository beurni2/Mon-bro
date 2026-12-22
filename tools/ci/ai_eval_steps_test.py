#!/usr/bin/env python3
"""Tests for tools/ci/ai_eval_steps.py. Run: python3 tools/ci/ai_eval_steps_test.py

The git cases run real git on a scratch bare repository that stands in for the server with its
`evidence` branch, as web_evidence_test.py's do.

CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import ai_eval_steps  # noqa: E402

SHA = "0123456789abcdef0123456789abcdef01234567"
RUN = "aev_0123456789abcdefghijkl"
SCORES = {"id": RUN, "askedAt": "2026-12-22T08:40:00.000Z", "scores": []}
NAME = f"2026-12-22-{RUN}"
URL = "https://example.invalid/run/1"


class Scratch(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = tmp.name
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        env.update(HOME=self.root, GIT_AUTHOR_NAME="Test", GIT_AUTHOR_EMAIL="test@example.invalid",
                   GIT_COMMITTER_NAME="Test", GIT_COMMITTER_EMAIL="test@example.invalid",
                   GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
        patched = mock.patch.dict(os.environ, env, clear=True)
        patched.start()
        self.addCleanup(patched.stop)
        self.source = os.path.join(self.root, "source")
        os.mkdir(self.source)
        self.write("report.md", "# AI evaluation\n\n- Run\n")
        self.write("scores.json", json.dumps(SCORES))

    def write(self, name, text, folder=None):
        path = os.path.join(folder or self.source, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)

    def sh(self, *args, cwd=None):
        return subprocess.run(args, cwd=cwd, check=True, capture_output=True, text=True).stdout


class Check(Scratch):
    def refused(self, words):
        with self.assertRaisesRegex(ValueError, words):
            ai_eval_steps.check(self.source)

    def test_the_two_files_name_the_run_s_folder(self):
        self.assertEqual(ai_eval_steps.check(self.source), NAME)

    def test_the_title_and_the_names_are_the_ones_the_script_writes(self):
        # So that a new title in the report fails here, not on the next run's push. The database's
        # evaluation-run.test.ts holds scores.json's fields.
        with open(os.path.join(ROOT, "services", "api", "src", "ai", "eval", "report.ts"), encoding="utf-8") as f:
            self.assertEqual(f.read().count(f'"{ai_eval_steps.TITLE.strip()}",'), 1)
        with open(os.path.join(ROOT, "tools", "ops", "src", "ai-eval.ts"), encoding="utf-8") as f:
            source = f.read()
        for name in (ai_eval_steps.REPORT, ai_eval_steps.SCORES):
            self.assertEqual(source.count(f'join(out, "{name}")'), 1)

    def test_another_file_or_a_missing_one_is_refused(self):
        self.write("notes.txt", "x")
        self.refused("found .'notes.txt', 'report.md', 'scores.json'.")
        os.remove(os.path.join(self.source, "notes.txt"))
        os.remove(os.path.join(self.source, "report.md"))
        self.refused("found .'scores.json'.")

    def test_a_link_a_folder_or_a_huge_file_is_refused(self):
        report = os.path.join(self.source, "report.md")
        os.remove(report)
        os.symlink("/etc/hostname", report)
        self.refused("report.md isn't a regular file")
        os.remove(report)
        os.mkdir(report)
        self.refused("report.md isn't a regular file")
        os.rmdir(report)
        self.write("report.md", "# AI evaluation\n" + "x" * ai_eval_steps.MAX_BYTES)
        self.refused("report.md isn't a regular file")

    def test_what_isn_t_a_report_or_a_run_is_refused(self):
        self.write("report.md", "# Something else\n")
        self.refused("doesn't begin as the report does")
        self.write("report.md", "# AI evaluation\n")
        for scores, words in (("[]", "isn't a run's scores"), ("{", "Expecting"),
                              (json.dumps({**SCORES, "scores": None}), "isn't a run's scores"),
                              (json.dumps({**SCORES, "id": "../../main"}), "names no run"),
                              (json.dumps({**SCORES, "id": f"{RUN}\n"}), "names no run"),
                              (json.dumps({**SCORES, "askedAt": None}), "names no run"),
                              (json.dumps({**SCORES, "askedAt": "2026-12-22/../x"}), "names no run")):
            with self.subTest(scores=scores):
                self.write("scores.json", scores)
                self.refused(words)


class Publish(Scratch):
    def setUp(self):
        super().setUp()
        self.remote = os.path.join(self.root, "remote.git")
        self.sh("git", "init", "-q", "--bare", self.remote)
        self.sh("git", "config", "uploadpack.allowFilter", "true", cwd=self.remote)
        seed = os.path.join(self.root, "seed")
        self.sh("git", "init", "-q", "-b", "evidence", seed)
        self.write("gates/gate-a/gate-a.pdf", "a report\n", folder=seed)
        self.write("gates/gate-b/ai/2026-12-21-aev_before/report.md", "another run\n", folder=seed)
        self.sh("git", "add", "-A", cwd=seed)
        self.sh("git", "commit", "-q", "-m", "seed", cwd=seed)
        self.sh("git", "push", "-q", self.remote, "evidence", cwd=seed)

    def publish(self):
        with contextlib.redirect_stdout(io.StringIO()):
            return ai_eval_steps.publish(self.source, self.remote, SHA, URL)

    def files(self):
        return self.sh("git", "ls-tree", "-r", "--name-only", "evidence", cwd=self.remote).split()

    def show(self, path):
        return self.sh("git", "show", f"evidence:{path}", cwd=self.remote)

    def test_a_run_s_folder_joins_the_others_and_is_replaced_by_itself_alone(self):
        self.assertEqual(self.publish(), 0)
        folder = f"gates/gate-b/ai/{NAME}"
        expected = ["gates/gate-a/gate-a.pdf", "gates/gate-b/ai/2026-12-21-aev_before/report.md",
                    f"{folder}/README.md", f"{folder}/report.md", f"{folder}/scores.json"]
        self.assertEqual(sorted(self.files()), sorted(expected))
        self.assertIn(URL, self.show(f"{folder}/README.md"))
        self.assertIn("`0123456`", self.show(f"{folder}/README.md"))
        self.write("report.md", "# AI evaluation\n\nagain\n")
        self.assertEqual(self.publish(), 0)
        self.assertEqual(sorted(self.files()), sorted(expected))
        self.assertIn("again", self.show(f"{folder}/report.md"))
        log = self.sh("git", "log", "--format=%an|%s", "-1", "evidence", cwd=self.remote).strip()
        self.assertEqual(log, f"github-actions[bot]|main 0123456: AI evaluation {NAME}")


class Main(Scratch):
    ENV = {"GITHUB_SERVER_URL": "https://github.com", "GITHUB_REPOSITORY": "o/r", "GITHUB_REF": "refs/heads/main",
           "GITHUB_SHA": SHA, "GITHUB_RUN_ID": "7", "GITHUB_TOKEN": "t"}

    def main(self, pushed=0, **env):
        out = io.StringIO()
        with mock.patch.object(ai_eval_steps.evidence, "push", return_value=pushed) as push, \
                contextlib.redirect_stdout(out):
            code = ai_eval_steps.main(["publish", "--source", self.source], env={**self.ENV, **env})
        return code, push, out.getvalue()

    def test_it_pushes_to_the_repository_with_the_job_s_token(self):
        code, push, _ = self.main()
        self.assertEqual(code, 0)
        self.assertEqual(push.call_args.args[:3], (self.source, "https://github.com/o/r.git", f"gates/gate-b/ai/{NAME}"))
        self.assertEqual(push.call_args.kwargs["token"], "t")
        self.assertIn("https://github.com/o/r/actions/runs/7", push.call_args.kwargs["readme_text"])

    def test_a_push_that_failed_fails_the_job(self):
        self.assertEqual(self.main(pushed=1)[0], 1)

    def test_another_branch_or_a_bad_folder_publishes_nothing(self):
        code, push, out = self.main(GITHUB_REF="refs/heads/api/x")
        self.assertEqual((code, push.called), (1, False))
        self.assertIn("publishes only main's runs", out)
        self.write("scores.json", "[]")
        code, push, out = self.main()
        self.assertEqual((code, push.called), (1, False))
        self.assertIn("nothing published: scores.json isn't a run's scores", out)


if __name__ == "__main__":
    unittest.main()
