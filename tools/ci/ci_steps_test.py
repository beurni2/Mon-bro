#!/usr/bin/env python3
"""Tests for tools/ci/ci_steps.py. Run: python3 tools/ci/ci_steps_test.py

Adapted from Tadayo's tools/ci/ci_steps_test.py (beurni2/tadayo at 9e4fda0, ADR-018), less Swift,
with Mon Bro's targets and role names, and tests for the root workspace's gate and Node's pin.

Each test builds a scratch repository with only the files a step looks for, and runs the step
with a fake shell that records the commands instead of running them. The ratchet's and
tools-tests' tests run real git and Python in scratch repositories, and one test reads
.github/workflows/ci.yml itself.
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import base64
import contextlib
import gzip
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest
import unittest.mock
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ci_steps  # noqa: E402
import toolchain  # noqa: E402

WORKSPACE = """# The TypeScript workspace.
packages:
  - apps/web
  - packages/*
  - 'services/api'
  - "tests"   # a comment
"""
# What pnpm itself reads in WORKSPACE (`pnpm config get <setting> --json`).
WORKSPACE_READING = {"packages": ["apps/web", "packages/*", "services/api", "tests"]}


def audit_json(counts=None, advisories=()):
    """A report shaped as pnpm 12.16.1's `pnpm audit --json` printed it on 2026-11-28 (Tadayo's
    reading): each advisory (severity, GitHub's id, package) keyed by the registry's number, and
    the counts by severity in metadata."""
    vulnerabilities = {"info": 0, "low": 0, "moderate": 0, "high": 0, "critical": 0, **(counts or {})}
    return json.dumps({
        "advisories": {str(1115806 + n): {
            "id": 1115806 + n, "github_advisory_id": ghsa, "module_name": module, "severity": severity,
            "title": f"{module} vulnerable to something", "url": f"https://github.com/advisories/{ghsa}",
            "vulnerable_versions": "<1.0.0", "patched_versions": ">=1.0.0", "findings": [], "cwe": []}
            for n, (severity, ghsa, module) in enumerate(advisories)},
        "metadata": {"vulnerabilities": vulnerabilities, "dependencies": 56, "devDependencies": 0,
                     "optionalDependencies": 42, "totalDependencies": 98},
    }, indent=2) + "\n"


CLEAN_AUDIT = audit_json()


class FakeShell:
    def __init__(self, codes=None, outputs=None, pnpm_reading=None):
        self.commands = []
        self.envs = []
        self.codes = codes or {}
        self.outputs = outputs or {}
        # The pnpm steps ask pnpm how it reads pnpm-workspace.yaml: kept apart from `commands`.
        self.queries = []
        self.pnpm_reading = WORKSPACE_READING if pnpm_reading is None else pnpm_reading

    def run(self, cmd, env=None):
        self.commands.append(cmd)
        self.envs.append(env)
        for word in cmd:
            if word.startswith(("--outputFile=", "--outputFile.json=")):  # a runner that found no test file
                with open(word.split("=", 1)[1], "w", encoding="utf-8") as f:
                    json.dump({"testResults": []}, f)
        return self.codes.get(cmd[-1], 0) if cmd else 0

    def output(self, cmd, env=None):
        if cmd[:2] == ["node", "--version"]:
            # setup-pnpm checks the runner's Node first: kept apart from `commands` too.
            self.queries.append(cmd)
            return self.outputs.get("node", (0, f"v{toolchain.NODE_VERSION}\n"))
        if cmd[:3] == ["pnpm", "config", "get"]:
            self.queries.append(cmd)
            if callable(self.pnpm_reading):
                return self.pnpm_reading(cmd)
            return 0, json.dumps(self.pnpm_reading.get(cmd[3]), indent=2) + "\n"
        self.commands.append(cmd)
        return self.outputs.get(cmd[0], (0, ""))

    def report(self, cmd, timeout):
        # The audit step's reports, by the command's words after `pnpm`: a clean one when not given.
        self.commands.append(cmd)
        self.timeouts = getattr(self, "timeouts", []) + [timeout]
        return self.outputs.get(" ".join(cmd[1:]), (0, CLEAN_AUDIT))


def tgz(files):
    """A gzipped tarball holding files (name: bytes), as npm pack writes one."""
    buffer = io.BytesIO()
    with gzip.GzipFile(fileobj=buffer, mode="wb", mtime=0) as zipped:
        with tarfile.open(fileobj=zipped, mode="w") as tar:
            for name, data in files.items():
                info = tarfile.TarInfo(name)
                info.size, info.mode = len(data), 0o755
                tar.addfile(info, io.BytesIO(data))
    return buffer.getvalue()


# Stand-ins for pnpm's two tarballs, and a lockfile that pins them as pnpm 12 does: pnpm's own
# document first (`packageManagerDependencies`), the project's second. The wrapper's `pnpm` is a
# placeholder that its install script replaces with the binary's `package/pnpm`.
PLACEHOLDER = b"# pnpm's native binary replaces this file during installation\n"
BINARY = b"the binary\n"
TARBALLS = {"pnpm-12.26.0.tgz": tgz({"package/pnpm": PLACEHOLDER}),
            "pnpm-exe.linux-x64-12.26.0.tgz": tgz({"package/pnpm": BINARY})}
# The arm64 macOS runner's: the same wrapper, and its own binary.
MAC_BINARY = b"the macOS binary\n"
MAC_TARBALLS = {"pnpm-12.26.0.tgz": TARBALLS["pnpm-12.26.0.tgz"],
                "pnpm-exe.darwin-arm64-12.26.0.tgz": tgz({"package/pnpm": MAC_BINARY})}


def sri(data):
    return "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()


def lockfile(wrapper=TARBALLS["pnpm-12.26.0.tgz"], binary=TARBALLS["pnpm-exe.linux-x64-12.26.0.tgz"],
             mac=MAC_TARBALLS["pnpm-exe.darwin-arm64-12.26.0.tgz"]):
    return ("---\nlockfileVersion: '9.0'\n\nimporters:\n\n  .:\n    packageManagerDependencies:\n"
            "      pnpm:\n        specifier: 12.26.0\n        version: 12.26.0\n\npackages:\n\n"
            f"  '@pnpm/exe.darwin-arm64@12.26.0':\n    resolution: {{integrity: {sri(mac)}}}\n"
            "    cpu: [arm64]\n    os: [darwin]\n\n"
            f"  '@pnpm/exe.linux-x64@12.26.0':\n    resolution: {{integrity: {sri(binary)}}}\n"
            "    cpu: [x64]\n    os: [linux]\n\n"
            f"  pnpm@12.26.0:\n    resolution: {{integrity: {sri(wrapper)}}}\n    hasBin: true\n\n"
            "snapshots:\n\n  '@pnpm/exe.darwin-arm64@12.26.0': {}\n\n"
            "  '@pnpm/exe.linux-x64@12.26.0': {}\n\n  pnpm@12.26.0: {}\n\n"
            "---\nlockfileVersion: '9.0'\n\nimporters:\n\n  .: {}\n")


class PackingShell(FakeShell):
    """A fake shell whose `npm pack` writes the stand-in tarballs into its --pack-destination, and
    whose `npm install` leaves `installs` (bytes; None for nothing) as npm's global `pnpm`: a link
    in `bin` to the file in `lib`, as npm links a package's bin. The test sets `prefix`."""

    def __init__(self, tarballs=None, installs=BINARY, **kwargs):
        super().__init__(**kwargs)
        self.tarballs = TARBALLS if tarballs is None else tarballs
        self.installs = installs
        self.folder = None
        self.prefix = None

    def run(self, cmd, env=None):
        code = super().run(cmd, env)
        if cmd[:2] == ["npm", "pack"] and code == 0:
            self.folder = cmd[cmd.index("--pack-destination") + 1]
            for name, data in self.tarballs.items():
                with open(os.path.join(self.folder, name), "wb") as f:
                    f.write(data)
        if cmd[:2] == ["npm", "install"] and code == 0 and self.installs is not None:
            lib = os.path.join(self.prefix, "lib", "node_modules", "pnpm")
            os.makedirs(lib, exist_ok=True)
            os.makedirs(self.bin, exist_ok=True)
            with open(os.path.join(lib, "pnpm"), "wb") as f:
                f.write(self.installs)
            os.chmod(os.path.join(lib, "pnpm"), 0o755)
            link = os.path.join(self.bin, "pnpm")
            if os.path.lexists(link):  # npm replaces the link on a second install
                os.remove(link)
            os.symlink(os.path.join(lib, "pnpm"), link)
        return code

    @property
    def bin(self):
        return os.path.join(self.prefix, "bin")


class Repo:
    def __init__(self, parent=None):
        self.top = tempfile.mkdtemp(prefix="ci-steps-")
        self.root = os.path.join(self.top, parent) if parent else self.top
        self.write("package.json", json.dumps({"packageManager": "pnpm@12.26.0"}))
        self.write("pnpm-lock.yaml", lockfile())
        self.write("pnpm-workspace.yaml", WORKSPACE)
        for directory in ["apps/web", "packages/domain", "packages/contracts", "services/api",
                          "tests"]:
            self.package(directory)
        self.write("not/a/package/package.json", json.dumps({"scripts": {"openapi:check": "x"}}))

    def write(self, path, text):
        full = os.path.join(self.root, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as f:
            f.write(text)

    def package(self, directory, **scripts):
        self.write(f"{directory}/package.json", json.dumps({"name": directory, "scripts": scripts}))

    def close(self):
        shutil.rmtree(self.top, ignore_errors=True)


class QuietShell(ci_steps.Shell):
    """A real shell whose commands print nothing, so a test's own runs don't fill CI's log."""

    def run(self, cmd, env=None):
        return subprocess.run(cmd, cwd=self.root, env=self._env(env), stdout=subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL).returncode


class StepsTest(unittest.TestCase):
    def setUp(self):
        self.repo = Repo()
        self.shell = FakeShell()

    def tearDown(self):
        self.repo.close()

    def step(self, name, require=False, environ=None, shell=None):
        steps = ci_steps.Steps(self.repo.root, shell or self.shell, require_targets=require,
                               environ=environ or {})
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = ci_steps.STEPS[name](steps)
        return code, out.getvalue()


class WorkspaceTest(StepsTest):
    def test_reads_the_listed_packages_with_globs_and_quotes(self):
        steps = ci_steps.Steps(self.repo.root, self.shell, environ={})
        self.assertEqual(steps.workspace_packages(),
                         ["apps/web", "packages/contracts", "packages/domain", "services/api",
                          "tests"])

    def test_an_unreadable_workspace_fails_loudly(self):
        self.repo.write("pnpm-workspace.yaml", "packages:\n  - [a, b]\n")
        steps = ci_steps.Steps(self.repo.root, self.shell, environ={})
        with self.assertRaises(ValueError):
            steps.workspace_packages()

    def test_an_empty_workspace_fails_loudly(self):
        self.repo.write("pnpm-workspace.yaml", "packages:\n")
        steps = ci_steps.Steps(self.repo.root, self.shell, environ={})
        with self.assertRaises(ValueError):
            steps.workspace_packages()

    def test_a_workspace_matching_no_package_fails_loudly(self):
        # Else every package step would pass empty over a workspace that runs nothing.
        self.repo.write("pnpm-workspace.yaml", "packages:\n  - nothing/*\n")
        steps = ci_steps.Steps(self.repo.root, self.shell, environ={})
        with self.assertRaises(ValueError):
            steps.workspace_packages()

    def test_patterns_pnpm_reads_differently_fail_loudly(self):
        # glob.glob reads `**` as `*`, and pnpm reads `**` at any depth.
        for pattern in ["packages/**", "!packages/old"]:
            with self.subTest(pattern=pattern):
                self.repo.write("pnpm-workspace.yaml", f"packages:\n  - '{pattern}'\n")
                steps = ci_steps.Steps(self.repo.root, self.shell, environ={})
                with self.assertRaises(ValueError):
                    steps.workspace_packages()

    def test_a_manifest_other_than_package_json_fails_loudly(self):
        for name in ["package.yaml", "package.json5"]:
            with self.subTest(name=name):
                self.repo.write(f"packages/other/{name}", "name: other\n")
                steps = ci_steps.Steps(self.repo.root, self.shell, environ={})
                with self.assertRaises(ValueError):
                    steps.workspace_packages()
                os.remove(os.path.join(self.repo.root, "packages", "other", name))

    def test_a_root_holding_glob_characters_is_read_as_a_path(self):
        # glob reads `[x]` as a character class; the root mustn't be read as a pattern.
        repo = Repo(parent="odd [x] *")
        try:
            steps = ci_steps.Steps(repo.root, self.shell, environ={})
            self.assertEqual(steps.workspace_packages(),
                             ["apps/web", "packages/contracts", "packages/domain", "services/api",
                              "tests"])
        finally:
            repo.close()

    def test_a_matched_directory_without_package_json_is_left_out(self):
        # packages/* matches packages/notes, which holds no package.json.
        self.repo.write("packages/notes/README.md", "notes\n")
        steps = ci_steps.Steps(self.repo.root, self.shell, environ={})
        self.assertNotIn("packages/notes", steps.workspace_packages())


class PnpmSettingsTest(StepsTest):
    # The privacy and security review's case: one pnpm setting, or a pnpmfile, could make every
    # pnpm script report success without running, outside guard 1's paths.
    PNPM_STEPS = ["install", "audit", "lint", "typecheck", "format", "copy-lint", "openapi", "unit",
                  "web", "db-tests", "privacy"]

    def setUp(self):
        super().setUp()
        self.repo.package("tests", **{script: "true" for script in
                                      ["openapi:check", "test", "build", "test:db",
                                       "test:privacy"]})

    QUERIES = [["pnpm", "config", "get", "packages", "--json"],
               ["pnpm", "config", "get", "allowBuilds", "--json"],
               ["pnpm", "config", "get", "overrides", "--json"]]

    def assertEveryPnpmStepRefuses(self, *named, pnpm_reading=None):
        for step in self.PNPM_STEPS:
            with self.subTest(step=step):
                shell = FakeShell(pnpm_reading=pnpm_reading)
                code, out = self.step(step, shell=shell)
                self.assertEqual(code, 1, out)
                self.assertEqual(shell.commands, [])
                for text in named:
                    self.assertIn(text, out)

    def test_the_workspace_s_own_settings_run_the_steps(self, pnpm_reading=None):
        for step in self.PNPM_STEPS:
            with self.subTest(step=step):
                shell = FakeShell(pnpm_reading=pnpm_reading)
                code, out = self.step(step, shell=shell)
                self.assertEqual(code, 0, out)
                # audit asks pnpm twice: the production dependencies, then the whole tree. unit and privacy ask
                # git for the repository's test files first.
                self.assertEqual(len(shell.commands), 2 if step in {"audit", "unit", "privacy"} else 1)
                # Each step asked pnpm for its own reading of the three settings first.
                self.assertEqual(shell.queries, self.QUERIES)

    def test_a_setting_not_listed_is_refused(self):
        for setting in ["scriptShell: /bin/true", "nodeOptions: --require ./x.cjs",
                        "pnpmfile: x.cjs", "ignoreScripts: true", "other:\n  - not/a/package"]:
            with self.subTest(setting=setting):
                self.repo.write("pnpm-workspace.yaml", WORKSPACE + setting + "\n")
                name = setting.split(":")[0]
                self.assertEveryPnpmStepRefuses(f"the setting `{name}`", "PNPM_SETTINGS")

    def test_a_line_that_isn_t_a_plain_setting_is_refused(self):
        for line in ['"scriptShell": /bin/true', "{scriptShell: /bin/true}", "---",
                     "packages: [apps/web]", "<<: *x"]:
            with self.subTest(line=line):
                self.repo.write("pnpm-workspace.yaml", WORKSPACE + line + "\n")
                self.assertEveryPnpmStepRefuses("pnpm-workspace.yaml")

    def test_allow_builds_may_deny_a_dependency_s_build_script(self):
        # pnpm 12's strictDepBuilds fails an install on a build script nobody has ruled on, and
        # Prism's @scarf/scarf has one: the workspace denies it, and the steps run.
        denials = ("allowBuilds:   # denied, so they never run\n"
                   '  "@scarf/scarf": false\n'
                   "  '@x/quoted': false  # a comment\n"
                   "  core-js: false\n"
                   "  nx@21.6.0 || 21.6.1: false\n"
                   "\n"
                   "  esbuild : false\n")
        reading = dict(WORKSPACE_READING, allowBuilds={
            "@scarf/scarf": False, "@x/quoted": False, "core-js": False, "nx@21.6.0 || 21.6.1": False,
            "esbuild": False})
        # Windows line ends read as YAML reads them.
        for text in [WORKSPACE + denials, denials + WORKSPACE, (WORKSPACE + denials).replace("\n", "\r\n")]:
            with self.subTest(text=text):
                self.repo.write("pnpm-workspace.yaml", text)
                self.test_the_workspace_s_own_settings_run_the_steps(pnpm_reading=reading)
                steps = ci_steps.Steps(self.repo.root, self.shell, environ={})
                self.assertEqual(steps.workspace_packages(),
                                 ["apps/web", "packages/contracts", "packages/domain",
                                  "services/api", "tests"])

    def test_allow_builds_that_could_let_a_build_script_run_is_refused(self):
        # Anything but a plain `false` might run the script: YAML 1.2 reads `no` and `"false"` as
        # strings, and `False` or a tag is left to pnpm's parser. Approving a build is a
        # CI-configuration PR (T58).
        for entry in ["esbuild: true", "esbuild: True", "esbuild: False", "esbuild: no",
                      'esbuild: "false"', "esbuild: !!bool false", "esbuild: {}",
                      "esbuild:false", "esbuild: false extra", "esbuild: false\n    x: true",
                      '"a b": false', "'a b': false", "&a esbuild: false", "*a: false", "<<: false", "<<: *x",
                      "!!str esbuild: false", "? esbuild: false", "? esbuild\n  : false",
                      "esbuild:", "- esbuild", "${PKG}: false", "pkg${X}: false", "esbuild: ${ALLOW}",
                      "esbuild: set this to true or false",
                      # A double-quoted key's backslash escapes its quote, so YAML's key runs on past
                      # what looks like `: false` and the real value follows it.
                      '"a\\": false #": true', '"a\\\\\\": false #": true', '"dep@file:a\\": false #": true',
                      "'a\\b': false", "'${PKG}': false", '"${PKG}": false', "'{a}': false", '"{a}": false',
                      # YAML reads a `#` straight after a value as part of it.
                      "core-js: false#x", "core-js: false#",
                      # A bare key holds no `:` or `#`, so it can't hide `: true` before a comment.
                      "esbuild: true #: false", "dep@file:../dep: true #: false",
                      # Indented further, a line would continue the one above it.
                      "  esbuild: false", "esbuild: false\n    core-js: false"]:
            with self.subTest(entry=entry):
                self.repo.write("pnpm-workspace.yaml", WORKSPACE + "allowBuilds:\n  " + entry + "\n")
                self.assertEveryPnpmStepRefuses("allowBuilds may only deny", "(T58)")
        for text in ["allowBuilds: {esbuild: false}\n", "allowBuilds: false\n",
                     "allowBuilds: true\n"]:
            with self.subTest(text=text):
                self.repo.write("pnpm-workspace.yaml", WORKSPACE + text)
                self.assertEveryPnpmStepRefuses("can't read the line")

    PINS = ("overrides:   # a security fix outside the parent's range\n"
            '  "simple-plist>plist": 5.2.2\n'
            '  "react-native-svg>css-select": 7.0.0  # a comment\n'
            "\n"
            '  "@x/parent>@y/child.js":   0.10.0\n')
    PINNED = {"simple-plist>plist": "5.2.2", "react-native-svg>css-select": "7.0.0",
              "@x/parent>@y/child.js": "0.10.0"}

    def test_overrides_may_pin_one_parent_s_dependency_to_an_exact_release(self):
        for text in [WORKSPACE + self.PINS, self.PINS + WORKSPACE,
                     (WORKSPACE + self.PINS).replace("\n", "\r\n")]:
            with self.subTest(text=text):
                self.repo.write("pnpm-workspace.yaml", text)
                self.test_the_workspace_s_own_settings_run_the_steps(
                    pnpm_reading=dict(WORKSPACE_READING, overrides=self.PINNED))
                self.assertEveryPnpmStepRefuses("pnpm reads pnpm-workspace.yaml's `overrides`",
                                                pnpm_reading=WORKSPACE_READING)

    def test_an_override_that_could_do_more_is_refused(self):
        # Each would be a whole package replaced, or a version that isn't one release: other code
        # could then run in a script's place (a runner's, the linter's) with ci's steps unchanged.
        for entry in ['"vitest": 4.0.0', "vitest: 4.0.0", '"a>b>c": 1.0.0', '"a@1>b": 1.0.0', '"a>b@1": 1.0.0',
                      "a>b: 1.0.0", "'a>b': 1.0.0", '"a>b": "1.0.0"', '"a>b": ^1.0.0', '"a>b": ">=1.0.0"',
                      '"a>b": 1.0', '"a>b": 1', '"a>b": 01.0.0', '"a>b": 1.0.0-rc.1', '"a>b": 1.0.0+x',
                      '"a>b": latest', '"a>b": "-"', '"a>b": -', '"a>b": npm:c@1.0.0', '"a>b": "npm:c@1.0.0"',
                      '"a>b": file:../c', '"a>b": link:../c', '"a>b": workspace:*', '"a>b": "catalog:"',
                      '"a>b": $c', '"a>b": https://x.test/c.tgz', '"a>b":1.0.0', '"a>b": 1.0.0#x',
                      '"a>b": 1.0.0 x', '"a>b":', '"a>b": *x', '"a>b": &x 1.0.0', '"a>b": !!str 1.0.0',
                      '"a\\">b": 1.0.0', '"${X}>b": 1.0.0', '"../a>b": 1.0.0', '"A>b": 1.0.0', '"a > b": 1.0.0',
                      '"aB>b": 1.0.0', '".a>b": 1.0.0', '"_a>b": 1.0.0', '"-a>b": 1.0.0', '"a>.b": 1.0.0',
                      '"a>b/c": 1.0.0', '"a/b>c": 1.0.0', '"@a>b": 1.0.0', '"@a/b/c>d": 1.0.0', '"a\\b>c": 1.0.0',
                      '"a>b": 1.0.01', '"a>b": 1.00.1', '"a>b": 1.0.0.0', '"a>b": v1.0.0',
                      "<<: *x", "- a", '  "a>b": 1.0.0', '"a>b": 1.0.0\n    "c>d": 1.0.0']:
            with self.subTest(entry=entry):
                self.repo.write("pnpm-workspace.yaml", WORKSPACE + "overrides:\n  " + entry + "\n")
                self.assertEveryPnpmStepRefuses("overrides may only pin", "(T58)")
        for text in ['overrides: {"a>b": 1.0.0}\n', "overrides: null\n"]:
            with self.subTest(text=text):
                self.repo.write("pnpm-workspace.yaml", WORKSPACE + text)
                self.assertEveryPnpmStepRefuses("can't read the line")

    def test_an_override_of_our_own_package_s_dependency_is_refused(self):
        # The review's case: with `"monbro>prettier": 1.0.0`, whose lockfile pnpm accepts against
        # package.json's 3.10.2, `format:check` passed on a badly formatted file.
        self.repo.write("package.json", json.dumps({"name": "monbro"}))
        self.repo.write("packages/domain/package.json", json.dumps({"name": "@monbro/domain"}))
        for parent in ["monbro", "@monbro/domain", "tests"]:
            with self.subTest(parent=parent):
                pin = f"{parent}>vitest"
                self.repo.write("pnpm-workspace.yaml", WORKSPACE + f'overrides:\n  "{pin}": 1.0.0\n')
                self.assertEveryPnpmStepRefuses(f"overrides pins `{pin}`", "our own package",
                                                pnpm_reading=dict(WORKSPACE_READING, overrides={pin: "1.0.0"}))

    def test_a_workspace_file_with_anything_but_printable_ascii_is_refused(self):
        # Python's splitlines(), strip() and \s treat these as line ends or spaces where pnpm's YAML
        # parser doesn't, so text this check took for a comment or a denial would reach pnpm as
        # something else.
        for entry in ["core-js: false\u2028# hidden: true", "core-js: false\u2029# hidden: true",
                      "core-js: false\x85# hidden: true", "core-js: false\v# hidden: true",
                      "core-js: false\f# hidden: true", "core-js: false\x1c# hidden: true",
                      "core-js:\xa0false", "core-js: false\u3000#x", "core-js:\tfalse",
                      "core-js: false # caf\u00e9"]:
            with self.subTest(entry=entry):
                self.repo.write("pnpm-workspace.yaml", WORKSPACE + "allowBuilds:\n  " + entry + "\n")
                self.assertEveryPnpmStepRefuses("printable ASCII")
        self.repo.write("pnpm-workspace.yaml", "# caf\u00e9\n" + WORKSPACE)
        self.assertEveryPnpmStepRefuses("line 1", "printable ASCII")

    def test_a_packages_entry_yaml_reads_differently_is_refused(self):
        # The second review's cases. YAML reads `tests#x` as one pattern, which matches nothing,
        # so pnpm would leave out a package this check counts and run none of its tests.
        for entry in ["  - tests#x", "  - tests#", "  - 'tests'#x", "  -tests", "- tests", "   - tests",
                      "  -  tests", "  - *a", "  - tests\n    - x", "  - tests\n    x", "  - &a tests",
                      "  - !!str tests", "  - ? tests", "  - tests: x", "  - 'tests", '  - "tests\'']:
            with self.subTest(entry=entry):
                self.repo.write("pnpm-workspace.yaml", "packages:\n  - apps/web\n" + entry + "\n")
                self.assertEveryPnpmStepRefuses("can't read the line")

    def test_a_header_yaml_reads_differently_is_refused(self):
        # YAML reads `packages:#:` as the key `packages:#`, so the real `packages` would be gone.
        for text in ["packages:#:\n  - tests\n", "packages:#\n  - tests\n",
                     WORKSPACE + "allowBuilds:#: {esbuild: true}\n",
                     'allowBuilds:#: &a "**"\n' + WORKSPACE + "  - *a\n"]:
            with self.subTest(text=text):
                self.repo.write("pnpm-workspace.yaml", text)
                self.assertEveryPnpmStepRefuses("can't read the line")

    def test_a_setting_or_a_denial_listed_twice_is_refused(self):
        # YAML refuses a key listed twice, or keeps one of the two: either way not this check's
        # reading, even when pnpm's answer would match it.
        packages = ["apps/web", "packages/*", "services/api", "tests"]
        for text, reading, named in [
                (WORKSPACE + "packages:\n  - tools/ops\n", {"packages": packages + ["tools/ops"]},
                 "`packages` is listed twice"),
                (WORKSPACE + "allowBuilds:\n  core-js: false\nallowBuilds:\n  esbuild: false\n",
                 dict(WORKSPACE_READING, allowBuilds={"core-js": False, "esbuild": False}),
                 "`allowBuilds` is listed twice"),
                (WORKSPACE + "allowBuilds:\n  core-js: false\n  'core-js': false\n",
                 dict(WORKSPACE_READING, allowBuilds={"core-js": False}), "lists `core-js` twice"),
                (WORKSPACE + 'overrides:\n  "a>b": 1.0.0\n  "a>b": 1.0.0\n',
                 dict(WORKSPACE_READING, overrides={"a>b": "1.0.0"}), "lists `a>b` twice")]:
            with self.subTest(text=text):
                self.repo.write("pnpm-workspace.yaml", text)
                self.assertEveryPnpmStepRefuses(named, pnpm_reading=reading)

    def test_a_workspace_pnpm_reads_otherwise_is_refused(self):
        # If pnpm's own reading of any of the three settings differs from this check's, nothing runs.
        for reading in [{"packages": ["apps/web", "packages/*", "services/api", "tests#x"]},
                        {"packages": None}, {},
                        dict(WORKSPACE_READING, allowBuilds={"esbuild": True}),
                        dict(WORKSPACE_READING, allowBuilds={}),
                        dict(WORKSPACE_READING, overrides={"a>b": "1.0.0"}),
                        dict(WORKSPACE_READING, overrides={}),
                        lambda cmd: (1, "ERR_PNPM_UNRECOGNIZED_WORKSPACE_SETTINGS"),
                        lambda cmd: (0, "[WARN] ignored\n" + json.dumps(WORKSPACE_READING.get(cmd[3])))]:
            with self.subTest(reading=reading):
                self.assertEveryPnpmStepRefuses("pnpm reads pnpm-workspace.yaml's", pnpm_reading=reading)

    def test_an_entry_outside_the_packages_list_is_refused(self):
        self.repo.write("pnpm-workspace.yaml", "  - packages/stray\n" + WORKSPACE)
        self.assertEveryPnpmStepRefuses("can't read the line")

    def test_a_root_pnpmfile_is_refused(self):
        for name in [".pnpmfile.cjs", ".pnpmfile.mjs"]:
            with self.subTest(name=name):
                self.repo.write(name, "module.exports = {}\n")
                self.assertEveryPnpmStepRefuses(name, "pnpmfile")
                os.remove(os.path.join(self.repo.root, name))


def pinned_pnpm():
    """True when the pnpm on PATH is the one package.json pins, so a scratch repo uses it as is."""
    try:
        with open(os.path.join(HERE, "..", "..", "package.json"), encoding="utf-8") as f:
            match = ci_steps.PACKAGE_MANAGER.match(json.load(f).get("packageManager", ""))
        result = subprocess.run(["pnpm", "--version"], capture_output=True, text=True)
    except (OSError, ValueError):
        return False
    return bool(match) and result.returncode == 0 and result.stdout.strip() == match.group(1)


@unittest.skipUnless(pinned_pnpm(), "needs the pinned pnpm on PATH (ci's node job asks it on every run)")
class PnpmReadingLiveTest(unittest.TestCase):
    """The pinned pnpm reads each form this check accepts as the check does, and the files the
    second review built read differently and are refused before pnpm is asked."""

    def setUp(self):
        self.repo = Repo()
        with open(os.path.join(HERE, "..", "..", "package.json"), encoding="utf-8") as f:
            manager = json.load(f)["packageManager"]
        # The pin, so pnpm runs as itself and refuses settings it doesn't know.
        self.repo.write("package.json", json.dumps({"name": "root", "packageManager": manager}))

    def tearDown(self):
        self.repo.close()

    def problem(self, text):
        self.repo.write("pnpm-workspace.yaml", text)
        return ci_steps.Steps(self.repo.root, ci_steps.Shell(self.repo.root), environ={}).pnpm_settings_problem()

    def test_pnpm_reads_the_accepted_forms_as_this_check_does(self):
        denials = ("allowBuilds:   # denied\n"
                   '  "@scarf/scarf": false\n'
                   "  '@x/quoted': false  # a comment\n"
                   "  core-js: false\n"
                   "  nx@21.6.0 || 21.6.1: false\n"
                   "\n"
                   "  esbuild : false\n")
        pins = PnpmSettingsTest.PINS
        for text in [WORKSPACE, WORKSPACE + denials, denials + WORKSPACE, WORKSPACE + pins,
                     pins + denials + WORKSPACE,
                     (WORKSPACE + denials + pins).replace("\n", "\r\n")]:
            with self.subTest(text=text):
                self.assertIsNone(self.problem(text))

    def test_the_review_s_files_are_refused(self):
        for text in ["packages:\n  - apps/web#x\n  - tests\n", "packages:#:\n  - tests\n",
                     "packages:\n  - apps/web\n    - x\n",
                     'allowBuilds:#: &a "**"\npackages:\n  - tests\n  - *a\n']:
            with self.subTest(text=text):
                self.assertIn("pnpm-workspace.yaml", self.problem(text) or "")


class TargetsTest(unittest.TestCase):
    def test_every_target_belongs_to_a_step_and_the_package_steps_are_all_listed(self):
        for step, kind, _, _ in ci_steps.TARGETS:
            self.assertIn(step, ci_steps.STEPS)
            self.assertIn(kind, {"script", "file"})
        self.assertEqual({s for s, kind, _, _ in ci_steps.TARGETS if kind == "script"},
                         {"unit", "openapi", "db-tests", "privacy", "app", "web", "web-smoke"})

    def test_nothing_is_retired_yet(self):
        self.assertEqual(ci_steps.RETIRED_TARGETS, set())

    def test_the_package_steps_look_for_the_documented_scripts(self):
        # The scripts later slices build to (the docstring's table): pinned here by name, and
        # tied to TARGETS, which the steps and the ratchet both read.
        self.assertEqual(PackageScriptStepsTest.CASES,
                         [(s, t) for s, kind, t, _ in ci_steps.TARGETS if kind == "script"])


class PackageScriptStepsTest(StepsTest):
    # The documented scripts, by name; TargetsTest ties them to TARGETS.
    CASES = [("unit", "test"), ("openapi", "openapi:check"), ("db-tests", "test:db"),
             ("privacy", "test:privacy"), ("app", "test:app"), ("web", "build"),
             ("web-smoke", "test:smoke")]

    def test_each_passes_empty_while_its_script_is_absent(self):
        for step, script in self.CASES:
            with self.subTest(step=step):
                code, out = self.step(step)
                self.assertEqual(code, 0)
                self.assertIn(f"`{script}` script", out)
                self.assertEqual(self.shell.commands, [])

    def test_each_fails_when_its_script_is_absent_once_targets_are_required(self):
        for step, script in self.CASES:
            with self.subTest(step=step):
                code, out = self.step(step, require=True)
                self.assertEqual(code, 1)
                self.assertIn("missing", out)

    def test_a_script_outside_the_workspace_doesn_t_count(self):
        # not/a/package has an openapi:check script, but the workspace doesn't list it.
        code, _ = self.step("openapi")
        self.assertEqual(code, 0)
        self.assertEqual(self.shell.commands, [])

    def test_each_runs_its_script_once_a_package_has_it(self):
        # Without --if-present, so pnpm fails if it finds no package with the script. Those that count
        # their tests run package by package (CountedStepsTest).
        # The database's tests run one package at a time: every package gets the same database.
        for step, script in self.CASES:
            if step in {"unit", "privacy", "app"}:
                continue
            with self.subTest(step=step):
                self.repo.package("packages/contracts", **{script: "true"})
                shell = FakeShell()
                code, out = self.step(step, shell=shell)
                self.assertEqual(code, 0)
                flags = ["--workspace-concurrency=1"] if step == "db-tests" else []
                self.assertEqual(shell.commands, [["pnpm", "-r", *flags, "run", script]])
                self.assertIn("packages/contracts", out)

    def test_a_failing_script_fails_the_step(self):
        self.repo.package("packages/domain", **{"test:smoke": "x"})
        code, _ = self.step("web-smoke", shell=FakeShell(codes={"test:smoke": 1}))
        self.assertEqual(code, 1)

    def test_database_steps_get_both_urls(self):
        self.repo.package("tests", **{"test:db": "x", "test:privacy": "y"})
        for step in ["db-tests", "privacy"]:
            with self.subTest(step=step):
                shell = FakeShell()
                self.step(step, shell=shell)
                self.assertEqual(shell.envs[0]["DATABASE_URL"], ci_steps.APP_URL)
                self.assertEqual(shell.envs[0]["DATABASE_ADMIN_URL"], ci_steps.ADMIN_URL)
                self.assertIn("monbro_app:", ci_steps.APP_URL)


class CountedStepsTest(StepsTest):
    """The steps whose runner says which tests ran, held to the test files in the repository (T58)."""

    FILES = {
        "unit": ["packages/domain/src/money.test.ts", "packages/domain/src/copy/lint.test.ts",
                 "services/api/src/app.test.ts"],
        "privacy": ["tests/src/privacy/matrix.test.ts"],
        "db-tests": ["tests/src/db/upgrade.test.ts"],
        "app": ["apps/mobile/tests/place.test.ts", "apps/mobile/tests/screens.test.tsx"],
        "web-smoke": ["apps/site/e2e/plan.spec.ts"],
    }
    PACKAGES = ["apps/*", "packages/domain", "services/api", "tests"]

    def setUp(self):
        super().setUp()
        self.repo.write("pnpm-workspace.yaml", "packages:\n" + "".join(f"  - {p}\n" for p in self.PACKAGES))
        self.repo.package("apps/mobile", **{"test:app": "node scripts/test-app.mts"})
        self.repo.package("apps/site", test="vitest run", **{"test:smoke": "node scripts/smoke.ts"})
        self.repo.package("packages/domain", test="vitest run")
        self.repo.package("services/api", test="vitest run")
        self.repo.package("tests", **{"test:db": "vitest run --config a.ts", "test:privacy": "vitest run --config b.ts"})
        self.files = [f for files in self.FILES.values() for f in files] + ["apps/site/src/api.test.ts"]
        for file in self.files:
            self.repo.write(file, "")

    def run_step(self, step, ran=None, status="passed", codes=None, environ=None, more=()):
        """`step`, where each package's runner reports the files `ran` gives for it (all of them, when it
        gives none), the last one's second test with this status."""
        ran, codes, root = ran or {}, codes or {}, os.path.realpath(self.repo.root)
        listing = "\0".join([*self.files, *more, "packages/domain/src/money.ts", "gone.test.ts", ""])

        class Runner(FakeShell):
            def run(shell, cmd, env=None):
                super().run(cmd, env)
                package = cmd[2].removeprefix("./")
                mine = [f for f in self.files if f.startswith(package + "/") and f"/e2e/" not in f
                        and ("/privacy/" in f) == (step == "privacy")]
                report = ran.get(package, mine)
                if report is not None:
                    document = report if isinstance(report, dict) else {"testResults": [
                        {"name": f"{root}/{file}", "assertionResults": [
                            {"status": "passed"}, {"status": status if file == report[-1] else "passed"}]}
                        for file in report]}
                    with open(cmd[-1].split("=", 1)[1], "w", encoding="utf-8") as f:
                        json.dump(document, f)
                return codes.get(package, 0)
        self.shell = Runner(pnpm_reading={"packages": self.PACKAGES}, outputs={"git": (0, listing)})
        return self.step(step, require=False, environ=environ, shell=self.shell)

    def runs(self):
        return [c for c in self.shell.commands if c[0] == "pnpm"]

    def test_each_runs_its_script_package_by_package_and_passes_when_every_file_ran(self):
        for step, script, packages, words in [
                ("unit", "test", ["apps/site", "packages/domain", "services/api"], ["--reporter=default", "--reporter=json"]),
                ("privacy", "test:privacy", ["tests"], ["--reporter=default", "--reporter=json"]),
                ("app", "test:app", ["apps/mobile"], ["--json"])]:
            with self.subTest(step=step):
                code, out = self.run_step(step)
                self.assertEqual(code, 0, out)
                self.assertEqual([c[:-1] for c in self.runs()],
                                 [["pnpm", "--filter", f"./{p}", "--fail-if-no-match", "run", script, *words]
                                  for p in packages])
                self.assertEqual({c[-1].split("=")[0] for c in self.runs()},
                                 {"--outputFile" if step == "app" else "--outputFile.json"})
                for package in packages:
                    self.assertRegex(out, rf"{step}: {package}: each of its \d test files ran, whole")

    def test_github_s_own_notes_on_a_failure_stay(self):
        self.run_step("unit", environ={"GITHUB_ACTIONS": "true"})
        self.assertEqual({tuple(c[6:9]) for c in self.runs()},
                         {("--reporter=default", "--reporter=github-actions", "--reporter=json")})

    def test_a_file_that_never_ran_fails(self):
        # As if a settings file named fewer of them.
        for step, package in (("unit", "packages/domain"), ("privacy", "tests"), ("app", "apps/mobile")):
            with self.subTest(step=step):
                *some, last = [f for f in self.FILES[step] if f.startswith(package)]
                code, out = self.run_step(step, ran={package: some})
                self.assertEqual(code, 1)
                self.assertIn(f"in the repository, and never run (T58): {last}\n", out)
                self.assertIn(f"{step}: failed in {package}\n", out)

    def test_a_test_that_was_skipped_fails(self):
        for step, file in (("unit", "packages/domain/src/copy/lint.test.ts"), ("privacy", self.FILES["privacy"][-1]),
                           ("app", self.FILES["app"][-1])):
            for status in ("skipped", "pending", "todo"):
                with self.subTest(step=step, status=status):
                    code, out = self.run_step(step, status=status)
                    self.assertEqual(code, 1)
                    self.assertRegex(out, rf"skipped, not run \(T58\): .*{re.escape(file.rsplit('/', 1)[1])}")

    def test_a_file_that_ran_no_test_or_isn_t_the_package_s_fails(self):
        root = os.path.realpath(self.repo.root)
        empty = {"testResults": [{"name": f"{root}/tests/src/privacy/matrix.test.ts", "assertionResults": []}]}
        for ran, message in ((empty, "skipped, not run (T58): tests/src/privacy/matrix.test.ts"),
                             (["tests/src/privacy/matrix.test.ts", "tests/src/db/upgrade.test.ts"],
                              "not among tests's test files (T58): tests/src/db/upgrade.test.ts")):
            with self.subTest(message=message):
                code, out = self.run_step("privacy", ran={"tests": ran})
                self.assertEqual(code, 1)
                self.assertIn(message, out)

    def test_a_script_that_fails_or_doesn_t_say_what_ran_fails_and_the_others_still_run(self):
        for given in ({"codes": {"packages/domain": 1}}, {"ran": {"packages/domain": None}},
                      {"ran": {"packages/domain": {"testResults": 1}}}, {"ran": {"packages/domain": {}}}):
            with self.subTest(given=given):
                code, out = self.run_step("unit", **{"ran": {"packages/domain": None}, **given})
                self.assertEqual(code, 1)
                self.assertEqual(len(self.runs()), 3)
                self.assertIn("unit: failed in packages/domain\n", out)
                self.assertIn("services/api: each of its 1 test files ran, whole", out)

    def test_a_script_that_fails_fails_whatever_its_report_says(self):
        # The app's goes on after its tests: a build that fails then shows in the script's end alone.
        for step, package in (("unit", "packages/domain"), ("privacy", "tests"), ("app", "apps/mobile")):
            with self.subTest(step=step):
                code, out = self.run_step(step, codes={package: 1})
                self.assertEqual(code, 1)
                self.assertIn(f"{step}: failed in {package}\n", out)

    def test_a_test_file_that_no_step_runs_fails_each_of_them(self):
        for file in ("packages/domain/e2e/x.spec.ts", "tools/lint/x.test.ts", "root.test.ts"):
            self.repo.write(file, "")
            for step in ("unit", "privacy", "app"):
                with self.subTest(file=file, step=step):
                    code, out = self.run_step(step, more=[file])
                    if file.startswith("packages/"):
                        # A package that has `test` alone: its unit tests don't reach that folder.
                        self.assertEqual(code, int(step == "unit"))
                        continue
                    self.assertEqual(code, 1)
                    self.assertIn(f"{step}: no step of ci runs {file} (T58)", out)
                    self.assertEqual(self.runs(), [])

    def test_the_repository_s_own_files_are_each_one_step_s(self):
        root = os.path.dirname(os.path.dirname(HERE))
        steps = ci_steps.Steps(root, ci_steps.Shell(root))
        found = {step: steps.test_files(step) for step, _ in ci_steps.TESTS}
        self.assertEqual({step: sorted(files) for step, files in found.items()} | {"unit": None}, {
            "web-smoke": ["apps/site", "apps/studio"], "privacy": ["tests"], "db-tests": ["tests"],
            "app": ["apps/mobile"], "unit": None})
        self.assertTrue(all(all(files.values()) for files in found.values()))
        self.assertIn("tests/src/privacy/matrix.test.ts", found["privacy"]["tests"])
        self.assertNotIn("tests/src/privacy/matrix.test.ts", found["db-tests"]["tests"])


class RequiredPackagesTest(StepsTest):
    """docs/TECH-DESIGN.md section 10 asks for the app's checks and both web apps' builds and smoke
    tests: once every target is required, one package's script isn't enough."""

    PACKAGES = ["apps/*", "packages/*", "services/api"]

    def setUp(self):
        super().setUp()
        self.repo.write("pnpm-workspace.yaml",
                        "packages:\n" + "".join(f"  - {p}\n" for p in self.PACKAGES))

    def fake(self):
        return FakeShell(pnpm_reading={"packages": self.PACKAGES})

    def test_the_required_packages_are_mon_bro_s_apps(self):
        self.assertEqual(ci_steps.REQUIRED_IN, {"app": ("apps/mobile",),
                                                "web": ("apps/site", "apps/studio"),
                                                "web-smoke": ("apps/site", "apps/studio")})
        for step in ci_steps.REQUIRED_IN:
            (kind, _, _), = ci_steps.targets_of(step)
            self.assertEqual(kind, "script")

    def test_a_missing_web_app_fails_once_targets_are_required(self):
        # A build in packages/design-tokens and apps/site isn't apps/studio's.
        self.repo.package("packages/design-tokens", build="x")
        self.repo.package("apps/site", build="x", **{"test:smoke": "x"})
        for step, script in [("web", "build"), ("web-smoke", "test:smoke")]:
            with self.subTest(step=step):
                shell = self.fake()
                code, out = self.step(step, require=True, shell=shell)
                self.assertEqual(code, 1)
                self.assertIn(f"`{script}` is missing from apps/studio", out)
                self.assertEqual(shell.commands, [])

    def test_a_missing_web_app_is_named_but_passes_until_targets_are_required(self):
        self.repo.package("apps/site", build="x")
        shell = self.fake()
        code, out = self.step("web", shell=shell)
        self.assertEqual(code, 0)
        self.assertIn("not yet in apps/studio", out)
        self.assertEqual(shell.commands, [["pnpm", "-r", "run", "build"]])

    def test_every_required_package_with_its_script_runs(self):
        self.repo.package("apps/mobile", **{"test:app": "x"})
        self.repo.package("apps/site", build="x", **{"test:smoke": "x"})
        self.repo.package("apps/studio", build="x", **{"test:smoke": "x"})
        for step, script in [("web", "build"), ("web-smoke", "test:smoke")]:
            with self.subTest(step=step):
                shell = self.fake()
                code, out = self.step(step, require=True, shell=shell)
                self.assertEqual(code, 0)
                self.assertNotIn("not yet", out)
                self.assertEqual(shell.commands, [["pnpm", "-r", "run", script]])


class RootStepsTest(StepsTest):
    def test_root_scripts(self):
        for step, script in [("lint", "lint"), ("typecheck", "typecheck"),
                             ("format", "format:check"), ("copy-lint", "lint:copy")]:
            with self.subTest(step=step):
                shell = FakeShell()
                self.assertEqual(self.step(step, shell=shell)[0], 0)
                self.assertEqual(shell.commands, [["pnpm", "run", script]])

    def test_install_is_frozen(self):
        self.step("install")
        self.assertEqual(self.shell.commands, [["pnpm", "install", "--frozen-lockfile"]])

    def setup_pnpm(self, shell=None, path=None, here=("Linux", "x86_64")):
        """setup-pnpm on x86-64 Linux (or `here`), with PATH the fake npm's global bin (or `path`)."""
        shell = shell or PackingShell()
        shell.prefix = os.path.join(self.repo.top, "npm-global")
        with mock.patch("platform.system", return_value=here[0]), \
                mock.patch("platform.machine", return_value=here[1]):
            code, out = self.step("setup-pnpm", shell=shell,
                                  environ={"PATH": shell.bin if path is None else path})
        return code, out, shell

    def assertPacked(self, shell):
        self.assertEqual(shell.commands[0], ["npm", "pack", "--loglevel=error", "--pack-destination",
                                             shell.folder, "pnpm@12.26.0", "@pnpm/exe.linux-x64@12.26.0"])

    def test_setup_pnpm_installs_both_tarballs_offline_once_checked(self):
        code, out, shell = self.setup_pnpm()
        self.assertEqual(code, 0, out)
        self.assertEqual(len(shell.commands), 2)
        self.assertPacked(shell)
        self.assertEqual(shell.commands[1], [
            "npm", "install", "--global", "--offline",
            os.path.join(shell.folder, "pnpm-12.26.0.tgz"),
            os.path.join(shell.folder, "pnpm-exe.linux-x64-12.26.0.tgz")])
        self.assertFalse(os.path.exists(shell.folder))  # removed after the install

    def test_setup_pnpm_accepts_a_hash(self):
        self.repo.write("package.json", json.dumps({"packageManager": "pnpm@12.26.0+sha512.abc123"}))
        code, out, shell = self.setup_pnpm()
        self.assertEqual(code, 0, out)
        self.assertPacked(shell)

    def test_setup_pnpm_refuses_anything_else(self):
        for manager in ["", "pnpm@latest", "yarn@4.0.0", "pnpm@1.2.3; curl x", "pnpm@12"]:
            with self.subTest(manager=manager):
                self.repo.write("package.json", json.dumps({"packageManager": manager}))
                code, _, shell = self.setup_pnpm()
                self.assertEqual(code, 1)
                self.assertEqual(shell.commands, [])

    def test_setup_pnpm_refuses_a_tarball_the_lockfile_doesnt_pin(self):
        for name in TARBALLS:
            with self.subTest(tarball=name):
                code, out, shell = self.setup_pnpm(PackingShell(dict(TARBALLS, **{name: b"other\n"})))
                self.assertEqual(code, 1)
                self.assertIn("isn't the one pnpm-lock.yaml pins", out)
                self.assertPacked(shell)
                self.assertEqual(len(shell.commands), 1)  # nothing installed
                self.assertFalse(os.path.exists(shell.folder))

    def test_setup_pnpm_refuses_a_tarball_npm_pack_didnt_write(self):
        for name in TARBALLS:
            with self.subTest(tarball=name):
                left = {other: data for other, data in TARBALLS.items() if other != name}
                code, out, shell = self.setup_pnpm(PackingShell(left))
                self.assertEqual(code, 1)
                self.assertIn(f"npm pack wrote no {name}", out)
                self.assertEqual(len(shell.commands), 1)

    def test_setup_pnpm_stops_when_npm_pack_fails(self):
        code, _, shell = self.setup_pnpm(PackingShell(codes={"@pnpm/exe.linux-x64@12.26.0": 3}))
        self.assertEqual(code, 3)
        self.assertEqual(len(shell.commands), 1)

    def test_setup_pnpm_needs_each_integrity_once_in_pnpm_s_own_document(self):
        whole = lockfile()
        pnpm_document, rest = whole.split("\n---\n")
        cases = {
            "no wrapper": whole.replace("  pnpm@12.26.0:\n    resolution", "  pnpm@12.25.0:\n    resolution"),
            "no binary": whole.replace("'@pnpm/exe.linux-x64@12.26.0':\n    resolution",
                                       "'@pnpm/exe.linux-arm64@12.26.0':\n    resolution"),
            "a sha1 integrity": whole.replace(sri(TARBALLS["pnpm-12.26.0.tgz"]), "sha1-AAAAAAAAAAAAAAAAAAAAAAAAAAA="),
            "recorded twice": whole.replace("snapshots:", "  pnpm@12.26.0:\n    resolution: {integrity: "
                                            + sri(TARBALLS["pnpm-12.26.0.tgz"]) + "}\n\nsnapshots:"),
            "only in the project's document": pnpm_document.replace("  pnpm@12.26.0:\n    resolution",
                                                                    "  pnpm@12.25.0:\n    resolution")
            + "\n---\n" + rest + "\npackages:\n\n  pnpm@12.26.0:\n    resolution: {integrity: "
            + sri(TARBALLS["pnpm-12.26.0.tgz"]) + "}\n",
        }
        for name, text in cases.items():
            with self.subTest(case=name):
                self.repo.write("pnpm-lock.yaml", text)
                code, out, shell = self.setup_pnpm()
                self.assertEqual(code, 1, out)
                self.assertIn("must record", out)
                self.assertEqual(shell.commands, [])

    def test_the_repository_s_lockfile_pins_both_tarballs_of_its_pnpm(self):
        root = os.path.join(HERE, "..", "..")
        if not os.path.isfile(os.path.join(root, "package.json")):
            # Never once every target is required: the workspace is there by then.
            self.assertFalse(ci_steps.REQUIRE_TARGETS, "package.json is missing")
            self.skipTest("the workspace arrives in Stage 0's slice 3")
        with open(os.path.join(root, "package.json"), encoding="utf-8") as f:
            version = ci_steps.PACKAGE_MANAGER.match(json.load(f)["packageManager"]).group(1)
        with open(os.path.join(root, "pnpm-lock.yaml"), encoding="utf-8") as f:
            lock = f.read()
        for binary in ci_steps.PNPM_BINARIES.values():
            with self.subTest(binary=binary):
                digests = ci_steps.pnpm_digests(lock, version, binary)
                self.assertEqual(sorted(digests), sorted([ci_steps.PNPM_WRAPPER, binary]))
                self.assertTrue(all(len(digest) == 64 for digest in digests.values()))

    def test_setup_pnpm_runs_on_x86_64_linux_and_arm64_macos_alone(self):
        self.assertEqual(sorted(ci_steps.PNPM_BINARIES), [("Darwin", "arm64"), ("Linux", "x86_64")])
        for system, machine in [("Linux", "aarch64"), ("Darwin", "x86_64"), ("Windows", "AMD64")]:
            with self.subTest(platform=(system, machine)):
                shell = PackingShell()
                with mock.patch("platform.system", return_value=system), \
                        mock.patch("platform.machine", return_value=machine):
                    code, out = self.step("setup-pnpm", shell=shell)
                self.assertEqual(code, 1)
                self.assertIn("x86-64 Linux and arm64 macOS only", out)
                self.assertEqual(shell.commands, [])

    # app-release builds the iPhone app on GitHub's arm64 macOS runner (app_release_steps.py).
    def test_setup_pnpm_on_arm64_macos_takes_and_checks_the_macos_binary(self):
        code, out, shell = self.setup_pnpm(PackingShell(MAC_TARBALLS, installs=MAC_BINARY),
                                           here=("Darwin", "arm64"))
        self.assertEqual(code, 0, out)
        self.assertEqual(shell.commands, [
            ["npm", "pack", "--loglevel=error", "--pack-destination", shell.folder,
             "pnpm@12.26.0", "@pnpm/exe.darwin-arm64@12.26.0"],
            ["npm", "install", "--global", "--offline", os.path.join(shell.folder, "pnpm-12.26.0.tgz"),
             os.path.join(shell.folder, "pnpm-exe.darwin-arm64-12.26.0.tgz")]])

    def test_setup_pnpm_on_arm64_macos_refuses_the_linux_binary_or_an_unpinned_one(self):
        cases = {"the Linux binary installed": PackingShell(MAC_TARBALLS, installs=BINARY),
                 "a tarball the lockfile doesn't pin": PackingShell(
                     dict(MAC_TARBALLS, **{"pnpm-exe.darwin-arm64-12.26.0.tgz": b"other\n"}),
                     installs=MAC_BINARY)}
        for name, shell in cases.items():
            with self.subTest(case=name):
                code, out, _ = self.setup_pnpm(shell, here=("Darwin", "arm64"))
                self.assertEqual(code, 1, out)
                self.assertIn("@pnpm/exe.darwin-arm64@12.26.0", out)

    # After the install, the `pnpm` every later step runs must be the checked binary (round 2 of
    # Tadayo PR #156's review): an npm that skips the wrapper's install script (npm 12 blocks install
    # scripts unless they're allowed) leaves the wrapper's placeholder there instead.
    def test_setup_pnpm_refuses_the_wrapper_s_placeholder_as_pnpm(self):
        code, out, shell = self.setup_pnpm(PackingShell(installs=PLACEHOLDER))
        self.assertEqual(code, 1, out)
        self.assertIn("isn't the binary in @pnpm/exe.linux-x64@12.26.0's checked tarball", out)
        self.assertIn(f"({os.path.join(shell.bin, 'pnpm')}, which is "
                      f"{os.path.realpath(os.path.join(shell.prefix, 'lib', 'node_modules', 'pnpm', 'pnpm'))})", out)
        self.assertIn("install script", out)
        self.assertEqual(len(shell.commands), 2)
        self.assertFalse(os.path.exists(shell.folder))

    def test_setup_pnpm_refuses_another_pnpm_first_on_path(self):
        earlier = os.path.join(self.repo.top, "earlier")
        os.makedirs(earlier)
        with open(os.path.join(earlier, "pnpm"), "wb") as f:
            f.write(b"some other pnpm\n")
        os.chmod(os.path.join(earlier, "pnpm"), 0o755)
        shell = PackingShell()
        code, out, shell = self.setup_pnpm(
            shell, path=os.pathsep.join([earlier, os.path.join(self.repo.top, "npm-global", "bin")]))
        self.assertEqual(code, 1, out)
        self.assertIn(os.path.join(earlier, "pnpm"), out)
        self.assertIn("isn't the binary", out)

    def test_setup_pnpm_refuses_an_install_that_leaves_no_pnpm_on_path(self):
        code, out, _ = self.setup_pnpm(PackingShell(installs=None))
        self.assertEqual(code, 1, out)
        self.assertIn("no pnpm on PATH", out)

    def test_setup_pnpm_refuses_a_pnpm_that_differs_only_past_its_first_megabytes(self):
        # The real binary is about 59 MB, read a megabyte at a time (round 1 of Tadayo PR #168's review, R1-2).
        big = bytes(range(256)) * (3 * 4096 + 7)  # just over 3 MiB
        tarballs = dict(TARBALLS, **{"pnpm-exe.linux-x64-12.26.0.tgz": tgz({"package/pnpm": big})})
        self.repo.write("pnpm-lock.yaml", lockfile(binary=tarballs["pnpm-exe.linux-x64-12.26.0.tgz"]))
        code, out, _ = self.setup_pnpm(PackingShell(tarballs, installs=big))
        self.assertEqual(code, 0, out)
        code, out, _ = self.setup_pnpm(PackingShell(tarballs, installs=big[:-1] + b"\0"))
        self.assertEqual(code, 1, out)
        self.assertIn("isn't the binary", out)

    def test_file_digest_is_the_whole_file_s_sha512(self):
        for size in (0, 1, (1 << 20) - 1, 1 << 20, (1 << 20) + 1, 3 * (1 << 20) + 5):
            with self.subTest(size=size):
                data = bytes(range(256)) * (size // 256) + bytes(range(size % 256))
                self.assertEqual(ci_steps.file_digest(io.BytesIO(data)), hashlib.sha512(data).digest())

    def test_setup_pnpm_says_when_path_is_empty_or_unset(self):
        for path in ("", None):
            with self.subTest(path=path):
                shell = PackingShell()
                shell.prefix = os.path.join(self.repo.top, "npm-global")
                environ = {} if path is None else {"PATH": path}
                with mock.patch("platform.system", return_value="Linux"), \
                        mock.patch("platform.machine", return_value="x86_64"):
                    code, out = self.step("setup-pnpm", shell=shell, environ=environ or {"OTHER": "x"})
                self.assertEqual(code, 1, out)
                self.assertIn("PATH is empty or unset", out)

    def test_setup_pnpm_says_why_it_couldn_t_read_the_binary_tarball(self):
        tarballs = dict(TARBALLS, **{"pnpm-exe.linux-x64-12.26.0.tgz": b"not a tarball\n"})
        self.repo.write("pnpm-lock.yaml", lockfile(binary=tarballs["pnpm-exe.linux-x64-12.26.0.tgz"]))
        code, out, _ = self.setup_pnpm(PackingShell(tarballs))
        self.assertEqual(code, 1, out)
        self.assertIn("@pnpm/exe.linux-x64@12.26.0's checked tarball can't be read", out)

    def test_setup_pnpm_refuses_a_binary_tarball_with_no_pnpm_in_it(self):
        tarballs = dict(TARBALLS, **{"pnpm-exe.linux-x64-12.26.0.tgz": tgz({"package/README.md": BINARY})})
        self.repo.write("pnpm-lock.yaml", lockfile(binary=tarballs["pnpm-exe.linux-x64-12.26.0.tgz"]))
        code, out, _ = self.setup_pnpm(PackingShell(tarballs))
        self.assertEqual(code, 1, out)
        self.assertIn("holds no package/pnpm", out)

    def test_setup_pnpm_stops_when_npm_install_fails(self):
        class FailingInstall(PackingShell):
            def run(self, cmd, env=None):
                if cmd[:2] == ["npm", "install"]:
                    self.commands.append(cmd)
                    return 4
                return super().run(cmd, env)
        code, out, shell = self.setup_pnpm(FailingInstall())
        self.assertEqual(code, 4, out)
        self.assertEqual(len(shell.commands), 2)
        self.assertNotIn("PATH", out)  # the install's own failure, not the check after it


class AuditStepTest(StepsTest):
    """pnpm audit (from Tadayo's outside audit, B6): a high or critical advisory in a production dependency
    fails the step; the whole tree's are printed; a report the step can't read fails it."""

    PRODUCTION = "audit --prod --registry=https://registry.npmjs.org/ --json"
    EVERYTHING = "audit --registry=https://registry.npmjs.org/ --json"
    PRODUCTION_CMD = ["pnpm", *PRODUCTION.split()]
    EVERYTHING_CMD = ["pnpm", *EVERYTHING.split()]

    def audit(self, production=None, everything=None):
        outputs = {}
        if production is not None:
            outputs[self.PRODUCTION] = production
        if everything is not None:
            outputs[self.EVERYTHING] = everything
        shell = FakeShell(outputs=outputs)
        code, out = self.step("audit", shell=shell)
        return code, out, shell

    def test_a_clean_report_passes_after_both_audits(self):
        code, out, shell = self.audit()
        self.assertEqual(code, 0, out)
        self.assertEqual(shell.commands, [self.PRODUCTION_CMD, self.EVERYTHING_CMD])
        self.assertEqual(shell.timeouts, [ci_steps.AUDIT_SECONDS] * 2)
        self.assertEqual(out.splitlines(), [
            "ci: audit: the whole tree, dev tools' included, printed and not failed on: "
            "0 critical, 0 high, 0 moderate, 0 low, 0 info",
            "ci: audit: the production dependencies: 0 critical, 0 high, 0 moderate, 0 low, 0 info",
            "ci: audit: passed: no high or critical advisory in a production dependency",
        ])

    def test_both_audits_ask_the_public_registry_whatever_npmrc_says(self):
        # pnpm 12 reads `registry` from a repository's .npmrc, and a server answering `{}` makes an
        # audit clean; the flag on the command line wins over it (Tadayo PR #157's review, S1).
        self.assertEqual(ci_steps.AUDIT_REGISTRY, "https://registry.npmjs.org/")
        self.repo.write(".npmrc", "registry=http://127.0.0.1:9/\n")
        code, out, shell = self.audit()
        self.assertEqual(code, 0, out)
        self.assertEqual(len(shell.commands), 2)
        for cmd in shell.commands:
            self.assertEqual([a for a in cmd if a.startswith("--registry")],
                             ["--registry=https://registry.npmjs.org/"])

    def test_a_high_or_critical_advisory_in_production_fails(self):
        for severity in ci_steps.FAILING_SEVERITIES:
            with self.subTest(severity=severity):
                report = audit_json({severity: 1}, [(severity, "GHSA-aaaa-bbbb-cccc", "left-pad")])
                code, out, shell = self.audit(production=(1, report))
                self.assertEqual(code, 1, out)
                self.assertIn(f"  {severity} GHSA-aaaa-bbbb-cccc left-pad: left-pad vulnerable to something\n", out)
                self.assertIn("ci: audit: failed: 1 high or critical advisory(ies) in the production dependencies", out)
                # The whole tree was still printed first.
                self.assertEqual(len(shell.commands), 2)

    def test_lower_advisories_in_production_are_printed_and_pass(self):
        report = audit_json({"moderate": 1, "low": 1, "info": 1},
                            [("low", "GHSA-low0-0000-0000", "a"), ("moderate", "GHSA-mod0-0000-0000", "b"),
                             ("info", "GHSA-info-0000-0000", "c")])
        code, out, _ = self.audit(production=(1, report))
        self.assertEqual(code, 0, out)
        lines = out.splitlines()
        start = lines.index("ci: audit: the production dependencies: 0 critical, 0 high, 1 moderate, 1 low, 1 info")
        # The most severe first.
        self.assertEqual(lines[start + 1:start + 4], [
            "  moderate GHSA-mod0-0000-0000 b: b vulnerable to something",
            "  low GHSA-low0-0000-0000 a: a vulnerable to something",
            "  info GHSA-info-0000-0000 c: c vulnerable to something"])
        self.assertTrue(lines[-1].startswith("ci: audit: passed"))

    def test_dev_tools_advisories_are_printed_not_failed_on(self):
        # As on 2026-11-28: the whole tree had 2 high (lodash and @faker-js/faker, dev tools only).
        everything = audit_json({"high": 2, "moderate": 3, "low": 1},
                                [("high", "GHSA-r5fr-rjxr-66jc", "lodash"), ("high", "GHSA-qxc2-j82w-r537", "@faker-js/faker")])
        code, out, _ = self.audit(everything=(1, everything))
        self.assertEqual(code, 0, out)
        self.assertIn("printed and not failed on: 0 critical, 2 high, 3 moderate, 1 low, 0 info\n", out)
        self.assertIn("  high GHSA-r5fr-rjxr-66jc lodash: lodash vulnerable to something\n", out)

    def test_a_count_the_list_leaves_out_still_fails(self):
        # An ignore setting takes the advisory's entry out of pnpm's list, but not its count.
        code, out, _ = self.audit(production=(1, audit_json({"critical": 1})))
        self.assertEqual(code, 1, out)
        self.assertIn("ci: audit: the production dependencies: 1 critical, 0 high", out)
        self.assertIn("failed: 1 high or critical", out)

    def test_a_listed_advisory_the_counts_leave_out_still_fails(self):
        code, out, _ = self.audit(production=(1, audit_json({}, [("high", "GHSA-aaaa-bbbb-cccc", "x")])))
        self.assertEqual(code, 1, out)
        self.assertIn("failed: 1 high or critical", out)

    def test_a_production_report_it_can_t_read_fails_and_nothing_more_runs(self):
        good = json.loads(CLEAN_AUDIT)

        def changed(change):
            report = json.loads(CLEAN_AUDIT)
            change(report)
            return json.dumps(report)
        cases = {
            "not json": (1, "ERR_PNPM_AUDIT_BAD_RESPONSE The audit endpoint responded with 500"),
            "a list": (0, "[]"),
            "a warning before it": (0, "WARN something\n" + CLEAN_AUDIT),
            "no metadata": (0, json.dumps({"advisories": {}})),
            "no counts": (0, json.dumps({"advisories": {}, "metadata": {}})),
            "no advisories": (0, json.dumps({"metadata": good["metadata"]})),
            "advisories as a list": (0, changed(lambda r: r.update(advisories=[]))),
            "a count missing": (0, changed(lambda r: r["metadata"]["vulnerabilities"].pop("critical"))),
            "a count as text": (0, changed(lambda r: r["metadata"]["vulnerabilities"].update(high="0"))),
            "a count as true": (0, changed(lambda r: r["metadata"]["vulnerabilities"].update(high=True))),
            "a count below zero": (0, changed(lambda r: r["metadata"]["vulnerabilities"].update(high=-1))),
            "a count as a float": (0, changed(lambda r: r["metadata"]["vulnerabilities"].update(high=0.0))),
        }
        for name, answer in cases.items():
            with self.subTest(case=name):
                code, out, shell = self.audit(production=answer)
                self.assertEqual(code, 1, out)
                self.assertIn(f"ci: audit: `pnpm {self.PRODUCTION}` (exit", out)
                self.assertIn("gave no report this step reads", out)
                self.assertIn("so the production dependencies are unchecked", out)
                self.assertEqual(shell.commands, [self.PRODUCTION_CMD])

    def test_no_report_at_all_fails_and_points_at_pnpm_s_own_error(self):
        # pnpm 12.16.1 says a registry's bad answer (ERR_PNPM_AUDIT_BAD_RESPONSE) on standard error
        # alone and prints nothing on standard output, which is all the step reads (Tadayo's
        # reading, 2026-11-28).
        for answer in [(1, ""), (0, ""), (1, "  \n")]:
            with self.subTest(answer=answer):
                code, out, shell = self.audit(production=answer)
                self.assertEqual(code, 1, out)
                self.assertIn(f"ci: audit: `pnpm {self.PRODUCTION}` printed no report (exit {answer[0]}): "
                              "pnpm's own error, if it gave one, is just above, "
                              "so the production dependencies are unchecked", out)
                self.assertEqual(shell.commands, [self.PRODUCTION_CMD])

    def test_pnpm_s_error_and_an_unknown_severity_and_no_answer_fail(self):
        code, out, _ = self.audit(production=(1, json.dumps({"error": {"code": "ERR_PNPM_FETCH_500",
                                                                       "message": "x"}})))
        self.assertEqual(code, 1, out)
        self.assertIn(f"`pnpm {self.PRODUCTION}` failed (exit 1): pnpm's error 'ERR_PNPM_FETCH_500'", out)
        report = json.loads(audit_json({}, [("high", "GHSA-aaaa-bbbb-cccc", "x")]))
        next(iter(report["advisories"].values()))["severity"] = "severe"
        code, out, _ = self.audit(production=(1, json.dumps(report)))
        self.assertEqual(code, 1, out)
        self.assertIn("lists an advisory whose severity 'severe' isn't one of info, low, moderate, high, critical", out)
        code, out, shell = self.audit(production=(None, ""))
        self.assertEqual(code, 1, out)
        self.assertIn(f"`pnpm {self.PRODUCTION}` gave no answer in {ci_steps.AUDIT_SECONDS} seconds, "
                      "so the production dependencies are unchecked", out)
        self.assertEqual(len(shell.commands), 1)

    def test_a_whole_tree_report_it_can_t_read_is_said_and_the_step_goes_on(self):
        for answer in [(None, ""), (1, "not json")]:
            with self.subTest(answer=answer):
                code, out, _ = self.audit(everything=answer)
                self.assertEqual(code, 0, out)
                self.assertIn(f"ci: audit: the whole tree: `pnpm {self.EVERYTHING}`", out)
                self.assertIn("printed only, so the step goes on", out)
                self.assertTrue(out.splitlines()[-1].startswith("ci: audit: passed"))
        # and a failing production report still fails beside it
        code, _, _ = self.audit(production=(1, audit_json({"high": 1})), everything=(None, ""))
        self.assertEqual(code, 1)

    def test_the_real_shell_keeps_standard_error_out_and_gives_up_in_time(self):
        temp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, temp)
        shell = ci_steps.Shell(temp)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code, said = shell.report([sys.executable, "-c", "import sys; print('{}'); "
                                       "print('ci_steps_test: a line on standard error, kept out', file=sys.stderr); "
                                       "sys.exit(1)"], 30)
        self.assertEqual((code, said), (1, "{}\n"))
        with contextlib.redirect_stdout(out):
            self.assertEqual(shell.report([sys.executable, "-c", "import time; time.sleep(30)"], 0.5), (None, ""))


class DatabaseStepsTest(StepsTest):
    def check(self, answer):
        shell = FakeShell(outputs={"psql": (0, answer)})
        code, out = self.step("db-check", shell=shell)
        return code, out, shell.commands

    def test_db_check_accepts_the_pinned_major_and_vector(self):
        code, out, commands = self.check(f"{toolchain.POSTGRES_MAJOR}0010 {toolchain.VECTOR_VERSION}\n")
        self.assertEqual(code, 0, out)
        self.assertIn(f"vector {toolchain.VECTOR_VERSION}", out)
        self.assertEqual(commands, [["psql", ci_steps.ADMIN_URL, "-v", "ON_ERROR_STOP=1", "-tAc",
                                     ci_steps.VERSIONS_SQL]])
        # One line: the server's version and what pg_available_extensions offers for `vector`.
        self.assertIn("server_version_num", ci_steps.VERSIONS_SQL)
        self.assertIn("pg_available_extensions WHERE name = 'vector'", ci_steps.VERSIONS_SQL)

    def test_db_check_refuses_another_major(self):
        code, out, _ = self.check(f"160004 {toolchain.VECTOR_VERSION}\n")
        self.assertEqual(code, 1)
        self.assertIn("disagree", out)

    def test_db_check_refuses_another_vector_or_none(self):
        # ADR-048: ci's image offers the version dev's Supabase project offers, or the step fails.
        for answer, said in [("0.8.1", "vector 0.8.1"), ("1.0.0", "vector 1.0.0"),
                             ("none", "vector none"), ("", "vector none")]:
            with self.subTest(answer=answer):
                code, out, _ = self.check(f"{toolchain.POSTGRES_MAJOR}0010 {answer}\n")
                self.assertEqual(code, 1)
                self.assertIn(said, out)
                self.assertIn("disagree", out)

    def test_db_check_fails_without_a_server(self):
        code, _ = self.step("db-check", shell=FakeShell(outputs={"psql": (2, "refused")}))
        self.assertEqual(code, 1)

    # db-bootstrap asks `postgres` whether it is a superuser; "f" is Postgres's no.
    NOT_SUPER = {"psql": (0, "f\n")}

    def bootstrap(self, codes=None, outputs=None, require=False):
        shell = FakeShell(codes=codes, outputs=self.NOT_SUPER if outputs is None else outputs)
        code, out = self.step("db-bootstrap", require=require, shell=shell)
        return code, out, shell.commands

    def test_the_urls(self):
        # ADR-020: the superuser is supabase_admin; the file runs as Supabase's `postgres`.
        self.assertTrue(ci_steps.ADMIN_URL.startswith("postgresql://supabase_admin:"))
        self.assertTrue(ci_steps.BOOTSTRAP_URL.startswith("postgresql://postgres:"))
        self.assertTrue(ci_steps.APP_URL.startswith("postgresql://monbro_app:"))

    def test_supabase_sql_makes_the_roles_as_supabase_s_image_has_them(self):
        sql = " ".join(ci_steps.SUPABASE_SQL.split())
        for line in ["CREATE ROLE anon NOLOGIN INHERIT;",
                     "CREATE ROLE authenticated NOLOGIN INHERIT;",
                     "CREATE ROLE service_role NOLOGIN INHERIT BYPASSRLS;",
                     "CREATE ROLE postgres NOSUPERUSER CREATEDB CREATEROLE LOGIN REPLICATION "
                     "BYPASSRLS PASSWORD 'postgres';",
                     "ALTER DATABASE postgres OWNER TO postgres;",
                     "GRANT ALL ON DATABASE postgres TO postgres;",
                     "GRANT anon, authenticated, service_role, pg_monitor, pg_read_all_data, "
                     "pg_signal_backend TO postgres WITH ADMIN OPTION;"]:
            self.assertIn(line, sql)
        # A plain CREATE ROLE, so a role already there (a server's first role) fails the step.
        self.assertNotIn("IF NOT EXISTS", sql.upper())

    def test_bootstrap_makes_the_roles_checks_postgres_and_passes_while_the_file_is_absent(self):
        # On every run, so Postgres 17 runs this before slice 5.
        code, out, commands = self.bootstrap()
        self.assertEqual(code, 0, out)
        self.assertIn("db/bootstrap.sql", out)
        self.assertEqual(commands, [
            ["psql", ci_steps.ADMIN_URL, "-v", "ON_ERROR_STOP=1", "-c", ci_steps.SUPABASE_SQL],
            ["psql", ci_steps.BOOTSTRAP_URL, "-v", "ON_ERROR_STOP=1", "-tAc",
             ci_steps.NOT_SUPERUSER_SQL],
            ["psql", ci_steps.ADMIN_URL, "-v", "ON_ERROR_STOP=1", "-c", ci_steps.VECTOR_SQL]])

    def test_vector_sql_makes_supabase_s_extensions_schema_and_pgvector_in_it(self):
        # ADR-048: as Supabase's initial schema makes `extensions`, and at the pinned version.
        sql = " ".join(ci_steps.VECTOR_SQL.split())
        self.assertEqual(sql, " ".join([
            "CREATE SCHEMA extensions AUTHORIZATION postgres;",
            "GRANT USAGE ON SCHEMA extensions TO postgres, anon, authenticated, service_role;",
            f"CREATE EXTENSION vector WITH SCHEMA extensions VERSION '{toolchain.VECTOR_VERSION}';"]))
        # monbro_app gets USAGE alone, and only once db/bootstrap.sql has made it.
        self.assertEqual(ci_steps.APP_VECTOR_SQL, "GRANT USAGE ON SCHEMA extensions TO monbro_app")

    def test_bootstrap_fails_when_the_extension_fails(self):
        self.repo.write("db/bootstrap.sql", "select 1;")
        code, _, commands = self.bootstrap(codes={ci_steps.VECTOR_SQL: 4})
        self.assertEqual(code, 4)
        self.assertEqual(commands[-1][-1], ci_steps.VECTOR_SQL)

    def test_bootstrap_fails_when_the_roles_fail(self):
        for present in [False, True]:
            with self.subTest(file_present=present):
                if present:
                    self.repo.write("db/bootstrap.sql", "select 1;")
                code, _, commands = self.bootstrap(codes={ci_steps.SUPABASE_SQL: 3})
                self.assertEqual(code, 3)
                self.assertEqual(len(commands), 1)

    def test_bootstrap_refuses_a_superuser_postgres_or_no_answer(self):
        # A service whose first role is `postgres` would run the file as a superuser (ADR-020).
        self.repo.write("db/bootstrap.sql", "select 1;")
        for answer in [(0, "t\n"), (0, ""), (2, "connection refused")]:
            with self.subTest(answer=answer):
                code, out, commands = self.bootstrap(outputs={"psql": answer})
                self.assertEqual(code, 1)
                self.assertIn("superuser", out)
                self.assertEqual(len(commands), 2)

    def test_bootstrap_fails_when_absent_once_targets_are_required(self):
        self.assertEqual(self.bootstrap(require=True)[0], 1)

    def test_bootstrap_runs_the_file_as_postgres(self):
        self.repo.write("db/bootstrap.sql", "select 1;")
        code, _, commands = self.bootstrap()
        self.assertEqual(code, 0)
        self.assertEqual(commands[-2], ["psql", ci_steps.BOOTSTRAP_URL, "-v", "ON_ERROR_STOP=1",
                                        "-v", f"app_password={ci_steps.APP_PASSWORD}", "-f",
                                        "db/bootstrap.sql"])
        # Then monbro_app's USAGE on `extensions`, as `postgres`, its owner, once the file has made
        # the role.
        self.assertEqual(commands[-1], ["psql", ci_steps.BOOTSTRAP_URL, "-v", "ON_ERROR_STOP=1", "-c",
                                        ci_steps.APP_VECTOR_SQL])
        self.assertEqual(len(commands), 5)

    def test_a_failing_file_fails_the_step(self):
        self.repo.write("db/bootstrap.sql", "select 1;")
        code, _, commands = self.bootstrap(codes={"db/bootstrap.sql": 1})
        self.assertEqual(code, 1)
        self.assertEqual(commands[-1][-1], "db/bootstrap.sql")

    def test_a_failing_grant_fails_the_step(self):
        self.repo.write("db/bootstrap.sql", "select 1;")
        self.assertEqual(self.bootstrap(codes={ci_steps.APP_VECTOR_SQL: 5})[0], 5)


LIVE = os.environ.get("CI_STEPS_LIVE_POSTGRES") == "1" and shutil.which("psql")


@unittest.skipUnless(LIVE, "opt-in: set CI_STEPS_LIVE_POSTGRES=1 with a server made like ci's "
                           "at ci_steps.ADMIN_URL (docs/JOURNAL.md section 1.1)")
class SupabaseSqlLiveTest(unittest.TestCase):
    """Opt-in, for a server made like ci's service (`initdb --username=supabase_admin`): runs
    SUPABASE_SQL in a transaction it rolls back, so the server is left as it was. `ci` runs it
    for real in db-bootstrap, on a fresh Postgres 17 service, on every run."""

    CHECKS = """
SELECT rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb,
       rolreplication
  FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role', 'postgres')
  ORDER BY rolname;
SELECT 'owner', pg_get_userbyid(datdba) FROM pg_database WHERE datname = 'postgres';
SELECT 'admin of', r.rolname, m.admin_option FROM pg_auth_members m
  JOIN pg_roles r ON r.oid = m.roleid
  WHERE m.member = (SELECT oid FROM pg_roles WHERE rolname = 'postgres') ORDER BY r.rolname;
"""

    def psql(self, script):
        return subprocess.run(["psql", ci_steps.ADMIN_URL, "-q", "-tA", "-F", " ", "-v",
                               "ON_ERROR_STOP=1", "-f", "-"], input=script, capture_output=True,
                              text=True)

    def test_supabase_sql_makes_supabase_s_roles_and_postgres(self):
        result = self.psql("BEGIN;\n" + ci_steps.SUPABASE_SQL + self.CHECKS + "ROLLBACK;\n")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.split(), " ".join([
            "anon f t f f f f f", "authenticated f t f f f f f", "postgres t t t f t t t",
            "service_role f t t f f f f", "owner postgres",
            "admin of anon t", "admin of authenticated t", "admin of pg_monitor t",
            "admin of pg_read_all_data t", "admin of pg_signal_backend t",
            "admin of service_role t"]).split())

    def test_vector_sql_puts_pgvector_in_extensions_for_the_admin_and_postgres_uses_it(self):
        # ADR-048: the image offers the pinned version and the admin owns the extension, in a
        # schema `postgres` owns, as on Supabase; `postgres` reaches its type and operators by their
        # full names, and VERSIONS_SQL reads the server as db-check expects.
        result = self.psql(
            "BEGIN;\n" + ci_steps.SUPABASE_SQL + ci_steps.VECTOR_SQL
            + "SELECT e.extversion, n.nspname, pg_get_userbyid(e.extowner), pg_get_userbyid(n.nspowner)"
              " FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace"
              " WHERE e.extname = 'vector';\n"
            + ci_steps.VERSIONS_SQL + ";\n"
            + "SET ROLE postgres;\n"
              "SELECT '[1,0]'::extensions.vector OPERATOR(extensions.<=>) '[0,1]'::extensions.vector;\n"
              "ROLLBACK;\n")
        self.assertEqual(result.returncode, 0, result.stderr)
        words = result.stdout.split()
        self.assertEqual(words[:4], [toolchain.VECTOR_VERSION, "extensions", "supabase_admin",
                                     "postgres"])
        self.assertEqual(int(words[4]) // 10000, toolchain.POSTGRES_MAJOR)
        self.assertEqual(words[5:], [toolchain.VECTOR_VERSION, "1"])

    def test_postgres_can_t_give_a_new_role_a_schema_without_a_grant(self):
        # Why ADR-020 exists: on 16 and later, Supabase's `postgres` can't run this as written,
        # where a superuser can.
        result = self.psql("BEGIN;\n" + ci_steps.SUPABASE_SQL + "SET ROLE postgres;\n"
                           "CREATE ROLE live_test_app LOGIN;\n"
                           "CREATE SCHEMA live_test AUTHORIZATION live_test_app;\nROLLBACK;\n")
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn("must be able to SET ROLE", result.stderr)


class WorkspaceGateTest(StepsTest):
    """Before Stage 0's slice 3 there is no package.json: the steps that need the workspace pass
    empty, and fail once targets are required (T58)."""

    GATED = ["setup-pnpm", "install", "lint", "typecheck", "format", "copy-lint", "audit",
             "unit", "openapi", "db-tests", "privacy", "app", "web", "web-smoke"]

    def setUp(self):
        super().setUp()
        os.remove(os.path.join(self.repo.root, "package.json"))

    def test_each_passes_empty_without_the_workspace(self):
        for step in self.GATED:
            with self.subTest(step=step):
                shell = FakeShell()
                code, out = self.step(step, shell=shell)
                self.assertEqual(code, 0, out)
                self.assertIn("the root workspace (package.json)", out)
                self.assertEqual(shell.commands, [])

    def test_each_fails_without_the_workspace_once_targets_are_required(self):
        for step in self.GATED:
            with self.subTest(step=step):
                code, out = self.step(step, require=True)
                self.assertEqual(code, 1, out)
                self.assertIn("missing", out)

    def test_without_pnpm_workspace_yaml_there_are_no_packages(self):
        os.remove(os.path.join(self.repo.root, "pnpm-workspace.yaml"))
        steps = ci_steps.Steps(self.repo.root, self.shell, environ={})
        self.assertEqual(steps.manifests(), [])
        self.assertEqual(steps.present_targets(), set())

    def test_a_package_json_without_pnpm_workspace_yaml_fails_the_pnpm_steps(self):
        self.repo.write("package.json", json.dumps({"packageManager": "pnpm@12.26.0"}))
        os.remove(os.path.join(self.repo.root, "pnpm-workspace.yaml"))
        for step in ["install", "lint", "unit"]:
            with self.subTest(step=step):
                code, out = self.step(step)
                self.assertEqual(code, 1, out)
                self.assertIn("pnpm-workspace.yaml", out)


class NodePinTest(StepsTest):
    """setup-pnpm checks the runner's Node and the repository's .nvmrc against
    toolchain.NODE_MAJOR before anything else, workspace or not."""

    def test_the_pin_is_one_release_of_node_26(self):
        self.assertRegex(toolchain.NODE_VERSION, r"\A26\.\d+\.\d+\Z")
        self.assertEqual(toolchain.NODE_MAJOR, 26)

    def test_every_workflow_asks_for_that_release(self):
        """Each setup-node names it, whole: a major alone is whatever the runner's image holds."""
        folder = os.path.join(os.path.dirname(os.path.dirname(HERE)), ".github", "workflows")
        for name in sorted(os.listdir(folder)):
            with open(os.path.join(folder, name), encoding="utf-8") as f:
                text = f.read()
            with self.subTest(workflow=name):
                asked = re.findall(r"\bnode-version:\s*([^\s,}]+)", text)
                self.assertEqual(len(asked), text.count("actions/setup-node@"))
                self.assertEqual({value.strip("\"'") for value in asked} - {toolchain.NODE_VERSION}, set())
                self.assertNotIn("node-version-file", text)

    def test_an_older_release_of_the_major_fails_and_a_newer_one_passes(self):
        # A release of its own, so that no case has to be written again when the pin moves.
        pinned = mock.patch.object(toolchain, "NODE_VERSION", "26.15.1")
        pinned.start()
        self.addCleanup(pinned.stop)
        for older in ["v26.14.9", "v26.15.0", "v26.2.0"]:
            with self.subTest(older=older):
                shell = PackingShell(outputs={"node": (0, older + "\n")})
                code, out = self.step("setup-pnpm", shell=shell)
                self.assertEqual(code, 1, out)
                self.assertIn(f"older than {toolchain.NODE_VERSION}", out)
                self.assertEqual(shell.commands, [])
        os.remove(os.path.join(self.repo.root, "package.json"))
        for newer in ["v26.15.1", "v26.15.2", "v26.16.0", "v26.100.0"]:
            with self.subTest(newer=newer):
                shell = PackingShell(outputs={"node": (0, newer + "\n")})
                self.assertEqual(self.step("setup-pnpm", shell=shell)[0], 0)

    def test_another_runner_major_fails(self):
        for answer in [(0, "v24.11.0\n"), (0, "v260.1.0\n"), (0, "26\n"), (1, "")]:
            with self.subTest(answer=answer):
                shell = PackingShell(outputs={"node": answer})
                code, out = self.step("setup-pnpm", shell=shell)
                self.assertEqual(code, 1, out)
                self.assertIn(f"not Node {toolchain.NODE_MAJOR}", out)
                self.assertEqual(shell.commands, [])

    def test_the_check_runs_without_the_workspace_too(self):
        os.remove(os.path.join(self.repo.root, "package.json"))
        shell = FakeShell(outputs={"node": (0, "v24.11.0\n")})
        self.assertEqual(self.step("setup-pnpm", shell=shell)[0], 1)

    def test_an_nvmrc_naming_another_major_fails(self):
        for pinned in ["24", "v24.11.0", "lts/*", "node", "26.x", ""]:
            with self.subTest(pinned=pinned):
                self.repo.write(".nvmrc", pinned + "\n")
                shell = PackingShell()
                code, out = self.step("setup-pnpm", shell=shell)
                self.assertEqual(code, 1, out)
                self.assertIn(".nvmrc names", out)
                self.assertEqual(shell.commands, [])

    def test_an_nvmrc_naming_the_major_passes_the_check(self):
        for pinned in ["26", "v26", "26.14", "v26.14.0"]:
            with self.subTest(pinned=pinned):
                self.repo.write(".nvmrc", pinned + "\n")
                os.remove(os.path.join(self.repo.root, "package.json"))
                code, out = self.step("setup-pnpm")
                self.assertEqual(code, 0, out)
                self.repo.write("package.json", json.dumps({"packageManager": "pnpm@12.26.0"}))


class ToolsTestsStepTest(StepsTest):
    def test_runs_every_test_file_through_unittest_and_fails_if_one_fails(self):
        self.repo.write("tools/ci/a_test.py", "")
        self.repo.write("tools/ci/b_test.py", "")
        self.repo.write("tools/ci/helper.py", "")
        shell = FakeShell(codes={"b_test.py": 1})
        code, out = self.step("tools-tests", shell=shell)
        self.assertEqual(code, 1)
        isolated = [sys.executable, "-I", "-m", "unittest", "discover", "-s", "tools/ci", "-t",
                    "tools/ci", "-p"]
        self.assertEqual(shell.commands, [isolated + ["a_test.py"], isolated + ["b_test.py"]])
        self.assertIn("tools/ci/b_test.py failed", out)

    def test_no_tests_is_a_failure(self):
        self.assertEqual(self.step("tools-tests")[0], 1)

    def run_real(self, text):
        self.repo.write("tools/ci/c_test.py", text)
        return self.step("tools-tests", shell=QuietShell(self.repo.root))

    def test_a_file_that_runs_no_test_fails(self):
        # pytest-style functions, or a TestCase file without unittest.main(), run nothing when
        # run as a script, and exit 0.
        code, out = self.run_real("def test_x():\n    assert False\n")
        self.assertEqual(code, 1, out)
        self.assertIn("c_test.py failed", out)

    def test_nothing_outside_tools_ci_can_stand_in_for_the_tests(self):
        # The privacy and security review's case: with the root on the path, a root unittest.py
        # or a tools/__init__.py (outside guard 1's paths) ran instead of the tests.
        self.repo.write("unittest.py", "import sys\nsys.exit(0)\n")
        self.repo.write("tools/__init__.py", "import sys\nsys.exit(0)\n")
        code, out = self.run_real("import unittest\n\nclass T(unittest.TestCase):\n"
                                  "    def test_x(self):\n        self.fail()\n")
        self.assertEqual(code, 1, out)
        self.assertIn("c_test.py failed", out)

    def test_a_test_case_without_unittest_main_still_runs(self):
        code, out = self.run_real("import unittest\n\nclass T(unittest.TestCase):\n"
                                  "    def test_x(self):\n        self.fail()\n")
        self.assertEqual(code, 1, out)
        code, out = self.run_real("import unittest\n\nclass T(unittest.TestCase):\n"
                                  "    def test_x(self):\n        pass\n")
        self.assertEqual(code, 0, out)


class GuardsStepTest(StepsTest):
    GUARDS = [["tools/ci/ci_config_guard.py"], ["tools/ci/journal_check.py", "--branch"],
              ["tools/ci/ci_steps.py", "ratchet"], ["tools/ci/log_numbers.py"]]

    def test_all_four_run_off_main(self):
        for branch in ["api/st0-ci", "api/st0-main"]:
            with self.subTest(branch=branch):
                shell = FakeShell()
                code, _ = self.step("guards", environ={"GITHUB_REF_NAME": branch}, shell=shell)
                self.assertEqual(code, 0)
                self.assertEqual([c[1:] for c in shell.commands], self.GUARDS)

    def test_any_failing_fails_the_step_and_all_still_run(self):
        for failing in ["tools/ci/ci_config_guard.py", "--branch", "ratchet",
                        "tools/ci/log_numbers.py"]:
            with self.subTest(failing=failing):
                shell = FakeShell(codes={failing: 1})
                code, _ = self.step("guards", environ={"GITHUB_REF_NAME": "x"}, shell=shell)
                self.assertEqual(code, 1)
                self.assertEqual(len(shell.commands), 4)

    def test_skipped_on_main(self):
        code, out = self.step("guards", environ={"GITHUB_REF_NAME": "main"})
        self.assertEqual(code, 0)
        self.assertIn("skipped on main", out)
        self.assertEqual(self.shell.commands, [])

    def test_falls_back_to_git_s_branch(self):
        shell = FakeShell(outputs={"git": (0, "main\n")})
        code, out = self.step("guards", shell=shell)
        self.assertEqual(code, 0)
        self.assertIn("skipped on main", out)


class Clone:
    """A scratch clone with an origin/main holding a workspace and a `test` script, on a branch
    `feature`."""

    def __init__(self):
        self.root = tempfile.mkdtemp(prefix="ci-ratchet-test-")
        self.env = {k: v for k, v in os.environ.items() if not k.startswith(("GIT_", "GITHUB_"))}
        self.env.update(GIT_AUTHOR_NAME="Claude", GIT_AUTHOR_EMAIL="noreply@anthropic.com",
                        GIT_COMMITTER_NAME="Claude", GIT_COMMITTER_EMAIL="noreply@anthropic.com",
                        GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1", GIT_EDITOR="true")
        self.origin = os.path.join(self.root, "origin.git")
        self.work = os.path.join(self.root, "work")
        self.git("init", "-q", "--bare", "-b", "main", self.origin, cwd=self.root)
        self.git("clone", "-q", self.origin, self.work, cwd=self.root)
        self.write("pnpm-workspace.yaml", "packages:\n  - packages/*\n  - tests\n")
        self.package("packages/domain", test="vitest run")
        self.package("tests")
        self.commit()
        self.git("push", "-q", "origin", "HEAD:main")
        self.git("fetch", "-q", "origin")
        self.git("checkout", "-q", "-b", "feature")

    def git(self, *args, cwd=None):
        result = subprocess.run(["git", *args], cwd=cwd or self.work, env=self.env,
                                capture_output=True, text=True)
        if result.returncode != 0:
            raise AssertionError(f"git {args} failed: {result.stderr}")
        return result.stdout

    def write(self, path, text):
        full = os.path.join(self.work, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as f:
            f.write(text)

    def package(self, directory, name=None, **scripts):
        self.write(f"{directory}/package.json",
                   json.dumps({"name": name or f"@monbro/{os.path.basename(directory)}",
                               "scripts": scripts}))

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-q", "--allow-empty", "-m", "change")

    def to_main(self, change):
        """Lands a change on origin/main, as another PR's merge would, and comes back."""
        self.git("checkout", "-q", "main")
        self.git("pull", "-q", "--ff-only", "origin", "main")
        change()
        self.commit()
        self.git("push", "-q", "origin", "HEAD:main")
        self.git("checkout", "-q", "feature")
        self.git("fetch", "-q", "origin")

    def ratchet(self):
        old = dict(os.environ)
        os.environ.clear()
        os.environ.update(self.env)
        try:
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                code = ci_steps.Steps(self.work, ci_steps.Shell(self.work), environ={}).ratchet()
        finally:
            os.environ.clear()
            os.environ.update(old)
        return code, out.getvalue()

    def close(self):
        shutil.rmtree(self.root, ignore_errors=True)


class RatchetTest(unittest.TestCase):
    def setUp(self):
        self.clone = Clone()

    def tearDown(self):
        self.clone.close()

    def assertPasses(self):
        code, out = self.clone.ratchet()
        self.assertEqual(code, 0, out)
        self.assertEqual(self.clone.git("worktree", "list").count("\n"), 1, "a worktree was left")

    def assertFails(self, *named):
        code, out = self.clone.ratchet()
        self.assertEqual(code, 1, out)
        for text in named:
            self.assertIn(text, out)

    def test_an_unchanged_branch_passes(self):
        self.assertPasses()

    def test_renaming_the_only_test_script_fails(self):
        # The first review's case: `unit` would pass empty while every domain test stopped.
        self.clone.package("packages/domain", **{"test:unit": "vitest run"})
        self.clone.commit()
        self.assertFails("@monbro/domain's `test` script (the `unit` step)", "RETIRED_TARGETS")

    def test_one_package_losing_a_script_another_keeps_fails(self):
        # The second review's case: `unit` still runs, but no longer runs domain's tests.
        self.clone.to_main(lambda: self.clone.package("tests", test="vitest run"))
        self.clone.git("merge", "-q", "--no-edit", "origin/main")
        self.assertPasses()
        self.clone.package("packages/domain", **{"test:unit": "vitest run"})
        self.clone.commit()
        self.assertFails("@monbro/domain's `test` script")

    def test_dropping_the_package_from_the_workspace_fails(self):
        self.clone.write("pnpm-workspace.yaml", "packages:\n  - tests\n")
        self.clone.commit()
        self.assertFails("@monbro/domain's `test` script")

    def test_moving_a_script_to_another_package_fails_unless_retired(self):
        self.clone.package("packages/domain")
        self.clone.package("tests", test="vitest run")
        self.clone.commit()
        self.assertFails("@monbro/domain's `test` script")
        with mock.patch.object(ci_steps, "RETIRED_TARGETS", {("unit", "@monbro/domain", "test")}):
            self.assertPasses()

    def test_moving_a_package_s_directory_keeps_its_targets(self):
        # A script counts by the package's name, not its directory.
        self.clone.git("mv", "packages/domain", "packages/core")
        self.clone.commit()
        self.assertPasses()

    def test_a_new_target_passes(self):
        self.clone.write("db/bootstrap.sql", "select 1;\n")
        self.clone.package("tests", **{"test:db": "vitest run"})
        self.clone.commit()
        self.assertPasses()

    def test_removing_a_file_target_fails(self):
        for path, step in [("db/bootstrap.sql", "db-bootstrap"), ("package.json", "install")]:
            with self.subTest(path=path):
                self.clone.to_main(lambda: self.clone.write(path, "x\n"))
                self.clone.git("merge", "-q", "--no-edit", "origin/main")
                self.assertPasses()
                self.clone.git("rm", "-q", path)
                self.clone.commit()
                self.assertFails(f"{path} (the `{step}` step)")
                self.clone.write(path, "x\n")
                self.clone.commit()

    def test_a_target_main_gained_after_the_branch_left_doesn_t_count(self):
        # The comparison is with where the branch left main, not with main's head.
        self.clone.to_main(lambda: self.clone.write("db/bootstrap.sql", "select 1;\n"))
        self.assertPasses()

    def test_an_unreadable_workspace_fails(self):
        self.clone.write("pnpm-workspace.yaml", "packages:\n  - 'packages/**'\n")
        self.clone.commit()
        self.assertFails("can't read the targets")

    def test_two_packages_with_one_name_fail(self):
        # The third review's case: one could lose `test` while the other keeps it, unseen.
        self.clone.package("packages/worker", name="@monbro/domain", test="vitest run")
        self.clone.commit()
        self.assertFails("can't read the targets",
                         "packages/domain and packages/worker are both named @monbro/domain")

    def test_a_package_without_a_name_fails(self):
        self.clone.write("packages/nameless/package.json", json.dumps({"scripts": {}}))
        self.clone.commit()
        self.assertFails("can't read the targets", "packages/nameless/package.json has no `name`")

    def test_a_manifest_that_isn_t_an_object_fails(self):
        for text in ["[]", '{"name": "@monbro/odd", "scripts": []}',
                     '{"name": "@monbro/odd", "scripts": ["test"]}', "{"]:
            with self.subTest(text=text):
                self.clone.write("packages/odd/package.json", text)
                self.clone.commit()
                self.assertFails("can't read the targets")

    def test_missing_origin_main_fails(self):
        self.clone.git("update-ref", "-d", "refs/remotes/origin/main")
        self.assertFails("origin/main")


def read_ci_job(lines):
    """The job ids under `jobs:`, and the `ci` job's `needs` and job-level `if: always()`."""
    if "jobs:" not in lines:
        raise AssertionError("ci.yml has no top-level `jobs:`")
    jobs, current, needs, always = [], None, None, False
    for line in lines[lines.index("jobs:") + 1:]:
        if line and not line.startswith(" ") and not line.startswith("#"):
            break  # the next top-level key
        job = re.match(r"^  ([A-Za-z0-9_-]+):\s*(?:#.*)?$", line)
        if job:
            current = job.group(1)
            jobs.append(current)
        elif current == "ci" and line.startswith("    needs:"):
            listed = re.match(r"^    needs: \[([A-Za-z0-9_, -]*)\]\s*$", line)
            if not listed:
                raise AssertionError(f"can't read the ci job's needs: {line!r}")
            needs = [n.strip() for n in listed.group(1).split(",") if n.strip()]
        elif current == "ci" and re.match(r"^    if: always\(\)\s*(?:#.*)?$", line):
            always = True  # the job's own key, at the job's indentation, not a step's
    return jobs, needs, always


class WorkflowTest(unittest.TestCase):
    """The final `ci` job judges only the jobs it needs, so it must need every other job, and it
    must run when one of them fails."""

    def ci_yml(self):
        path = os.path.join(os.path.dirname(os.path.dirname(HERE)), ".github", "workflows",
                            "ci.yml")
        with open(path, encoding="utf-8") as f:
            return f.read()

    def test_the_ci_job_needs_every_other_job_and_always_runs(self):
        jobs, needs, always = read_ci_job(self.ci_yml().splitlines())
        self.assertIn("ci", jobs, "ci.yml has no `ci` job")
        self.assertIsNotNone(needs, "the ci job has no `needs: [...]` line")
        self.assertEqual(sorted(needs), sorted(j for j in jobs if j != "ci"))
        self.assertEqual(len(needs), len(set(needs)))
        self.assertTrue(always, "the ci job doesn't have `if: always()`")

    def test_a_step_s_if_always_isn_t_the_job_s(self):
        lines = ["jobs:", "  node:", "    runs-on: x", "  ci:", "    needs: [node]", "    steps:",
                 "      - name: note", "        if: always()", "        run: |",
                 "          if: always()"]
        self.assertEqual(read_ci_job(lines), (["node", "ci"], ["node"], False))

    # A job's files: two minutes for them, and once more when they don't come, since GitHub's download can stand
    # still until the job is cut (docs/LIMITATIONS.md, 2026-12-28).
    FILES = re.compile(
        r"^      - id: files\n        (uses: actions/checkout@.+\n)        timeout-minutes: 2\n"
        r"        continue-on-error: true\n(        with:\n(?:          .+\n)+)"
        r"      - if: steps\.files\.outcome != 'success'\n        \1        timeout-minutes: 3\n\2(?=      [-#] )", re.M)
    # What each job asks of its checkout, whose key never stays. The guards compare the branch with main, and leave the
    # other commits' files at GitHub; the final job reads tools/ci alone.
    ASKED = {"guards": ["fetch-depth: 0", "filter: blob:none"], "ci": ["sparse-checkout: tools/ci"]}

    def asked_once(self):
        """ci.yml with each job's two tries for its files as one step."""
        return self.FILES.sub(r"      - \1\2", self.ci_yml())

    def jobs(self):
        """Each job's own text, by its id, its two tries for its files as one step."""
        text = self.asked_once()
        found = re.split(r"^  ([A-Za-z0-9_-]+):$", text[text.index("\njobs:\n") + len("\njobs:\n"):], flags=re.M)
        return dict(zip(found[1::2], found[2::2]))

    def steps(self, job):
        """What a job asks of ci_steps.py, in order; every `run:` in it must be such a step."""
        asked = re.findall(r"^\s+(?:- )?run: python3 tools/ci/ci_steps\.py (\S.*)$", job, re.M)
        self.assertEqual(len(asked), len(re.findall(r"^\s+(?:- )?run:", job, re.M)), job)
        return asked

    def test_the_node_job_audits_last_once_its_packages_are_installed(self):
        # The audit reads pnpm-lock.yaml and asks the registry; it runs once, as the node job's last
        # step, so a registry that's down can't keep the job's other checks from running (Tadayo PR #157's
        # review, S2).
        self.assertEqual(self.ci_yml().count("ci_steps.py audit"), 1)
        steps = self.steps(self.jobs()["node"])
        self.assertLess(steps.index("install"), steps.index("audit"))
        self.assertEqual(steps[-1], "audit")

    def test_the_audit_s_two_waits_take_at_most_half_the_node_job_s_limit(self):
        node = self.jobs()["node"]
        minutes = re.findall(r"^    timeout-minutes: (\d+)$", node, re.M)
        self.assertEqual(len(minutes), 1, node)
        self.assertLessEqual(2 * ci_steps.AUDIT_SECONDS, int(minutes[0]) * 60 // 2)

    # What a job does before its own checks: the jobs share no machine, so each does it again.
    INSTALL = ["setup-pnpm", "install"]
    DATABASE = INSTALL + ["db-check", "db-bootstrap"]

    def test_every_step_runs_in_ci_once_and_every_part_of_a_step_in_parts(self):
        # A step that ci.yml forgets would never run; the ratchet runs inside `guards`. A step in PARTS
        # runs in its parts, each once, and never whole; `verdict` checks what they ran.
        jobs = {name: self.steps(job) for name, job in self.jobs().items()}
        checks = []
        for name, steps in jobs.items():
            with self.subTest(job=name):
                before = next((b for b in (self.DATABASE, self.INSTALL) if steps[:len(b)] == b), [])
                checks += steps[len(before):]
                needs_database = any(s.split()[0] in {"db-tests", "privacy"} for s in steps)
                self.assertEqual(needs_database, before == self.DATABASE)
                self.assertEqual(needs_database, "    services:\n" in self.jobs()[name])
                self.assertEqual(bool(before), not set(steps) & {"tools-tests", "guards", "verdict"})
        parts = [f"{step} {package} {part}" for step, packages in ci_steps.PARTS.items()
                 for package, of in packages.items() for part in range(1, of + 1)]
        whole = set(ci_steps.STEPS) - set(ci_steps.PARTS) - set(self.DATABASE) - {"ratchet"}
        self.assertEqual(sorted(checks), sorted([*whole, *parts]))
        self.assertEqual(len(checks), len(set(checks)))

    def test_a_job_that_runs_a_part_hands_the_ci_job_what_it_ran_and_no_other_does(self):
        for name, job in self.jobs().items():
            with self.subTest(job=name):
                parts = [s for s in self.steps(job) if s.split()[0] in ci_steps.PARTS]
                self.assertLessEqual(len(parts), 1)
                output = "    outputs:\n      part: ${{ steps.part.outputs.part }}\n"
                step = f"      - id: part\n        run: python3 tools/ci/ci_steps.py {''.join(parts)}\n"
                self.assertEqual(job.count("outputs:"), len(parts))
                self.assertEqual(job.count("id: "), len(parts))
                if parts:
                    self.assertIn(output, job)
                    self.assertIn(step, job)

    def test_no_job_or_step_may_fail_or_be_skipped_unseen(self):
        # It runs on every push but `evidence`'s, whatever changed; the one `if:` is the ci job's own,
        # and nothing carries on past a failure but the first try for a job's files.
        text = self.asked_once()
        self.assertEqual(text[text.index("\non:\n"):text.index("\npermissions:")],
                         "\non:\n  push:\n    branches-ignore:\n      - evidence\n")
        self.assertEqual(re.findall(r"^\s*(?:- )?if:.*$", text, re.M), ["    if: always()"])
        self.assertNotIn("continue-on-error", text)

    def test_each_job_s_files_are_asked_for_twice_and_come_first(self):
        # The second try asks for the same files, and only when the first didn't bring them. A job without
        # them fails: the second try may not.
        asked = re.findall(r"^    steps:\n(.*)\n", self.ci_yml(), re.M)
        self.assertEqual(asked, ["      - id: files"] * len(self.jobs()))
        self.assertEqual(self.asked_once().count("actions/checkout@"), len(self.jobs()))
        for name, job in self.jobs().items():
            with self.subTest(job=name):
                [asked] = re.findall(r"^      - uses: actions/checkout@.+\n        with:\n((?:          .+\n)+)", job, re.M)
                given = [line.split("  #")[0].strip() for line in asked.splitlines()]
                self.assertEqual(sorted(given), sorted(["persist-credentials: false", *self.ASKED.get(name, [])]))

    def test_a_second_try_that_asks_for_anything_else_is_noticed(self):
        text = self.ci_yml()
        second = text.index("        timeout-minutes: 3\n")
        end = text.index("persist-credentials: false\n", second) + len("persist-credentials: false\n")
        for more in ("          ref: main\n", "          sparse-checkout: tools/ci\n", "        env:\n          A: b\n",
                     "        continue-on-error: true\n"):
            with self.subTest(more=more):
                changed = text[:end] + more + text[end:]
                self.assertEqual(len(self.FILES.findall(changed)), len(self.jobs()) - 1)

    def test_every_action_is_pinned_to_a_commit(self):
        # docs/TECH-DESIGN.md section 10: actions pinned to commit SHAs, with the tag beside.
        text = self.ci_yml()
        uses = re.findall(r"^\s+(?:- )?uses: (.+)$", text, re.M)
        self.assertTrue(uses)
        for use in uses:
            with self.subTest(use=use):
                self.assertRegex(use, r"^[\w.-]+/[\w.-]+@[0-9a-f]{40}  # v\d+\.\d+\.\d+$")

    def test_the_postgres_service_is_made_like_supabase_s(self):
        # ADR-020: the service's first role is supabase_admin, ADMIN_URL's user. Each part of the
        # database's tests has a service of its own, and the privacy matrix has one (ADR-074).
        services = [re.sub(r"^\s*#.*\n", "", job[job.index("    services:\n"):job.index("    steps:\n")], flags=re.M)
                    for job in self.jobs().values() if "    services:\n" in job]
        self.assertEqual(len(services), sum(ci_steps.PARTS["db-tests"].values()) + 1)
        self.assertEqual(len(set(services)), 1, "the jobs' Postgres services differ")
        self.assertIn("          POSTGRES_USER: supabase_admin\n", services[0])
        self.assertIn("          POSTGRES_DB: postgres\n", services[0])
        self.assertIn('--health-cmd "pg_isready -U supabase_admin"', services[0])


def a_part(step="web-smoke", package="apps/studio", part=1, of=1, tests=("a", "b"), ran=None):
    """A part's output, as `part` writes it for tests of these names."""
    return {"step": step, "package": package, "part": part, "of": of, "tests": len(tests),
            "digest": ci_steps.digest_of(map(ci_steps.key_of, tests)),
            "ran": sorted(map(ci_steps.key_of, tests if ran is None else ran))}


class PartStepTest(StepsTest):
    """One part of a step in PARTS: what it runs, and what it says it ran."""

    PACKAGES = ["apps/*", "tests"]
    PARTS = {"db-tests": {"tests": 2}, "web-smoke": {"apps/site": 1, "apps/studio": 4}}

    def setUp(self):
        super().setUp()
        self.repo.write("pnpm-workspace.yaml", "packages:\n  - apps/*\n  - tests\n")
        self.repo.package("apps/site", **{"test:smoke": "node scripts/smoke.ts"})
        self.repo.package("apps/studio", **{"test:smoke": "node scripts/smoke.ts"})
        self.repo.package("tests", **{"test:db": "vitest run --config vitest.db.config.ts", "test:privacy": "x"})
        self.on_disk("apps/site/e2e/plan.spec.ts", "tests/src/a.test.ts", "tests/src/b.test.ts")
        self.output = os.path.join(self.repo.top, "github-output")
        patcher = unittest.mock.patch.object(ci_steps, "PARTS", self.PARTS)
        patcher.start()
        self.addCleanup(patcher.stop)

    def playwright(self, tests, results=True, package="apps/site"):
        """Playwright's JSON report: a file's suite holding a describe's, as it nests them, and tests that a
        helper writes. A test with a capital letter for its id was skipped."""
        spec = [{"id": t, "file": "shared.ts", "tests": [
            {"projectId": "chromium", "results": [{"status": "skipped" if t.isupper() else "passed"}] if results else []}]}
                for t in tests]
        return {"config": {"rootDir": os.path.join(os.path.realpath(self.repo.root), package, "e2e")},
                "suites": [{"file": "plan.spec.ts", "specs": spec[:1],
                            "suites": [{"file": "shared.ts", "specs": spec[1:]}]}]}

    def vitest(self, *files, status="passed"):
        """Vitest's JSON report of these files, the last one's second test with this status."""
        return {"testResults": [{"name": file, "status": "passed", "assertionResults": [
            {"status": "passed"}, {"status": status if file == files[-1] else "passed"}]} for file in files]}

    def on_disk(self, *files):
        """The repository's test files: these alone."""
        for file in files:
            self.repo.write(file, "")
        self.files = files

    def part(self, step, package, part, listed, report, codes=None, environ=None):
        root = os.path.realpath(self.repo.root)

        class Runner(FakeShell):
            def run(self, cmd, env=None):
                code = super().run(cmd, env)
                listing = "--list" in cmd or "list" in cmd
                path = (env or {}).get("PLAYWRIGHT_JSON_OUTPUT_FILE") or next(
                    a.split("=", 1)[1] for a in cmd if a.startswith(("--json=", "--outputFile.json=")))
                document = listed if listing else report
                if document is not None:
                    with open(path, "w", encoding="utf-8") as f:
                        json.dump(document, f)
                return (codes or {}).get("list" if listing else "run", code)
        self.shell = Runner(pnpm_reading={"packages": self.PACKAGES}, outputs={"git": (0, "\0".join(self.files))})
        self.root = root
        steps = ci_steps.Steps(self.repo.root, self.shell, require_targets=True,
                               environ={"GITHUB_OUTPUT": self.output} if environ is None else environ)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = steps.part(step, package, part)
        return code, out.getvalue()

    def runs(self):
        return [c for c in self.shell.commands if c[0] == "pnpm"]

    def written(self):
        with open(self.output, encoding="utf-8") as f:
            line, = f.read().splitlines()
        self.assertTrue(line.startswith("part="))
        return json.loads(line[len("part="):])

    def test_a_smoke_part_runs_its_share_and_says_which_tests_ran(self):
        self.on_disk("apps/studio/e2e/plan.spec.ts", "apps/site/e2e/shop.spec.ts")
        code, out = self.part("web-smoke", "apps/studio", 2, self.playwright("abcd", False, "apps/studio"),
                              self.playwright("bc", package="apps/studio"))
        self.assertEqual(code, 0, out)
        only = ["pnpm", "--filter", "./apps/studio", "--fail-if-no-match"]
        self.assertEqual(self.runs(), [
            only + ["exec", "playwright", "test", "--list", "--reporter=json"],
            only + ["run", "test:smoke", "--shard=2/4", "--reporter=list,json"]])
        self.assertEqual(self.written(), a_part(part=2, of=4, tests=[f"chromium {t}" for t in "abcd"],
                                                ran=["chromium b", "chromium c"]))
        self.assertIn("part 2 of 4 ran 2 of apps/studio's 4 tests", out)

    def test_a_database_part_runs_its_share_of_the_files_with_both_urls(self):
        root = os.path.realpath(self.repo.root)
        self.on_disk(*[f"tests/src/{n}.test.ts" for n in "abc"], "tests/src/privacy/matrix.test.ts")
        files = [f"{root}/tests/src/{n}.test.ts" for n in "abc"]
        for on_github, reporter in (({}, []), ({"GITHUB_ACTIONS": "true"}, ["--reporter=github-actions"])):
            with self.subTest(on_github=on_github):
                if os.path.exists(self.output):
                    os.remove(self.output)
                code, out = self.part("db-tests", "tests", 1, [{"file": f} for f in files],
                                      self.vitest(files[0], files[2]),
                                      environ={"GITHUB_OUTPUT": self.output, **on_github})
                self.assertEqual(code, 0, out)
                every, run = self.runs()
                only = ["pnpm", "--filter", "./tests", "--fail-if-no-match"]
                self.assertEqual(every[:7], only + ["exec", "vitest", "list"])
                self.assertEqual(every[7:8] + every[9:], ["--filesOnly", "--config", "vitest.db.config.ts"])
                self.assertEqual(run[:-1], only + ["run", "test:db", "--shard=1/2", "--reporter=default",
                                                   *reporter, "--reporter=json"])
                self.assertEqual({e["DATABASE_URL"] for e in self.shell.envs}, {ci_steps.APP_URL})
                self.assertEqual({e["DATABASE_ADMIN_URL"] for e in self.shell.envs}, {ci_steps.ADMIN_URL})
                self.assertEqual(self.written(), a_part("db-tests", "tests", 1, 2,
                                                        [f"tests/src/{n}.test.ts" for n in "abc"],
                                                        [f"tests/src/{n}.test.ts" for n in "ac"]))

    def test_a_file_in_the_repository_that_the_runner_doesn_t_list_fails_the_part(self):
        # As if the settings file named fewer: then neither the list nor the parts would miss it.
        root = os.path.realpath(self.repo.root)
        self.on_disk("apps/site/e2e/plan.spec.ts", "apps/site/e2e/shop.spec.ts", "tests/src/a.test.ts",
                     "tests/src/money/b.test.ts")
        for given, gone in (
                (("web-smoke", "apps/site", self.playwright("ab", results=False), self.playwright("ab")),
                 "apps/site/e2e/shop.spec.ts"),
                (("db-tests", "tests", [{"file": f"{root}/tests/src/a.test.ts"}],
                  self.vitest(f"{root}/tests/src/a.test.ts")), "tests/src/money/b.test.ts")):
            with self.subTest(gone=gone):
                step, package, listed, report = given
                code, out = self.part(step, package, 1, listed, report)
                self.assertEqual(code, 1)
                self.assertIn(f"in the repository, and never run (T58): {gone}\n", out)
                self.assertFalse(os.path.exists(self.output))

    def test_a_failing_run_or_list_fails_and_says_nothing_ran(self):
        for codes in ({"run": 1}, {"list": 1}):
            with self.subTest(codes=codes):
                code, _ = self.part("web-smoke", "apps/site", 1, self.playwright("ab"), self.playwright("ab"),
                                    codes=codes)
                self.assertEqual(code, 1)
                self.assertFalse(os.path.exists(self.output))

    def test_a_part_that_can_t_show_what_it_ran_fails(self):
        every = self.playwright("ab", results=False)
        for listed, report, message in [
                (every, None, "can't read which tests"), (None, every, "can't read which tests"),
                (every, {"suites": "x"}, "can't read which tests"), (every, [], "can't read which tests"),
                (every, self.playwright(""), "ran no test"),
                # Tests the report names without a result didn't run, nor did a skipped one.
                (every, self.playwright("ab", results=False), "skipped, not run (T58): chromium a, chromium b"),
                (self.playwright("aB", results=False), self.playwright("aB"), "skipped, not run (T58): chromium B"),
                (every, self.playwright("ac"), "isn't among apps/site's 2"),
                (every, self.playwright("aa"), "have one key"),
                (self.playwright("aab"), self.playwright("a"), "have one key")]:
            with self.subTest(listed=listed, report=report):
                code, out = self.part("web-smoke", "apps/site", 1, listed, report)
                self.assertEqual(code, 1)
                self.assertIn(message, out)
                self.assertFalse(os.path.exists(self.output))

    def test_a_database_file_with_a_test_that_was_skipped_fails(self):
        files = [f"{os.path.realpath(self.repo.root)}/tests/src/{n}.test.ts" for n in "ab"]
        for status in ("skipped", "pending", "todo"):
            with self.subTest(status=status):
                code, out = self.part("db-tests", "tests", 1, [{"file": f} for f in files],
                                      self.vitest(*files, status=status))
                self.assertEqual(code, 1)
                self.assertIn("skipped, not run (T58): tests/src/b.test.ts\n", out)
                self.assertFalse(os.path.exists(self.output))

    def test_a_part_needs_the_workspace_and_pnpm_s_settings_as_a_whole_step_does(self):
        self.repo.write("pnpm-workspace.yaml", "packages:\n  - apps/*\n  - tests\nscriptShell: /bin/true\n")
        code, out = self.part("web-smoke", "apps/site", 1, None, None)
        self.assertEqual(code, 1)
        self.assertIn("scriptShell", out)
        os.remove(os.path.join(self.repo.root, "package.json"))
        code, out = self.part("web-smoke", "apps/site", 1, None, None)
        self.assertEqual(code, 1)
        self.assertIn("the root workspace (package.json)", out)
        self.assertEqual(self.shell.commands, [])

    def test_a_package_parts_doesn_t_name_fails_every_part(self):
        # A third web app's smoke tests would otherwise never run in ci; nor may one lose its script.
        self.repo.package("apps/shops", **{"test:smoke": "x"})
        code, out = self.part("web-smoke", "apps/site", 1, None, None)
        self.assertEqual(code, 1)
        self.assertIn("`test:smoke` is in apps/shops, apps/site, apps/studio, and PARTS", out)
        self.repo.package("apps/shops")
        self.repo.package("apps/studio")
        self.assertEqual(self.part("web-smoke", "apps/site", 1, None, None)[0], 1)
        self.assertEqual(self.shell.commands, [])

    def test_a_database_script_it_can_t_list_fails(self):
        self.repo.package("tests", **{"test:db": "vitest run --config a.ts && true"})
        code, out = self.part("db-tests", "tests", 1, None, None)
        self.assertEqual(code, 1)
        self.assertIn("can't be listed", out)
        self.assertEqual(self.shell.commands, [])

    def test_the_command_line_takes_a_part_of_parts_and_nothing_else(self):
        asked = []
        with unittest.mock.patch.object(ci_steps.Steps, "part", lambda _, *a: asked.append(a) or 0):
            self.assertEqual(ci_steps.main(["ci_steps.py", "web-smoke", "apps/studio", "4"]), 0)
            for argv in (["web-smoke", "apps/studio", "5"], ["web-smoke", "apps/studio", "0"],
                         ["web-smoke", "apps/studio", "01"], ["web-smoke", "apps/studio"],
                         ["web-smoke", "apps/mobile", "1"], ["unit", "tests", "1"],
                         ["db-tests", "tests", "1", "2"]):
                with self.subTest(argv=argv), contextlib.redirect_stdout(io.StringIO()) as out:
                    self.assertEqual(ci_steps.main(["ci_steps.py", *argv]), 2)
                    self.assertIn("web-smoke apps/studio 1 to 4", out.getvalue())
        self.assertEqual(asked, [("web-smoke", "apps/studio", 4)])


class VerdictStepTest(StepsTest):
    PARTS = {"db-tests": {"tests": 2}, "web-smoke": {"apps/site": 1}}

    def setUp(self):
        super().setUp()
        patcher = unittest.mock.patch.object(ci_steps, "PARTS", self.PARTS)
        patcher.start()
        self.addCleanup(patcher.stop)

    def verdict(self, needs):
        return self.step("verdict", environ={"NEEDS": json.dumps(needs) if needs is not None else ""})

    def needs(self, *parts):
        """Every job passed, and these jobs' parts, which are all of PARTS and right when not given."""
        parts = parts or (a_part("db-tests", "tests", 1, 2, "abc", "ac"),
                          a_part("db-tests", "tests", 2, 2, "abc", "b"),
                          a_part("web-smoke", "apps/site", 1, 1, "xy"))
        return {"node": {"result": "success", "outputs": {}}, "guards": {"result": "success"},
                **{f"part-{n}": {"result": "success",
                                 "outputs": {"part": p if isinstance(p, str) else json.dumps(p)}}
                   for n, p in enumerate(parts)}}

    def test_every_job_succeeded(self):
        code, out = self.verdict(self.needs())
        self.assertEqual(code, 0, out)
        self.assertIn("tests's db-tests: 2 part(s) ran each of its 3 once", out)

    def test_parts_that_don_t_add_up_fail(self):
        one, two, site = (a_part("db-tests", "tests", 1, 2, "abc", "ac"), a_part("db-tests", "tests", 2, 2, "abc", "b"),
                          a_part("web-smoke", "apps/site", 1, 1, "xy"))
        for name, parts, message in [
                ("a part missing", (one, site), "tests's db-tests: not each of its 2 part(s) once"),
                ("a package's parts missing", (one, two), "apps/site's web-smoke: not each"),
                ("a part twice", (one, one, two, site), "not each of its 2"),
                ("another split", (one, {**two, "of": 3}, site), "not each of its 2"),
                ("a test nobody ran", ({**one, "ran": one["ran"][:1]}, two, site), "ran 2 test(s)"),
                ("a test run twice and one never", (one, {**two, "ran": one["ran"][:1]}, site), "(2 different) of 3"),
                ("a test run twice", ({**one, "ran": sorted(one["ran"] + two["ran"])}, two, site), "ran 4 test(s)"),
                ("lists that differ", (one, a_part("db-tests", "tests", 2, 2, "abcd", "b"), site), "don't agree"),
                ("a step PARTS doesn't have", (one, two, site, {**site, "step": "unit"}), "can't read a job's part"),
                ("a package PARTS doesn't have", (one, two, site, {**site, "package": "x"}), "can't read a job's part"),
                ("a key that isn't one", (one, two, {**site, "ran": ["x", "y"]}), "can't read a job's part"),
                ("a part that isn't JSON", (one, two, site, "{"), "can't read a job's part"),
                ("a part that isn't an object", (one, two, site, "[]"), "can't read a job's part")]:
            with self.subTest(name):
                code, out = self.verdict(self.needs(*parts))
                self.assertEqual(code, 1, out)
                self.assertIn(message, out)

    def test_jobs_with_no_parts_at_all_fail(self):
        self.assertEqual(self.verdict({"node": {"result": "success", "outputs": {}}})[0], 1)

    def test_any_other_result_fails(self):
        for result in ["failure", "cancelled", "skipped", None]:
            with self.subTest(result=result):
                code, out = self.verdict({"node": {"result": "success"}, "guards": {"result": result}})
                self.assertEqual(code, 1)
                self.assertIn("guards", out)

    def test_no_jobs_or_bad_input_fails(self):
        for needs in [{}, None, [], "success"]:
            with self.subTest(needs=needs):
                self.assertEqual(self.verdict(needs)[0], 1)

    def test_a_job_without_its_record_fails(self):
        self.assertEqual(self.verdict({"node": None})[0], 1)


class UsageTest(unittest.TestCase):
    def test_unknown_step(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(ci_steps.main(["ci_steps.py", "deploy"]), 2)
        self.assertIn("steps:", out.getvalue())

    def test_every_target_is_required_now_that_every_one_has_arrived(self):
        # Stage 0's slices 9 brought the last targets (the web lane's PR #8, the app lane's PR #22);
        # slice 10b, a CI-configuration PR of its own, set REQUIRE_TARGETS (docs/plans/stage-0.md; T58).
        self.assertTrue(ci_steps.REQUIRE_TARGETS)

    def test_the_command_line_requires_every_target(self):
        # What ci.yml runs: ci_steps.py in a checkout with no workspace, where `unit` must fail on
        # its missing target rather than pass empty (so main() builds Steps with REQUIRE_TARGETS).
        root = tempfile.mkdtemp(prefix="ci-steps-empty-")
        self.addCleanup(shutil.rmtree, root, ignore_errors=True)
        os.makedirs(os.path.join(root, "tools", "ci"))
        for name in ("ci_steps.py", "toolchain.py"):
            shutil.copy(os.path.join(HERE, name), os.path.join(root, "tools", "ci", name))
        result = subprocess.run([sys.executable, "-I", os.path.join("tools", "ci", "ci_steps.py"), "unit"],
                                cwd=root, capture_output=True, text=True)
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("is missing (every step needs its target, T58)", result.stdout)

    def test_every_target_is_in_the_repository(self):
        # So no step of `ci` fails for want of its target now that each needs one: each file is
        # there, each script in a workspace package, and in every package REQUIRED_IN names.
        root = os.path.join(HERE, "..", "..")
        steps = ci_steps.Steps(root, shell=None)
        for step, kind, target, _ in ci_steps.TARGETS:
            with self.subTest(step=step, target=target):
                if kind == "file":
                    self.assertTrue(os.path.isfile(os.path.join(root, target)))
                else:
                    packages = steps.packages_with_script(target)
                    self.assertTrue(packages)
                    for directory in ci_steps.REQUIRED_IN.get(step, ()):
                        self.assertIn(directory, packages)


if __name__ == "__main__":
    unittest.main()
