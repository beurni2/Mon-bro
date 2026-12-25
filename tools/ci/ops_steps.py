#!/usr/bin/env python3
"""The ops workflow's steps (docs/plans/stage-0-ops.md, slice 8b; .github/workflows/ops.yml), which
deploy-dev runs too (docs/plans/stage-0-deploy.md, slice 8c; .github/workflows/deploy-dev.yml), and
ai-eval for its one script (.github/workflows/ai-eval.yml).
Adapted from Tadayo's tools/ci/ops_steps.py (beurni2/tadayo at 9e4fda0, ADR-018).

  python3 tools/ci/ops_steps.py <step>

  check         the run is main's, and the script and its inputs are ones it takes
  setup-flyctl  flyctl 0.5.28 from its GitHub release, checked against its SHA-256, on the job's
                PATH; nothing for a script that doesn't call flyctl
  run           node tools/ops/src/main.ts <script's arguments> [--option=value], in the step's
                own environment, once its variables are all there and SUPABASE_PROJECT_REF, where
                the script reads it, is monbro-dev's

The workflow passes its inputs as environment variables (OPS_SCRIPT, OPS_ORG, OPS_TO,
OPS_COMMAND, OPS_NUMBER, OPS_ROLE, OPS_PLAY; OPS_RUN in ai-eval.yml) and never writes them into a
command line, so an input is only ever an argument, and always as `--option=value`, so that a value
starting with a dash is never read as an option. It's one line of text: GitHub would read a second
one, in the log, as a command of its own.

SCRIPTS is docs/plans/stage-0-ops.md, section 2's table: what each script reads on the runner, the
options it takes, and whether it calls flyctl. Its three deploys, one per app, are tools/ops's one
script `deploy --app=<app>`, made three here so that each job holds only its own app's deploy token
(docs/plans/stage-0-deploy.md, section 4). ops.yml has one job per script, run only for that script
and naming only its secrets (a job's `if:` is decided before a runner gets the job, so a skipped
job's secrets reach no runner; a step's `if:` would not do), each in the GitHub environment `dev`,
which holds the secrets and lets only `main` use them. ops_steps_test.py reads ops.yml to hold it to
that. deploy-dev.yml runs migrate, the three deploys and supabase-probe in jobs built the same way,
each naming its script in OPS_SCRIPT, the job's own constant (deploy_dev_steps_test.py holds it to
that). ai-eval has a workflow of its own, ai-eval.yml, whose job is built the same way too: it waits
up to an hour for dev's worker to read the AI evaluation's cases (docs/plans/stage-2a-evaluation.md
section 8), and in ops's group every deploy would wait with it. What it writes goes to `evidence`
from a second job (ai_eval_steps.py).

Every job runs deploy_dev_steps.py check-commit first, so no workflow runs a script from a commit
that isn't main's head (deploy-dev's jobs after migrate aside, on a push's first attempt) or whose
ci run on main hasn't passed, and every step before the script's has a limit of its own, so that a
slow install stops before the script starts (PR #28's reviews). SECRETS is the environment's secret
behind each variable: the founder's names for the database keep a `DEV_` prefix that the scripts'
don't have (DEV_DATABASE_ADMIN_URL is DATABASE_ADMIN_URL).

The scripts check what they are given (tools/ops: the admin URL must be the session pooler's as
`postgres.<SUPABASE_PROJECT_REF>`, and the redactor goes over every line they print), so this file
checks what the workflow decides: where it runs from, which script, which options go with it, and
that the project is monbro-dev's. DEV_PROJECT_REF pins that: both of the scripts' database values
come from one environment, so a matching pair from another project would pass them (PR #20's
review, finding 1). A project's reference isn't secret: it is the first label of the project's
own address, https://<ref>.supabase.co.

A run is main's, so that only what has reached main runs with the secrets. GitHub's environment
`dev` refuses a job from any other branch (its one deployment rule, the branch `main`); the check
here says so plainly before a step needs a secret. A branch's own copy of ops.yml or of this file
could drop the check, but not the environment's rule. What reaches main is reviewed by process, not
by GitHub: the ruleset asks for a pull request with no approval, and the founder approves each in
its thread (ADR-013, ADR-014), so anyone who can merge to main can run ops.

One run at a time: the workflow's concurrency group keeps a started run from being cancelled, but
GitHub keeps one waiting run per group, and a newer one cancels it. So a script is started only
once the run before it has finished (the api lane's state says the order: docs/JOURNAL.md
section 1.2, docs/journal/api.md after ADR-037's split), and only while no deploy-dev run is
running or waiting, since deploy-dev's runs share the group.

Tests: python3 tools/ci/ops_steps_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import hashlib
import http.client
import os
import sys
import tarfile
import tempfile
import subprocess
import urllib.request
from dataclasses import dataclass, field

# The version whose source the scripts' calls and readings were checked against: apps list, orgs
# list, apps create and secrets import (slice 8b), and auth docker, deploy and machines list (slice
# 8c, docs/plans/stage-0-deploy.md), at the tag v0.5.28, read on 2026-12-08.
FLYCTL_VERSION = "0.5.28"
FLYCTL_URL = (f"https://github.com/superfly/flyctl/releases/download/v{FLYCTL_VERSION}/"
              f"flyctl_{FLYCTL_VERSION}_Linux_x86_64.tar.gz")
# The release's own checksums file, flyctl_0.5.28_checksums.txt, gives this hash for that tarball,
# and the tarball downloaded on 2026-12-08 hashes to it: compared then, not taken from one
# download alone (as Tadayo did for its pin).
FLYCTL_SHA256 = "e3a9b1e019f027358f007e438c86fd574078028d4dc5a94b73b4943fe5dba443"
DOWNLOAD_SECONDS = 120

MAIN = "refs/heads/main"
# monbro-dev's Supabase project (the founder, in the api thread, 2026-12-08 03:33 UTC).
DEV_PROJECT_REF = "ysffgnrklsuomorlvqfb"
PROJECT_REF = "SUPABASE_PROJECT_REF"


@dataclass(frozen=True)
class Option:
    flag: str
    required: bool


@dataclass(frozen=True)
class Script:
    variables: tuple
    options: dict = field(default_factory=dict)
    flyctl: bool = False
    # What follows tools/ops/src/main.ts, before the options: the script's own name when empty.
    arguments: tuple = ()
    # Its job's timeout-minutes, in every workflow that runs it: above the script's own limits added
    # up, so that the script stops itself, and says why, before GitHub stops the job.
    minutes: int = 20
    # The workflow whose job runs it (.github/workflows/<workflow>.yml).
    workflow: str = "ops"
    # The folder of the job's RUNNER_TEMP it writes in (--out): fixed here, never an input.
    out: str = ""


# Every script that touches the database reads these three (tools/ops/src/run.ts, devDatabase).
DATABASE = ("DATABASE_ADMIN_URL", "DATABASE_APP_PASSWORD", PROJECT_REF)

SCRIPTS = {
    "fly-apps": Script(("FLY_API_TOKEN_ORG",), {"OPS_ORG": Option("--org", False)}, flyctl=True),
    "bootstrap": Script(DATABASE + ("FLY_API_TOKEN_API",), flyctl=True),
    "migrate": Script(DATABASE),
    "dev-clock": Script(DATABASE, {"OPS_TO": Option("--to", False)}),
    "seed": Script(DATABASE),
    "keys": Script(("FLY_API_TOKEN_API", "FLY_API_TOKEN_STUDIO"), flyctl=True),
    "test-codes": Script(("DEV_TEST_CODES", "FLY_API_TOKEN_API"), flyctl=True),
    # Makes dev's two Storage buckets with the Supabase secret key, then stages that key on
    # monbro-api-dev for its next deploy (ADR-038; tools/ops/src/storage.ts).
    "storage": Script((PROJECT_REF, "SUPABASE_SECRET_KEY", "FLY_API_TOKEN_API"), flyctl=True),
    # Checks Cloudflare's two keys with Workers AI's model list, then stages them on monbro-api-dev
    # for its next deploy (docs/plans/stage-2a-evaluation.md section 6; tools/ops/src/ai-keys.ts).
    "ai-keys": Script(("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AI_TOKEN", "FLY_API_TOKEN_API"), flyctl=True),
    "staff": Script(DATABASE + ("DEV_TEST_CODES",),
                    {"OPS_COMMAND": Option("--command", True), "OPS_NUMBER": Option("--number", True),
                     "OPS_ROLE": Option("--role", False)}),
    # Made-up money on dev's simulated payment partner: its books, then the acts of --play
    # (docs/plans/stage-4-money-script.md). An act names a buyer by their number's place.
    "money": Script(DATABASE + ("DEV_TEST_CODES",), {"OPS_PLAY": Option("--play", False)}),
    # tools/ops/src/deploy.ts also reads GITHUB_SHA, GITHUB_RUN_ID and GITHUB_RUN_ATTEMPT, which
    # GitHub sets in every job, and checks them itself. Its limits add up to about 83 minutes and
    # the steps before it have 38 of their own: ops_steps_test's DeployLimitsTest reads both, from
    # the sources and the workflow, and adds them up.
    "deploy-api": Script(("FLY_API_TOKEN_API",), flyctl=True, arguments=("deploy", "--app=api"), minutes=125),
    "deploy-studio": Script(("FLY_API_TOKEN_STUDIO",), flyctl=True, arguments=("deploy", "--app=studio"),
                            minutes=125),
    "deploy-site": Script(("FLY_API_TOKEN_SITE",), flyctl=True, arguments=("deploy", "--app=site"), minutes=125),
    # The secret key for its Storage and Auth checks (ADR-038), which slice 5 wires in.
    "supabase-probe": Script(DATABASE + ("SUPABASE_ACCESS_TOKEN", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY")),
    # Waits an hour at most (tools/ops/src/ai-eval.ts, LOOK_EVERY_MS and MOST_LOOKS), beside 38
    # minutes of other steps at most: ops_steps_test's AiEvalWorkflowTest adds them up. The model's key
    # stays on Fly: dev's worker alone calls the model (ADR-047).
    "ai-eval": Script(DATABASE, {"OPS_RUN": Option("--run", False)}, minutes=105, workflow="ai-eval",
                      out="ai-eval"),
}
# The `dev` environment's secret each variable is given from (docs/plans/stage-0-ops.md, section 4).
SECRETS = {
    "DATABASE_ADMIN_URL": "DEV_DATABASE_ADMIN_URL",
    "DATABASE_APP_PASSWORD": "DEV_DATABASE_APP_PASSWORD",
    "SUPABASE_PROJECT_REF": "SUPABASE_PROJECT_REF",
    "SUPABASE_ACCESS_TOKEN": "SUPABASE_ACCESS_TOKEN",
    "SUPABASE_PUBLISHABLE_KEY": "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SECRET_KEY": "SUPABASE_SECRET_KEY",
    "DEV_TEST_CODES": "DEV_TEST_CODES",
    "CLOUDFLARE_ACCOUNT_ID": "CLOUDFLARE_ACCOUNT_ID",
    "CLOUDFLARE_AI_TOKEN": "CLOUDFLARE_AI_TOKEN",
    "FLY_API_TOKEN_ORG": "FLY_API_TOKEN_ORG",
    "FLY_API_TOKEN_API": "FLY_API_TOKEN_API",
    "FLY_API_TOKEN_STUDIO": "FLY_API_TOKEN_STUDIO",
    "FLY_API_TOKEN_SITE": "FLY_API_TOKEN_SITE",
}
INPUTS = ("OPS_ORG", "OPS_TO", "OPS_COMMAND", "OPS_NUMBER", "OPS_ROLE", "OPS_PLAY", "OPS_RUN")
FLAGS = {"OPS_ORG": "--org", "OPS_TO": "--to", "OPS_COMMAND": "--command", "OPS_NUMBER": "--number",
         "OPS_ROLE": "--role", "OPS_PLAY": "--play", "OPS_RUN": "--run"}


class Shell:
    """Runs commands in the repository. The tests replace it with a recording fake."""

    def __init__(self, root):
        self.root = root

    def run(self, cmd):
        print("+ " + " ".join(cmd), flush=True)
        return subprocess.run(cmd, cwd=self.root).returncode


def download(url, path):
    """Fetches url to path. The tests replace it."""
    with urllib.request.urlopen(url, timeout=DOWNLOAD_SECONDS) as answer, open(path, "wb") as out:
        while chunk := answer.read(1 << 20):
            out.write(chunk)


class Steps:
    def __init__(self, root, shell, environ=None, fetch=download):
        self.root = root
        self.shell = shell
        self.environ = os.environ if environ is None else environ
        self.fetch = fetch

    def value(self, name):
        return self.environ.get(name, "")

    def script(self):
        """The script OPS_SCRIPT names, or None after saying why it isn't one."""
        name = self.value("OPS_SCRIPT")
        if name not in SCRIPTS:
            print(f"ops: {name!r} isn't one of the scripts: {', '.join(SCRIPTS)}")
            return None
        return name

    def problems(self, name):
        """What is wrong with the inputs given for this script, as lines; empty when nothing is."""
        script = SCRIPTS[name]
        found = []
        for variable in INPUTS:
            if self.value(variable) and variable not in script.options:
                found.append(f"ops: {name} takes no {FLAGS[variable]}, and one was given")
        for variable, option in script.options.items():
            if option.required and not self.value(variable):
                found.append(f"ops: {name} needs {option.flag}: give it in the run's inputs")
            elif not self.value(variable).isprintable():
                found.append(f"ops: {option.flag} isn't one line of text")
        return found

    def validated(self):
        """The script to run, once the run is main's and its inputs are ones the script takes;
        None after saying what is wrong."""
        ref = self.value("GITHUB_REF")
        if ref != MAIN:
            print(f"ops: runs only from main, whose scripts are the reviewed ones; this run is {ref!r}. "
                  "Start it again with main chosen")
            return None
        name = self.script()
        if name is None:
            return None
        found = self.problems(name)
        for line in found:
            print(line)
        return None if found else name

    # Steps

    def check(self):
        name = self.validated()
        if name is None:
            return 1
        print(f"ops: {name}, from main")
        return 0

    def setup_flyctl(self):
        name = self.script()
        if name is None:
            return 1
        if not SCRIPTS[name].flyctl:
            print(f"ops: setup-flyctl: {name} doesn't call flyctl, so none is installed")
            return 0
        temp = self.value("RUNNER_TEMP") or tempfile.gettempdir()
        github_path = self.value("GITHUB_PATH")
        if not github_path:
            print("ops: setup-flyctl: GITHUB_PATH isn't set, so flyctl can't be put on the job's PATH")
            return 1
        folder = os.path.join(temp, f"flyctl-{FLYCTL_VERSION}")
        os.makedirs(folder, exist_ok=True)
        archive = os.path.join(folder, "flyctl.tar.gz")
        try:
            self.fetch(FLYCTL_URL, archive)
        except (OSError, http.client.HTTPException) as error:
            print(f"ops: setup-flyctl: couldn't download flyctl {FLYCTL_VERSION}: {error}")
            return 1
        with open(archive, "rb") as f:
            digest = hashlib.sha256(f.read()).hexdigest()
        if digest != FLYCTL_SHA256:
            os.remove(archive)
            print(f"ops: setup-flyctl: flyctl {FLYCTL_VERSION}'s archive has SHA-256 {digest}, "
                  f"not {FLYCTL_SHA256}, so it isn't used")
            return 1
        with tarfile.open(archive) as tar:
            member = next((m for m in tar.getmembers() if m.name == "flyctl"), None)
            if member is None or not member.isfile():
                print("ops: setup-flyctl: the archive has no file named flyctl")
                return 1
            source = tar.extractfile(member)
            binary = os.path.join(folder, "flyctl")
            with source, open(binary, "wb") as out:
                out.write(source.read())
        os.chmod(binary, 0o755)
        os.remove(archive)
        with open(github_path, "a", encoding="utf-8") as f:
            f.write(folder + "\n")
        print(f"ops: setup-flyctl: flyctl {FLYCTL_VERSION} (SHA-256 checked) is on the job's PATH")
        return 0

    def run(self):
        # check has said all this already; run says it again, since it is the step that starts
        # the script with its secrets.
        name = self.validated()
        if name is None:
            return 1
        missing = [v for v in SCRIPTS[name].variables if not self.value(v)]
        for variable in missing:
            # ops_steps_test.py holds ops.yml to giving every variable, so an empty one is most
            # likely a secret that isn't set: say which, before node starts.
            print(f"ops: {name} has no {variable}: the `dev` environment's secret {SECRETS[variable]} is "
                  "empty in this run (is it set? Settings, Environments, dev)")
        if missing:
            return 1
        ref = self.value(PROJECT_REF)
        if PROJECT_REF in SCRIPTS[name].variables:
            # The value itself isn't printed: GitHub masks it as a secret anyway.
            if ref != ref.strip():
                print(f"ops: {name}: SUPABASE_PROJECT_REF has a space or a line break at an end, so "
                      "nothing runs: set the `dev` environment's secret again without it")
                return 1
            if ref != DEV_PROJECT_REF:
                print(f"ops: {name}: SUPABASE_PROJECT_REF isn't monbro-dev's project, so nothing runs "
                      "(ops acts only on dev; tools/ci/ops_steps.py DEV_PROJECT_REF)")
                return 1
        cmd = ["node", os.path.join("tools", "ops", "src", "main.ts"), *(SCRIPTS[name].arguments or (name,))]
        for variable, option in SCRIPTS[name].options.items():
            given = self.value(variable)
            if given:
                cmd.append(f"{option.flag}={given}")
        if SCRIPTS[name].out:
            temp = self.value("RUNNER_TEMP")
            if not temp:
                print(f"ops: {name} writes in RUNNER_TEMP, which isn't set")
                return 1
            cmd.append(f"--out={os.path.join(temp, SCRIPTS[name].out)}")
        return self.shell.run(cmd)


STEPS = {"check": Steps.check, "setup-flyctl": Steps.setup_flyctl, "run": Steps.run}


def main(argv):
    if len(argv) != 2 or argv[1] not in STEPS:
        print("usage: python3 tools/ci/ops_steps.py <step>\nsteps: " + ", ".join(STEPS))
        return 2
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return STEPS[argv[1]](Steps(root, Shell(root)))


if __name__ == "__main__":
    sys.exit(main(sys.argv))
