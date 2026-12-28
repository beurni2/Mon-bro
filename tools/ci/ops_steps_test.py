#!/usr/bin/env python3
"""Tests for tools/ci/ops_steps.py. Run: python3 tools/ci/ops_steps_test.py
Adapted from Tadayo's tools/ci/ops_steps_test.py (beurni2/tadayo at 9e4fda0, ADR-018), whose strict
YAML reader is taken unchanged.

The steps run against a fake environment and a fake shell that records the commands, and, in
ProcessTest, as the workflow runs them: as a process, with a fake node on PATH. setup-flyctl is
given a fake download that writes an archive made here, so the checksum, the archive's member and
the job's PATH file are tested without the network; the real release's SHA-256 was read once, when
the version was chosen (docs/LIMITATIONS.md, flyctl's row). WorkflowFileTest and AiEvalWorkflowTest
read .github/workflows/ops.yml and ai-eval.yml whole, with a strict reader of the YAML they use, and
hold every key and value to the ones built from SCRIPTS and SECRETS: each script's job runs in the
environment `dev` and names exactly its secrets.
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import contextlib
import hashlib
import io
import os
import re
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import ops_steps  # noqa: E402
import toolchain  # noqa: E402

MAIN = {"GITHUB_REF": "refs/heads/main"}
# A value for each script's required options, so that it passes.
REQUIRED = {"staff": {"OPS_COMMAND": "grant", "OPS_NUMBER": "1"}}
DEV = ops_steps.DEV_PROJECT_REF


class FakeShell:
    def __init__(self, code=0):
        self.code = code
        self.commands = []

    def run(self, cmd):
        self.commands.append(list(cmd))
        return self.code


def variables_of(name):
    """A value for each variable the script reads, monbro-dev's reference for the project."""
    return {variable: DEV if variable == ops_steps.PROJECT_REF else f"value-of-{variable}"
            for variable in ops_steps.SCRIPTS[name].variables}


def call(step, environ, shell=None, fetch=None):
    """Runs one step; returns (exit code, what it printed, the shell)."""
    shell = shell or FakeShell()
    steps = ops_steps.Steps(ROOT, shell, environ=environ,
                            fetch=fetch or (lambda url, path: (_ for _ in ()).throw(AssertionError("no fetch"))))
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = getattr(steps, step)()
    return code, out.getvalue(), shell


class ScriptsTest(unittest.TestCase):
    """SCRIPTS is docs/plans/stage-0-ops.md, section 2's table (tools/ops/src/run.ts)."""

    def test_the_scripts_and_what_each_reads(self):
        database = ("DATABASE_ADMIN_URL", "DATABASE_APP_PASSWORD", "SUPABASE_PROJECT_REF")
        self.assertEqual({name: script.variables for name, script in ops_steps.SCRIPTS.items()}, {
            "fly-apps": ("FLY_API_TOKEN_ORG",),
            # bootstrap stages DATABASE_URL on monbro-api-dev with that app's token.
            "bootstrap": database + ("FLY_API_TOKEN_API",),
            "migrate": database,
            "dev-clock": database,
            "seed": database,
            # SESSION_KEY and TOTP_KEY on monbro-api-dev, MONBRO_STUDIO_COOKIE_KEY on monbro-studio-dev.
            "keys": ("FLY_API_TOKEN_API", "FLY_API_TOKEN_STUDIO"),
            "test-codes": ("DEV_TEST_CODES", "FLY_API_TOKEN_API"),
            # The buckets with the Supabase secret key, then the key staged on monbro-api-dev (ADR-038).
            "storage": ("SUPABASE_PROJECT_REF", "SUPABASE_SECRET_KEY", "FLY_API_TOKEN_API"),
            # Workers AI's account and token, staged on monbro-api-dev once Cloudflare accepts them.
            "ai-keys": ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AI_TOKEN", "FLY_API_TOKEN_API"),
            # The number is the n-th of DEV_TEST_CODES, never an input (a public page).
            "staff": database + ("DEV_TEST_CODES",),
            # The simulated partner's key stays on Fly: its messages leave from dev's worker (T44).
            "money": database + ("DEV_TEST_CODES",),
            # Each deploy holds its own app's deploy token and no other (docs/plans/stage-0-deploy.md).
            "deploy-api": ("FLY_API_TOKEN_API",),
            "deploy-studio": ("FLY_API_TOKEN_STUDIO",),
            "deploy-site": ("FLY_API_TOKEN_SITE",),
            # The secret key for its Storage and Auth checks (ADR-038).
            "supabase-probe": database + ("SUPABASE_ACCESS_TOKEN", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"),
            # The database alone: the model's key stays on Fly, where dev's worker reads the cases (ADR-047).
            "ai-eval": database,
        })
        # In the order they first run on a new dev (docs/plans/stage-0-ops.md, section 4; the
        # deploys as deploy-dev runs them, docs/plans/stage-0-deploy.md, section 4).
        self.assertEqual(list(ops_steps.SCRIPTS), ["fly-apps", "bootstrap", "migrate", "dev-clock", "seed",
                                                   "keys", "test-codes", "storage", "ai-keys", "staff",
                                                   "money", "deploy-api", "deploy-studio", "deploy-site",
                                                   "supabase-probe", "ai-eval"])

    def test_only_ai_eval_has_a_workflow_of_its_own_and_a_folder_to_write_in(self):
        self.assertEqual({name: (script.workflow, script.out) for name, script in ops_steps.SCRIPTS.items()
                          if (script.workflow, script.out) != ("ops", "")}, {"ai-eval": ("ai-eval", "ai-eval")})

    def test_the_options_each_takes(self):
        options = {name: {variable: (option.flag, option.required)
                          for variable, option in script.options.items()}
                   for name, script in ops_steps.SCRIPTS.items()}
        self.assertEqual(options, {
            "fly-apps": {"OPS_ORG": ("--org", False)},
            "bootstrap": {}, "migrate": {}, "seed": {}, "keys": {}, "test-codes": {}, "storage": {},
            "supabase-probe": {}, "ai-keys": {},
            "deploy-api": {}, "deploy-studio": {}, "deploy-site": {},
            "dev-clock": {"OPS_TO": ("--to", False)},
            # --role is for grant and revoke only, which the script itself checks.
            "staff": {"OPS_COMMAND": ("--command", True), "OPS_NUMBER": ("--number", True),
                      "OPS_ROLE": ("--role", False)},
            "money": {"OPS_PLAY": ("--play", False)},
            "ai-eval": {"OPS_RUN": ("--run", False)},
        })
        for script in ops_steps.SCRIPTS.values():
            for variable, option in script.options.items():
                self.assertEqual(ops_steps.FLAGS[variable], option.flag)
        self.assertEqual(set(ops_steps.FLAGS), set(ops_steps.INPUTS))

    def test_the_scripts_that_call_flyctl(self):
        self.assertEqual(sorted(n for n, s in ops_steps.SCRIPTS.items() if s.flyctl),
                         ["ai-keys", "bootstrap", "deploy-api", "deploy-site", "deploy-studio", "fly-apps", "keys",
                          "storage", "test-codes"])
        # A script that reads a Fly token calls flyctl, and the other way round.
        for name, script in ops_steps.SCRIPTS.items():
            self.assertEqual(script.flyctl, any(v.startswith("FLY_API_TOKEN_") for v in script.variables), name)

    def test_each_deploy_is_tools_ops_deploy_for_one_app_and_the_others_their_own_name(self):
        # tools/ops/src/run.ts has one script `deploy`, which takes --app; three here, so that each
        # job names one app's token. The value is fixed by the script, never an input.
        self.assertEqual({name: script.arguments for name, script in ops_steps.SCRIPTS.items() if script.arguments}, {
            "deploy-api": ("deploy", "--app=api"),
            "deploy-studio": ("deploy", "--app=studio"),
            "deploy-site": ("deploy", "--app=site"),
        })
        for name, script in ops_steps.SCRIPTS.items():
            if script.arguments:
                self.assertEqual(script.variables, ("FLY_API_TOKEN_" + name.removeprefix("deploy-").upper(),))

    def test_a_deploy_s_job_has_125_minutes_ai_eval_s_105_and_every_other_job_20(self):
        # DeployLimitsTest says why 125, and AiEvalWorkflowTest why 105.
        self.assertEqual({name: script.minutes for name, script in ops_steps.SCRIPTS.items() if script.minutes != 20},
                         {"deploy-api": 125, "deploy-studio": 125, "deploy-site": 125, "ai-eval": 105})

    def test_the_pinned_project_is_a_project_reference(self):
        self.assertRegex(ops_steps.DEV_PROJECT_REF, r"\A[a-z]{20}\Z")


class CheckTest(unittest.TestCase):
    def test_every_script_passes_from_main_with_what_it_needs(self):
        for name in ops_steps.SCRIPTS:
            with self.subTest(script=name):
                code, out, _ = call("check", {**MAIN, "OPS_SCRIPT": name, **REQUIRED.get(name, {})})
                self.assertEqual(code, 0, out)
                self.assertEqual(out, f"ops: {name}, from main\n")

    def test_a_run_from_another_ref_is_refused(self):
        for ref in ("refs/heads/api/st0-ops", "refs/heads/mainx", "refs/tags/main", "main", ""):
            with self.subTest(ref=ref):
                code, out, _ = call("check", {"GITHUB_REF": ref, "OPS_SCRIPT": "migrate"})
                self.assertEqual(code, 1)
                self.assertIn("ops: runs only from main", out)
                self.assertIn(repr(ref), out)
        code, out, _ = call("check", {"OPS_SCRIPT": "migrate"})
        self.assertEqual(code, 1)
        self.assertIn("ops: runs only from main", out)

    def test_an_unknown_script_is_refused(self):
        for name in ("", "deploy", "migrate ", "MIGRATE", "../migrate", "fly-app-create"):
            with self.subTest(script=name):
                code, out, _ = call("check", {**MAIN, "OPS_SCRIPT": name})
                self.assertEqual(code, 1)
                self.assertIn(f"ops: {name!r} isn't one of the scripts: fly-apps, bootstrap", out)

    def test_an_input_the_script_doesnt_take_is_refused(self):
        for name, script in ops_steps.SCRIPTS.items():
            for variable in ops_steps.INPUTS:
                if variable in script.options:
                    continue
                with self.subTest(script=name, input=variable):
                    code, out, _ = call("check", {**MAIN, "OPS_SCRIPT": name, **REQUIRED.get(name, {}),
                                                  variable: "x"})
                    self.assertEqual(code, 1)
                    self.assertIn(f"ops: {name} takes no {ops_steps.FLAGS[variable]}, and one was given", out)

    def test_a_missing_required_option_is_refused(self):
        for missing, flag in (("OPS_COMMAND", "--command"), ("OPS_NUMBER", "--number")):
            with self.subTest(option=flag):
                given = {k: v for k, v in REQUIRED["staff"].items() if k != missing}
                code, out, _ = call("check", {**MAIN, "OPS_SCRIPT": "staff", **given})
                self.assertEqual(code, 1)
                self.assertIn(f"ops: staff needs {flag}: give it in the run's inputs", out)

    def test_a_value_is_one_line_of_text(self):
        # GitHub reads a line of the log that starts with « :: » as a command of its own.
        for value in ("show\n::error::no", "show\r::error::no", "show\x1b[2J", "a\tb", "show\u2028x"):
            for command in ("check", "run"):
                with self.subTest(value=value, command=command):
                    code, out, shell = call(command, {**MAIN, "OPS_SCRIPT": "money", "OPS_PLAY": value,
                                                      **dict.fromkeys(ops_steps.SCRIPTS["money"].variables, "x")})
                    self.assertEqual(code, 1)
                    self.assertEqual(out, "ops: --play isn't one line of text\n")
                    self.assertEqual(shell.commands, [])

    def test_every_problem_is_said(self):
        code, out, _ = call("check", {**MAIN, "OPS_SCRIPT": "staff", "OPS_ORG": "x", "OPS_TO": "y"})
        self.assertEqual(code, 1)
        self.assertEqual(out.splitlines(), [
            "ops: staff takes no --org, and one was given",
            "ops: staff takes no --to, and one was given",
            "ops: staff needs --command: give it in the run's inputs",
            "ops: staff needs --number: give it in the run's inputs",
        ])


class RunTest(unittest.TestCase):
    def environ(self, name, **inputs):
        return {**MAIN, "RUNNER_TEMP": "/runner/temp", "OPS_SCRIPT": name, **variables_of(name), **inputs}

    def test_each_script_runs_with_its_options_each_as_one_argument(self):
        cases = [
            ("fly-apps", {}, ["fly-apps"]),
            ("fly-apps", {"OPS_ORG": "mon-bro"}, ["fly-apps", "--org=mon-bro"]),
            ("bootstrap", {}, ["bootstrap"]),
            ("migrate", {}, ["migrate"]),
            ("dev-clock", {}, ["dev-clock"]),
            ("dev-clock", {"OPS_TO": "2026-12-20T06:59:00Z"}, ["dev-clock", "--to=2026-12-20T06:59:00Z"]),
            # A value that starts with dashes stays the value of its option.
            ("dev-clock", {"OPS_TO": "--number=2"}, ["dev-clock", "--to=--number=2"]),
            ("seed", {}, ["seed"]),
            ("keys", {}, ["keys"]),
            ("test-codes", {}, ["test-codes"]),
            ("storage", {}, ["storage"]),
            ("ai-keys", {}, ["ai-keys"]),
            ("staff", {"OPS_COMMAND": "grant", "OPS_NUMBER": "1", "OPS_ROLE": "admin"},
             ["staff", "--command=grant", "--number=1", "--role=admin"]),
            ("staff", {"OPS_COMMAND": "unlock", "OPS_NUMBER": "2"}, ["staff", "--command=unlock", "--number=2"]),
            ("money", {}, ["money"]),
            # One argument, whatever it holds.
            ("money", {"OPS_PLAY": "open; buyer=1; maximum=15000 | pay"},
             ["money", "--play=open; buyer=1; maximum=15000 | pay"]),
            ("deploy-api", {}, ["deploy", "--app=api"]),
            ("deploy-studio", {}, ["deploy", "--app=studio"]),
            ("deploy-site", {}, ["deploy", "--app=site"]),
            ("supabase-probe", {}, ["supabase-probe"]),
            # Its folder is the job's own, never an input.
            ("ai-eval", {}, ["ai-eval", "--out=/runner/temp/ai-eval"]),
            ("ai-eval", {"OPS_RUN": "aev_x"}, ["ai-eval", "--run=aev_x", "--out=/runner/temp/ai-eval"]),
        ]
        # Every script has a case, so a script added without one fails here.
        self.assertEqual({name for name, _, _ in cases}, set(ops_steps.SCRIPTS))
        for name, inputs, arguments in cases:
            with self.subTest(script=name, inputs=inputs):
                code, out, shell = call("run", self.environ(name, **inputs))
                self.assertEqual(code, 0, out)
                self.assertEqual(shell.commands,
                                 [["node", os.path.join("tools", "ops", "src", "main.ts"), *arguments]])

    def test_the_script_s_exit_code_is_the_step_s(self):
        code, _, _ = call("run", self.environ("migrate"), shell=FakeShell(code=3))
        self.assertEqual(code, 3)

    def test_a_script_that_writes_needs_the_job_s_folder(self):
        code, out, shell = call("run", {**self.environ("ai-eval"), "RUNNER_TEMP": ""})
        self.assertEqual((code, shell.commands), (1, []))
        self.assertEqual(out, "ops: ai-eval writes in RUNNER_TEMP, which isn't set\n")

    def test_a_missing_variable_names_its_secret_and_nothing_runs(self):
        environ = self.environ("bootstrap")
        del environ["DATABASE_APP_PASSWORD"]
        environ["FLY_API_TOKEN_API"] = ""
        code, out, shell = call("run", environ)
        self.assertEqual(code, 1)
        self.assertEqual(out.splitlines(), [
            "ops: bootstrap has no DATABASE_APP_PASSWORD: the `dev` environment's secret DEV_DATABASE_APP_PASSWORD "
            "is empty in this run (is it set? Settings, Environments, dev)",
            "ops: bootstrap has no FLY_API_TOKEN_API: the `dev` environment's secret FLY_API_TOKEN_API "
            "is empty in this run (is it set? Settings, Environments, dev)",
        ])
        self.assertEqual(shell.commands, [])

    def test_every_variable_has_its_secret(self):
        self.assertEqual(ops_steps.SECRETS, {
            "DATABASE_ADMIN_URL": "DEV_DATABASE_ADMIN_URL",
            "DATABASE_APP_PASSWORD": "DEV_DATABASE_APP_PASSWORD",
            "SUPABASE_PROJECT_REF": "SUPABASE_PROJECT_REF",
            "SUPABASE_ACCESS_TOKEN": "SUPABASE_ACCESS_TOKEN",
            "SUPABASE_PUBLISHABLE_KEY": "SUPABASE_PUBLISHABLE_KEY",
            # ADR-038: one secret key, for the storage script and the probe.
            "SUPABASE_SECRET_KEY": "SUPABASE_SECRET_KEY",
            "DEV_TEST_CODES": "DEV_TEST_CODES",
            "CLOUDFLARE_ACCOUNT_ID": "CLOUDFLARE_ACCOUNT_ID",
            "CLOUDFLARE_AI_TOKEN": "CLOUDFLARE_AI_TOKEN",
            "FLY_API_TOKEN_ORG": "FLY_API_TOKEN_ORG",
            "FLY_API_TOKEN_API": "FLY_API_TOKEN_API",
            "FLY_API_TOKEN_STUDIO": "FLY_API_TOKEN_STUDIO",
            "FLY_API_TOKEN_SITE": "FLY_API_TOKEN_SITE",
        })
        self.assertEqual(set(ops_steps.SECRETS), {v for s in ops_steps.SCRIPTS.values() for v in s.variables})

    def test_another_project_is_refused_without_naming_it(self):
        # Every script that reads the project, against any reference but monbro-dev's (PR #20's
        # review, finding 1): another project's, one letter off, padded, empty of letters.
        readers = [n for n, s in ops_steps.SCRIPTS.items() if ops_steps.PROJECT_REF in s.variables]
        self.assertEqual(readers, ["bootstrap", "migrate", "dev-clock", "seed", "storage", "staff", "money",
                                   "supabase-probe", "ai-eval"])
        for name in readers:
            for other in ("abcdefghijklmnopqrst", DEV[:-1] + "a", DEV.upper(), DEV[:19], DEV + "a"):
                with self.subTest(script=name, other=other):
                    environ = self.environ(name, **REQUIRED.get(name, {}))
                    environ[ops_steps.PROJECT_REF] = other
                    code, out, shell = call("run", environ)
                    self.assertEqual(code, 1)
                    self.assertEqual(out, f"ops: {name}: SUPABASE_PROJECT_REF isn't monbro-dev's project, so "
                                          "nothing runs (ops acts only on dev; tools/ci/ops_steps.py DEV_PROJECT_REF)\n")
                    self.assertNotIn(other.strip(), out)
                    self.assertEqual(shell.commands, [])

    def test_a_padded_project_is_named_as_padded(self):
        # A secret pasted with a line break says so, rather than sending its reader to look for
        # another project; it still runs nothing.
        for padded in (f"{DEV}\n", f" {DEV}", f"{DEV} ", f"\t{DEV}"):
            with self.subTest(padded=padded):
                environ = self.environ("migrate")
                environ[ops_steps.PROJECT_REF] = padded
                code, out, shell = call("run", environ)
                self.assertEqual(code, 1)
                self.assertEqual(out, "ops: migrate: SUPABASE_PROJECT_REF has a space or a line break at an end, so "
                                      "nothing runs: set the `dev` environment's secret again without it\n")
                self.assertEqual(shell.commands, [])

    def test_run_refuses_what_check_refuses(self):
        for environ in (
            {**self.environ("migrate"), "GITHUB_REF": "refs/heads/api/st0-ops"},
            {**self.environ("migrate"), "OPS_SCRIPT": "deploy"},
            self.environ("migrate", OPS_TO="x"),
            self.environ("staff"),
            self.environ("keys", OPS_NUMBER="1"),
            # A deploy's app is the script's own: no input picks or adds one.
            self.environ("deploy-api", OPS_ORG="x"),
            {**self.environ("deploy-api"), "OPS_SCRIPT": "deploy-API"},
        ):
            with self.subTest(environ={k: v for k, v in environ.items() if k.startswith(("OPS_", "GITHUB_"))}):
                code, out, shell = call("run", environ)
                self.assertEqual(code, 1)
                self.assertTrue(out.startswith("ops: "))
                self.assertEqual(shell.commands, [])


def archive(members):
    """A .tar.gz holding the given members: {name: bytes} for files, {name: None} for folders."""
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        for name, data in members.items():
            info = tarfile.TarInfo(name)
            if data is None:
                info.type = tarfile.DIRTYPE
                tar.addfile(info)
            else:
                info.size = len(data)
                info.mode = 0o644
                tar.addfile(info, io.BytesIO(data))
    return buffer.getvalue()


class SetupFlyctlTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.temp)
        self.github_path = os.path.join(self.temp, "github_path")
        open(self.github_path, "w").close()
        self.fetched = []

    def environ(self, name="fly-apps"):
        return {"OPS_SCRIPT": name, "RUNNER_TEMP": self.temp, "GITHUB_PATH": self.github_path}

    def fetch_bytes(self, data):
        def fetch(url, path):
            self.fetched.append(url)
            with open(path, "wb") as f:
                f.write(data)
        return fetch

    def setup(self, data, environ=None, sha=None):
        """Runs setup-flyctl with a download that writes data, and data's SHA-256 (or sha) as the
        one expected."""
        digest = sha or hashlib.sha256(data).hexdigest()
        with mock.patch.object(ops_steps, "FLYCTL_SHA256", digest):
            return call("setup_flyctl", environ or self.environ(), fetch=self.fetch_bytes(data))

    def folder(self):
        return os.path.join(self.temp, f"flyctl-{ops_steps.FLYCTL_VERSION}")

    def test_the_pinned_release(self):
        self.assertEqual(ops_steps.FLYCTL_VERSION, "0.5.28")
        self.assertEqual(ops_steps.FLYCTL_URL,
                         "https://github.com/superfly/flyctl/releases/download/v0.5.28/flyctl_0.5.28_Linux_x86_64.tar.gz")
        self.assertEqual(ops_steps.FLYCTL_SHA256, "e3a9b1e019f027358f007e438c86fd574078028d4dc5a94b73b4943fe5dba443")

    def test_flyctl_goes_on_the_job_s_path(self):
        binary = b"\x7fELF flyctl"
        code, out, _ = self.setup(archive({"flyctl": binary}))
        self.assertEqual(code, 0, out)
        self.assertEqual(self.fetched, [ops_steps.FLYCTL_URL])
        path = os.path.join(self.folder(), "flyctl")
        with open(path, "rb") as f:
            self.assertEqual(f.read(), binary)
        self.assertTrue(os.stat(path).st_mode & stat.S_IXUSR)
        self.assertEqual(sorted(os.listdir(self.folder())), ["flyctl"])  # the archive is gone
        with open(self.github_path, encoding="utf-8") as f:
            self.assertEqual(f.read(), self.folder() + "\n")
        self.assertIn("flyctl 0.5.28 (SHA-256 checked) is on the job's PATH", out)

    def test_every_script_that_calls_flyctl_gets_it(self):
        for name in ("fly-apps", "bootstrap", "keys", "test-codes", "ai-keys"):
            with self.subTest(script=name):
                code, out, _ = self.setup(archive({"flyctl": b"bin"}), environ=self.environ(name))
                self.assertEqual(code, 0, out)

    def test_only_the_member_named_flyctl_is_taken(self):
        code, out, _ = self.setup(archive({"README.md": b"read me", "flyctl": b"bin", "../escape": b"no"}))
        self.assertEqual(code, 0, out)
        self.assertEqual(sorted(os.listdir(self.folder())), ["flyctl"])
        self.assertFalse(os.path.exists(os.path.join(self.temp, "escape")))

    def test_an_archive_with_another_checksum_isn_t_used(self):
        data = archive({"flyctl": b"bin"})
        code, out, _ = self.setup(data, sha="0" * 64)
        self.assertEqual(code, 1)
        self.assertIn(f"has SHA-256 {hashlib.sha256(data).hexdigest()}, not {'0' * 64}, so it isn't used", out)
        self.assertEqual(os.listdir(self.folder()), [])  # nothing of it is kept
        with open(self.github_path, encoding="utf-8") as f:
            self.assertEqual(f.read(), "")

    def test_an_archive_without_the_file_is_refused(self):
        for members in ({"README.md": b"x"}, {"flyctl": None}, {"bin/flyctl": b"x"}):
            with self.subTest(members=list(members)):
                code, out, _ = self.setup(archive(members))
                self.assertEqual(code, 1)
                self.assertIn("the archive has no file named flyctl", out)
                with open(self.github_path, encoding="utf-8") as f:
                    self.assertEqual(f.read(), "")

    def test_a_failed_download_is_said(self):
        def fetch(url, path):
            raise OSError("the network is down")
        code, out, _ = call("setup_flyctl", self.environ(), fetch=fetch)
        self.assertEqual(code, 1)
        self.assertIn("couldn't download flyctl 0.5.28: the network is down", out)

    def test_nothing_is_installed_for_a_script_that_doesn_t_call_it(self):
        for name in ("migrate", "dev-clock", "seed", "staff", "money", "supabase-probe", "ai-eval"):
            with self.subTest(script=name):
                code, out, _ = call("setup_flyctl", self.environ(name))  # its fetch fails the test
                self.assertEqual(code, 0)
                self.assertIn(f"{name} doesn't call flyctl, so none is installed", out)
        with open(self.github_path, encoding="utf-8") as f:
            self.assertEqual(f.read(), "")

    def test_it_needs_the_job_s_path_file_and_a_script(self):
        environ = self.environ()
        del environ["GITHUB_PATH"]
        code, out, _ = call("setup_flyctl", environ)
        self.assertEqual(code, 1)
        self.assertIn("GITHUB_PATH isn't set", out)
        code, out, _ = call("setup_flyctl", self.environ("deploy"))
        self.assertEqual(code, 1)
        self.assertIn("isn't one of the scripts", out)


class ProcessTest(unittest.TestCase):
    """ops_steps.py run as the workflow runs it: its exit status is what stops the job, and the real
    Shell starts node with the command as a list, never through a shell."""

    def setUp(self):
        self.temp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.temp)
        self.args_file = os.path.join(self.temp, "args")
        # A fake node: it writes each argument it was given, each ended by a NUL, and exits 3.
        node = os.path.join(self.temp, "node")
        with open(node, "w", encoding="utf-8") as f:
            f.write('#!/bin/sh\nprintf \'%s\\0\' "$@" > "$OPS_TEST_ARGS"\nexit 3\n')
        os.chmod(node, 0o755)

    def process(self, step, environ):
        env = {"PATH": self.temp + os.pathsep + "/usr/bin:/bin", "OPS_TEST_ARGS": self.args_file, **environ}
        return subprocess.run([sys.executable, "-I", "-B", os.path.join(HERE, "ops_steps.py"), step],
                              env=env, capture_output=True, text=True, timeout=60)

    def test_a_refusal_is_the_process_s_failure(self):
        done = self.process("check", {"GITHUB_REF": "refs/heads/api/st0-ops", "OPS_SCRIPT": "migrate"})
        self.assertEqual(done.returncode, 1)
        self.assertIn("ops: runs only from main", done.stdout)
        done = self.process("run", {**MAIN, "OPS_SCRIPT": "migrate", "SUPABASE_PROJECT_REF": DEV,
                                    "DATABASE_APP_PASSWORD": "p"})
        self.assertEqual(done.returncode, 1)
        self.assertIn("the `dev` environment's secret DEV_DATABASE_ADMIN_URL is empty", done.stdout)
        done = self.process("run", {**MAIN, "OPS_SCRIPT": "migrate", "SUPABASE_PROJECT_REF": "abcdefghijklmnopqrst",
                                    "DATABASE_APP_PASSWORD": "p", "DATABASE_ADMIN_URL": "u"})
        self.assertEqual(done.returncode, 1)
        self.assertIn("isn't monbro-dev's project, so nothing runs", done.stdout)
        self.assertFalse(os.path.exists(self.args_file))  # node never started
        done = self.process("check", {**MAIN, "OPS_SCRIPT": "migrate"})
        self.assertEqual(done.returncode, 0, done.stdout)

    def test_an_input_reaches_node_as_one_argument_and_its_exit_code_is_the_step_s(self):
        marker = os.path.join(self.temp, "ran")
        value = f"$(touch {marker}) `touch {marker}`; touch {marker} --number=1 x"
        done = self.process("run", {**MAIN, "OPS_SCRIPT": "dev-clock", "OPS_TO": value, "DATABASE_ADMIN_URL": "u",
                                    "DATABASE_APP_PASSWORD": "p", "SUPABASE_PROJECT_REF": DEV})
        self.assertEqual(done.returncode, 3, done.stdout + done.stderr)
        with open(self.args_file, "rb") as f:
            args = f.read().split(b"\0")[:-1]
        self.assertEqual([a.decode() for a in args],
                         [os.path.join("tools", "ops", "src", "main.ts"), "dev-clock", "--to=" + value])
        self.assertFalse(os.path.exists(marker))

    def test_a_deploy_reaches_node_as_tools_ops_deploy_with_its_app(self):
        done = self.process("run", {**MAIN, "OPS_SCRIPT": "deploy-studio", "FLY_API_TOKEN_STUDIO": "t"})
        self.assertEqual(done.returncode, 3, done.stdout + done.stderr)
        with open(self.args_file, "rb") as f:
            args = f.read().split(b"\0")[:-1]
        self.assertEqual([a.decode() for a in args],
                         [os.path.join("tools", "ops", "src", "main.ts"), "deploy", "--app=studio"])


def workflow(name="ops"):
    with open(os.path.join(ROOT, ".github", "workflows", f"{name}.yml"), encoding="utf-8") as f:
        return f.read()


def scripts_of(name):
    """The scripts a workflow runs, in SCRIPTS' order."""
    return {script: given for script, given in ops_steps.SCRIPTS.items() if given.workflow == name}


# ops.yml's inputs as variables: every one but ai-eval.yml's own.
OPS_INPUTS = [variable for variable in ops_steps.INPUTS if variable != "OPS_RUN"]


def secret_of(variable):
    """The expression a step's env gives a script's variable from."""
    return "${{ secrets.%s }}" % ops_steps.SECRETS[variable]


KEY = re.compile(r"[A-Za-z0-9_-]+")


FOLDED = re.compile(r"(?:^|[ -])[A-Za-z0-9_-]+: >-$")


def significant_lines(text):
    """(line number, indent, content) for each line that isn't blank or a comment, its comment cut
    (a `#` after a space or at the start), except in a folded value: YAML reads every line of a
    block scalar as its text, a `#` or a blank line among them, so those lines are taken whole,
    and one holding a `#`, a blank line inside one, or one indented unlike the first, fails. A tab
    fails (YAML refuses one in indentation), and so does a line ending in a space."""
    found = []
    lines = text.splitlines()
    folded = None  # (the key's indent, the first line's indent) while a folded value is read
    for number, line in enumerate(lines, 1):
        if "\t" in line:
            raise ValueError(f"line {number}: a tab")
        if line != line.rstrip():
            raise ValueError(f"line {number}: ends in a space")
        indent = len(line) - len(line.lstrip(" "))
        if folded and not line:
            later = next((rest for rest in lines[number:] if rest), "")
            if len(later) - len(later.lstrip(" ")) > folded[0]:
                raise ValueError(f"line {number}: a blank line inside a folded value")
            folded = None
            continue
        if folded and indent > folded[0]:
            if "#" in line:
                raise ValueError(f"line {number}: a `#` inside a folded value, which YAML reads as text")
            if folded[1] is None:
                folded = (folded[0], indent)
            elif indent != folded[1]:
                raise ValueError(f"line {number}: a folded value's line indented unlike its first")
            found.append((number, indent, line.strip()))
            continue
        folded = None
        content = re.split(r"(?:^| )#", line, maxsplit=1)[0].rstrip()
        if content.strip():
            found.append((number, len(content) - len(content.lstrip(" ")), content.strip()))
            if FOLDED.search(content):
                folded = (indent, None)
    return found


def scalar(number, text):
    """A plain scalar, '' or a quoted string with no quote inside; anything else fails."""
    if text == "{}":
        return {}
    if text.startswith("'"):
        if len(text) < 2 or not text.endswith("'") or "'" in text[1:-1]:
            raise ValueError(f"line {number}: a quoted value this reader doesn't take: {text!r}")
        return text[1:-1]
    if text[0] in "\"[]{}&*!|>%@`,?:-<" or ": " in text or text.endswith(":"):
        raise ValueError(f"line {number}: a value this reader doesn't take: {text!r}")
    return text


def parse_yaml(text):
    """A workflow file as dicts, lists and strings, read strictly: block mappings and sequences,
    plain and single-quoted scalars, `{}`, folded `>-` scalars (their lines taken whole, as YAML
    takes them: significant_lines) and comments, and nothing else. Any other line, a duplicate key,
    or a line indented where nothing can be, fails, so no line of the file goes unread or is read
    otherwise than YAML reads it."""
    lines = significant_lines(text)
    position = 0

    def block(indent):
        nonlocal position
        number, at, content = lines[position]
        if at != indent:
            raise ValueError(f"line {number}: indented {at}, where {indent} was expected")
        if content == "-" or content.startswith("- "):
            return sequence(indent)
        return mapping(indent)

    def value_after(number, indent, rest):
        """The value of a key whose text after the colon is rest."""
        nonlocal position
        if rest == ">-":
            words = []
            while position < len(lines) and lines[position][1] > indent:
                words.append(lines[position][2])
                position += 1
            if not words:
                raise ValueError(f"line {number}: a folded value with no text")
            return " ".join(words)
        if rest:
            return scalar(number, rest)
        if position >= len(lines) or lines[position][1] <= indent:
            raise ValueError(f"line {number}: a key with no value")
        return block(lines[position][1])

    def mapping(indent, first=None):
        nonlocal position
        found = {}
        while position < len(lines) or first:
            if first:
                number, content = first
                first = None
            else:
                number, at, content = lines[position]
                if at < indent:
                    break
                if at > indent:
                    raise ValueError(f"line {number}: indented {at}, where {indent} was expected")
                if content == "-" or content.startswith("- "):
                    break
                position += 1
            key, colon, rest = content.partition(":")
            if not colon or not KEY.fullmatch(key) or (rest and not rest.startswith(" ")):
                raise ValueError(f"line {number}: not a `key: value` this reader takes: {content!r}")
            if key in found:
                raise ValueError(f"line {number}: {key} twice")
            found[key] = value_after(number, indent, rest.strip())
        return found

    def sequence(indent):
        nonlocal position
        found = []
        while position < len(lines):
            number, at, content = lines[position]
            if at < indent:
                break
            if at > indent or not (content == "-" or content.startswith("- ")):
                raise ValueError(f"line {number}: expected an item of the list at indent {indent}")
            position += 1
            item = content[2:].strip()
            if not item:
                raise ValueError(f"line {number}: an empty item")
            if re.match(r"[A-Za-z0-9_-]+:(?: |$)", item):
                found.append(mapping(indent + 2, first=(number, item)))
            else:
                found.append(scalar(number, item))
        return found

    document = block(0)
    if position != len(lines):
        raise ValueError(f"line {lines[position][0]}: left unread")
    return document


def pins(name="ci"):
    """The actions a workflow uses, by name: ops.yml must use ci.yml's commits, and ai-eval.yml
    web.yml's for what ci.yml has none of."""
    found = dict(re.findall(r"uses: ([a-z-]+/[a-z-]+)@([0-9a-f]{40})", workflow(name)))
    return {action: f"{action}@{sha}" for action, sha in found.items()}


# Each step before the script's has a limit of its own, so that a slow step stops before the script
# starts, and DeployLimitsTest can add them up (PR #28's second review, finding A). A step's limit
# is above its own: check-commit's worst case is about 5 minutes, flyctl's download 2.
STEP_MINUTES = {"checkout": 5, "check": 2, "check-commit": 6, "setup-node": 5, "setup-pnpm": 5, "install": 10,
                "setup-flyctl": 5}


def script_job(name):
    """A script's job, as ops.yml runs it and deploy-dev.yml too, without what picks it (ops.yml's
    `if:`, deploy-dev.yml's `needs:` and OPS_SCRIPT): in `dev`, naming exactly its secrets, in its
    run step alone, after check-commit and with a limit on every step before it."""
    pinned = pins()
    script = ops_steps.SCRIPTS[name]
    limit = {k: str(v) for k, v in STEP_MINUTES.items()}
    steps = [{"uses": pinned["actions/checkout"], "timeout-minutes": limit["checkout"],
              "with": {"persist-credentials": "false"}},
             {"run": "python3 tools/ci/ops_steps.py check", "timeout-minutes": limit["check"]},
             # Its own step, the job's read-only token alone in it, before anything is installed
             # or any secret read.
             {"name": "check-commit", "timeout-minutes": limit["check-commit"],
              "env": {"GITHUB_TOKEN": "${{ github.token }}"}, "run": "python3 tools/ci/deploy_dev_steps.py check-commit"},
             {"uses": pinned["actions/setup-node"], "timeout-minutes": limit["setup-node"],
              "with": {"node-version": toolchain.NODE_VERSION, "package-manager-cache": "false"}},
             {"run": "python3 tools/ci/ci_steps.py setup-pnpm", "timeout-minutes": limit["setup-pnpm"]},
             {"run": "python3 tools/ci/ci_steps.py install", "timeout-minutes": limit["install"]}]
    if script.flyctl:
        steps.append({"run": "python3 tools/ci/ops_steps.py setup-flyctl", "timeout-minutes": limit["setup-flyctl"]})
    steps.append({"name": name, "env": {v: secret_of(v) for v in script.variables},
                  "run": "python3 tools/ci/ops_steps.py run"})
    return {"name": name, "runs-on": "ubuntu-24.04", "timeout-minutes": str(script.minutes), "environment": "dev",
            "permissions": {"contents": "read", "actions": "read"}, "steps": steps}


def expected_jobs():
    """Every job of ops.yml, exactly, built from SCRIPTS and SECRETS."""
    return {name: {**script_job(name), "if": f"inputs.script == '{name}'"} for name in scripts_of("ops")}


class YamlReaderTest(unittest.TestCase):
    """The reader WorkflowFileTest stands on: what it reads, and that it refuses what it can't."""

    def test_it_reads_the_subset(self):
        self.assertEqual(parse_yaml("a: 1  # c\n# c\nb:\n  c: ''\n\n  d: {}\n  e: >-  # c\n    x\n    y\n  # c\nf:\n"
                                    "  - g\n  - h: i\n    j: 'k'\n  - l: >-\n      m\n\n"),
                         {"a": "1", "b": {"c": "", "d": {}, "e": "x y"}, "f": ["g", {"h": "i", "j": "k"}, {"l": "m"}]})

    def test_it_refuses_what_it_can_t_read(self):
        for text in ("a: 1\na: 2\n", "a:\n  b: 1\n   c: 2\n", "a: [1]\n", "a: \"x\"\n", "a: |\n  x\n", "a: >\n  x\n",
                     "a: &x 1\n", "a: *x\n", "<<: x\n", "a: 'x'y'\n", "a:\n\tb: 1\n", "a: b: c\n", "a:\n",
                     "- a\nb: 1\n", "a:b\n", "'a': 1\n", "a: 1\n  b: 2\n", "a: 1 \n",
                     "a: >-\n  x #y\n", "a: >-\n  x\n  #y\n", "a: >-\n  #\n  x\n", "- a: >-\n    x #y\n",
                     "a: >-\n  x\n\n  y\n", "a: >-\n  x\n    y\n", "a: >-\n    x\n  y\n"):
            with self.subTest(text=text):
                with self.assertRaises(ValueError):
                    parse_yaml(text)

    def test_it_reads_the_workflows_as_a_yaml_library_would(self):
        # ci's runner has one: the ubuntu-24.04 image's python3-yaml, which `python3 -I` imports. It
        # isn't pinned, so on ci its absence fails the test rather than skipping it; elsewhere,
        # without one, the test is skipped.
        try:
            import yaml
        except ImportError:
            if os.environ.get("GITHUB_ACTIONS") == "true":
                self.fail("no yaml library on ci's runner: the image's python3-yaml has gone, so "
                          "install one before this step or say in docs/LIMITATIONS.md why not")
            self.skipTest("no yaml library here")

        def text(value):
            if isinstance(value, dict):
                return {k: text(v) for k, v in value.items()}
            if isinstance(value, list):
                return [text(v) for v in value]
            return str(value).lower() if isinstance(value, bool) else str(value)
        for name in ("ops", "ai-eval"):
            with self.subTest(workflow=name):
                theirs = yaml.safe_load(workflow(name))
                theirs["on"] = theirs.pop(True)  # YAML 1.1 reads the key `on` as true
                self.assertEqual(text(theirs), parse_yaml(workflow(name)))


class WorkflowFileTest(unittest.TestCase):
    """ops.yml, read whole: every key and value is the one this test builds from SCRIPTS and
    SECRETS, the inputs' descriptions aside, so a script's job runs in `dev` and names exactly its
    secrets, and nothing else anywhere names one (docs/TECH-DESIGN.md section 11)."""

    def setUp(self):
        self.text = workflow()
        self.document = parse_yaml(self.text)

    def test_the_file_holds_these_keys_and_no_other(self):
        self.assertEqual(list(self.document), ["name", "on", "permissions", "concurrency", "env", "defaults", "jobs"])
        self.assertEqual(self.document["name"], "ops")
        self.assertEqual(self.document["permissions"], {})
        self.assertEqual(self.document["defaults"], {"run": {"shell": "bash"}})

    def test_it_runs_only_by_hand_with_these_inputs(self):
        inputs = self.document["on"]["workflow_dispatch"]["inputs"]
        self.assertEqual(list(self.document["on"]), ["workflow_dispatch"])
        self.assertEqual(list(self.document["on"]["workflow_dispatch"]), ["inputs"])
        descriptions = {name: given.pop("description") for name, given in inputs.items()}
        optional = {"type": "string", "required": "false", "default": ""}
        self.assertEqual(inputs, {
            "script": {"type": "choice", "required": "true", "options": list(scripts_of("ops"))},
            "org": optional, "to": optional, "command": optional, "number": optional, "role": optional,
            "play": optional,
        })
        for name, description in descriptions.items():
            with self.subTest(input=name):
                self.assertTrue(description)
                self.assertNotIn("${{", description)
        # The page that starts a run is public: --number is a position, never a phone number.
        for name in ("number", "play"):
            self.assertIn("never the number itself", descriptions[name])

    def test_the_inputs_reach_the_steps_as_variables_only(self):
        self.assertEqual(self.document["env"], {
            "OPS_SCRIPT": "${{ inputs.script }}", "OPS_ORG": "${{ inputs.org }}", "OPS_TO": "${{ inputs.to }}",
            "OPS_COMMAND": "${{ inputs.command }}", "OPS_NUMBER": "${{ inputs.number }}",
            "OPS_ROLE": "${{ inputs.role }}", "OPS_PLAY": "${{ inputs.play }}"})
        self.assertEqual(["OPS_" + key.upper() for key in self.document["on"]["workflow_dispatch"]["inputs"]],
                         ["OPS_SCRIPT", *OPS_INPUTS])
        # An option of one of its scripts always has its input.
        self.assertLessEqual({variable for script in scripts_of("ops").values() for variable in script.options},
                             set(OPS_INPUTS))

    def test_one_run_at_a_time_and_none_cancelled_once_started(self):
        # A waiting run is still replaced by a newer one (GitHub keeps one per group), so the
        # file says to start a script only once the run before it has finished.
        self.assertEqual(self.document["concurrency"], {"group": "ops-dev", "cancel-in-progress": "false"})
        self.assertIn("start a script only once the run before it\n# has finished", self.text)

    def test_each_script_has_its_own_job_in_dev_with_its_own_secrets_and_nothing_else(self):
        jobs = self.document["jobs"]
        expected = expected_jobs()
        self.assertEqual(list(jobs), list(expected))
        for name in expected:
            with self.subTest(job=name):
                self.assertEqual(jobs[name], expected[name])

    def test_every_expression_in_the_file_is_one_this_test_knows(self):
        # The same check, counted on the file's own text, apart from the reader above: every
        # `${{ … }}` in the file, comments included (none needs one), as often as the jobs and the
        # inputs' variables need it.
        found = sorted(re.findall(r"\$\{\{.*?\}\}", self.text))
        self.assertEqual(self.text.count("${{"), len(found))
        wanted = ["${{ inputs.%s }}" % name for name in ("script", "org", "to", "command", "number", "role", "play")]
        for script in scripts_of("ops").values():
            wanted += [secret_of(v) for v in script.variables]
            wanted.append("${{ github.token }}")
        self.assertEqual(found, sorted(wanted))

    def test_the_pins_are_ci_yml_s(self):
        pinned = pins()
        self.assertEqual(sorted(pinned), ["actions/checkout", "actions/setup-node"])
        uses = re.findall(r"uses: (\S+)", self.text)
        self.assertEqual(len(uses), 2 * len(scripts_of("ops")))
        self.assertTrue(set(uses) <= set(pinned.values()))


class AiEvalWorkflowTest(unittest.TestCase):
    """ai-eval.yml, read whole as ops.yml is: its first job is a script's job of ops.yml's kind, with
    the report kept after it; its second holds no secret, writes to `evidence` alone, and checks what
    it pushes (ai_eval_steps.py)."""

    def setUp(self):
        self.text = workflow("ai-eval")
        self.document = parse_yaml(self.text)

    def test_it_runs_only_by_hand_one_at_a_time_apart_from_the_deploys(self):
        self.assertEqual(list(scripts_of("ai-eval")), ["ai-eval"])
        run = self.document["on"]["workflow_dispatch"]["inputs"]["run"]
        self.assertTrue(run.pop("description"))
        self.assertEqual({key: value for key, value in self.document.items() if key != "jobs"}, {
            "name": "ai-eval",
            "on": {"workflow_dispatch": {"inputs": {"run": {"type": "string", "required": "false", "default": ""}}}},
            "permissions": {},
            "concurrency": {"group": "ai-eval", "cancel-in-progress": "false"},
            "env": {"OPS_SCRIPT": "ai-eval", "OPS_RUN": "${{ inputs.run }}"},
            "defaults": {"run": {"shell": "bash"}}})

    def test_its_jobs_are_the_script_s_and_the_push_s_exactly(self):
        pinned = {**pins("web"), **pins()}
        job = script_job("ai-eval")
        job["outputs"] = {"report": "${{ steps.report.outputs.artifact-id }}"}
        # Kept also after a run that stopped, whose report says why; nothing when none was written.
        # `overwrite`, or a re-run's upload fails: the first attempt's artifact is still the run's.
        job["steps"].append({
            "id": "report", "if": "always()", "uses": pinned["actions/upload-artifact"], "timeout-minutes": "5",
            "with": {"name": "ai-eval", "path": "${{ runner.temp }}/ai-eval", "if-no-files-found": "ignore",
                     "overwrite": "true", "retention-days": "7"}})
        self.assertEqual(self.document["jobs"], {"ai-eval": job, "publish": {
            "name": "publish", "needs": "ai-eval", "if": "always() && needs.ai-eval.outputs.report != ''",
            "runs-on": "ubuntu-24.04", "timeout-minutes": "15", "permissions": {"contents": "write"},
            "steps": [
                {"uses": pinned["actions/checkout"],
                 "with": {"persist-credentials": "false", "sparse-checkout": "tools/ci"}},
                {"uses": pinned["actions/download-artifact"],
                 "with": {"name": "ai-eval", "path": "${{ runner.temp }}/ai-eval"}},
                {"name": "push to evidence", "env": {"GITHUB_TOKEN": "${{ github.token }}"},
                 "run": 'python3 tools/ci/ai_eval_steps.py publish --source "$RUNNER_TEMP/ai-eval"'}]}})

    def test_every_expression_in_the_file_is_one_this_test_knows(self):
        # Counted on the file's own text, apart from the reader, as ops.yml's are.
        found = sorted(re.findall(r"\$\{\{.*?\}\}", self.text))
        self.assertEqual(self.text.count("${{"), len(found))
        self.assertEqual(found, sorted(
            [secret_of(v) for v in ops_steps.SCRIPTS["ai-eval"].variables]
            + ["${{ inputs.run }}", "${{ steps.report.outputs.artifact-id }}"]
            + 2 * ["${{ github.token }}", "${{ runner.temp }}"]))

    def test_its_job_outlasts_the_script_s_wait_and_its_other_steps_limits(self):
        waiting = ts_milliseconds("ai-eval.ts", "LOOK_EVERY_MS") * ts_milliseconds("ai-eval.ts", "MOST_LOOKS")
        self.assertEqual(waiting, 60 * 60_000)  # what ops_steps.py's comment says
        source = ts_source("ai-eval.ts")
        self.assertEqual(len(re.findall(r"\bsleep\(", source)), 1)
        self.assertEqual(source.count("look < MOST_LOOKS"), 1)
        steps = self.document["jobs"]["ai-eval"]["steps"]
        self.assertNotIn("timeout-minutes", steps[-2])
        limits = sum(int(step["timeout-minutes"]) for step in steps[:-2] + steps[-1:])
        self.assertEqual(limits, 38)  # what ops_steps.py's comment says
        # A second for each look's query, beside the waits between them.
        asking = 1_000 * ts_milliseconds("ai-eval.ts", "MOST_LOOKS")
        self.assertGreaterEqual(ops_steps.SCRIPTS["ai-eval"].minutes * 60_000, limits * 60_000 + waiting + asking)


def ts_milliseconds(path, name):
    """The value of `const <name> = <whole numbers multiplied>;` in a tools/ops source, in ms."""
    with open(os.path.join(ROOT, "tools", "ops", "src", path), encoding="utf-8") as f:
        found = re.findall(r"^(?:export )?const %s = ([0-9_]+(?: \* [0-9_]+)*);$" % name, f.read(), re.M)
    if len(found) != 1:
        raise ValueError(f"{path} has no single `const {name} = …;` this test can read")
    value = 1
    for factor in found[0].split(" * "):
        value *= int(factor.replace("_", ""))
    return value


def ts_source(path):
    with open(os.path.join(ROOT, "tools", "ops", "src", path), encoding="utf-8") as f:
        return f.read()


class DeployLimitsTest(unittest.TestCase):
    """A deploy's job outlasts everything its steps may take, added up from the workflow's step
    limits and the sources' own limits, so that deploy.ts stops itself, says why and removes its
    Docker login before GitHub stops the job (PR #28's reviews, finding 3 and finding A). The waits
    in deploy.ts, fly.ts and web-image.ts are counted on the sources too, so a new command or wait
    of these kinds there, or a changed limit, fails here until the job's minutes are looked at
    again; a wait added in another module isn't seen."""

    def test_the_deploy_s_commands_and_waits_are_these(self):
        deploy, image, fly = ts_source("deploy.ts"), ts_source("web-image.ts"), ts_source("fly.ts")
        # git status, rev-parse and ls-files; the API's image.ts or the site's or Studio's build;
        # and the docker helper's.
        self.assertEqual(len(re.findall(r"\bspawn\(", deploy)), 6)
        self.assertEqual(len(re.findall(r"await spawn\(", deploy)), 5)
        # image rm and inspect, tag, push.
        self.assertEqual(len(re.findall(r"await docker\(", deploy)), 4)
        # auth docker, deploy, and machines list, which listMachines runs twice.
        self.assertEqual(len(re.findall(r"fly\.run\(", deploy)), 3)
        self.assertEqual(len(re.findall(r"await listMachines\(\)", deploy)), 2)
        # web-image.ts's helper; inspect, the listing, run, port, stop, inspect, rm.
        self.assertEqual(len(re.findall(r"\bspawn\(", image)), 1)
        self.assertEqual(len(re.findall(r"await docker\(", image)), 7)
        # fly.ts's one spawn, under each call's limit.
        self.assertEqual(len(re.findall(r"\bspawn\(", fly)), 1)
        # The health loops: one fetch and one sleep each, with these limits.
        for source, fetch, pause in ((deploy, "AbortSignal.timeout(15_000)", "await sleep(5_000)"),
                                     (image, "AbortSignal.timeout(5_000)", "await sleep(1_000)")):
            self.assertEqual(len(re.findall(r"\bfetch\(", source)), 1)
            self.assertEqual(len(re.findall(r"\bsleep\(", source)), 1)
            self.assertEqual(len(re.findall(r"AbortSignal\.timeout\(", source)), 1)
            self.assertEqual((source.count(fetch), source.count(pause)), (1, 1))
        self.assertEqual(image.count("(STOP_SECONDS + 20) * 1000"), 1)

    def test_a_deploy_s_job_outlasts_its_steps_limits_added_up(self):
        quick, fly_quick, image_quick = (ts_milliseconds("deploy.ts", "QUICK_MS"), ts_milliseconds("fly.ts", "QUICK_MS"),
                                         ts_milliseconds("web-image.ts", "QUICK_MS"))
        stop = ts_milliseconds("web-image.ts", "STOP_SECONDS") * 1000
        # Studio's and the site's, the longest: the API's image.ts, its check included, is one
        # command under BUILD_MS, and there is no image check after it.
        image_check = (6 * image_quick + ts_milliseconds("web-image.ts", "START_MS") + 5_000 + 1_000
                       + stop + 20_000)
        deploy = (3 * quick + 2 * quick + ts_milliseconds("deploy.ts", "BUILD_MS") + image_check
                  + fly_quick + quick + ts_milliseconds("deploy.ts", "PUSH_MS")
                  + ts_milliseconds("fly.ts", "DEPLOY_MS")
                  + 2 * fly_quick + ts_milliseconds("deploy.ts", "HEALTH_MS") + 15_000 + 5_000)
        self.assertEqual(round(deploy / 60_000), 83)  # what ops_steps.py's comment says
        jobs = parse_yaml(workflow())["jobs"]
        for name, script in ops_steps.SCRIPTS.items():
            if script.arguments:
                with self.subTest(script=name):
                    before = jobs[name]["steps"][:-1]
                    # Every step before the script's has a limit; GitHub stops a slow one before
                    # the script starts.
                    self.assertTrue(all("timeout-minutes" in step for step in before))
                    self.assertNotIn("timeout-minutes", jobs[name]["steps"][-1])
                    setup = sum(int(step["timeout-minutes"]) for step in before)
                    self.assertEqual(setup, 38)  # what ops_steps.py's comment says
                    self.assertGreaterEqual(int(jobs[name]["timeout-minutes"]) * 60_000, setup * 60_000 + deploy)

    def test_check_commit_and_flyctl_s_download_stop_before_their_steps_limits(self):
        import deploy_dev_steps
        tries, request, wait = (deploy_dev_steps.API_TRIES, deploy_dev_steps.REQUEST_SECONDS,
                                deploy_dev_steps.API_RETRY_SECONDS)
        # Two questions, each asked at most API_TRIES times (each socket operation under
        # REQUEST_SECONDS), with API_RETRY_SECONDS between: a minute to spare.
        self.assertLessEqual(2 * (tries * request + (tries - 1) * wait) + 60, STEP_MINUTES["check-commit"] * 60)
        self.assertLessEqual(ops_steps.DOWNLOAD_SECONDS + 60, STEP_MINUTES["setup-flyctl"] * 60)

    def test_the_reader_takes_a_product_and_refuses_anything_else(self):
        with mock.patch("builtins.open", mock.mock_open(read_data="const A = 3 * 60 * 1_000;\nconst B = f(1);\n")):
            self.assertEqual(ts_milliseconds("x.ts", "A"), 180_000)
            for name in ("B", "C"):
                with self.subTest(name=name), self.assertRaises(ValueError):
                    ts_milliseconds("x.ts", name)


# What each tools/ops script reads from its environment, read from the sources: a job holds no
# variable its script doesn't read, so that no secret reaches a runner whose script never reads it
# (slice 5b's review, finding 2). Not the other way: tools/ops isn't CI configuration, so a script
# that comes to read a new variable lands first and its job gains it in the CI-configuration PR
# after (until then the script stops, naming it); a variable a script drops leaves its job first.
# run.ts, its comments taken out, is read as blocks: its top-level functions and scripts, each
# ending at a `}` or `};` in the first column. A block reads the names in its `readVariables(…,
# [ … ])` lists and its `env.NAME` reads, the token of each `flyFor(…, "<scope>")`, and whatever the
# run.ts functions it calls read. What it can't follow (an arrow function's reads, say) it leaves
# out, which fails the test for a job holding that variable rather than passing it.
BLOCK_START = re.compile(r"^(?:export )?(?:async )?function (\w+)|^const (\w+): Script = \{", re.M)
READ_LIST = re.compile(r"readVariables(?:<[^>]*>)?\(\s*[\w.]+,\s*\[([^\]]*)\]")
ENV_READ = re.compile(r"\benv\.([A-Z][A-Z0-9_]*)\b|\benv\[\s*\"([A-Z0-9_]+)\"\s*\]")
FLY_SCOPE = re.compile(r"flyFor\([^()]*?\"(org|api|site|studio)\"")
REGEX_BEFORE = set("=(,:!&|?{};[")


def ts_code(source):
    """The TypeScript source without its comments, its lines where they were. A string or regex
    literal is kept as it is; one left open, or a quoted string past its line's end, raises
    ValueError rather than reading on wrong."""
    out, index, quote, line = [], 0, None, 1
    while index < len(source):
        char = source[index]
        if char == "\n":
            line += 1
            if quote in ('"', "'", "/"):
                raise ValueError(f"line {line - 1}: a {quote} literal runs past its line")
        if quote:
            out.append(char)
            if char == "\\" and index + 1 < len(source):
                out.append(source[index + 1])
                index += 2
                continue
            if quote == "/" and char == "[":
                quote = "/["
            elif quote == "/[" and char == "]":
                quote = "/"
            elif char == quote and quote != "/[":
                quote = None
            index += 1
            continue
        if source.startswith("//", index):
            end = source.find("\n", index)
            index = len(source) if end < 0 else end
            continue
        if source.startswith("/*", index):
            end = source.find("*/", index + 2)
            if end < 0:
                raise ValueError(f"line {line}: a comment never closes")
            out.append("\n" * source.count("\n", index, end))
            line += source.count("\n", index, end)
            index = end + 2
            continue
        if char in "\"'`":
            quote = char
        elif char == "/":
            before = "".join(out).rstrip()[-1:]
            if before == "" or before in REGEX_BEFORE:
                quote = "/"
        out.append(char)
        index += 1
    if quote:
        raise ValueError(f"a {quote} literal never closes")
    return "".join(out)


def ts_blocks(source):
    """run.ts's top-level functions and scripts, by name, each with its text."""
    blocks = {}
    lines = source.split("\n")
    index = 0
    while index < len(lines):
        start = BLOCK_START.match(lines[index])
        if not start:
            index += 1
            continue
        end = index + 1
        while end < len(lines) and not re.match(r"^\};?$", lines[end]):
            end += 1
        if end == len(lines):
            raise ValueError(f"run.ts: the block {start.group(1) or start.group(2)} never ends")
        blocks[start.group(1) or start.group(2)] = "\n".join(lines[index:end + 1])
        index = end + 1
    return blocks


def fly_tokens(environment):
    """environment.ts's token for each flyFor scope: each dev app's, and the organization's."""
    tokens = dict(re.findall(r"^\s*(\w+): \{ name: \"[^\"]+\", token: \"([A-Z0-9_]+)\" \},?$", environment, re.M))
    org = re.findall(r"^export const ORG_TOKEN = \"([A-Z0-9_]+)\";$", environment, re.M)
    if set(tokens) != {"api", "site", "studio"} or len(org) != 1:
        raise ValueError("environment.ts: DEV_APPS' tokens or ORG_TOKEN aren't where this test reads them")
    return {**tokens, "org": org[0]}


def block_reads(name, blocks, tokens, seen=()):
    """The variables block `name` reads, with those of the run.ts functions it calls."""
    body = blocks[name]
    found = set()
    for listed in READ_LIST.findall(body):
        found |= set(re.findall(r"\"([A-Z0-9_]+)\"", listed))
    found |= {dotted or quoted for dotted, quoted in ENV_READ.findall(body)}
    found |= {tokens[scope] for scope in FLY_SCOPE.findall(body)}
    for other in blocks:
        if other != name and other not in seen and not other.endswith("Script") and \
                re.search(r"(?:(?<![\w.])|(?<=\.\.\.))%s(?:<[^>]*>)?\(" % re.escape(other), body):
            found |= block_reads(other, blocks, tokens, seen + (name,))
    return found


def ts_scripts(source):
    """run.ts's SCRIPTS: each script's name, and the block that makes it."""
    found = re.search(r"^export const SCRIPTS: [^=]+= \{\n(.*?)^\};$", source, re.M | re.S)
    if not found:
        raise ValueError("run.ts: no SCRIPTS this test can read")
    return dict(re.findall(r"^\s*\"?([a-z-]+)\"?: (\w+Script),$", found.group(1), re.M))


class ScriptVariablesTest(unittest.TestCase):
    def setUp(self):
        self.run_ts = ts_code(ts_source("run.ts"))
        self.blocks = ts_blocks(self.run_ts)
        self.tokens = fly_tokens(ts_code(ts_source("environment.ts")))
        self.scripts = ts_scripts(self.run_ts)

    def test_no_job_holds_a_variable_its_script_doesn_t_read(self):
        for name, script in ops_steps.SCRIPTS.items():
            with self.subTest(script=name):
                if script.arguments[:1] == ("deploy",):
                    app = script.arguments[1].removeprefix("--app=")
                    reads = {self.tokens[app]} | block_reads("deployScript", self.blocks, self.tokens)
                else:
                    reads = block_reads(self.scripts[name], self.blocks, self.tokens)
                self.assertLessEqual(set(script.variables), reads)

    def test_each_job_runs_a_tools_ops_script(self):
        named = {script.arguments[0] if script.arguments else name for name, script in ops_steps.SCRIPTS.items()}
        self.assertLessEqual(named, set(self.scripts))
        self.assertEqual({s.arguments[1] for s in ops_steps.SCRIPTS.values() if s.arguments[:1] == ("deploy",)},
                         {"--app=api", "--app=site", "--app=studio"})

    def test_a_deploy_reads_its_app_s_token_and_what_github_sets(self):
        # The deploy jobs' one variable is their app's token (above); deploy.ts also reads what GitHub
        # sets in every job (SCRIPTS' comment), and flyFor with the app it was given.
        deploy = ts_code(ts_source("deploy.ts"))
        listed = set()
        for names in READ_LIST.findall(deploy):
            listed |= set(re.findall(r"\"([A-Z0-9_]+)\"", names))
        self.assertEqual(listed, {"GITHUB_SHA", "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"})
        self.assertRegex(deploy, r"flyFor\(spawn, \{[^}]*\}, app, dockerConfig\)")
        self.assertNotIn("readVariables", self.blocks["deployScript"])

    def test_the_reader_follows_calls_and_scopes(self):
        source = "\n".join([
            'function helper(ctx: X): Y {', '  return readVariables(ctx.env, ["A", "B"]);', '}',
            'function other<T>(ctx: X): T {', '  [...spread(ctx)];', '  x.ignored(ctx);',
            '  return flyFor(ctx.spawn, ctx.env, "site");', '}',
            'function spread(ctx: X): Z {', '  helper(ctx);', '}',
            'function ignored(ctx: X): Z {', '  readVariables(ctx.env, ["NOT_READ"]);', '}',
            'const oneScript: Script = {', '  async run(ctx) {', '    other(ctx);',
            '    readVariables(ctx.env, [', '      "C",', '    ]);', '  },', '};',
            'const twoScript: Script = {', '  async run(ctx) {', '    flyFor(ctx.spawn, ctx.env, "org");',
            '    readVariables<Two>(ctx.env, ["D"]);', '    use(ctx.env.E, env["F"], process.env.lower);',
            '    // not read: helper(ctx), readVariables(ctx.env, ["G"])', '    /* nor ignored(ctx) */',
            '    say("https://x.example/a // b", /["/]+/u, `${"// c"}`);', '  },', '};',
            'export const SCRIPTS: Readonly<Record<string, Script>> = {', '  one: oneScript,',
            '  "two-x": twoScript,', '};'])
        blocks = ts_blocks(ts_code(source))
        tokens = {"api": "TA", "site": "TS", "studio": "TT", "org": "TO"}
        self.assertEqual(block_reads("oneScript", blocks, tokens), {"A", "B", "C", "TS"})
        self.assertEqual(block_reads("twoScript", blocks, tokens), {"TO", "D", "E", "F"})
        self.assertIn('"https://x.example/a // b"', blocks["twoScript"])
        self.assertEqual(ts_scripts(source), {"one": "oneScript", "two-x": "twoScript"})

    def test_the_reader_refuses_what_it_can_t_read(self):
        for source in ['say("open\n");', "/* open", "x = `open", "x = /open\n/;"]:
            with self.subTest(source=source), self.assertRaises(ValueError):
                ts_code(source)
        with self.assertRaises(ValueError):
            ts_blocks("function never(x) {\n  return 1;")
        with self.assertRaises(ValueError):
            ts_scripts("const SCRIPTS = {};")
        with self.assertRaises(ValueError):
            fly_tokens("export const DEV_APPS = {};")


class UsageTest(unittest.TestCase):
    def test_unknown_step(self):
        for argv in (["ops_steps.py"], ["ops_steps.py", "deploy"], ["ops_steps.py", "run", "x"]):
            with self.subTest(argv=argv):
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    self.assertEqual(ops_steps.main(argv), 2)
                self.assertIn("steps: check, setup-flyctl, run", out.getvalue())


if __name__ == "__main__":
    unittest.main()
