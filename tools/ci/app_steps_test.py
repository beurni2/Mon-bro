#!/usr/bin/env python3
"""Tests for tools/ci/app_steps.py. Run: python3 tools/ci/app_steps_test.py

Commands that need a runner (adb, Maestro, Gradle, Expo, EAS) are stubbed by a fake `run` that
records each command and acts as the tool would on files. The git cases run real git on scratch
repositories, a bare one standing in for GitHub with its `evidence` branch. The contact sheets run
ImageMagick when the machine has it (GitHub's runner has none outside the `app` workflow's sheets job).

CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import contextlib
import glob
import http.client
import inspect
import io
import json
import os
import re
import shutil
import socket
import ssl
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from unittest import mock
import zipfile
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import app_steps  # noqa: E402
import web_evidence  # noqa: E402

SHA = "0123456789abcdef0123456789abcdef01234567"
def png(width=1170, height=2532):
    """A PNG's signature and header, enough for `web_evidence.png_size`, filler, then its IEND chunk
    (`app_steps.whole_png`)."""
    return (web_evidence.PNG + (13).to_bytes(4, "big") + b"IHDR" + width.to_bytes(4, "big")
            + height.to_bytes(4, "big") + b"rest" + app_steps.PNG_END)


PNG = png()
JPEG = web_evidence.JPEG + b"rest"
PROJECT = "11111111-2222-4333-8444-555555555555"
GROUP = "66666666-7777-4888-9999-aaaaaaaaaaaa"
CONFIG = {"name": "Mon Bro", "slug": "mon-bro", "scheme": "monbro", "sdkVersion": "58.0.0",
          "runtimeVersion": {"policy": "sdkVersion"}, "android": {"package": "com.monbro.app"}}


def write(path, data):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "wb") as out:
        out.write(data if isinstance(data, bytes) else data.encode())


def done(code=0, out="", err=""):
    return SimpleNamespace(returncode=code, stdout=out, stderr=err)


def clean_env(home):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(HOME=home, GIT_AUTHOR_NAME="Test", GIT_AUTHOR_EMAIL="test@example.invalid",
               GIT_COMMITTER_NAME="Test", GIT_COMMITTER_EMAIL="test@example.invalid",
               GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
    return env


TYPES_ALONE = re.compile(r"""\b(?:import|export)\s+type\s+(?!from\b|,)[^"'`;]*?\bfrom\s*(?:"[^"\n]*"|'[^'\n]*')""")


def ships(code, package):
    """What `code` takes from `package` (a folder of packages/), by its own name or by its path, once
    `import type … from` and `export type … from` are taken out: those leave nothing in the build,
    and any other import, export, `import()` or `require` may."""
    return re.findall(rf"""\b(?:from|import|require(?:\.resolve)?)\s*\(?\s*["'`]([^"'`\n]*(?:@monbro|packages)/{re.escape(package)}(?:/[^"'`\n]*)?)["'`]""",
                      TYPES_ALONE.sub("", code))


def loads_reference(code):
    """The files under design/reference/ that `code` loads: an import, an export's `from`, `import()` or `require`,
    whole folders (`require.context`) among them."""
    return re.findall(r"""\b(?:from|import|require(?:\.resolve|\.context)?)\s*\(?\s*["'`]([^"'`\n]*design/reference/[^"'`\n]*)["'`]""", code)


def shipped_code(root):
    """Each code file of a folder that a build of the app may read, with its text: not its tests."""
    for folder, inner, files in os.walk(os.path.join(ROOT, root)):
        inner[:] = [name for name in inner if name not in ("node_modules", "tests", "android", "ios", "dist", ".expo")]
        for name in files:
            if re.search(r"\.[cm]?[jt]sx?$", name) and ".test." not in name:
                path = os.path.join(folder, name)
                with open(path, encoding="utf-8") as f:
                    yield path, f.read()


class Scratch(unittest.TestCase):
    """A scratch folder as the working directory, with git's environment cleaned."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = os.path.realpath(self.tmp.name)
        self.saved_env = dict(os.environ)
        self.saved_cwd = os.getcwd()
        os.environ.clear()
        os.environ.update(clean_env(self.root))
        self.work = os.path.join(self.root, "repo")
        os.makedirs(self.work)
        os.chdir(self.work)

    def tearDown(self):
        os.chdir(self.saved_cwd)
        os.environ.clear()
        os.environ.update(self.saved_env)
        self.tmp.cleanup()

    def sh(self, *args, cwd=None):
        return subprocess.run(args, cwd=cwd, check=True, capture_output=True, text=True).stdout

    def commit(self, repo, path, text="x"):
        write(os.path.join(repo, path), text)
        self.sh("git", "add", path, cwd=repo)
        self.sh("git", "commit", "-q", "-m", path, cwd=repo)
        return self.sh("git", "rev-parse", "HEAD", cwd=repo).strip()


class Workflows(unittest.TestCase):
    """The workflow files agree with this script, and keep secrets and writes where they belong."""

    def read(self, name):
        with open(os.path.join(ROOT, ".github", "workflows", name), encoding="utf-8") as f:
            return f.read()

    def jobs(self, text):
        """Each job's text, by name."""
        body = text[text.index("\njobs:\n") + len("\njobs:\n"):]
        parts = re.split(r"^  ([a-z-]+):\n", body, flags=re.M)
        return {parts[i]: parts[i + 1] for i in range(1, len(parts), 2)}

    def test_app_runs_on_every_path_the_script_reads_and_by_hand(self):
        text = self.read("app.yml")
        block = text[text.index("    paths:\n") + len("    paths:\n"):text.index("  workflow_dispatch:")]
        self.assertEqual([line.strip()[2:].strip('"') for line in block.splitlines() if line.strip()[0] != "#"],
                         list(app_steps.TRIGGERS))
        self.assertIn("    branches-ignore:\n      - evidence\n", text)

    # ADR-075: a change to a shared package starts `app` only when the app ships that package. So the app
    # and the packages it ships take nothing but types, which the build erases, from any other.
    def test_the_app_ships_only_packages_that_start_its_run(self):
        def manifest(folder):
            with open(os.path.join(ROOT, folder, "package.json"), encoding="utf-8") as f:
                return json.load(f)
        packages = sorted(os.listdir(os.path.join(ROOT, "packages")))
        self.assertEqual([manifest(f"packages/{name}")["name"] for name in packages], [f"@monbro/{name}" for name in packages])
        shipped, left = set(), [app_steps.APP]
        while left:  # the app's own dependencies, and theirs
            for name in manifest(left.pop()).get("dependencies", {}):
                package = name.removeprefix("@monbro/")
                if package in packages and package not in shipped:
                    shipped.add(package)
                    left.append(f"packages/{package}")
        self.assertEqual({f"packages/{package}/**" for package in shipped},
                         {path for path in app_steps.TRIGGERS if path.startswith("packages/")})
        others = [package for package in packages if package not in shipped]
        self.assertIn("contracts", others)  # what the rule is about
        for root in (app_steps.APP, *sorted(f"packages/{package}" for package in shipped)):
            read = 0
            for path, code in shipped_code(root):
                read += 1
                for package in others:
                    self.assertEqual(ships(code, package), [], f"{path}: import only its types, or "
                                     f"add packages/{package} to the app's dependencies, to TRIGGERS and to app.yml's paths")
            self.assertGreater(read, 0, root)

    # A frame brought in or replaced starts no run, since only the side-by-sides read it (ADR-075, amended).
    # The app names those files in comments and as the Lab's `reference`s (states.json, each of which
    # `ci` looks for: lab.test.ts), and never loads one.
    def test_the_app_ships_nothing_of_the_design_references(self):
        self.assertEqual([path for path in app_steps.TRIGGERS if "design/" in path], [])
        for name in ("app.json", "package.json", "metro.config.js"):
            with open(os.path.join(ROOT, app_steps.APP, name), encoding="utf-8") as f:
                self.assertNotIn("design/reference", f.read(), name)
        for root in (app_steps.APP, *(path.removesuffix("/**") for path in app_steps.TRIGGERS if path.startswith("packages/"))):
            read = 0
            for path, code in shipped_code(root):
                read += 1
                self.assertEqual(loads_reference(code), [], f"{path}: copy the file into the app's assets, or add "
                                 "design/reference to TRIGGERS and to app.yml's paths")
            self.assertGreater(read, 0, root)

    def test_what_counts_as_loading_a_reference(self):
        for code in ("// design/reference/brand/logos/x.svg, drawn here", "// each state's row in `design/reference/INVENTORY.md`.",
                     'export const SOURCE = "design/reference/brand/tokens/mon_bro.json";'):
            self.assertEqual(loads_reference(code), [], code)
        for code in ('const a = require("../../../design/reference/screens/B01.png");',
                     "import a from '../../../../design/reference/brand/a.json';", "await import(`../design/reference/a.ts`)",
                     'require.context("../../../design/reference/screens", true)'):
            self.assertEqual(len(loads_reference(code)), 1, code)

    def test_what_counts_as_shipping_a_package(self):
        for code in ('import type { A } from "@monbro/contracts";', "import type {\n  A,\n  B,\n} from '@monbro/contracts';",
                     'export type { A } from "@monbro/contracts";', 'import type * as c from "@monbro/contracts";',
                     'import type A from "../../../packages/contracts/src/index.ts";',
                     "// the contract's own (`packages/contracts/src/common.ts`)", 'import { a } from "@monbro/domain";',
                     'import { a } from "@monbro/contracts-kit";'):
            self.assertEqual(ships(code, "contracts"), [], code)
        for code in ('import { a } from "@monbro/contracts";', 'import { type A, b } from "@monbro/contracts";',
                     'import type { A } from "x";\nimport { b } from "@monbro/contracts/src/fixtures";',
                     'import {\n  // the client\'s own; see below\n  a,\n} from "@monbro/contracts";',
                     'import type, { b } from "@monbro/contracts";', 'import type from "@monbro/contracts";',
                     'import "@monbro/contracts";', 'export { a } from "@monbro/contracts";', "export * from '@monbro/contracts';",
                     'import { a } from "../../../packages/contracts/src/index.ts";', "await import(`@monbro/contracts`);",
                     'require("@monbro/contracts");', 'require.resolve("@monbro/contracts/openapi.json");'):
            self.assertEqual(len(ships(code, "contracts")), 1, code)

    def test_the_emulator_step_has_time_for_the_largest_lab(self):
        text = self.read("app.yml")
        step = text[text.index("      - name: the Lab's states on the emulator\n"):]
        minutes = int(re.search(r"timeout-minutes: (\d+)", step).group(1))
        n = max(len(app_steps.part_of(range(app_steps.MAX_STATES), part)) for part in range(1, app_steps.PARTS + 1))
        settle = app_steps.SETTLE_LIMIT + 2  # its last look gets at least 1 s, then a 1 s wait
        # One part of one display a job: the slowest display's.
        worst = (2 * app_steps.TOOL_TIMEOUT + settle + app_steps.ADB_TIMEOUT + app_steps.INSTALL_TIMEOUT
                 + max((len(app_steps.display(v)) + 1) * app_steps.ADB_TIMEOUT + app_steps.DEMO_TIMEOUT
                       + app_steps.display_timeout(n) + 4 * app_steps.DIAGNOSE_TIMEOUT for v in app_steps.VARIANTS)
                 + len(app_steps.RESET) * app_steps.ADB_TIMEOUT)
        boot = 5 * 60  # the emulator ready in about 1.3 minutes on GitHub (run 47933369346)
        self.assertLessEqual(worst + boot, minutes * 60)
        self.assertGreater(worst + boot, (minutes - 10) * 60)  # and not much more than it needs
        # The first flow and MORE_FLOWS after it, 70 states apart at worst, cover the largest part.
        self.assertGreaterEqual((app_steps.MORE_FLOWS + 1) * 70, n)
        self.assertEqual(len(app_steps.ORDINALS), app_steps.MORE_FLOWS)

    def test_app_preview_runs_only_by_hand(self):
        text = self.read("app-preview.yml")
        on = text[text.index("\non:\n"):text.index("\npermissions:")]
        self.assertEqual(on.strip(), "on:\n  workflow_dispatch:")

    def test_only_the_publish_jobs_may_write(self):
        for name in ("app.yml", "app-preview.yml"):
            text = self.read(name)
            self.assertIn("\npermissions: {}\n", text, name)
            jobs = self.jobs(text)
            self.assertEqual(text.count("contents: write"), 1, name)
            self.assertIn("contents: write", jobs["publish"], name)
            for job, body in jobs.items():
                if job != "publish":
                    self.assertIn("contents: read", body, f"{name} {job}")
                    self.assertNotIn(": write", body, f"{name} {job}")

    def test_the_publish_jobs_install_and_read_nothing_from_the_workspace(self):
        for name in ("app.yml", "app-preview.yml"):
            publish = self.jobs(self.read(name))["publish"]
            for word in ("setup-node", "ci_steps.py", "pnpm", "apt-get", "imagemagick", "secrets.", "run: |"):
                self.assertNotIn(word, publish, f"{name}: {word}")
            self.assertIn("sparse-checkout: tools/ci", publish, name)
            self.assertEqual(publish.count("run: "), 1, name)

    def test_the_expo_token_reaches_one_step_of_one_job_in_the_preview_environment(self):
        self.assertNotIn("secrets.", self.read("app.yml"))
        text = self.read("app-preview.yml")
        self.assertEqual(text.count("secrets."), 1)
        update = self.jobs(text)["update"]
        self.assertIn("    environment: preview\n", update)
        steps = update.split("\n      - ")
        with_token = [step for step in steps if "secrets.EXPO_TOKEN" in step]
        self.assertEqual(len(with_token), 1)
        self.assertIn("app_steps.py preview ", with_token[0])
        # EAS CLI and the workspace are installed before, without the token.
        self.assertLess(update.index("app_steps.py eas-cli"), update.index("secrets.EXPO_TOKEN"))
        self.assertLess(update.index("ci_steps.py install"), update.index("secrets.EXPO_TOKEN"))
        self.assertNotIn("environment:", self.jobs(text)["publish"])

    def test_every_action_is_pinned_to_a_commit(self):
        for name in ("app.yml", "app-preview.yml"):
            for line in self.read(name).splitlines():
                if "uses:" in line:
                    self.assertRegex(line, r"uses: [\w./-]+@[0-9a-f]{40}  # v\d", f"{name}: {line}")

    def test_the_jobs_run_gate_build_shots_sheets_publish_and_their_steps_are_the_script(self):
        jobs = self.jobs(self.read("app.yml"))
        self.assertEqual(list(jobs), ["gate", "build", "shots", "sheets", "publish"])
        self.assertIn("    needs: gate\n    if: needs.gate.outputs.run == 'true'\n", jobs["build"])
        self.assertIn("    needs: build\n", jobs["shots"])
        self.assertIn("    needs: shots\n", jobs["sheets"])
        self.assertIn("    needs: sheets\n", jobs["publish"])
        # A job that failed skips the sheets and the publish: a partial run publishes nothing.
        for job in ("shots", "sheets", "publish"):
            self.assertNotIn("\n    if:", jobs[job], job)
        self.assertIn("run: python3 tools/ci/app_steps.py gate", jobs["gate"])
        built, shots, sheets = jobs["build"], jobs["shots"], jobs["sheets"]
        # One build, its APK handed to every emulator: uploaded alone, for as long as the screenshots so
        # that one job can run again, and downloaded to the path `shoot` installs from.
        self.assertIn('run: python3 tools/ci/app_steps.py build --out "$RUNNER_TEMP/app" --retry-mirror', built)
        self.assertIn("name: app-apk\n          path: ${{ runner.temp }}/app/app.apk\n"
                      "          if-no-files-found: error\n          retention-days: 7", built)
        self.assertLess(built.index("app_steps.py build"), built.index("name: app-apk"))
        order = [shots.index(step) for step in (
            "app_steps.py kvm", "app_steps.py maestro",
            "name: app-apk\n          path: ${{ runner.temp }}/app\n", "app_steps.py shoot", "name: app-shots-")]
        self.assertEqual(order, sorted(order))
        self.assertIn('script: python3 tools/ci/app_steps.py shoot --apk "$RUNNER_TEMP/app/app.apk" '
                      '--out "$RUNNER_TEMP/app/evidence" --display "${{ matrix.display }}" --part "${{ matrix.part }}"', shots)
        # One job for each part of each display, each once, its screenshots uploaded under its own name.
        self.assertIn("      fail-fast: false", shots)
        self.assertNotRegex(shots, r"\n        (include|exclude):")
        matrix = re.search(r"\n        display: \[(.*)\]\n        part: \[(.*)\]", shots)
        self.assertEqual([d.strip().strip('"') for d in matrix.group(1).split(",")], list(app_steps.VARIANTS))
        self.assertEqual([int(p) for p in matrix.group(2).split(",")], list(range(1, app_steps.PARTS + 1)))
        for name in ("app-shots", "app-failure"):
            self.assertIn(f"name: {name}-${{{{ matrix.display }}}}-${{{{ matrix.part }}}}\n"
                          "          path: ${{ runner.temp }}/app/evidence\n", shots)
        # The sheets job: ImageMagick, then every emulator's upload in one folder, the sheets made
        # there, and that folder uploaded for the publish job.
        order = [sheets.index("apt-get install -q -y --no-install-recommends imagemagick fonts-dejavu-core"),
                 sheets.index("pattern: app-shots-*\n          merge-multiple: true\n"
                              "          path: ${{ runner.temp }}/app/evidence\n"),
                 sheets.index('app_steps.py sheets --folder "$RUNNER_TEMP/app/evidence"'),
                 sheets.index("name: app-shots\n          path: ${{ runner.temp }}/app/evidence\n")]
        self.assertEqual(order, sorted(order))
        self.assertIn("name: app-shots\n          path: ${{ runner.temp }}/app\n", jobs["publish"])
        for job, step in (("shots", "Maestro"), ("build", "the standalone Android build"),
                          ("shots", "the Lab's states on the emulator"), ("sheets", "contact sheets and side-by-sides")):
            block = jobs[job][jobs[job].index(f"name: {step}"):]
            self.assertRegex(block.split("\n      - ")[0], r"timeout-minutes: \d+", step)

    # ADR-034: the second try from Google's copy of Central is asked for in one place, the build
    # of the emulator's screenshot APK; no other workflow, job or script asks for it.
    def test_only_the_screenshots_build_asks_for_the_mirror(self):
        found, builds = [], []
        paths = glob.glob(os.path.join(ROOT, ".github", "workflows", "*.yml")) + \
            glob.glob(os.path.join(ROOT, ".github", "workflows", "*.yaml"))
        for path in sorted(paths):
            name = os.path.basename(path)
            text = self.read(name)
            body = text[text.index("\njobs:\n") + len("\njobs:\n"):]
            parts = re.split(r"^  ([A-Za-z0-9_-]+):\n", body, flags=re.M)
            for job, job_body in ((parts[i], parts[i + 1]) for i in range(1, len(parts), 2)):
                for line in job_body.splitlines():
                    if line.strip().startswith("#"):
                        continue
                    if "retry" in line and "mirror" in line or "gradle-mirror" in line or "init-script" in line:
                        found.append((name, job))
                    if "app_steps.py build" in line:
                        builds.append((name, job, line.strip()))
        self.assertEqual(found, [("app.yml", "build")])
        self.assertEqual(builds, [("app.yml", "build",
                                   'run: python3 tools/ci/app_steps.py build --out "$RUNNER_TEMP/app" --retry-mirror')])
        for path in sorted(glob.glob(os.path.join(HERE, "*.py"))):
            if os.path.basename(path) == "app_steps.py" or path.endswith("_test.py"):
                continue
            with open(path, encoding="utf-8") as f:
                text = f.read()
            for word in ("retry_mirror", "retry-mirror", "MIRROR", "gradle-mirror"):
                self.assertNotIn(word, text, f"{os.path.basename(path)}: {word}")

    def test_the_mirror_is_asked_for_by_its_whole_name_and_by_keyword_alone(self):
        env = {"GITHUB_REF_TYPE": "branch", "GITHUB_REF_NAME": "app/x", "GITHUB_SHA": SHA,
               "GITHUB_SERVER_URL": "https://github.com", "GITHUB_REPOSITORY": "o/r", "GITHUB_RUN_ID": "1"}
        for abbreviation in ("--re", "--retry", "--retry-m"):
            with self.subTest(argument=abbreviation):
                with contextlib.redirect_stderr(io.StringIO()), mock.patch.object(app_steps, "build") as build:
                    with self.assertRaises(SystemExit) as stopped:
                        app_steps.main(["build", "--out", "/tmp/x", abbreviation], env=env)
                self.assertEqual(stopped.exception.code, 2)
                build.assert_not_called()
        with mock.patch.object(app_steps, "build") as build, mock.patch.dict(os.environ, {}):
            app_steps.main(["build", "--out", "/tmp/x", "--retry-mirror"], env=env)
            app_steps.main(["build", "--out", "/tmp/x"], env=env)
        self.assertEqual([c.kwargs for c in build.call_args_list], [{"retry_mirror": True}, {"retry_mirror": False}])
        with self.assertRaises(TypeError):
            app_steps.gradle(lambda *a, **k: None, "apps/mobile/android", {}, True)
        with self.assertRaises(TypeError):
            app_steps.build("/tmp/x", lambda *a, **k: None, {}, True)


class Gate(Scratch):
    """The gate against real repositories: a bare origin with main, and branches."""

    def repo_with_main(self):
        self.remote = os.path.join(self.root, "remote.git")
        self.sh("git", "init", "-q", "--bare", "-b", "main", self.remote)
        self.sh("git", "init", "-q", "-b", "main", self.work)
        self.commit(self.work, "README.md")
        self.sh("git", "remote", "add", "origin", self.remote, cwd=self.work)
        self.push("main")

    def push(self, branch):
        self.sh("git", "push", "-q", "origin", branch, cwd=self.work)
        self.sh("git", "fetch", "-q", "origin", cwd=self.work)

    def app_on_main(self):
        self.sh("git", "switch", "-q", "main", cwd=self.work)
        self.commit(self.work, "apps/mobile/package.json", "{}")
        self.push("main")

    def test_a_branch_with_the_app_runs(self):
        write(os.path.join(self.work, "apps/mobile/package.json"), "{}")
        self.assertTrue(app_steps.gate(root=self.work, history=lambda root: self.fail("no history needed")))

    def test_it_skips_while_the_app_has_never_been_on_main_or_here(self):
        self.repo_with_main()
        self.sh("git", "switch", "-q", "-c", "api/x", cwd=self.work)
        self.commit(self.work, "docs/x.md")
        self.assertFalse(app_steps.app_history(self.work))
        self.assertFalse(app_steps.gate(root=self.work))

    def test_it_fails_on_a_branch_behind_a_main_that_has_the_app(self):
        self.repo_with_main()
        self.sh("git", "branch", "api/x", cwd=self.work)
        self.app_on_main()
        self.sh("git", "switch", "-q", "api/x", cwd=self.work)
        with self.assertRaisesRegex(app_steps.StepError, "has had it"):
            app_steps.gate(root=self.work)

    def test_it_fails_on_a_branch_that_deletes_the_app_and_on_main_once_that_merges(self):
        self.repo_with_main()
        self.app_on_main()
        self.sh("git", "switch", "-q", "-c", "api/x", cwd=self.work)
        self.sh("git", "rm", "-q", "-r", "apps", cwd=self.work)
        self.sh("git", "commit", "-q", "-m", "no app", cwd=self.work)
        with self.assertRaisesRegex(app_steps.StepError, "has had it"):
            app_steps.gate(root=self.work)
        self.sh("git", "switch", "-q", "main", cwd=self.work)
        self.sh("git", "merge", "-q", "--ff-only", "api/x", cwd=self.work)
        self.push("main")
        self.commit(self.work, "docs/later.md")
        with self.assertRaisesRegex(app_steps.StepError, "has had it"):
            app_steps.gate(root=self.work)

    def test_it_fails_on_a_branch_that_had_the_app_main_never_had(self):
        self.repo_with_main()
        self.sh("git", "switch", "-q", "-c", "api/x", cwd=self.work)
        self.commit(self.work, "apps/mobile/package.json", "{}")
        self.sh("git", "rm", "-q", "-r", "apps", cwd=self.work)
        self.sh("git", "commit", "-q", "-m", "no app", cwd=self.work)
        with self.assertRaisesRegex(app_steps.StepError, "has had it"):
            app_steps.gate(root=self.work)

    def test_a_history_git_cant_read_fails(self):
        def git(*args, cwd=None, check=True):
            return done(0) if args[0] == "rev-parse" else done(128, err="fatal: missing tree 1234")
        with self.assertRaisesRegex(app_steps.StepError, "couldn't read apps/mobile's history: fatal: missing tree"):
            app_steps.app_history(self.work, git=git)

    def test_it_fails_closed_without_main(self):
        self.sh("git", "init", "-q", "-b", "main", self.work)
        self.commit(self.work, "README.md")
        with self.assertRaisesRegex(app_steps.StepError, "no origin/main"):
            app_steps.gate(root=self.work)

    def test_a_blobless_clone_answers_without_the_network(self):
        # As the gate's checkout: `filter: blob:none`, full history. Its origin then goes away, and
        # the history still answers: only trees are read.
        self.repo_with_main()
        self.sh("git", "branch", "api/x", cwd=self.work)
        self.push("api/x")
        self.app_on_main()
        self.sh("git", "config", "uploadpack.allowFilter", "true", cwd=self.remote)
        clone = os.path.join(self.root, "clone")
        self.sh("git", "clone", "-q", "--filter=blob:none", "-b", "api/x", "file://" + self.remote, clone)
        os.rename(self.remote, self.remote + ".gone")
        self.assertNotEqual(subprocess.run(["git", "cat-file", "-e", "origin/main:apps/mobile/package.json"],
                                           cwd=clone, capture_output=True).returncode, 0)
        self.assertTrue(app_steps.app_history(clone))
        with self.assertRaisesRegex(app_steps.StepError, "has had it"):
            app_steps.gate(root=clone)


class Facts(Scratch):
    def test_the_android_package_and_the_scheme(self):
        self.assertEqual(app_steps.android_facts(CONFIG), ("com.monbro.app", "monbro"))
        self.assertEqual(app_steps.android_facts({**CONFIG, "scheme": ["monbro", "other"]}), ("com.monbro.app", "monbro"))
        for bad in ({**CONFIG, "scheme": None}, {**CONFIG, "scheme": "Mon Bro"}, {**CONFIG, "android": {}},
                    {**CONFIG, "android": {"package": "monbro"}}):
            with self.assertRaises(app_steps.StepError):
                app_steps.android_facts(bad)

    def test_the_app_config_comes_from_expo(self):
        seen = []

        def run(args, **kwargs):
            seen.append(args)
            return done(out=json.dumps(CONFIG))
        self.assertEqual(app_steps.app_config(run), CONFIG)
        self.assertEqual(seen, [["pnpm", "--dir", "apps/mobile", "exec", "expo", "config", "--json", "--type", "public"]])
        for result in (done(1, err="boom"), done(out="not json"), done(out="[]")):
            with self.assertRaises(app_steps.StepError):
                app_steps.app_config(lambda args, **kwargs: result)


class States(Scratch):
    def setUp(self):
        super().setUp()
        write(os.path.join(self.work, "design/reference/ux-v1/B01.png"), PNG)

    def parse(self, items):
        return app_steps.parse_states(json.dumps(items), root=self.work)

    def test_states_with_and_without_a_reference(self):
        self.assertEqual(self.parse([{"id": "B01-home"}, {"id": "B01-empty", "reference": "design/reference/ux-v1/B01.png"}]),
                         [{"id": "B01-home", "reference": None},
                          {"id": "B01-empty", "reference": "design/reference/ux-v1/B01.png"}])

    def test_refuses_what_the_steps_cant_use(self):
        os.symlink(os.path.join(self.work, "design/reference/ux-v1/B01.png"),
                   os.path.join(self.work, "design/reference/ux-v1/link.png"))
        for bad in ([], {"id": "a"}, ["a"], [{"id": "-a"}], [{"id": "a/b"}], [{"id": "a b"}], [{"id": "x" * 101}],
                    [{"id": "S01.x"}], [{"id": "a+"}], [{"id": f"s{i}"} for i in range(app_steps.MAX_STATES + 1)],
                    [{"id": "a"}, {"id": "A"}], [{"id": "a", "extra": 1}],
                    [{"id": "a", "reference": "docs/B01.png"}],
                    [{"id": "a", "reference": "design/reference/../../etc/passwd.png"}],
                    [{"id": "a", "reference": "design/reference/ux-v1/missing.png"}],
                    [{"id": "a", "reference": "design/reference/ux-v1/link.png"}],
                    [{"id": "a", "reference": "design/reference/ux-v1/B01.gif"}]):
            with self.assertRaises(app_steps.StepError, msg=repr(bad)):
                self.parse(bad)
        with self.assertRaises(app_steps.StepError):
            app_steps.parse_states("not json", root=self.work)

    def test_screens_whose_sheets_would_differ_only_in_case_are_refused(self):
        with self.assertRaisesRegex(app_steps.StepError, "the screens B02 and b02 differ only in case"):
            self.parse([{"id": "B02-a"}, {"id": "b02-b"}])
        self.assertEqual(len(self.parse([{"id": "B02-a"}, {"id": "B02-b"}, {"id": "B03-a"}])), 3)

    def test_the_states_come_from_the_apps_script(self):
        seen = []

        def run(args, **kwargs):
            seen.append(args)
            return done(out='[{"id": "B01-home"}]')
        os.chdir(self.work)
        self.assertEqual(app_steps.lab_states(run), [{"id": "B01-home", "reference": None}])
        self.assertEqual(seen, [["pnpm", "--dir", "apps/mobile", "run", "--silent", "lab:states"]])
        with self.assertRaisesRegex(app_steps.StepError, "lab:states script failed"):
            app_steps.lab_states(lambda args, **kwargs: done(1, err="no such script"))


class Flow(unittest.TestCase):
    def test_each_state_opened_by_its_link_awaited_and_screenshotted(self):
        text = app_steps.flow("com.monbro.app", "monbro", "Mon Bro", [{"id": "B01-home", "reference": None},
                                                                     {"id": "S01_x", "reference": None}], "390-200")
        self.assertEqual(text, "\n".join([
            'appId: "com.monbro.app"', "---",
            # Another app's "isn't responding" dialog closed first (checked with `maestro check-syntax`
            # 2.13.0, and the pattern with Java's regex: it matches Pixel Launcher's title, not the app's).
            "- runFlow:", "    when:", "      visible:",
            '        text: "(?!\\\\QMon Bro\\\\E isn\'t).* isn\'t responding"',
            "    commands:", "      - tapOn:", '          id: "android:id/aerr_close"',
            '- openLink: "monbro://lab/B01-home"', "- extendedWaitUntil:", "    visible:",
            '      id: "lab-ready-B01-home"', "    timeout: 30000", "- waitForAnimationToEnd",
            '- takeScreenshot: "B01-home-390-200"',
            '- openLink: "monbro://lab/S01_x"', "- extendedWaitUntil:", "    visible:",
            '      id: "lab-ready-S01_x"', "    timeout: 30000", "- waitForAnimationToEnd",
            '- takeScreenshot: "S01_x-390-200"', ""]))

    def test_the_apps_name_quoted_safely(self):
        self.assertEqual(app_steps.app_name(CONFIG), "Mon Bro")
        for bad in (None, "", "Mon\\Bro", 'Mon "Bro"', "Mon\nBro", "x" * 61, " Mon"):
            with self.assertRaises(app_steps.StepError, msg=repr(bad)):
                app_steps.app_name({**CONFIG, "name": bad})

    def test_the_displays_are_390_and_320_points_and_200_percent_text(self):
        self.assertEqual(list(app_steps.VARIANTS), ["390", "320", "390-200"])
        for variant, (size, density, font) in app_steps.VARIANTS.items():
            width = int(size.split("x")[0]) * 160 // int(density)
            self.assertEqual(str(width), variant.split("-")[0], variant)
            self.assertEqual(font, "2.0" if variant.endswith("-200") else "1.0", variant)
        self.assertEqual(app_steps.display("320"), [["adb", "shell", "wm", "size", "960x1704"],
                                                    ["adb", "shell", "wm", "density", "480"],
                                                    ["adb", "shell", "settings", "put", "system", "font_scale", "1.0"]])

    def test_a_shot_name_names_its_state_and_display(self):
        self.assertEqual(app_steps.SHOT.fullmatch("B01-home-390-200.png").groups(), ("B01-home", "390-200"))
        self.assertEqual(app_steps.SHOT.fullmatch("B01-home-390.png").groups(), ("B01-home", "390"))
        self.assertIsNone(app_steps.SHOT.fullmatch("B01-home-1280.png"))


WINDOW = ("<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation=\"0\">"
          "<node class=\"android.widget.FrameLayout\" bounds=\"[0,0][1170,2532]\">"
          "<node class=\"android.view.ViewGroup\" resource-id=\"lab-ready-B01-home\" text=\"\" bounds=\"[0,0][1170,2532]\"/>"
          "<node class=\"android.widget.TextView\" text=\"Mon Bro\" content-desc=\"\" bounds=\"[72,192][400,276]\"/>"
          "</node></hierarchy>")


class FakeDevice:
    """adb, Maestro and the app's scripts: Maestro writes each screenshot where 2.13 does, under its
    output folder's takeScreenshot/, or in its working folder."""

    def __init__(self, states, fail_at=None, in_cwd=False, skip=None, hang_at=None, demo_fails=None, drop_at=None,
                 drop_index=-1, exit_fails_at=None, hang_after=0):
        """`fail_at`: every flow at that display stops at its last state. `drop_at`: only the
        display's first flow stops, at its state `drop_index`, in its "Take screenshot" step, as when
        the emulator drops out for an instant: Maestro leaves that state's file cut short; or, given
        a tuple of flows ("320", "320-again", "320-again2", ...), each of those stops so.
        `exit_fails_at`: the display's flow shoots every state, then exits with a failure. `hang_at`:
        that flow runs out of time, having shot its first `hang_after` states."""
        self.states, self.fail_at, self.in_cwd, self.skip, self.hang_at = states, fail_at, in_cwd, skip, hang_at
        self.demo_fails, self.drop_index, self.exit_fails_at = demo_fails, drop_index, exit_fails_at
        self.drops = drop_at if isinstance(drop_at, tuple) else (drop_at,)
        self.hang_after = hang_after
        self.commands = []

    def __call__(self, args, **kwargs):
        self.commands.append(list(args))
        if args == app_steps.DEMO:
            self.demo_timeouts = getattr(self, "demo_timeouts", []) + [kwargs.get("timeout")]
            if self.demo_fails is not None:
                raise self.demo_fails
        if args[:5] == ["pnpm", "--dir", "apps/mobile", "exec", "expo"]:
            return done(out=json.dumps(CONFIG))
        if args[-1] == "lab:states":
            return done(out=json.dumps(self.states))
        if args[:3] == ["adb", "exec-out", "cat"]:
            return done(out=WINDOW)
        if args == app_steps.TUNER_CHECK:
            return done(out="version=4 allowed=0\n")
        if args[:2] == ["adb", "logcat"]:
            return done(out="\n".join(f"log line {i}" for i in range(300)))
        if args[:4] == ["adb", "shell", "dumpsys", "activity"]:
            return done(out="  mFocusedApp=x\n  topResumedActivity=ActivityRecord{1 u0 com.monbro.app/.MainActivity t5}\n")
        if args[0] == "maestro":
            output, flow_file = args[3], args[4]
            variant = re.search(r"lab-(.+)\.yaml$", flow_file).group(1)
            self.timeouts = getattr(self, "timeouts", []) + [kwargs.get("timeout")]
            with open(flow_file, encoding="utf-8") as f:
                text = f.read()
            names = re.findall(r'takeScreenshot: "([^"]+)"', text)
            place = kwargs["cwd"] if self.in_cwd else os.path.join(output, "takeScreenshot")
            if variant == self.hang_at:
                for name in names[:self.hang_after]:
                    write(os.path.join(place, name + ".png"), PNG)
                raise subprocess.TimeoutExpired(args, kwargs["timeout"])
            self.flows = getattr(self, "flows", []) + [text]
            for name in names:
                if re.sub(r"-again\d*$", "", variant) == self.fail_at and name == names[-1]:
                    write(os.path.join(output, "logs", "maestro.log"), "failed")
                    return done(1)
                if variant in self.drops and name == names[self.drop_index]:
                    write(os.path.join(place, name + ".png"), PNG[:20])
                    return done(1)
                if name != self.skip:
                    write(os.path.join(place, name + ".png"), PNG)
            return done(1 if variant == self.exit_fails_at else 0)
        return done()


class Shoot(Scratch):
    STATES = [{"id": "B01-home"}, {"id": "B01-empty"}]

    def test_every_state_at_every_display(self):
        for in_cwd in (False, True):
            out = os.path.join(self.root, f"out{in_cwd}")
            device = FakeDevice(self.STATES, in_cwd=in_cwd)
            app_steps.shoot("/tmp/app.apk", out, run=device)
            self.assertEqual(sorted(os.listdir(os.path.join(out, "shots"))),
                             sorted(f"{s['id']}-{v}.png" for s in self.STATES for v in app_steps.VARIANTS))
            with open(os.path.join(out, "states.json"), encoding="utf-8") as f:
                self.assertEqual([s["id"] for s in json.load(f)], ["B01-home", "B01-empty"])
            # SystemUI's tuner has cleared its settings before anything is set or installed.
            install = device.commands.index(["adb", "install", "-r", "/tmp/app.apk"])
            self.assertEqual(device.commands[:install + 1][-3:],
                             [app_steps.TUNER_CHECK, app_steps.PREPARE, ["adb", "install", "-r", "/tmp/app.apk"]])
            self.assertEqual(device.commands.count(app_steps.TUNER_CHECK), 1)
            # Each flow leaves the app's own not-responding dialog alone: the pattern names the app.
            self.assertEqual(len(device.flows), 3)
            for text in device.flows:
                self.assertIn(json.dumps(app_steps.OTHERS_NOT_RESPONDING.format(name="Mon Bro")), text)
            maestro = [c for c in device.commands if c[0] == "maestro"]
            self.assertEqual(len(maestro), 3)
            self.assertEqual(device.commands[-len(app_steps.RESET):], app_steps.RESET)
            # Each display is set, the app stopped and the status bar put in demo mode before each flow.
            for variant, command in zip(app_steps.VARIANTS, maestro):
                at = device.commands.index(command)
                self.assertEqual(device.commands[at - 5:at],
                                 [*app_steps.display(variant), ["adb", "shell", "am", "force-stop", "com.monbro.app"],
                                  app_steps.DEMO])

    def test_a_job_shoots_its_own_display_alone(self):
        for variant in app_steps.VARIANTS:
            out = os.path.join(self.root, f"one-{variant}")
            device = FakeDevice(self.STATES)
            app_steps.shoot("/tmp/app.apk", out, run=device, variants=(variant,))
            self.assertEqual(sorted(os.listdir(os.path.join(out, "shots"))),
                             sorted(f"{s['id']}-{variant}.png" for s in self.STATES))
            maestro = [c for c in device.commands if c[0] == "maestro"]
            self.assertEqual(len(maestro), 1)
            at = device.commands.index(maestro[0])
            self.assertEqual(device.commands[at - 5:at - 2], app_steps.display(variant))
            with open(os.path.join(out, "states.json"), encoding="utf-8") as f:
                self.assertEqual([s["id"] for s in json.load(f)], ["B01-home", "B01-empty"])

    def test_the_parts_hold_every_state_once_in_the_labs_order(self):
        for count in (0, 1, 2, 3, 7, 583, app_steps.MAX_STATES):
            states = [{"id": f"B01-s{i}"} for i in range(count)]
            parts = [app_steps.part_of(states, part) for part in range(1, app_steps.PARTS + 1)]
            self.assertEqual([s for part in parts for s in part], states)
            self.assertLessEqual(max(map(len, parts)) - min(map(len, parts)), 1)
        self.assertEqual([app_steps.part_of("abcdefg", part, 3) for part in (1, 2, 3)], ["ab", "cd", "efg"])
        for part in (0, -1, app_steps.PARTS + 1):
            with self.assertRaises(app_steps.StepError):
                app_steps.part_of(states, part)

    def test_a_job_shoots_its_own_part_and_lists_the_whole_lab(self):
        states = [{"id": f"B01-s{i}"} for i in range(5)]
        for part, own in ((1, ["B01-s0", "B01-s1"]), (2, ["B01-s2", "B01-s3", "B01-s4"])):
            out = os.path.join(self.root, f"part-{part}")
            device = FakeDevice(states)
            app_steps.shoot("/tmp/app.apk", out, run=device, variants=("320",), part=part)
            self.assertEqual(sorted(os.listdir(os.path.join(out, "shots"))), [f"{state}-320.png" for state in own])
            self.assertEqual(re.findall(r'takeScreenshot: "([^"]+)"', device.flows[0]), [f"{state}-320" for state in own])
            self.assertEqual(device.timeouts, [app_steps.display_timeout(len(own))])
            with open(os.path.join(out, "states.json"), encoding="utf-8") as f:
                self.assertEqual([s["id"] for s in json.load(f)], [s["id"] for s in states])

    def test_a_part_with_a_state_lost_fails_for_its_own_states_alone(self):
        device = FakeDevice([{"id": f"B01-s{i}"} for i in range(4)], skip="B01-s1-320")
        with self.assertRaises(app_steps.StepError) as failed:
            app_steps.shoot("/tmp/app.apk", os.path.join(self.root, "lost"), run=device, variants=("320",), part=1)
        self.assertRegex(str(failed.exception), r"screenshots missing \(1\): B01-s1-320\.png$")

    def test_a_lab_of_fewer_states_than_parts_leaves_a_job_nothing_to_shoot(self):
        out = os.path.join(self.root, "none")
        device = FakeDevice([{"id": "B01-home"}])
        app_steps.shoot("/tmp/app.apk", out, run=device, variants=("320",), part=1)
        self.assertEqual(sorted(os.listdir(out)), ["shots", "states.json"])
        self.assertEqual([c for c in device.commands if c[0] in ("adb", "maestro")], [])

    def test_the_jobs_merged_make_the_sheets_the_publish_accepts_and_without_one_do_not(self):
        """app.yml's hand-off: each part of each display uploads its folder; the sheets job downloads them
        into one (merge-multiple), makes the sheets there, and the publish job checks what it gets."""
        def montage(args, **kwargs):
            write(args[-1][len("jpg:"):], JPEG)

        def merged(name, jobs):
            folder = os.path.join(self.root, name)
            for variant, part in jobs:
                job = os.path.join(self.root, f"job-{variant}-{part}")
                if not os.path.isdir(job):
                    app_steps.shoot("/tmp/app.apk", job, run=FakeDevice(self.STATES), variants=(variant,), part=part)
                shutil.copytree(job, folder, dirs_exist_ok=True)
            return folder
        every = [(variant, part) for variant in app_steps.VARIANTS for part in range(1, app_steps.PARTS + 1)]
        folder = merged("all", every)
        app_steps.sheets(folder, run=montage)
        shots, sheet_names, beside = app_steps.check(folder)
        self.assertEqual(sorted(shots), sorted(f"{s['id']}-{v}.png" for s in self.STATES for v in app_steps.VARIANTS))
        self.assertEqual(sorted(sheet_names), sorted(f"contact-B01-{v}.jpg" for v in app_steps.VARIANTS))
        # Without one part at every display, or one job's, a sheet can't be made (the step fails: `main`
        # reports an OSError as a line), and the publish job's check refuses one job's gap too.
        with self.assertRaises(FileNotFoundError):
            app_steps.sheets(merged("one-part", [job for job in every if job[1] != app_steps.PARTS]), run=montage)
        folder = merged("one-short", [job for job in every if job != ("320", app_steps.PARTS)])
        with self.assertRaises(FileNotFoundError) as stopped:
            app_steps.sheets(folder, run=montage)
        self.assertIn("B01-empty-320.png", str(stopped.exception))
        with self.assertRaisesRegex(ValueError, "screenshots missing: B01-empty-320.png"):
            app_steps.check(folder)

    def test_unknown_parts_are_refused_before_anything_runs(self):
        for part in (0, app_steps.PARTS + 1):
            device = FakeDevice(self.STATES)
            with self.assertRaisesRegex(app_steps.StepError, "no part"):
                app_steps.shoot("/tmp/app.apk", os.path.join(self.root, "none"), run=device, part=part)
            self.assertEqual(device.commands, [])

    def test_unknown_or_no_displays_are_refused_before_anything_runs(self):
        for variants in ((), ("1280",), ("390", "390,320")):
            with self.subTest(variants=variants):
                device = FakeDevice(self.STATES)
                with self.assertRaises(app_steps.StepError):
                    app_steps.shoot("/tmp/app.apk", os.path.join(self.root, "none"), run=device, variants=variants)
                self.assertEqual(device.commands, [])

    def test_a_job_whose_display_lost_a_state_fails_for_that_display_alone(self):
        device = FakeDevice(self.STATES, skip="B01-empty-320")
        with self.assertRaises(app_steps.StepError) as failed:
            app_steps.shoot("/tmp/app.apk", os.path.join(self.root, "lost"), run=device, variants=("320",))
        self.assertIn("B01-empty-320.png", str(failed.exception))
        self.assertNotIn("-390", str(failed.exception))

    def test_demo_mode_commands(self):
        self.assertEqual(app_steps.DEMO[:2], ["adb", "shell"])
        steps = app_steps.DEMO[2].split(" && ")
        demo = "am broadcast -a com.android.systemui.demo -e command"
        self.assertEqual(steps, ["settings put global sysui_demo_allowed 1",
                                 "settings put secure icon_blacklist mobile,wifi,airplane,ethernet,vpn,location,sync,battery",
                                 f"{demo} enter", f"{demo} clock -e hhmm 0840",
                                 f"{demo} battery -e level 100 -e plugged false",
                                 f"{demo} network -e wifi show -e level 4 -e fully true -e mobile hide -e airplane hide",
                                 f"{demo} notifications -e visible false"])
        # Demo mode ends with the run, its hidden icons shown again, before the display is reset.
        self.assertEqual(app_steps.PREPARE, ["adb", "shell", "settings put global hide_error_dialogs 1"])
        self.assertEqual(app_steps.RESET[0], ["adb", "shell", f"{demo} exit; settings delete secure icon_blacklist"])
        self.assertEqual(app_steps.TUNER_CHECK, ["adb", "shell", "echo version=$(settings get secure sysui_tuner_version)"
                                                                 " allowed=$(settings get global sysui_demo_allowed)"])
        self.assertEqual(app_steps.tuner_facts("version=4 allowed=0\n"), ("4", "0"))
        self.assertEqual(app_steps.tuner_facts("version= allowed=1"), ("null", "1"))
        self.assertEqual(app_steps.tuner_facts(""), ("null", "null"))

    def settle(self, answers):
        """`settle` against a device that answers the tuner check with each of `answers` in turn
        (the last one again once they run out), on a fake clock: a wait moves it by its seconds, a
        look that times out by its whole timeout. What it printed, and the seconds it took."""
        clock, seen = [0.0], []

        def device(args, **kwargs):
            self.assertEqual(args, app_steps.TUNER_CHECK)
            self.assertTrue(1 <= kwargs["timeout"] <= app_steps.ADB_TIMEOUT)
            answer = answers[min(len(seen), len(answers) - 1)]
            seen.append(args)
            if answer is TimeoutError:
                clock[0] += kwargs["timeout"]
                raise subprocess.TimeoutExpired(args, kwargs["timeout"])
            return done(out=answer)

        def wait(seconds):
            clock[0] += seconds
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            app_steps.settle(device, wait=wait, now=lambda: clock[0])
        return printed.getvalue().strip(), clock[0]

    NO_TUNER, SET_UP, CLEARED, = "version=null allowed=null\n", "version=4 allowed=null\n", "version=4 allowed=0\n"

    def test_settle_waits_for_systemuis_first_clear(self):
        # A new emulator: no tuner yet, a look that hangs, then its version, then its clear.
        said, took = self.settle([self.NO_TUNER, TimeoutError] + [self.SET_UP] * 6 + [self.CLEARED])
        self.assertEqual((said, took), ("app-steps: SystemUI's tuner cleared its settings (37 s)", 37))
        # Already cleared before the first look.
        self.assertEqual(self.settle([self.CLEARED]), ("app-steps: SystemUI's tuner cleared its settings (0 s)", 0))

    def test_settle_doesnt_wait_forever(self):
        # A tuner set up on an earlier boot: no clear comes, and demo mode may already be allowed.
        said, took = self.settle(["version=4 allowed=1\n"])
        self.assertEqual((said, took), ("app-steps: SystemUI's tuner set up, no clear in 30 s: none to come",
                                        app_steps.TUNER_CLEAR))
        # The version seen late: 30 s from then.
        self.assertEqual(self.settle([self.NO_TUNER] * 10 + [self.SET_UP])[1], 10 + app_steps.TUNER_CLEAR)
        # The version seen at the last look for it: still 30 s from then.
        said, took = self.settle([self.NO_TUNER] * app_steps.TUNER_START + [self.SET_UP])
        self.assertEqual((said, took), ("app-steps: SystemUI's tuner set up, no clear in 30 s: none to come",
                                        app_steps.SETTLE_LIMIT))
        # No tuner at all: the shots go on, and the log says the first display may differ.
        said, took = self.settle([self.NO_TUNER])
        self.assertEqual((said, took), ("app-steps: SystemUI's tuner not seen in 60 s: demo mode may not hold "
                                        "on the first display", app_steps.TUNER_START))
        self.assertEqual(self.settle([""])[1], app_steps.TUNER_START)

    def test_settle_keeps_to_its_time_when_adb_hangs(self):
        # Every look hangs: each gets only the time left, so it ends at 60 s, not 61 looks of 30 s.
        said, took = self.settle([TimeoutError])
        self.assertEqual(said, "app-steps: SystemUI's tuner not seen in 60 s: demo mode may not hold on the first display")
        self.assertEqual(took, app_steps.TUNER_START)
        # Hanging once the version is there: it ends 30 s after it.
        said, took = self.settle([self.SET_UP, TimeoutError])
        self.assertEqual(said, "app-steps: SystemUI's tuner set up, no clear in 30 s: none to come")
        self.assertEqual(took, app_steps.TUNER_CLEAR)
        # A look that hangs at the end of the wait for the version gets only the second left.
        self.assertEqual(self.settle([self.NO_TUNER] * 59 + [TimeoutError, self.SET_UP])[1], app_steps.TUNER_START)
        # The version seen at 59 s, then adb hanging: never past SETTLE_LIMIT.
        self.assertEqual(self.settle([self.NO_TUNER] * 59 + [self.SET_UP, TimeoutError])[1], 59 + app_steps.TUNER_CLEAR)

    def test_a_failure_resets_the_display_keeps_maestros_output_and_names_whats_missing(self):
        out = os.path.join(self.root, "out")
        device = FakeDevice(self.STATES, fail_at="320")
        with self.assertRaisesRegex(app_steps.StepError,
                                    r"^Maestro failed at 320 \(and its second flow\); screenshots missing \(1\): B01-empty-320\.png$"):
            app_steps.shoot("/tmp/app.apk", out, run=device)
        self.assertEqual(device.commands[-len(app_steps.RESET):], app_steps.RESET)
        self.assertTrue(os.path.isfile(os.path.join(out, "maestro", "output-320", "logs", "maestro.log")))
        # What the emulator showed, for the failed display only.
        self.assertFalse(os.path.exists(os.path.join(out, "maestro", "diagnosis-390.txt")))
        with open(os.path.join(out, "maestro", "diagnosis-320.txt"), encoding="utf-8") as f:
            seen = f.read().splitlines()
        self.assertEqual(seen[:3], ["topResumedActivity=ActivityRecord{1 u0 com.monbro.app/.MainActivity t5}",
                                    "android.view.ViewGroup resource-id='lab-ready-B01-home' [0,0][1170,2532]",
                                    "android.widget.TextView text='Mon Bro' [72,192][400,276]"])
        self.assertEqual((seen[3], seen[-1], len(seen)), ("log line 150", "log line 299", 153))
        self.assertIn(["adb", "shell", "uiautomator", "dump", "/sdcard/window.xml"], device.commands)
        # A state that stops every flow fails a second flow of the state alone too, diagnosed again.
        self.assertEqual(len([c for c in device.commands if c[0] == "maestro"]), 4)
        # The flows: 390, 320, 320's second, 390-200.
        self.assertEqual(re.findall(r'takeScreenshot: "([^"]+)"', device.flows[2]), ["B01-empty-320"])
        self.assertTrue(os.path.isfile(os.path.join(out, "maestro", "diagnosis-320-again.txt")))

    def test_states_lost_to_a_dropout_are_shot_by_one_more_flow(self):
        out = os.path.join(self.root, "out")
        device = FakeDevice(self.STATES, drop_at="390-200")
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            app_steps.shoot("/tmp/app.apk", out, run=device)
        self.assertEqual(sorted(os.listdir(os.path.join(out, "shots"))),
                         sorted(f"{s['id']}-{v}.png" for s in self.STATES for v in app_steps.VARIANTS))
        # The second flow takes only the state lost, with its own time, after the app is stopped.
        maestro = [c for c in device.commands if c[0] == "maestro"]
        self.assertEqual(len(maestro), 4)
        self.assertEqual(re.findall(r'takeScreenshot: "([^"]+)"', device.flows[-1]), ["B01-empty-390-200"])
        self.assertEqual(device.timeouts[-1], app_steps.display_timeout(1))
        at = device.commands.index(maestro[-1])
        self.assertEqual(device.commands[at - 1], ["adb", "shell", "am force-stop dev.mobile.maestro.test; "
                                                   "am force-stop dev.mobile.maestro; am force-stop com.monbro.app"])
        # Every screenshot kept is whole: the one cut short by the stop was deleted, then shot again.
        for name in os.listdir(os.path.join(out, "shots")):
            self.assertTrue(app_steps.whole_png(os.path.join(out, "shots", name)), name)
        # The log says the display stopped, as a warning on the run's summary, and what the second
        # flow did; no failure artifact.
        said = printed.getvalue()
        self.assertIn("app-steps: B01-empty-390-200.png: not a whole picture (Maestro stopped while taking it), deleted",
                      said)
        self.assertIn("::warning::Maestro stopped at 390-200 with 1 of 2 unshot (B01-empty): one more flow of those alone",
                      said)
        self.assertIn("390-200: a second flow shot the 1 Maestro lost", said)
        self.assertFalse(os.path.exists(os.path.join(out, "maestro")))

    MORE = [{"id": f"B01-state{i}"} for i in range(6)]

    def test_states_lost_again_and_again_are_shot_by_further_flows(self):
        # The driver drops out in the first flow and in the next two, each after one more state:
        # a fourth flow shoots the last one, and the display passes.
        out = os.path.join(self.root, "out")
        device = FakeDevice(self.MORE[:4], drop_at=("320", "320-again", "320-again2"), drop_index=1)
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            app_steps.shoot("/tmp/app.apk", out, run=device)
        self.assertEqual(sorted(os.listdir(os.path.join(out, "shots"))),
                         sorted(f"{s['id']}-{v}.png" for s in self.MORE[:4] for v in app_steps.VARIANTS))
        shot = [re.findall(r'takeScreenshot: "([^"]+)"', text) for text in device.flows]
        # The flows: 390, 320 and its three more, 390-200; each more of what is still unshot.
        self.assertEqual(len(shot), 6)
        self.assertEqual(shot[2:5], [["B01-state1-320", "B01-state2-320", "B01-state3-320"],
                                     ["B01-state2-320", "B01-state3-320"], ["B01-state3-320"]])
        self.assertEqual(device.timeouts[2:5], [app_steps.display_timeout(n) for n in (3, 2, 1)])
        said = printed.getvalue()
        self.assertIn("::warning::Maestro stopped at 320 with 3 of 4 unshot (B01-state1, B01-state2, B01-state3): one "
                      "more flow of those alone", said)
        self.assertIn("app-steps: Maestro stopped again at 320 with 2 unshot: a third flow of those alone", said)
        self.assertIn("app-steps: Maestro stopped again at 320 with 1 unshot: a fourth flow of those alone", said)
        self.assertIn("320: a fourth flow shot the 1 Maestro lost", said)
        self.assertEqual(said.count("::warning::"), 1)
        # Each flow that stopped was diagnosed (what the emulator showed), and none failed the run.
        self.assertEqual(device.commands.count(["adb", "shell", "uiautomator", "dump", "/sdcard/window.xml"]), 3)
        self.assertFalse(os.path.exists(os.path.join(out, "maestro")))

    def test_a_flow_that_shoots_nothing_ends_the_flows(self):
        # The first flow drops out at its first state; the second shoots up to a state that never
        # gets ready; the third, of that state alone, shoots nothing, and no fourth runs.
        out = os.path.join(self.root, "out")
        device = FakeDevice(self.MORE[:4], fail_at="320", drop_at="320", drop_index=0)
        with contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(app_steps.StepError, r"^Maestro failed at 320 \(and its 2 more flows\); "
                                                              r"screenshots missing \(1\): B01-state3-320\.png$"):
                app_steps.shoot("/tmp/app.apk", out, run=device)
        self.assertEqual(len([c for c in device.commands if c[0] == "maestro"]), 5)
        self.assertEqual(re.findall(r'takeScreenshot: "([^"]+)"', device.flows[3]), ["B01-state3-320"])
        for tag in ("320", "320-again", "320-again2"):
            self.assertTrue(os.path.isfile(os.path.join(out, "maestro", f"diagnosis-{tag}.txt")), tag)

    def test_further_flows_stop_at_their_limit(self):
        # Every flow drops out after one state: eight flows after the first, then the display fails
        # with the last state unshot.
        out = os.path.join(self.root, "out")
        states = [{"id": f"B01-state{i}"} for i in range(10)]
        tags = ("390-200", *(f"390-200-again{n}" if n > 1 else "390-200-again" for n in range(1, 9)))
        device = FakeDevice(states, drop_at=tags, drop_index=1)
        with contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(app_steps.StepError, r"^Maestro failed at 390-200 \(and its 8 more flows\); "
                                                              r"screenshots missing \(1\): B01-state9-390-200\.png$"):
                app_steps.shoot("/tmp/app.apk", out, run=device)
        self.assertEqual(app_steps.MORE_FLOWS, 8)
        self.assertEqual(len([c for c in device.commands if c[0] == "maestro"]), 3 + 8)

    def test_a_later_flow_that_hangs_ends_the_flows(self):
        # The third flow shoots a state, then runs out of time: that isn't a dropout, so no fourth.
        out = os.path.join(self.root, "out")
        device = FakeDevice(self.MORE[:4], drop_at=("320", "320-again"), drop_index=1, hang_at="320-again2",
                            hang_after=1)
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            with self.assertRaisesRegex(app_steps.StepError, r"^Maestro failed at 320 \(and its 2 more flows\); "
                                                              r"screenshots missing \(1\): B01-state3-320\.png$"):
                app_steps.shoot("/tmp/app.apk", out, run=device)
        self.assertEqual(len([c for c in device.commands if c[0] == "maestro"]), 5)
        self.assertIn("still running at 320-again2 after", printed.getvalue())

    def test_a_later_flow_cut_short_at_its_first_state_gets_another(self):
        # The second flow drops out in its first "Take screenshot" step, shooting nothing but leaving
        # that picture cut: a dropout, not a state that never gets ready, so a third flow follows.
        out = os.path.join(self.root, "out")
        device = FakeDevice(self.MORE[:4], drop_at=("320", "320-again"), drop_index=0)
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            app_steps.shoot("/tmp/app.apk", out, run=device)
        self.assertEqual(len(os.listdir(os.path.join(out, "shots"))), 12)
        self.assertEqual(len([c for c in device.commands if c[0] == "maestro"]), 5)
        said = printed.getvalue()
        self.assertIn("Maestro stopped again at 320 with 4 unshot: a third flow of those alone", said)
        self.assertIn("320: a third flow shot the 4 Maestro lost", said)
        # One warning on the run's summary for the display, not one a flow.
        self.assertEqual(said.count("::warning::"), 1)

    def test_a_later_flow_only_in_the_time_left(self):
        # The second flow fits; the third must fit in what is left after it, read again then.
        worst = app_steps.display_worst("390", 4)
        third = app_steps.AGAIN_EXTRA + app_steps.display_timeout(2)
        for elapsed, runs in ((worst - third, True), (worst - third + 1, False)):
            clock = iter([0.0, 0.0, elapsed])
            device = FakeDevice(self.MORE[:4], drop_at=("390", "390-again"), drop_index=1)
            out = os.path.join(self.root, f"out-{elapsed}")
            with contextlib.redirect_stdout(io.StringIO()) as printed:
                if runs:
                    app_steps.shoot("/tmp/app.apk", out, run=device, now=lambda: next(clock))
                else:
                    with self.assertRaisesRegex(app_steps.StepError,
                                                r"^Maestro failed at 390 \(and its second flow\); screenshots missing "
                                                r"\(2\): B01-state2-390\.png, B01-state3-390\.png$"):
                        app_steps.shoot("/tmp/app.apk", out, run=device, now=lambda: next(clock))
            self.assertEqual(len([c for c in device.commands if c[0] == "maestro"]), 3 + (2 if runs else 1))
            if not runs:
                self.assertIn("Maestro stopped at 390; no time left for a third flow of its 2 unshot",
                              printed.getvalue())

    def test_a_word_for_each_further_flow(self):
        self.assertEqual(len(app_steps.ORDINALS), app_steps.MORE_FLOWS)

    def test_a_stop_before_the_last_state_shoots_the_rest_again(self):
        out = os.path.join(self.root, "out")
        device = FakeDevice(self.STATES, drop_at="390-200", drop_index=0)
        with contextlib.redirect_stdout(io.StringIO()):
            app_steps.shoot("/tmp/app.apk", out, run=device)
        self.assertEqual(re.findall(r'takeScreenshot: "([^"]+)"', device.flows[-1]),
                         ["B01-home-390-200", "B01-empty-390-200"])
        self.assertEqual(device.timeouts[-1], app_steps.display_timeout(2))
        self.assertEqual(len(os.listdir(os.path.join(out, "shots"))), 6)

    def test_a_failure_with_every_state_shot_gets_no_second_flow(self):
        out = os.path.join(self.root, "out")
        device = FakeDevice(self.STATES, exit_fails_at="390")
        with contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(app_steps.StepError, r"^Maestro failed at 390$"):
                app_steps.shoot("/tmp/app.apk", out, run=device)
        self.assertEqual(len([c for c in device.commands if c[0] == "maestro"]), 3)

    def test_a_second_flow_that_hangs_fails_the_display(self):
        out = os.path.join(self.root, "out")
        device = FakeDevice(self.STATES, drop_at="320", hang_at="320-again")
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            with self.assertRaisesRegex(app_steps.StepError, r"^Maestro failed at 320 \(and its second flow\); "
                                                              r"screenshots missing \(1\): B01-empty-320\.png$"):
                app_steps.shoot("/tmp/app.apk", out, run=device)
        self.assertEqual(device.timeouts, [97.7, 97.7, 93.85, 97.7])
        self.assertIn("still running at 320-again after 93.85 s", printed.getvalue())
        self.assertTrue(os.path.isfile(os.path.join(out, "maestro", "diagnosis-320-again.txt")))

    def test_whole_png(self):
        path = os.path.join(self.root, "shot.png")
        for content, whole in ((PNG, True), (b"", False), (PNG[:20], False), (PNG[:-1], False),
                               (PNG + b"more", False), (JPEG + app_steps.PNG_END, False)):
            write(path, content)
            self.assertEqual(app_steps.whole_png(path), whole, content[-16:])
        self.assertFalse(app_steps.whole_png(os.path.join(self.root, "none.png")))

    def test_one_more_flow_only_in_the_time_the_displays_left(self):
        # Stopped at the first display: the second flow, its stop and its diagnosis must fit beside
        # the two displays still to come, at their worst (the step's timeout counts on it).
        first = app_steps.display_worst("390", 2)
        self.assertEqual(first, 4 * 30 + 60 + 97.7 + 4 * 30)
        last_start = first - (30 + 4 * 30) - 93.85  # the stop and a diagnosis, and one state's flow
        for elapsed, again in ((last_start, True), (last_start + 1, False)):
            clock = iter([0.0, elapsed])
            device = FakeDevice(self.STATES, drop_at="390")
            out = os.path.join(self.root, f"out-{elapsed}")
            with contextlib.redirect_stdout(io.StringIO()) as printed:
                if again:
                    app_steps.shoot("/tmp/app.apk", out, run=device, now=lambda: next(clock))
                else:
                    with self.assertRaisesRegex(app_steps.StepError,
                                                r"^Maestro failed at 390; screenshots missing \(1\): B01-empty-390\.png$"):
                        app_steps.shoot("/tmp/app.apk", out, run=device, now=lambda: next(clock))
            self.assertEqual(len([c for c in device.commands if c[0] == "maestro"]), 4 if again else 3)
            if not again:
                self.assertIn("Maestro stopped at 390; no time left for a second flow of its 1 unshot",
                              printed.getvalue())

    def test_maestro_passing_without_a_screenshot_still_fails(self):
        device = FakeDevice(self.STATES, skip="B01-home-390")
        with self.assertRaisesRegex(app_steps.StepError, r"^screenshots missing \(1\): B01-home-390\.png$"):
            app_steps.shoot("/tmp/app.apk", os.path.join(self.root, "out"), run=device)

    def test_a_display_that_hangs_is_stopped_and_diagnosed(self):
        out = os.path.join(self.root, "out")
        device = FakeDevice(self.STATES, hang_at="390")
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            with self.assertRaisesRegex(app_steps.StepError, "Maestro failed at 390;"):
                app_steps.shoot("/tmp/app.apk", out, run=device)
        # No second flow after one that ran out of time: that isn't the emulator dropping out.
        self.assertEqual(device.timeouts, [app_steps.display_timeout(2)] * 3)
        self.assertEqual(app_steps.display_timeout(2), 97.7)
        self.assertIn("still running at 390 after 97.7 s", printed.getvalue())
        self.assertTrue(os.path.isfile(os.path.join(out, "maestro", "diagnosis-390.txt")))

    def test_demo_mode_failing_costs_only_the_repeat(self):
        # Demo mode gets its own time; if it fails or hangs, the log says so and every state is still shot.
        for failure in (subprocess.CalledProcessError(1, app_steps.DEMO),
                        subprocess.TimeoutExpired(app_steps.DEMO, app_steps.DEMO_TIMEOUT)):
            device = FakeDevice(self.STATES, demo_fails=failure)
            out = os.path.join(self.root, f"out-{type(failure).__name__}")
            with contextlib.redirect_stdout(io.StringIO()) as printed:
                app_steps.shoot("/tmp/app.apk", out, run=device)
            self.assertEqual(device.demo_timeouts, [app_steps.DEMO_TIMEOUT] * 3)
            self.assertIn(f"demo mode not set at 390 ({type(failure).__name__}): its status bar may differ",
                          printed.getvalue())
            self.assertEqual(len(os.listdir(os.path.join(out, "shots"))), 6)

    def test_a_diagnosis_never_hides_the_failure(self):
        folder = os.path.join(self.root, "d")
        os.makedirs(folder)

        def broken(args, **kwargs):
            if args[0] == "adb":
                raise subprocess.TimeoutExpired(args, 90)
            return done()
        app_steps.diagnose(broken, folder, "390")
        with open(os.path.join(folder, "diagnosis-390.txt"), encoding="utf-8") as f:
            self.assertIn("no window hierarchy", f.read())

    def test_screen_text_names_what_maestro_could_find(self):
        self.assertEqual(app_steps.screen_text(""), ["no window hierarchy: empty"])
        self.assertEqual(app_steps.screen_text("ERROR: null root node returned by UiTestAutomationBridge."),
                         ["no window hierarchy: ERROR: null root node returned by UiTestAutomationBridge."])
        self.assertEqual(app_steps.screen_text("<hierarchy><node class='a' bounds='[0,0][1,1]'/></hierarchy>"),
                         ["the window hierarchy names no element"])
        many = "<hierarchy>" + "".join(f"<node class='t' text='{i}'/>" for i in range(80)) + "</hierarchy>"
        self.assertEqual(len(app_steps.screen_text(many)), 60)


class Kvm(Scratch):
    def test_no_device_fails_plainly(self):
        with self.assertRaisesRegex(app_steps.StepError, "no hardware acceleration"):
            app_steps.kvm(device=os.path.join(self.root, "kvm"), run=lambda *a, **k: done())

    def test_opens_the_device_to_the_runners_user(self):
        device = os.path.join(self.root, "kvm")
        write(device, "")
        seen = []
        app_steps.kvm(device=device, run=lambda args, **kwargs: seen.append((args, kwargs.get("input"))), can_open=lambda p: True,
                      wait=lambda s: self.fail("no wait when the device opens at once"))
        self.assertEqual(seen[0], (["sudo", "tee", "/etc/udev/rules.d/99-kvm4all.rules"], app_steps.KVM_RULE))
        self.assertEqual([s[0] for s in seen[1:]], [["sudo", "udevadm", "control", "--reload-rules"],
                                                    ["sudo", "udevadm", "trigger", "--name-match=kvm"],
                                                    ["sudo", "udevadm", "settle", "--timeout=30"]])

    def test_waits_for_udev_to_apply_the_rule(self):
        device = os.path.join(self.root, "kvm")
        write(device, "")
        answers, waits = [False, False, True], []
        app_steps.kvm(device=device, run=lambda *a, **k: done(), can_open=lambda p: answers.pop(0), wait=waits.append)
        self.assertEqual((answers, waits), ([], [1, 1]))

    def test_gives_up_after_its_attempts(self):
        device = os.path.join(self.root, "kvm")
        write(device, "")
        looks, waits = [], []
        with self.assertRaisesRegex(app_steps.StepError, "can't open it, 3 s after udev settled"):
            app_steps.kvm(device=device, run=lambda *a, **k: done(), can_open=lambda p: looks.append(p) or False,
                          attempts=3, wait=waits.append)
        self.assertEqual((len(looks), waits), (3, [1, 1]))


class Maestro(Scratch):
    def archive(self, members):
        path = os.path.join(self.root, "made.zip")
        with zipfile.ZipFile(path, "w") as z:
            for name, data in members.items():
                z.writestr(name, data)
        return path

    def fetcher(self, path):
        def fetch(url, dest):
            self.assertEqual(url, app_steps.MAESTRO_URL)
            shutil.copyfile(path, dest)
        return fetch

    def test_installs_the_checked_archive_and_puts_it_on_the_path(self):
        made = self.archive({"maestro/bin/maestro": "#!/bin/sh\n", "maestro/lib/x.jar": "jar"})
        dest, path_file = os.path.join(self.root, "m"), os.path.join(self.root, "path")
        binary = app_steps.install_maestro(dest, fetch=self.fetcher(made), expected=app_steps.sha256(made), path_file=path_file)
        self.assertEqual(binary, os.path.join(dest, "maestro", "bin", "maestro"))
        self.assertTrue(os.access(binary, os.X_OK))
        self.assertFalse(os.path.exists(os.path.join(dest, "maestro.zip")))
        with open(path_file, encoding="utf-8") as f:
            self.assertEqual(f.read(), os.path.join(dest, "maestro", "bin") + "\n")

    def test_refuses_another_archive_or_one_that_escapes(self):
        made = self.archive({"maestro/bin/maestro": "x"})
        with self.assertRaisesRegex(app_steps.StepError, "SHA-256"):
            app_steps.install_maestro(os.path.join(self.root, "a"), fetch=self.fetcher(made))
        escaping = self.archive({"../evil": "x", "maestro/bin/maestro": "x"})
        with self.assertRaisesRegex(app_steps.StepError, "outside"):
            app_steps.install_maestro(os.path.join(self.root, "b"), fetch=self.fetcher(escaping),
                                      expected=app_steps.sha256(escaping))
        linked = os.path.join(self.root, "linked.zip")
        with zipfile.ZipFile(linked, "w") as z:
            z.writestr("maestro/bin/maestro", "x")
            info = zipfile.ZipInfo("maestro/lib/link")
            info.external_attr = 0o120777 << 16
            z.writestr(info, "/etc/passwd")
        with self.assertRaisesRegex(app_steps.StepError, "is a link"):
            app_steps.install_maestro(os.path.join(self.root, "d"), fetch=self.fetcher(linked), expected=app_steps.sha256(linked))
        empty = self.archive({"other/file": "x"})
        with self.assertRaisesRegex(app_steps.StepError, "no maestro/bin/maestro"):
            app_steps.install_maestro(os.path.join(self.root, "c"), fetch=self.fetcher(empty), expected=app_steps.sha256(empty))

    def answers(self, *said):
        """A fetch that says each of `said` in turn, an error raised or the file put there, and the calls made."""
        left, calls = list(said), []

        def fetch(url, dest):
            calls.append(url)
            answer = left.pop(0)
            if isinstance(answer, BaseException):
                raise answer
            write(dest, answer)
        return fetch, calls

    @staticmethod
    def refused(code):
        return urllib.error.HTTPError(app_steps.MAESTRO_URL, code, "said", {}, None)

    def test_a_download_held_back_or_cut_off_is_asked_for_again(self):
        dest = os.path.join(self.root, "maestro.zip")
        for passing in (self.refused(403), self.refused(429), self.refused(408), self.refused(502), urllib.error.URLError("no route"),
                        urllib.error.ContentTooShortError("got 3 of 9 bytes", None), ConnectionResetError("reset"),
                        TimeoutError("timed out"), ssl.SSLError("bad record"), http.client.IncompleteRead(b"")):
            with self.subTest(answer=repr(passing)):
                fetch, calls = self.answers(passing, passing, "the file")
                waits = []
                app_steps.download(app_steps.MAESTRO_URL, dest, fetch=fetch, wait=waits.append)
                self.assertEqual((len(calls), waits), (3, list(app_steps.DOWNLOAD_WAITS[:2])))
                with open(dest, encoding="utf-8") as f:
                    self.assertEqual(f.read(), "the file")

    def test_a_download_still_refused_stops_with_its_address_and_the_answer(self):
        fetch, calls = self.answers(*[self.refused(403)] * 9)
        waits = []
        with self.assertRaisesRegex(app_steps.StepError, r"maestro\.zip: HTTP Error 403"):
            app_steps.download(app_steps.MAESTRO_URL, "x", fetch=fetch, wait=waits.append)
        self.assertEqual((len(calls), waits), (len(app_steps.DOWNLOAD_WAITS) + 1, list(app_steps.DOWNLOAD_WAITS)))
        # Within the step's own limit even when each try is a connection that says nothing.
        with open(os.path.join(ROOT, ".github", "workflows", "app.yml"), encoding="utf-8") as f:
            step = f.read().split("- name: Maestro\n")[1]
        self.assertLess(sum(app_steps.DOWNLOAD_WAITS) + (len(app_steps.DOWNLOAD_WAITS) + 1) * app_steps.DOWNLOAD_STALL,
                        int(re.match(r"\s*timeout-minutes: (\d+)\n", step)[1]) * 60)

    def test_a_connection_that_says_nothing_is_cut_and_the_limit_is_put_back(self):
        before, seen = socket.getdefaulttimeout(), []

        def fetch(url, dest):
            seen.append(socket.getdefaulttimeout())
            if len(seen) == 1:
                raise TimeoutError("timed out")
        app_steps.download(app_steps.MAESTRO_URL, "x", fetch=fetch, wait=lambda s: seen.append(socket.getdefaulttimeout()))
        self.assertEqual(seen, [app_steps.DOWNLOAD_STALL, before, app_steps.DOWNLOAD_STALL])
        self.assertEqual(socket.getdefaulttimeout(), before)

    def test_a_file_that_is_not_there_or_a_full_disk_is_not_asked_for_again(self):
        for answer, error in ((self.refused(404), app_steps.StepError), (self.refused(401), app_steps.StepError),
                              (OSError(28, "No space left on device"), OSError)):
            with self.subTest(answer=repr(answer)):
                fetch, calls = self.answers(answer, "the file")
                with self.assertRaises(error):
                    app_steps.download(app_steps.MAESTRO_URL, "x", fetch=fetch, wait=self.fail)
                self.assertEqual(len(calls), 1)

    def test_a_wrong_archive_is_downloaded_once(self):
        fetch, calls = self.answers("another file", "another file")
        with self.assertRaisesRegex(app_steps.StepError, "SHA-256"):
            app_steps.install_maestro(os.path.join(self.root, "w"), fetch=lambda url, dest: app_steps.download(
                url, dest, fetch=fetch, wait=self.fail))
        self.assertEqual(len(calls), 1)
        self.assertIs(inspect.signature(app_steps.install_maestro).parameters["fetch"].default, app_steps.download)

    def test_the_pin_is_a_release_and_a_digest(self):
        self.assertRegex(app_steps.MAESTRO_VERSION, r"^\d+\.\d+\.\d+$")
        self.assertRegex(app_steps.MAESTRO_SHA256, r"^[0-9a-f]{64}$")
        self.assertRegex(app_steps.EAS_CLI_VERSION, r"^\d+\.\d+\.\d+$")


class EasCli(Scratch):
    def fake_npm(self, version):
        seen = []

        def run(args, **kwargs):
            seen.append((args, kwargs["cwd"], sorted(os.listdir(kwargs["cwd"]))))
            write(os.path.join(kwargs["cwd"], "node_modules", ".bin", "eas"), "#!/bin/sh\n")
            write(os.path.join(kwargs["cwd"], "node_modules", "eas-cli", "package.json"), json.dumps({"version": version}))
            return done()
        return seen, run

    def test_installs_the_locked_tree_running_no_install_script(self):
        dest = os.path.join(self.root, "eas")
        seen, run = self.fake_npm(app_steps.EAS_CLI_VERSION)
        binary = app_steps.install_eas(dest, run=run)
        self.assertEqual(binary, os.path.join(dest, "node_modules", ".bin", "eas"))
        self.assertEqual(seen, [(["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"], dest,
                                 ["package-lock.json", "package.json"])])
        with self.assertRaisesRegex(app_steps.StepError, "installed no eas"):
            app_steps.install_eas(os.path.join(self.root, "none"), run=lambda args, **kwargs: done())
        with self.assertRaisesRegex(app_steps.StepError, "not the pinned"):
            app_steps.install_eas(os.path.join(self.root, "other"), run=self.fake_npm("28.3.0")[1])

    def test_the_pins_agree_and_every_package_is_locked_by_integrity(self):
        with open(os.path.join(app_steps.EAS_PIN, "package.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["dependencies"], {"eas-cli": app_steps.EAS_CLI_VERSION})
        with open(os.path.join(app_steps.EAS_PIN, "package-lock.json"), encoding="utf-8") as f:
            lock = json.load(f)
        packages = {name: entry for name, entry in lock["packages"].items() if name}
        self.assertEqual(packages["node_modules/eas-cli"]["version"], app_steps.EAS_CLI_VERSION)
        for name, entry in packages.items():
            self.assertTrue(entry.get("integrity", "").startswith("sha512-"), name)
            self.assertTrue(entry.get("resolved", "").startswith("https://registry.npmjs.org/"), name)


class Build(Scratch):
    def test_prebuild_then_a_release_build_for_the_emulators_abi(self):
        seen = []

        def run(args, **kwargs):
            seen.append((args, kwargs.get("cwd"), (kwargs.get("env") or {}).get("JAVA_HOME")))
            if args[0] == "./gradlew":
                write(os.path.join(self.work, "apps/mobile/android/app/build/outputs/apk/release/app-release.apk"), "apk")
            return done(out=json.dumps(CONFIG))
        app_steps.build(os.path.join(self.root, "out"), run=run, env={"JAVA_HOME_17_X64": "/jdk17", "PATH": "/bin"})
        self.assertEqual(seen[1], (["pnpm", "--dir", "apps/mobile", "exec", "expo", "prebuild", "--platform", "android",
                                    "--no-install", "--clean"], None, "/jdk17"))
        self.assertEqual(seen[2], (["./gradlew", "--no-daemon", "--stacktrace", "assembleRelease", "-PreactNativeArchitectures=x86_64"],
                                   os.path.join("apps/mobile", "android"), "/jdk17"))
        self.assertTrue(os.path.isfile(os.path.join(self.root, "out", "app.apk")))

    def gradle_runs(self, answers):
        calls = []

        def run(args, **kwargs):
            calls.append((list(args), kwargs))
            code, text = answers.pop(0)
            return done(code, out=text)
        return calls, run

    def test_a_failed_download_is_tried_once_more_from_centrals_copy(self):
        portal = ("Plugin [id: 'org.gradle.toolchains.foojay-resolver-convention', version: '1.0.0'] was not found\n"
                  "- Plugin Repositories (could not resolve plugin artifact 'org.gradle.toolchains…:1.0.0')")
        calls, run = self.gradle_runs([(1, portal), (0, "BUILD SUCCESSFUL")])
        waits = []
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            app_steps.gradle(run, "apps/mobile/android", {}, retry_mirror=True, wait=waits.append)
        self.assertEqual([args for args, _ in calls],
                         [app_steps.GRADLE, app_steps.GRADLE + ["--init-script", app_steps.MIRROR]])
        self.assertIn("--stacktrace", app_steps.GRADLE)
        self.assertEqual(waits, [30])
        self.assertEqual((calls[0][1]["stdout"], calls[0][1]["stderr"]), (subprocess.PIPE, subprocess.STDOUT))
        self.assertIn("BUILD SUCCESSFUL", printed.getvalue())
        self.assertIn("trying again in 30 s with Maven Central read from Google's copy (2 of 2)", printed.getvalue())
        refused = "> Could not GET 'https://repo.maven.apache.org/x.pom'. Received status code 429 from server"
        calls, run = self.gradle_runs([(1, refused), (1, "Read timed out")])
        with contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(app_steps.StepError, r"exit 1, attempt 2 of 2"):
                app_steps.gradle(run, "apps/mobile/android", {}, retry_mirror=True, wait=lambda seconds: None)
        self.assertEqual(len(calls), 2)
        self.assertRegex("Received status code 429 from server: Too Many Requests", app_steps.DOWNLOAD_FAILED)

    def test_the_mirror_script_points_only_central_at_googles_copy(self):
        with open(app_steps.MIRROR, encoding="utf-8") as f:
            script = f.read()
        self.assertIn("def central = ['repo.maven.apache.org', 'repo1.maven.org']", script)
        self.assertIn("def mirror = 'https://maven-central.storage-download.googleapis.com/maven2/'", script)
        for container in ("settings.pluginManagement.repositories", "settings.dependencyResolutionManagement.repositories",
                          "project.buildscript.repositories", "project.repositories"):
            self.assertIn(f"useMirror({container})", script)
        # The plugin portal redirects what it doesn't host to Central (run 47946438185): Google's copy goes
        # first among the plugin repositories, and the portal, Gradle's default, comes back after it.
        before = script[script.index("beforeSettings {"):script.index("settingsEvaluated {")]
        self.assertLess(before.index("settings.pluginManagement.repositories.maven {"), before.index("useMirror("))
        self.assertIn("repository.url = mirror", before)
        after = script[script.index("settingsEvaluated {"):script.index("allprojects {")]
        self.assertIn("if (repositories.names == [mirrorName] as Set) {\n        repositories.gradlePluginPortal()", after)
        self.assertNotIn("http://", script)

    def test_the_attempts_share_one_deadline(self):
        clock, timeouts = [0.0], []

        def run(args, **kwargs):
            timeouts.append(kwargs["timeout"])
            clock[0] += 30 * 60  # each attempt takes 30 minutes, then fails a download
            return done(1, out="Could not GET 'https://plugins.gradle.org/x'")
        with contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(app_steps.StepError, "attempt 1 of 2"):
                app_steps.gradle(run, "apps/mobile/android", {}, retry_mirror=True, now=lambda: clock[0],
                                 wait=lambda seconds: None)
        self.assertEqual(timeouts, [40 * 60])  # 10 minutes left: less than a whole build takes
        clock[0], timeouts[:] = 0.0, []

        def quick(args, **kwargs):
            timeouts.append(kwargs["timeout"])
            clock[0] += 60
            return done(1 if len(timeouts) == 1 else 0, out="Could not GET 'https://plugins.gradle.org/x'")

        def wait(seconds):
            clock[0] += seconds
        with contextlib.redirect_stdout(io.StringIO()):
            app_steps.gradle(quick, "apps/mobile/android", {}, retry_mirror=True, now=lambda: clock[0], wait=wait)
        self.assertEqual(timeouts, [40 * 60, 39 * 60 - 30])  # the wait counts against the deadline

    def test_a_build_still_running_is_stopped_with_what_it_printed(self):
        def run(args, **kwargs):
            raise subprocess.TimeoutExpired(args, kwargs["timeout"], output=b"> Task :app:compileReleaseKotlin\n")
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            with self.assertRaisesRegex(app_steps.StepError, "still running after 40 minutes"):
                app_steps.gradle(run, "apps/mobile/android", {})
        self.assertIn("compileReleaseKotlin", printed.getvalue())

    def test_any_other_failure_stops_at_once(self):
        calls, run = self.gradle_runs([(1, "e: file.kt:3:1 Unresolved reference: foo\nBUILD FAILED")])
        with contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(app_steps.StepError, r"exit 1, attempt 1 of 2"):
                app_steps.gradle(run, "apps/mobile/android", {}, retry_mirror=True, wait=self.fail)
        self.assertEqual(len(calls), 1)

    # ADR-034: Google's copy of Central serves only the emulator's screenshot APK, and only when asked.
    def test_without_the_option_a_failed_download_is_not_tried_again(self):
        refused = "> Could not GET 'https://repo.maven.apache.org/x.pom'. Received status code 429 from server"
        calls, run = self.gradle_runs([(1, refused)])
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            with self.assertRaisesRegex(app_steps.StepError, r"exit 1, attempt 1 of 1"):
                app_steps.gradle(run, "apps/mobile/android", {}, wait=self.fail)
        self.assertEqual([args for args, _ in calls], [app_steps.GRADLE])
        self.assertNotIn("Google's copy", printed.getvalue())

    def test_another_command_is_run_as_given_and_retried_with_the_mirror_only_when_asked(self):
        command = ["./gradlew", "--no-daemon", "assembleRelease"]
        calls, run = self.gradle_runs([(0, "BUILD SUCCESSFUL")])
        with contextlib.redirect_stdout(io.StringIO()):
            app_steps.gradle(run, "apps/mobile/android", {}, command=command)
        self.assertEqual([args for args, _ in calls], [command])
        calls, run = self.gradle_runs([(1, "Read timed out"), (0, "BUILD SUCCESSFUL")])
        with contextlib.redirect_stdout(io.StringIO()):
            app_steps.gradle(run, "apps/mobile/android", {}, retry_mirror=True, command=command, wait=lambda s: None)
        self.assertEqual([args for args, _ in calls], [command, command + ["--init-script", app_steps.MIRROR]])
        self.assertEqual(command, ["./gradlew", "--no-daemon", "assembleRelease"])  # left as it was given

    def test_build_passes_the_option_on_and_leaves_it_off_by_default(self):
        for asked in (False, True):
            with self.subTest(retry_mirror=asked):
                seen = []

                def gradle(run, cwd, env, retry_mirror=False, **kwargs):
                    seen.append(retry_mirror)
                    write(os.path.join(self.work, "apps/mobile/android/app/build/outputs/apk/release/app-release.apk"), "apk")
                with mock.patch.object(app_steps, "gradle", gradle):
                    app_steps.build(os.path.join(self.root, "out"), run=lambda args, **kwargs: done(out=json.dumps(CONFIG)),
                                    env={}, **({"retry_mirror": True} if asked else {}))
                self.assertEqual(seen, [asked])

    def test_no_apk_fails(self):
        with self.assertRaisesRegex(app_steps.StepError, "made no"):
            app_steps.build(os.path.join(self.root, "out"), run=lambda args, **kwargs: done(out=json.dumps(CONFIG)), env={})


def evidence_folder(root, states=("B01-home", "B01-empty"), sheets=True):
    folder = os.path.join(root, "evidence-run")
    for state in states:
        for variant in app_steps.VARIANTS:
            write(os.path.join(folder, "shots", f"{state}-{variant}.png"), PNG)
    if sheets:
        for screen in sorted({app_steps.family(state) for state in states}):
            for variant in app_steps.VARIANTS:
                write(os.path.join(folder, f"contact-{screen}-{variant}.jpg"), JPEG)
        write(os.path.join(folder, f"beside-{states[0]}.jpg"), JPEG)
    return folder


class Sheets(Scratch):
    def setUp(self):
        super().setUp()
        self.folder = evidence_folder(self.root, sheets=False)
        write(os.path.join(self.work, "design/reference/ux-v1/B01.png"), PNG)
        write(os.path.join(self.folder, "states.json"),
              json.dumps([{"id": "B01-home", "reference": "design/reference/ux-v1/B01.png"}, {"id": "B01-empty"}]))

    def test_labels_come_before_the_images_and_each_file_is_read_as_its_type(self):
        seen = []
        app_steps.sheets(self.folder, run=lambda args, **kwargs: seen.append(args))
        self.assertEqual(len(seen), 4)  # three sheets, one side-by-side
        for args in seen:
            self.assertEqual(args[:2], ["montage", "-label"])
            images = [a for a in args if a.startswith(("png:", "jpg:"))]
            self.assertTrue(images[-1].startswith("jpg:") and images[-1].endswith(".jpg"))
            self.assertLess(args.index("-label"), args.index(images[0]))
        # Up to six screenshots a row, and no wider than the states need.
        self.assertEqual([args[args.index("-tile") + 1] for args in seen], ["2x"] * 4)
        self.assertIn("png:design/reference/ux-v1/B01.png", seen[3])
        self.assertTrue(seen[3][-1].endswith("beside-B01-home.jpg"))
        self.assertFalse(os.path.exists(os.path.join(self.folder, "states.json")))

    @unittest.skipUnless(shutil.which("montage") and shutil.which("convert"), "ImageMagick isn't installed")
    def test_real_sheets(self):
        for name in os.listdir(os.path.join(self.folder, "shots")) + ["../../repo/design/reference/ux-v1/B01.png"]:
            path = os.path.normpath(os.path.join(self.folder, "shots", name))
            subprocess.run(["convert", "-size", "117x253", "xc:#1F5C3A", f"png:{path}"], check=True)
        app_steps.sheets(self.folder)
        shots, sheet_names, beside = app_steps.check(self.folder)
        self.assertEqual(sheet_names, ["contact-B01-320.jpg", "contact-B01-390-200.jpg", "contact-B01-390.jpg"])
        self.assertEqual(beside, ["beside-B01-home.jpg"])
        width = subprocess.run(["identify", "-format", "%w", "jpg:" + os.path.join(self.folder, "contact-B01-390.jpg")],
                               capture_output=True, text=True, check=True).stdout
        self.assertEqual(width, str(2 * (390 + 16)))

    def test_a_sheet_is_six_screenshots_wide_at_most(self):
        states = [{"id": f"S01-{i}"} for i in range(8)]
        self.shots(states)
        seen = []
        app_steps.sheets(self.folder, run=lambda args, **kwargs: seen.append(args))
        self.assertEqual([args[args.index("-tile") + 1] for args in seen], ["6x"] * 3)

    def shots(self, states, data=PNG):
        for item in states:
            for variant in app_steps.VARIANTS:
                write(os.path.join(self.folder, "shots", f"{item['id']}-{variant}.png"), data)
        write(os.path.join(self.folder, "states.json"), json.dumps(states))

    def test_one_sheet_per_screen_and_display_with_its_states_in_the_labs_order(self):
        states = [{"id": "M04-b"}, {"id": "B02-z"}, {"id": "M04-a"}, {"id": "components-boutons"},
                  {"id": "B02-a"}, {"id": "components-champs"}]
        self.shots(states)
        seen = []
        app_steps.sheets(self.folder, run=lambda args, **kwargs: seen.append(args))
        made = {os.path.basename(args[-1]): [os.path.basename(a)[:-len("-390.png")] for a in args
                                              if a.startswith("png:") and a.endswith("-390.png")]
                for args in seen}
        self.assertEqual(sorted(made), sorted(f"contact-{screen}-{variant}.jpg" for screen in ("M04", "B02", "components")
                                              for variant in app_steps.VARIANTS))
        self.assertEqual(made["contact-M04-390.jpg"], ["M04-b", "M04-a"])
        self.assertEqual(made["contact-B02-390.jpg"], ["B02-z", "B02-a"])
        self.assertEqual(made["contact-components-390.jpg"], ["components-boutons", "components-champs"])
        self.assertEqual([args[args.index("-tile") + 1] for args in seen], ["2x"] * 9)

    def test_a_screen_too_tall_for_one_sheet_is_cut_into_pages(self):
        # 390 points wide and 8 440 tall once scaled: two rows of 8 480-pixel tiles fit under 24 000.
        states = [{"id": f"B05-{i:02}"} for i in range(13)]
        self.shots(states, png(1170, 25320))
        seen = []
        app_steps.sheets(self.folder, run=lambda args, **kwargs: seen.append(args))
        pages = {os.path.basename(args[-1]): sum(a.startswith("png:") for a in args) for args in seen}
        self.assertEqual(pages, {f"contact-B05-{variant}-p{n}.jpg": count for variant in app_steps.VARIANTS
                                 for n, count in ((1, 12), (2, 1))})
        # Every page is laid out six screenshots wide, so a screen's pages line up.
        self.assertEqual({args[args.index("-tile") + 1] for args in seen}, {"6x"})

    def test_a_screen_of_more_pages_than_names_allow_is_refused(self):
        self.shots([{"id": "B05-a"}])
        with mock.patch.object(web_evidence, "pages", return_value=[["x"]] * 100):
            with self.assertRaisesRegex(app_steps.StepError, "100 pages of B05's 390 screenshots: more than 99"):
                app_steps.sheets(self.folder, run=lambda args, **kwargs: None)

    def test_a_screenshot_no_sheet_can_hold_is_refused_by_name(self):
        self.shots([{"id": "B05-long"}], png(1170, 40000))
        with self.assertRaisesRegex(ValueError, "too large for a contact sheet .*B05-long-390.png"):
            app_steps.sheets(self.folder, run=lambda args, **kwargs: None)


class Check(Scratch):
    def test_what_shoot_and_sheets_make(self):
        shots, sheet_names, beside = app_steps.check(evidence_folder(self.root))
        self.assertEqual(len(shots), 6)
        self.assertEqual(sheet_names, ["contact-B01-320.jpg", "contact-B01-390-200.jpg", "contact-B01-390.jpg"])
        self.assertEqual(beside, ["beside-B01-home.jpg"])

    def test_the_readme_lists_a_screens_sheets_by_display_then_page(self):
        names = ["contact-B05-390-p10.jpg", "contact-B05-320.jpg", "contact-A01-390.jpg", "contact-B05-390-p2.jpg"]
        text = app_steps.readme("b", SHA, "https://example.invalid/run/1", ["B05-a-390.png"], names, [])
        listed = re.findall(r"^- `(contact-[^`]+)`", text, re.M)
        self.assertEqual(listed, ["contact-A01-390.jpg", "contact-B05-390-p2.jpg", "contact-B05-390-p10.jpg",
                                  "contact-B05-320.jpg"])
        self.assertIn("B05's contact sheet at 390 points, page 10.", text)
        self.assertEqual(list(app_steps.DISPLAYS), list(app_steps.VARIANTS))

    def test_a_sheets_name_says_its_screen_display_and_page(self):
        self.assertEqual(app_steps.SHEET.fullmatch("contact-B02-390-200.jpg").groups(), ("B02", "390-200", None))
        self.assertEqual(app_steps.SHEET.fullmatch("contact-B02-390-p2.jpg").groups(), ("B02", "390", "2"))
        self.assertEqual(app_steps.SHEET.fullmatch("contact-components-320.jpg").groups(), ("components", "320", None))
        for name in ("contact-390.jpg", "contact-B02-1280.jpg", "contact-B02-390-p0.jpg", "contact-B-02-390.jpg",
                     "contact-B02-390.png"):
            self.assertIsNone(app_steps.SHEET.fullmatch(name), name)

    def test_each_screen_has_its_sheets_at_each_display_whole_or_in_pages(self):
        states = ("B01-home", "M04-vide")
        good = evidence_folder(os.path.join(self.root, "good"), states)
        for variant in app_steps.VARIANTS:
            os.remove(os.path.join(good, f"contact-M04-{variant}.jpg"))
            for n in (1, 2):
                write(os.path.join(good, f"contact-M04-{variant}-p{n}.jpg"), JPEG)
        self.assertEqual(len(app_steps.check(good)[1]), 9)
        cases = {
            "a screen without its sheet": (["contact-M04-390.jpg"], []),
            "a sheet for a screen with no screenshot": ([], ["contact-B09-390.jpg"]),
            "one page alone": (["contact-M04-390.jpg"], ["contact-M04-390-p1.jpg"]),
            "a page missing": (["contact-M04-390.jpg"], ["contact-M04-390-p1.jpg", "contact-M04-390-p3.jpg"]),
            "a sheet and its pages": ([], ["contact-M04-390-p1.jpg", "contact-M04-390-p2.jpg"]),
        }
        for case, (removed, added) in cases.items():
            folder = evidence_folder(os.path.join(self.root, case.replace(" ", "-")), states)
            for name in removed:
                os.remove(os.path.join(folder, name))
            for name in added:
                write(os.path.join(folder, name), JPEG)
            with self.assertRaisesRegex(ValueError, "not a contact sheet for each screen and display", msg=case):
                app_steps.check(folder)

    def test_anything_else_is_refused(self):
        cases = [
            ("states.json", "[]"), ("shots/notes.txt", "x"), ("shots/B01-home-1280.png", PNG),
            ("shots/B01-home-390.png", JPEG), ("contact-1280.jpg", JPEG), ("beside-Z99.jpg", JPEG),
            ("expo-go.md", "x"), ("app.apk", "x"),
        ]
        for name, data in cases:
            folder = evidence_folder(os.path.join(self.root, name.replace("/", "_")))
            write(os.path.join(folder, name), data)
            with self.assertRaises(ValueError, msg=name):
                app_steps.check(folder)
        with self.assertRaises(ValueError):
            app_steps.check(self.empty())

    def test_a_partial_run_is_refused(self):
        folder = evidence_folder(os.path.join(self.root, "a"))
        os.remove(os.path.join(folder, "shots", "B01-empty-320.png"))
        with self.assertRaisesRegex(ValueError, "screenshots missing: B01-empty-320.png"):
            app_steps.check(folder)
        folder = evidence_folder(os.path.join(self.root, "b"))
        os.remove(os.path.join(folder, "contact-B01-390-200.jpg"))
        with self.assertRaisesRegex(ValueError, "a contact sheet for each screen and display: B01 at 390-200 has none"):
            app_steps.check(folder)

    def test_links_are_refused(self):
        real = evidence_folder(os.path.join(self.root, "real"))
        folder = os.path.join(self.root, "linked")
        os.makedirs(folder)
        for name in os.listdir(real):
            if name != "shots":
                shutil.copy(os.path.join(real, name), folder)
        os.symlink(os.path.join(real, "shots"), os.path.join(folder, "shots"))
        with self.assertRaisesRegex(ValueError, "not evidence"):
            app_steps.check(folder)
        folder = evidence_folder(os.path.join(self.root, "c"))
        shot = os.path.join(folder, "shots", "B01-home-390.png")
        os.remove(shot)
        os.symlink(os.path.join(real, "shots", "B01-home-390.png"), shot)
        with self.assertRaisesRegex(ValueError, "not a screenshot"):
            app_steps.check(folder)

    def empty(self):
        folder = os.path.join(self.root, "empty")
        os.makedirs(os.path.join(folder, "shots"))
        return folder


class Publish(Scratch):
    def setUp(self):
        super().setUp()
        self.remote = os.path.join(self.root, "remote.git")
        self.sh("git", "init", "-q", "--bare", self.remote)
        self.sh("git", "config", "uploadpack.allowFilter", "true", cwd=self.remote)
        seed = os.path.join(self.root, "seed")
        self.sh("git", "init", "-q", "-b", "evidence", seed)
        self.commit(seed, "README.md", "evidence\n")
        self.commit(seed, "api/st0-app-check/0123456/app/expo-go.md", "the preview\n")
        self.commit(seed, "api/st0-app-check/0123456/app/shots/OLD-390.png", "an older run\n")
        self.commit(seed, "api/st0-app-check/0123456/web/x.png", "the web's\n")
        self.sh("git", "push", "-q", self.remote, "evidence", cwd=seed)

    def evidence(self):
        clone = os.path.join(self.root, f"clone{len(os.listdir(self.root))}")
        self.sh("git", "clone", "-q", "--branch", "evidence", self.remote, clone)
        return clone

    def test_the_screenshots_replace_an_older_run_and_keep_the_preview(self):
        source = evidence_folder(self.root)
        self.assertEqual(app_steps.publish(source, self.remote, "api/st0-app-check", SHA, "https://example.invalid/run/2",
                                           wait=lambda s: None), 0)
        clone = self.evidence()
        folder = os.path.join(clone, "api/st0-app-check/0123456/app")
        self.assertEqual(sorted(os.listdir(folder)), ["README.md", "beside-B01-home.jpg", "contact-B01-320.jpg",
                                                      "contact-B01-390-200.jpg", "contact-B01-390.jpg", "expo-go.md",
                                                      "shots"])
        self.assertNotIn("OLD-390.png", os.listdir(os.path.join(folder, "shots")))
        self.assertTrue(os.path.isfile(os.path.join(clone, "api/st0-app-check/0123456/web/x.png")))
        with open(os.path.join(folder, "README.md"), encoding="utf-8") as f:
            text = f.read()
        self.assertIn("`shots/`: 6 screenshots of 2 states.", text)
        self.assertIn("- `contact-B01-390-200.jpg`: B01's contact sheet at 390 points with 200 % text.", text)
        self.assertIn("demo mode (8:40, and no other icon)", text)
        self.assertIn("https://example.invalid/run/2", text)
        log = self.sh("git", "log", "--format=%an|%s", "-1", cwd=clone).strip()
        self.assertEqual(log, "github-actions[bot]|api/st0-app-check 0123456: app screenshots")

    def test_the_preview_is_added_beside_the_screenshots(self):
        source = os.path.join(self.root, "preview")
        write(os.path.join(source, "preview.json"), json.dumps({"project": PROJECT, "group": GROUP, "runtime": "exposdk:58.0.0"}))
        run_url = "https://example.invalid/run/3"
        self.assertEqual(app_steps.publish_preview(source, self.remote, "api/st0-app-check", SHA, run_url,
                                                   wait=lambda s: None), 0)
        folder = os.path.join(self.evidence(), "api/st0-app-check/0123456/app")
        self.assertEqual(sorted(os.listdir(folder)), ["expo-go.md", "shots"])
        with open(os.path.join(folder, "expo-go.md"), encoding="utf-8") as f:
            self.assertEqual(f.read(), app_steps.preview_text("api/st0-app-check", SHA, run_url, PROJECT, GROUP,
                                                              "exposdk:58.0.0"))

    def test_the_preview_is_checked_before_anything_is_pushed(self):
        source = os.path.join(self.root, "preview")
        write(os.path.join(source, "preview.json"),
              json.dumps({"project": PROJECT, "group": GROUP, "runtime": "exposdk:58.0.0` ![x](https://e.invalid/x.png)"}))
        before = self.sh("git", "ls-remote", self.remote, "refs/heads/evidence")
        with self.assertRaises(ValueError):
            app_steps.publish_preview(source, self.remote, "api/st0-app-check", SHA, "https://example.invalid/run/3",
                                      wait=lambda s: None)
        self.assertEqual(self.sh("git", "ls-remote", self.remote, "refs/heads/evidence"), before)

    def test_the_preview_folder_holds_its_ids_alone(self):
        source = os.path.join(self.root, "preview")
        good = {"project": PROJECT, "group": GROUP, "runtime": "exposdk:58.0.0"}
        bad = ["not json", json.dumps([]), json.dumps({**good, "note": "x"}), json.dumps({**good, "group": "g"}),
               json.dumps({**good, "project": GROUP.upper()}), json.dumps({**good, "runtime": "1.0.0"}),
               json.dumps({**good, "runtime": 58})]
        for text in bad:
            write(os.path.join(source, "preview.json"), text)
            with self.assertRaises(ValueError, msg=text):
                app_steps.check_preview(source)
        write(os.path.join(source, "preview.json"), json.dumps(good))
        self.assertEqual(app_steps.check_preview(source), good)
        write(os.path.join(source, "preview.json"), json.dumps(good) + " " * 5000)
        with self.assertRaisesRegex(ValueError, "alone"):
            app_steps.check_preview(source)
        os.remove(os.path.join(source, "preview.json"))
        elsewhere = os.path.join(self.root, "elsewhere.json")
        write(elsewhere, json.dumps(good))
        os.symlink(elsewhere, os.path.join(source, "preview.json"))
        with self.assertRaisesRegex(ValueError, "alone"):
            app_steps.check_preview(source)
        os.remove(os.path.join(source, "preview.json"))
        write(os.path.join(source, "preview.json"), json.dumps(good))
        write(os.path.join(source, "expo-go.md"), "a page from the job with the token\n")
        with self.assertRaisesRegex(ValueError, "alone"):
            app_steps.check_preview(source)


class Preview(Scratch):
    def updates(self, **override):
        base = [{"id": "a", "group": GROUP, "branch": "api/x", "runtimeVersion": "exposdk:58.0.0", "platform": "android"},
                {"id": "b", "group": GROUP, "branch": "api/x", "runtimeVersion": "exposdk:58.0.0", "platform": "ios"}]
        for update in base:
            update.update(override)
        return base

    def test_expo_gos_runtime_is_the_sdk_versions(self):
        self.assertEqual(app_steps.expo_go_runtime(CONFIG), "exposdk:58.0.0")
        self.assertEqual(app_steps.expo_go_runtime({**CONFIG, "runtimeVersion": "exposdk:58.0.0"}), "exposdk:58.0.0")
        for runtime in (None, {"policy": "appVersion"}, {"policy": "fingerprint"}, "1.0.0", "exposdk:57.0.0"):
            with self.assertRaisesRegex(app_steps.StepError, "sdkVersion"):
                app_steps.expo_go_runtime({**CONFIG, "runtimeVersion": runtime})
        with self.assertRaisesRegex(app_steps.StepError, "no SDK version"):
            app_steps.expo_go_runtime({**CONFIG, "sdkVersion": None})

    def test_one_group_for_android_and_ios_at_that_runtime(self):
        self.assertEqual(app_steps.update_group(json.dumps(self.updates()), "exposdk:58.0.0"), GROUP)
        cases = [
            "nope", "[]", json.dumps(self.updates()[:1]),
            json.dumps(self.updates(runtimeVersion="1.0.0")),
            json.dumps(self.updates(group="not-a-uuid")),
            json.dumps([self.updates()[0], {**self.updates()[1], "group": PROJECT}]),
        ]
        for text in cases:
            with self.assertRaises(app_steps.StepError, msg=text):
                app_steps.update_group(text, "exposdk:58.0.0")

    def fake_eas(self, linked=True, update=None):
        seen = []

        def run(args, **kwargs):
            seen.append((args, kwargs))
            if args[:5] == ["pnpm", "--dir", "apps/mobile", "exec", "expo"]:
                config = dict(CONFIG)
                if linked and any(a[0][1] == "init" for a in seen):
                    config["extra"] = {"eas": {"projectId": PROJECT}}
                return done(out=json.dumps(config))
            if args[1] == "update":
                return update or done(out=json.dumps(self.updates()), err="Published to the branch api/x\n")
            return done()
        return run, seen

    def test_links_the_project_publishes_and_writes_the_link(self):
        write(os.path.join(self.work, "apps/mobile/package.json"), "{}")
        run, seen = self.fake_eas()
        out, summary = os.path.join(self.root, "out"), os.path.join(self.root, "summary.md")
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            group = app_steps.preview("/eas/bin/eas", out, "api/x", SHA, "https://example.invalid/run/4", run=run,
                                      env={"EXPO_TOKEN": "t0ken", "PATH": "/bin"}, summary=summary)
        self.assertEqual(group, GROUP)
        self.assertIn("Published to the branch", printed.getvalue())  # EAS's progress reaches the log
        commands = [args for args, _ in seen if args[0] == "/eas/bin/eas"]
        self.assertEqual(commands, [
            ["/eas/bin/eas", "init", "--non-interactive", "--force"],
            ["/eas/bin/eas", "update", "--branch", "api/x", "--message", "api/x 0123456", "--environment", "preview",
             "--platform", "all", "--non-interactive", "--json"]])
        for args, kwargs in seen:
            if args[0] == "/eas/bin/eas":
                self.assertEqual(kwargs["cwd"], "apps/mobile")
                self.assertEqual(kwargs["env"]["EAS_NO_VCS"], "1")
                self.assertEqual(kwargs["env"]["EXPO_TOKEN"], "t0ken")
        # The publishing job gets ids only; the run's summary gets the link.
        self.assertEqual(os.listdir(out), ["preview.json"])
        with open(os.path.join(out, "preview.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f), {"project": PROJECT, "group": GROUP, "runtime": "exposdk:58.0.0"})
        with open(summary, encoding="utf-8") as f:
            text = f.read()
        self.assertIn(f"`exp://u.expo.dev/{PROJECT}/group/{GROUP}`", text)
        self.assertIn(f"https://qr.expo.dev/eas-update?projectId={PROJECT}&groupId={GROUP}", text)
        self.assertNotIn("t0ken", text)

    def test_refuses_without_the_app_the_token_or_a_linked_project(self):
        with self.assertRaisesRegex(app_steps.StepError, "no apps/mobile"):
            app_steps.preview("eas", self.root, "api/x", SHA, "u", run=self.fake_eas()[0], env={"EXPO_TOKEN": "t"})
        write(os.path.join(self.work, "apps/mobile/package.json"), "{}")
        with self.assertRaisesRegex(app_steps.StepError, "EXPO_TOKEN is missing"):
            app_steps.preview("eas", self.root, "api/x", SHA, "u", run=self.fake_eas()[0], env={})
        with self.assertRaisesRegex(app_steps.StepError, "no project id"):
            app_steps.preview("eas", self.root, "api/x", SHA, "u", run=self.fake_eas(linked=False)[0], env={"EXPO_TOKEN": "t"})
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            with self.assertRaisesRegex(app_steps.StepError, r"eas update failed \(exit 1\)"):
                app_steps.preview("eas", self.root, "api/x", SHA, "u", run=self.fake_eas(update=done(1, err="quota"))[0],
                                  env={"EXPO_TOKEN": "t"})
        self.assertIn("quota", printed.getvalue())

    def test_refuses_a_dynamic_config(self):
        # Every name Expo's config loader resolves for `./app.config` (@expo/config 58: .ts .mts
        # .cts .mjs .cjs .js, no extension, or a folder with an index), and a link to nowhere.
        app = os.path.join(self.work, "apps/mobile")
        write(os.path.join(app, "package.json"), "{}")
        names = ["app.config.js", "app.config.ts", "app.config.mts", "app.config.cts", "app.config.mjs",
                 "app.config.cjs", "app.config", "app.config/index.js", "app.config.json"]
        for name in names + ["dangling"]:
            if name == "dangling":
                os.symlink(os.path.join(self.root, "nowhere.js"), os.path.join(app, "app.config.js"))
                name = "app.config.js"
            else:
                write(os.path.join(app, name), "module.exports = {}")
            run, seen = self.fake_eas()
            top = name.split("/")[0]
            with self.assertRaisesRegex(app_steps.StepError, f"apps/mobile/{re.escape(top)} is a dynamic app config"):
                app_steps.preview("eas", self.root, "api/x", SHA, "u", run=run, env={"EXPO_TOKEN": "t"})
            self.assertEqual(seen, [])  # nothing ran
            path = os.path.join(app, top)
            shutil.rmtree(path) if os.path.isdir(path) and not os.path.islink(path) else os.remove(path)
        write(os.path.join(app, "app.configuration.md"), "notes")  # a name that only starts alike
        run, seen = self.fake_eas()
        with contextlib.redirect_stdout(io.StringIO()):
            app_steps.preview("eas", os.path.join(self.root, "o"), "api/x", SHA, "u", run=run, env={"EXPO_TOKEN": "t"})
        eas_envs = [kwargs["env"] for args, kwargs in seen if args[0] == "eas"]
        self.assertEqual(len(eas_envs), 2)
        for env in eas_envs:
            self.assertEqual({k: env.get(k) for k in app_steps.QUIET}, app_steps.QUIET)


class Main(Scratch):
    def env(self, **override):
        base = {"GITHUB_REF_TYPE": "branch", "GITHUB_REF_NAME": "api/st0-app-check", "GITHUB_SHA": SHA,
                "GITHUB_SERVER_URL": "https://github.com", "GITHUB_REPOSITORY": "o/r", "GITHUB_RUN_ID": "7",
                "GITHUB_OUTPUT": os.path.join(self.root, "output")}
        base.update(override)
        return base

    def quiet(self, argv, env):
        saved = sys.stdout
        sys.stdout = io.StringIO()
        try:
            return app_steps.main(argv, env=env), sys.stdout.getvalue()
        finally:
            sys.stdout = saved

    def test_runs_on_a_branch_only_and_one_with_a_safe_name(self):
        self.assertEqual(self.quiet(["gate"], self.env(GITHUB_REF_TYPE="tag"))[0], 1)
        code, out = self.quiet(["gate"], self.env(GITHUB_REF_NAME="evidence"))
        self.assertEqual(code, 1)
        self.assertIn("no evidence path", out)

    def test_shoot_takes_one_part_of_one_display_named_in_full(self):
        with mock.patch.object(app_steps, "shoot") as shoot:
            self.assertEqual(self.quiet(["shoot", "--apk", "a.apk", "--out", "o", "--display", "390-200", "--part", "2"],
                                        self.env())[0], 0)
        self.assertEqual(shoot.call_args.args, ("a.apk", "o"))
        self.assertEqual(shoot.call_args.kwargs, {"variants": ("390-200",), "part": 2})
        for wrong in ([], ["--part", "1"], ["--display", "390"], ["--display", "1280", "--part", "1"],
                      ["--display", "390,320", "--part", "1"], ["--display", "390", "--part", "0"],
                      ["--display", "390", "--part", str(app_steps.PARTS + 1)]):
            with self.subTest(argv=wrong):
                with contextlib.redirect_stderr(io.StringIO()), mock.patch.object(app_steps, "shoot") as shoot:
                    with self.assertRaises(SystemExit):
                        app_steps.main(["shoot", "--apk", "a.apk", "--out", "o", *wrong], env=self.env())
                shoot.assert_not_called()

    def test_analytics_are_off(self):
        for name in app_steps.QUIET:
            os.environ.pop(name, None)
        self.quiet(["gate"], self.env(GITHUB_REF_TYPE="tag"))
        self.assertEqual({name: os.environ.get(name) for name in app_steps.QUIET},
                         {"MAESTRO_CLI_NO_ANALYTICS": "1", "EXPO_NO_TELEMETRY": "1", "DISABLE_EAS_ANALYTICS": "1"})

    def test_a_git_failure_ends_in_a_line_not_a_traceback(self):
        def broken():
            raise RuntimeError("git fetch failed: network\nhint: try again")
        saved = app_steps.gate
        app_steps.gate = broken
        try:
            code, out = self.quiet(["gate"], self.env())
        finally:
            app_steps.gate = saved
        self.assertEqual(code, 1)
        self.assertIn("app-steps: gate: git fetch failed: network hint: try again\n", out)
        app_steps.gate = lambda: (_ for _ in ()).throw(subprocess.TimeoutExpired(["pnpm"], 120))
        try:
            code, out = self.quiet(["gate"], self.env())
        finally:
            app_steps.gate = saved
        self.assertEqual(code, 1)
        self.assertIn("timed out after 120 seconds", out)

    def test_the_gate_writes_its_answer(self):
        remote = os.path.join(self.root, "remote.git")
        self.sh("git", "init", "-q", "--bare", "-b", "main", remote)
        self.sh("git", "init", "-q", "-b", "main", self.work)
        self.commit(self.work, "README.md")
        self.sh("git", "remote", "add", "origin", remote, cwd=self.work)
        self.sh("git", "push", "-q", "origin", "main", cwd=self.work)
        self.sh("git", "fetch", "-q", "origin", cwd=self.work)
        self.assertEqual(self.quiet(["gate"], self.env(GITHUB_REF_NAME="main"))[0], 0)
        write(os.path.join(self.work, "apps/mobile/package.json"), "{}")
        self.assertEqual(self.quiet(["gate"], self.env())[0], 0)
        with open(os.path.join(self.root, "output"), encoding="utf-8") as f:
            self.assertEqual(f.read(), "run=false\nrun=true\n")


if __name__ == "__main__":
    unittest.main()
