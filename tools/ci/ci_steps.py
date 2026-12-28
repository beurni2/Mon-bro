#!/usr/bin/env python3
"""The steps of the `ci` workflow (docs/TECH-DESIGN.md section 10; docs/plans/stage-0.md, slice 2).

  python3 tools/ci/ci_steps.py <step>
  python3 tools/ci/ci_steps.py <step> <package> <part>   (one part of a step in PARTS)

Adapted from Tadayo's tools/ci/ci_steps.py (beurni2/tadayo at 9e4fda0, ADR-018): the same steps,
less Swift, with Mon Bro's targets, role names and the root workspace itself as a target.

.github/workflows/ci.yml stays thin: each of its steps calls one step here. Each step finds its
target instead of naming it. Until every target had arrived, a step passed while its target was
absent, so the slices that brought them turned their steps on without touching tools/ci/
(guard 1). Since slice 10b, every step needs its target (REQUIRE_TARGETS, below). TARGETS is the
one list of them, and each step reads its own target from it:

  step          target (TARGETS)                               arrived in
  install       package.json at the root (the workspace)       slice 3
  unit          a workspace package's `test` script            slice 3
  openapi       a workspace package's `openapi:check` script   slice 4
  db-bootstrap  db/bootstrap.sql                               slice 5
  db-tests      a workspace package's `test:db` script         slice 5
  privacy       a workspace package's `test:privacy` script    slice 5
  app           a workspace package's `test:app` script        slice 9 (app): the app's Jest
                tests, `expo export` for both platforms and the Expo Go check (T61)
  web           a workspace package's `build` script           slice 9 (web)
  web-smoke     a workspace package's `test:smoke` script      slice 9 (web): Playwright smoke

The root workspace (`install`'s target) gates the steps that need it: without package.json,
setup-pnpm, install, lint, typecheck, format, copy-lint and audit fail (before slice 10b they
passed empty). With it, each runs, and the root scripts `lint`, `typecheck`, `format:check` and
`lint:copy` must exist (pnpm fails on a missing one). A pnpm-workspace.yaml that lists no package,
or whose patterns match none, fails every package step.

REQUIRE_TARGETS is True since Stage 0's slice 10b, once every target had arrived (the slices 9):
every step fails when its target is missing (T58), and `app`, `web` and `web-smoke` fail unless
each package REQUIRED_IN names has the step's script: one web app's build isn't both
(docs/TECH-DESIGN.md section 10). While it was False, steps passed empty without their targets,
and the ratchet, which still runs, kept a target from going away once it had arrived: a branch
fails when a target present where it left main (`git merge-base origin/main HEAD`) is missing
from it. A file counts by its path, and a script once per package that has it, by the package's
`name`, so no package can lose a script that another keeps; the ratchet fails if a workspace
package has no `name`, or shares one with another. A target is retired on purpose only in a
CI-configuration PR of its own (T58): one package's script by adding it to RETIRED_TARGETS, and
taking the package out of REQUIRED_IN where it is listed there; a whole step's target by taking
out the step and its TARGETS entry, since every step needs its target. The other steps always have
their targets:

  setup-pnpm    checks that the runner's `node` and the repository's .nvmrc (when present) are
                toolchain.NODE_MAJOR, and the first no older than its NODE_VERSION, then installs
                the pnpm that package.json's `packageManager` names, from the tarballs
                pnpm-lock.yaml pins (below)
  install       pnpm install --frozen-lockfile
  audit         pnpm audit --prod: fails on a high or critical advisory in a production
                dependency; the whole tree's advisories, dev tools' included, are printed, not
                failed on
  lint, typecheck, format, copy-lint   the root scripts `lint`, `typecheck`, `format:check` and
                                      `lint:copy` (docs/plans/stage-0.md, slice 3)
  db-check      the Postgres service answers, at toolchain.POSTGRES_MAJOR, and offers the
                `vector` extension at toolchain.VECTOR_VERSION (ADR-048)
  tools-tests   every tools/ci/*_test.py, each through `python3 -I -m unittest discover` with
                only tools/ci on the path, which fails when a file runs no test
  guards        guard 1 (ci_config_guard.py), guard 2 (journal_check.py --branch), the ratchet
                and guard 3 (log_numbers.py: no ADR, FQ or limitation written twice by a union
                merge, ADR-037); all four skipped on main, where tools-tests' log_numbers_test.py
                still reads the real logs
  ratchet       the ratchet alone, as the guards step runs it
  verdict       the final `ci` job: fails unless every job in $NEEDS (the workflow's
                `toJSON(needs)`) succeeded, and the parts of each step in PARTS, by their jobs'
                outputs, ran every test once between them (below). ci_steps_test.py checks that
                ci.yml's `ci` job needs every other job and runs `if: always()`.

pnpm comes from npm as two tarballs: `pnpm`, a wrapper, and the binary for the runner's platform
(PNPM_BINARIES: `@pnpm/exe.linux-x64` on GitHub's ubuntu-24.04, `@pnpm/exe.darwin-arm64` on its
arm64 macOS runner, where app-release builds the iPhone app), which the wrapper's install script
links in its place, and which runs every pnpm step after it. pnpm-lock.yaml pins both, in its first
document (pnpm's own: `packageManagerDependencies`), each with its sha512 integrity. setup-pnpm
packs the two with `npm pack` into a folder of its own, takes them only if each one's SHA-512 is
the lockfile's, and installs them from the files with `npm install --global --offline`, so nothing
the registry serves is taken on its own word. It fails on a lockfile with no such integrity, a
tarball that differs, or a runner that is neither of those two platforms. After the install, the
`pnpm` on PATH must be byte for byte the binary in the checked tarball: an npm that skipped the
wrapper's install script, or another pnpm earlier on PATH, fails the step.

The package steps run `pnpm -r run <script>` without --if-present, so pnpm itself fails if it
finds no package with the script that this file found. db-tests, run whole, runs one package at a
time (--workspace-concurrency=1), because every package gets the same database.

Every test runs (T58). `unit`, `privacy` and `app` run their script one package at a time, ask its
runner (Vitest or Jest) for a report, and compare it with the test files git finds in the package
(TESTS says which step runs a file, by its place): a step fails when one of them wasn't run or a test
was skipped, and when no step runs a test file. The parts of db-tests and web-smoke hold their
runner's list of every test to the same files. A change to a runner's own settings is read in review.

The parts (PARTS, ADR-074). ci.yml runs the two longest steps, db-tests and web-smoke, in parts, each
in a job of its own, side by side: `web-smoke apps/studio 2` runs the second of Studio's parts, with
the test runner's own `--shard=2/4`. PARTS is the one list of them, and a part fails when the packages
that have the step's script aren't the ones PARTS names, so a new package's tests can't be left out.
No test can go missing between the parts: each part writes to its job's output `part` a key for every
test it ran (web-smoke: Playwright's own id of the test; db-tests: the test's file, since Vitest
splits by file), read from the runner's report, and a digest of the keys of every test there is,
which it asks the runner for without the split. A part fails on a test its runner skipped, which its
report names as it does one that ran. `verdict` puts the parts back together, and passes
only if every part of PARTS ran once and together they ran each test once, and no other. Without a
package and a part, either step runs whole, as a session runs it.

The database (ADR-020). ci.yml's `postgres` service on localhost:5432 is made like Supabase's:
its superuser is `supabase_admin`, and every password here is CI's own and not a secret, since
the service lives only for the job. On every run, before it looks for db/bootstrap.sql,
db-bootstrap, as `supabase_admin`, runs SUPABASE_SQL: Supabase's API roles `anon`,
`authenticated` and `service_role` as Supabase's image has them, and the role `postgres` as
Supabase's image makes it, not a superuser but the database's owner. Each is made with a plain
CREATE ROLE, so a role already there fails the step. It then checks, connected as `postgres`,
that `postgres` isn't a superuser. db/bootstrap.sql is the file `ops` runs against `dev`, where
Supabase has made those roles, so it doesn't make them. db-bootstrap runs it as `postgres` with
`psql -v ON_ERROR_STOP=1 -v app_password=<password> -f db/bootstrap.sql`, and the file must give
the role `monbro_app` that password. The tests then get DATABASE_URL (as `monbro_app`) and
DATABASE_ADMIN_URL (`supabase_admin`, the superuser). A local run needs a server made the same
way (`initdb --username=supabase_admin`; docs/LIMITATIONS.md).

Exit 0 when the step passes or is skipped, 1 when it fails, 2 on bad usage.

Tests: python3 tools/ci/ci_steps_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import base64
import glob
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import toolchain  # noqa: E402

REQUIRE_TARGETS = True  # every target has arrived (Stage 0's slices 9; set by slice 10b, T58)

ADMIN_URL = "postgresql://supabase_admin:postgres@localhost:5432/postgres"
BOOTSTRAP_URL = "postgresql://postgres:postgres@localhost:5432/postgres"
APP_PASSWORD = "monbro-app-ci-only"
APP_URL = f"postgresql://monbro_app:{APP_PASSWORD}@localhost:5432/postgres"
# Run as supabase_admin, in one transaction (ADR-020; supabase/postgres, migrations/db/).
SUPABASE_SQL = """
-- Supabase's API roles as its image has them: made without login by its initial schema
-- (init-scripts/00000000000000-initial-schema.sql), then made to inherit
-- (migrations/20230529180330_alter_api_roles_for_inherit.sql); service_role bypasses row-level
-- security.
CREATE ROLE anon NOLOGIN INHERIT;
CREATE ROLE authenticated NOLOGIN INHERIT;
CREATE ROLE service_role NOLOGIN INHERIT BYPASSRLS;
-- Supabase's `postgres`: made a superuser that owns the database (migrate.sh), then demoted
-- (migrations/10000000000000_demote-postgres.sql), and on 16 and later given these roles with
-- the ADMIN option (migrations/20250605172253_grant_with_admin_to_postgres_16_and_above.sql,
-- less `authenticator`, which CI doesn't make).
CREATE ROLE postgres NOSUPERUSER CREATEDB CREATEROLE LOGIN REPLICATION BYPASSRLS
  PASSWORD 'postgres';
ALTER DATABASE postgres OWNER TO postgres;
GRANT ALL ON DATABASE postgres TO postgres;
GRANT anon, authenticated, service_role, pg_monitor, pg_read_all_data, pg_signal_backend
  TO postgres WITH ADMIN OPTION;
"""
NOT_SUPERUSER_SQL = "SELECT rolsuper FROM pg_roles WHERE rolname = current_user"
# The server's version and the `vector` extension's version it offers, as one line for db-check.
VERSIONS_SQL = ("SELECT current_setting('server_version_num') || ' ' || coalesce("
                "(SELECT default_version FROM pg_available_extensions WHERE name = 'vector'), "
                "'none')")
# Run as supabase_admin, in one transaction, after SUPABASE_SQL (ADR-048). Supabase's `extensions`
# schema, as its initial schema makes it (init-scripts/00000000000000-initial-schema.sql), run by
# migrate.sh as `postgres`, which so owns it, and pgvector in it. `vector` isn't a trusted
# extension, so only a superuser creates it: the admin here, as Supabase does for its `postgres`
# (supautils' privileged extensions).
VECTOR_SQL = f"""
CREATE SCHEMA extensions AUTHORIZATION postgres;
GRANT USAGE ON SCHEMA extensions TO postgres, anon, authenticated, service_role;
CREATE EXTENSION vector WITH SCHEMA extensions VERSION '{toolchain.VECTOR_VERSION}';
"""
# Run as `postgres`, the schema's owner, once db/bootstrap.sql has made `monbro_app`, as `dev`'s
# own grant will run: the migrations, which run as `monbro_app`, name `extensions.vector` and its
# operators in full, and need USAGE alone. Slice 3b moves this into db/bootstrap.sql.
APP_VECTOR_SQL = "GRANT USAGE ON SCHEMA extensions TO monbro_app"
# Each step's target: (step, kind, target, the slice that brought it). Every step needs its own
# (REQUIRE_TARGETS).
TARGETS = [
    ("install", "file", "package.json", "slice 3"),
    ("unit", "script", "test", "slice 3"),
    ("openapi", "script", "openapi:check", "slice 4"),
    ("db-bootstrap", "file", "db/bootstrap.sql", "slice 5"),
    ("db-tests", "script", "test:db", "slice 5"),
    ("privacy", "script", "test:privacy", "slice 5"),
    ("app", "script", "test:app", "slice 9 (app)"),
    ("web", "script", "build", "slice 9 (web)"),
    ("web-smoke", "script", "test:smoke", "slice 9 (web)"),
]
# The packages that must each have a step's script once REQUIRE_TARGETS is True, where one
# package having it isn't enough (docs/TECH-DESIGN.md section 10: the app's checks, and both web
# apps' builds and smoke tests). The ratchet keeps each one's script once it has arrived.
REQUIRED_IN = {
    "app": ("apps/mobile",),
    "web": ("apps/site", "apps/studio"),
    "web-smoke": ("apps/site", "apps/studio"),
}
# The steps ci.yml runs in parts, each part in a job of its own (above; ADR-074): each package that has
# the step's script, and in how many parts its tests run. To run them in more, raise the number and add
# the job to ci.yml, which ci_steps_test.py holds to this list.
PARTS = {
    "db-tests": {"tests": 4},
    "web-smoke": {"apps/site": 1, "apps/studio": 4},
}
# The steps that run tests, and the test files of a package each runs, by their path in it: a file is the first
# line's that fits it, of those whose script the package has. Every test file in the repository must run (T58).
TEST_FILE = re.compile(r"\.(?:test|spec)\.[cm]?[jt]sx?$")
TESTS = (("web-smoke", re.compile(r"^e2e/")), ("privacy", re.compile(r"^src/privacy/")),
         ("db-tests", re.compile("")), ("app", re.compile("")), ("unit", re.compile("")))
# A Vitest package's script, whose settings file its list of tests needs too.
VITEST_SCRIPT = re.compile(r"^vitest run --config ([A-Za-z0-9_.-]+)$")
# A test's key among the parts' outputs: enough of its name's SHA-256 to tell thousands apart, and
# short, since every part's keys reach `verdict` in one environment variable (at most 128 KiB).
KEY = re.compile(r"^[0-9a-f]{12}$")
# Targets the ratchet lets go, each retired on purpose in a CI-configuration PR of its own (T58):
# (step, package name, script) for a script, (step, "", path) for a file.
RETIRED_TARGETS = set()
# pnpm's own settings can change how every script runs (`scriptShell`, `nodeOptions`, a pnpmfile's
# `updateConfig`), and pnpm-workspace.yaml and a root pnpmfile aren't CI configuration to guard 1.
# So the pnpm steps refuse any pnpm-workspace.yaml setting not listed here, and any root pnpmfile:
# adding one is a CI-configuration PR (T58). pnpm 12 ignores such settings in .npmrc, though not
# `registry`, which the audit step overrides on its command line (AUDIT_REGISTRY).
PNPM_SETTINGS = {"packages", "allowBuilds", "overrides"}
# pnpm-workspace.yaml is read line by line in a strict form that YAML reads one way only
# (`workspace_settings`), and the pnpm steps refuse it unless pnpm's own reading of `packages`,
# `allowBuilds` and `overrides` is the same (`pnpm_settings_problem`). A comment starts only after a
# space, as in YAML, where `a#b` and `a:#b` are each one value, and entries are indented by exactly
# two spaces, so no line can continue the one above it.
SETTING_HEADER = re.compile(r"^([A-Za-z][A-Za-z0-9_-]*):(?: +#[ -~]*| *)$")
# A packages entry: a pattern bare, single-quoted or double-quoted. A bare one can't start with `*`,
# which YAML reads as an alias.
PACKAGES_ENTRY = re.compile(r"""^  - (?:'([A-Za-z0-9_.*][A-Za-z0-9_./*-]*)'|"([A-Za-z0-9_.*][A-Za-z0-9_./*-]*)"|"""
                            r"""([A-Za-z0-9_.][A-Za-z0-9_./*-]*))(?: +#[ -~]*| *)$""")
# allowBuilds may only deny: each entry is a package matcher and `false`, so a dependency's build
# script never runs (pnpm 12's strictDepBuilds fails an install on a build nobody ruled on). An
# entry that lets one run (`true`, or anything but `false`) is refused, so approving a build is a
# CI-configuration PR (T58). The matcher is bare, single-quoted or double-quoted, and none of the
# three can hold a backslash (a double-quoted key's escape, which would hide where the key ends),
# `$` or braces; a bare one holds no `:` or `#`, so it can't hide `: true` before a comment.
DENIED_BUILD = re.compile(r"""^  (?:'([^'\\\s${}]+)'|"([^"\\\s${}]+)"|([@A-Za-z0-9][@A-Za-z0-9._/|^~<>= -]*?))"""
                          r": +false(?: +#[ -~]*| *)$")
# overrides may only pin one dependency of one parent to an exact release (`"<parent>><child>": 1.2.3`),
# for a security fix outside the range the parent states (docs/LIMITATIONS.md, 2026-12-21 and -22).
# pnpm keeps it through every install, where the lockfile alone loses it at the next `pnpm add`.
# Nothing else an override can say is read: no package everywhere, no range, no tag, and no `npm:`,
# `file:`, `link:`, `workspace:`, `catalog:` or `-`, which would put other code, or none, in its place.
# Nor a parent of our own (`pnpm_settings_problem`): `"monbro>prettier": 1.0.0` would put an old runner
# in a script's place, whatever package.json says, and `format:check` would pass on anything.
PACKAGE_NAME = r"(?:@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*"
PINNED_CHILD = re.compile(rf"""^  "({PACKAGE_NAME}>{PACKAGE_NAME})": +"""
                          r"""((?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2})(?: +#[ -~]*| *)$""")
PACKAGE_MANAGER = re.compile(r"^pnpm@(\d+\.\d+\.\d+)(?:\+sha\d+\.[0-9a-f]+)?$")
# pnpm audit's severities, in its words and order. An advisory at FAILING_SEVERITIES in a
# production dependency fails the audit step; any other is printed.
SEVERITIES = ("info", "low", "moderate", "high", "critical")
FAILING_SEVERITIES = ("high", "critical")
# Each `pnpm audit` asks the registry once; pnpm's own retries of a registry that doesn't answer
# take several minutes, so the step gives up first: its two waits together take at most half the
# node job's limit (ci.yml), the step being the job's last (ci_steps_test.py holds both).
AUDIT_SECONDS = 150
# The registry the audit asks, given on the command line, which wins over a repository's .npmrc:
# pnpm 12 reads `registry` there, and a server that answers `{}` to the bulk advisory request
# would make any audit clean (Tadayo PR #157's review). Installs are held by the lockfile's hashes.
AUDIT_REGISTRY = "https://registry.npmjs.org/"
# pnpm's two tarballs (above): the wrapper, and its binary for each platform setup-pnpm runs on,
# as (platform.system(), platform.machine()) names it: GitHub's x86-64 Linux runners, and its arm64
# macOS runner (`xcode-27`), where app-release builds the iPhone app (app_release_steps.py).
PNPM_WRAPPER = "pnpm"
PNPM_BINARIES = {("Linux", "x86_64"): "@pnpm/exe.linux-x64",
                 ("Darwin", "arm64"): "@pnpm/exe.darwin-arm64"}


def file_digest(f):
    """The SHA-512 digest of what's left to read in the binary file f, read a megabyte at a time."""
    digest = hashlib.sha512()
    for chunk in iter(lambda: f.read(1 << 20), b""):
        digest.update(chunk)
    return digest.digest()


def pnpm_digests(lockfile, version, binary):
    """The SHA-512 digest pnpm-lock.yaml's first document pins for the wrapper and for `binary` at
    the version; ValueError unless it records each exactly once with a sha512 integrity."""
    pnpm_document = lockfile.split("\n---\n")[0]
    digests = {}
    for name in (PNPM_WRAPPER, binary):
        key = f"'{name}@{version}'" if name.startswith("@") else f"{name}@{version}"
        found = re.findall(r"^  " + re.escape(key) + r":\n    resolution: \{integrity: sha512-"
                           r"([A-Za-z0-9+/]{86}==)\}$", pnpm_document, re.M)
        if len(found) != 1:
            raise ValueError(f"pnpm-lock.yaml's first document must record {name}@{version} once with its "
                             f"sha512 integrity; it records it {len(found)} time(s)")
        digests[name] = base64.b64decode(found[0])
    return digests


def targets_of(step):
    """The step's (kind, target, slice) entries in TARGETS."""
    found = [(kind, target, slice_name) for s, kind, target, slice_name in TARGETS if s == step]
    if not found:
        raise KeyError(f"no target for the step {step!r} in TARGETS")
    return found


def key_of(name):
    return hashlib.sha256(name.encode()).hexdigest()[:12]


def digest_of(keys):
    """One digest for a set of tests' keys, whatever their order; a key twice changes it."""
    return hashlib.sha256("\n".join(sorted(keys)).encode()).hexdigest()


def playwright_specs(suites):
    """The specs in these suites of Playwright's JSON report or list, whatever `describe` holds them."""
    suites = list(suites)
    while suites:
        suite = suites.pop()
        suites += suite.get("suites", [])
        yield from suite.get("specs", [])


def playwright_tests(report):
    """The tests in Playwright's JSON report or list, by name, and whether each ran: it holds a result
    other than `skipped`. In a list, none did."""
    return [(f"{test['projectId']} {spec['id']}", any(r["status"] != "skipped" for r in test["results"]))
            for spec in playwright_specs(report["suites"]) for test in spec["tests"]]


def playwright_files(report):
    """The files that hold those specs, by their path from the settings' own folder of tests (`config.rootDir`):
    the outermost suites, one a file. A spec's own `file` is where its test is written, a helper's perhaps."""
    return {suite["file"] for suite in report["suites"] if any(playwright_specs([suite]))}


def describe(target):
    step, package, name = target
    what = f"{package}'s `{name}` script" if package else name
    return f"{what} (the `{step}` step)"


class Shell:
    """Runs commands in the repository. The tests replace it with a recording fake."""

    def __init__(self, root):
        self.root = root

    def run(self, cmd, env=None):
        print("+ " + " ".join(cmd), flush=True)
        return subprocess.run(cmd, cwd=self.root, env=self._env(env)).returncode

    def output(self, cmd, env=None):
        result = subprocess.run(cmd, cwd=self.root, env=self._env(env), capture_output=True,
                                text=True)
        return result.returncode, result.stdout + result.stderr

    def report(self, cmd, timeout):
        """(exit code, standard output) of cmd, whose standard error goes to the job's log, so a
        warning there never breaks what it prints; (None, "") once it outlasts timeout seconds."""
        print("+ " + " ".join(cmd), flush=True)
        try:
            result = subprocess.run(cmd, cwd=self.root, stdout=subprocess.PIPE, text=True,
                                    timeout=timeout)
        except subprocess.TimeoutExpired:
            return None, ""
        return result.returncode, result.stdout

    @staticmethod
    def _env(extra):
        if not extra:
            return None
        env = dict(os.environ)
        env.update(extra)
        return env


class Steps:
    def __init__(self, root, shell, require_targets=REQUIRE_TARGETS, environ=None):
        self.root = root
        self.shell = shell
        self.require_targets = require_targets
        self.environ = os.environ if environ is None else environ

    # Helpers

    def path(self, *parts):
        return os.path.join(self.root, *parts)

    def absent(self, step, target, slice_name):
        if self.require_targets:
            print(f"ci: {step}: {target} is missing (every step needs its target, T58)")
            return 1
        print(f"ci: {step}: {target} isn't here yet ({slice_name}), so this step passes empty")
        return 0

    def workspace_settings(self):
        """(the package patterns, the denied builds, the pinned dependencies) pnpm-workspace.yaml
        lists, read strictly.

        Each line is one of six forms, each read the one way YAML reads it: a blank line, a comment
        line, a setting's header (`name:`), a packages entry (`  - <pattern>`), a denial
        (`  <package>: false`) or a pin (`  "<parent>><child>": <version>`). A comment follows only a
        space, as in YAML, where `a#b` is one value.
        Entries are indented by exactly two spaces, so no line continues the one before it, and a
        setting is listed once. Anything else is refused rather than guessed at, and the pnpm steps
        also ask pnpm for its own reading and refuse any difference (`pnpm_settings_problem`).
        """
        # Universal newlines turn \r\n and \r into \n, as YAML reads them. Any other character
        # outside printable ASCII is refused: str.splitlines(), str.strip() and \s treat some as line
        # ends or spaces where pnpm's YAML parser doesn't, which could hide text from this check.
        with open(self.path("pnpm-workspace.yaml"), encoding="utf-8") as f:
            text = f.read()
        for number, line in enumerate(text.split("\n"), start=1):
            if re.search(r"[^ -~]", line):
                raise ValueError(f"pnpm-workspace.yaml: line {number} holds a character other than "
                                 "printable ASCII (a tab, a control character or non-ASCII text); "
                                 "write it in printable ASCII only")
        patterns, denied, pinned, seen, inside = [], {}, {}, set(), None
        for line in text.split("\n"):
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            if not line.startswith(" "):
                setting = re.match(r"^([A-Za-z][A-Za-z0-9_-]*):", line)
                if setting and setting.group(1) not in PNPM_SETTINGS:
                    raise ValueError(f"pnpm-workspace.yaml: the setting `{setting.group(1)}` can "
                                     "change how scripts run; add it to PNPM_SETTINGS in "
                                     "tools/ci/ci_steps.py, in a CI-configuration PR (T58)")
                header = SETTING_HEADER.match(line)
                if not header:
                    raise ValueError(f"pnpm-workspace.yaml: can't read the line {line!r}")
                inside = header.group(1)
                if inside in seen:
                    raise ValueError(f"pnpm-workspace.yaml: `{inside}` is listed twice")
                seen.add(inside)
                continue
            if inside == "allowBuilds":
                denial = DENIED_BUILD.match(line)
                if not denial:
                    raise ValueError(f"pnpm-workspace.yaml: allowBuilds may only deny a "
                                     f"dependency's build script (`<package>: false`); {line!r} "
                                     "isn't one, and approving a build is a CI-configuration PR "
                                     "(T58)")
                name = next(group for group in denial.groups() if group is not None).rstrip(" ")
                if name in denied:
                    raise ValueError(f"pnpm-workspace.yaml: allowBuilds lists `{name}` twice")
                denied[name] = False
                continue
            if inside == "overrides":
                pin = PINNED_CHILD.match(line)
                if not pin:
                    raise ValueError("pnpm-workspace.yaml: overrides may only pin one parent's "
                                     "dependency to an exact release (`\"<parent>><child>\": 1.2.3`); "
                                     f"{line!r} isn't one, and any other form is a CI-configuration "
                                     "PR (T58)")
                if pin.group(1) in pinned:
                    raise ValueError(f"pnpm-workspace.yaml: overrides lists `{pin.group(1)}` twice")
                pinned[pin.group(1)] = pin.group(2)
                continue
            entry = PACKAGES_ENTRY.match(line) if inside == "packages" else None
            if not entry:
                raise ValueError(f"pnpm-workspace.yaml: can't read the line {line!r}")
            patterns.append(next(group for group in entry.groups() if group is not None))
        return patterns, denied, pinned

    def workspace_packages(self):
        """The directories pnpm-workspace.yaml lists that hold a package.json, sorted."""
        patterns, _, _ = self.workspace_settings()
        if not patterns:
            raise ValueError("pnpm-workspace.yaml lists no packages")
        found = set()
        for pattern in patterns:
            # pnpm matches these differently from glob.glob, so a package could be run that this
            # file doesn't see: refuse them rather than disagree.
            if pattern.startswith("!"):
                raise ValueError("pnpm-workspace.yaml: exclusions aren't supported here")
            if "**" in pattern:
                raise ValueError("pnpm-workspace.yaml: `**` isn't supported here")
            # Relative to the root, so a root path holding `[`, `*` or `?` isn't read as a pattern.
            for directory in glob.glob(pattern, root_dir=self.root):
                if any(os.path.isfile(self.path(directory, name))
                       for name in ("package.yaml", "package.json5")):
                    raise ValueError(f"{directory}: only package.json manifests are supported here")
                if os.path.isfile(self.path(directory, "package.json")):
                    found.add(os.path.normpath(directory))
        if not found:
            # Else every package step would pass empty, green, over a workspace that runs nothing.
            raise ValueError("pnpm-workspace.yaml's patterns match no package")
        return sorted(found)

    def own_names(self):
        """The names the root's package.json and each workspace package's give themselves."""
        names = set()
        for directory in ["", *self.workspace_packages()]:
            with open(self.path(directory, "package.json"), encoding="utf-8") as f:
                manifest = json.load(f)
            if isinstance(manifest, dict) and isinstance(manifest.get("name"), str):
                names.add(manifest["name"])
        return names

    def manifests(self):
        """(directory, package name or None, scripts) for each workspace package; none before the
        workspace's pnpm-workspace.yaml arrives (Stage 0's slice 3)."""
        if not os.path.isfile(self.path("pnpm-workspace.yaml")):
            return []
        result = []
        for directory in self.workspace_packages():
            with open(self.path(directory, "package.json"), encoding="utf-8") as f:
                manifest = json.load(f)
            if not isinstance(manifest, dict):
                raise ValueError(f"{directory}/package.json isn't a JSON object")
            scripts = manifest.get("scripts")
            if scripts is None:
                scripts = {}
            if not isinstance(scripts, dict):
                raise ValueError(f"{directory}/package.json: `scripts` isn't an object")
            result.append((directory, manifest.get("name"), scripts))
        return result

    def packages_with_script(self, script):
        return [directory for directory, _, scripts in self.manifests() if script in scripts]

    def workspace_missing(self, step):
        """None when the root workspace (package.json) is here; else the exit code of the step,
        which fails while REQUIRE_TARGETS is True (`absent`)."""
        (_, manifest, slice_name), = targets_of("install")
        if os.path.isfile(self.path(manifest)):
            return None
        return self.absent(step, f"the root workspace ({manifest})", slice_name)

    def packages_of(self, step):
        """The packages that have the step's script, or None and the code the step ends with."""
        (kind, script, slice_name), = targets_of(step)
        assert kind == "script", step
        missing = self.workspace_missing(step)
        if missing is not None:
            return None, missing
        problem = self.pnpm_settings_problem()
        if problem:
            print(f"ci: {step}: {problem}")
            return None, 1
        packages = self.packages_with_script(script)
        lacking = [d for d in REQUIRED_IN.get(step, ()) if d not in packages]
        if lacking and self.require_targets:
            print(f"ci: {step}: `{script}` is missing from " + ", ".join(lacking)
                  + " (every step needs its target, T58)")
            return None, 1
        if not packages:
            return None, self.absent(step, f"a workspace package's `{script}` script", slice_name)
        if lacking:
            print(f"ci: {step}: not yet in " + ", ".join(lacking) + f" ({slice_name})")
        print(f"ci: {step}: `{script}` in " + ", ".join(packages))
        return packages, 0

    def package_step(self, step, env=None, one_at_a_time=False):
        packages, code = self.packages_of(step)
        if packages is None:
            return code
        (_, script, _), = targets_of(step)
        # No --if-present: if pnpm finds no package with the script, it fails instead of passing.
        # pnpm's settings were checked above.
        command = ["pnpm", "-r"]
        if one_at_a_time:
            command.append("--workspace-concurrency=1")
        return self.shell.run(command + ["run", script], env=env)

    def test_files(self, step):
        """The step's own test files, by package: {directory: {file, …}}, from every test file in the repository,
        those a session hasn't committed yet too. Fails on one that no step runs."""
        code, out = self.shell.output(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"])
        if code != 0:
            raise ValueError(f"git can't list the repository's files: {out.strip()}")
        packages = [(directory, {name for name, _ in TESTS if targets_of(name)[0][1] in scripts})
                    for directory, _, scripts in self.manifests()]
        found, nobody = {}, []
        for file in sorted(set(out.split("\0"))):
            if not TEST_FILE.search(file) or not os.path.isfile(self.path(file)):
                continue
            directory, steps = max((p for p in packages if file.startswith(p[0] + "/")),
                                   key=lambda p: len(p[0]), default=("", set()))
            mine = next((name for name, where in TESTS
                         if name in steps and where.search(file[len(directory) + 1:])), None)
            if mine is None:
                nobody.append(file)
            elif mine == step:
                found.setdefault(directory, set()).add(file)
        if nobody:
            raise ValueError("no step of ci runs " + ", ".join(nobody))
        return found

    def not_the_same(self, step, package, named, files):
        """Why the test files a runner names aren't the package's in the repository, or None."""
        for names, what in ((files - named, "in the repository, and never run"),
                            (named - files, f"run, and not among {package}'s test files")):
            if names:
                return f"{step}: {what} (T58): " + ", ".join(sorted(names))
        return None

    def counted_step(self, step, env=None):
        """The step's script in each package that has it, one after the other, which must run every test file the
        package has and skip no test (T58). Every package runs, whatever became of the one before."""
        packages, code = self.packages_of(step)
        if packages is None:
            return code
        (_, script, _), = targets_of(step)
        try:
            files = self.test_files(step)
        except ValueError as error:
            print(f"ci: {step}: {error} (T58)")
            return 1
        failed = []
        for package in packages:
            folder = tempfile.mkdtemp(prefix="ci-tests-")
            try:
                report = os.path.join(folder, "report.json")
                code = self.shell.run(["pnpm", "--filter", f"./{package}", "--fail-if-no-match", "run", script,
                                       *self.report_to(step, report)], env=env)
                if code != 0:
                    failed.append(package)
                    continue
                try:
                    ran = self.part_tests(step, report)
                except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
                    print(f"ci: {step}: can't read which of {package}'s tests ran: {error!r}")
                    failed.append(package)
                    continue
            finally:
                shutil.rmtree(folder, ignore_errors=True)
            skipped = [name for name, did in ran if not did]
            problem = (f"{step}: skipped, not run (T58): " + ", ".join(skipped) if skipped else
                       self.not_the_same(step, package, {name for name, _ in ran}, files.get(package, set())))
            if problem:
                print(f"ci: {problem}")
                failed.append(package)
            else:
                print(f"ci: {step}: {package}: each of its {len(ran)} test files ran, whole")
        if failed:
            print(f"ci: {step}: failed in " + ", ".join(failed))
        return 1 if failed else 0

    def report_to(self, step, report):
        """What a step's script is given so that its runner says which tests ran, in this file: Jest's own words
        for the app's, else Vitest's, whose own reporters go once one is named."""
        if step == "app":
            return ["--json", f"--outputFile={report}"]
        on_github = ["--reporter=github-actions"] if self.environ.get("GITHUB_ACTIONS") == "true" else []
        return ["--reporter=default", *on_github, "--reporter=json", f"--outputFile.json={report}"]

    def part(self, step, package, part):
        """One part of a step's tests, of the number PARTS gives the package; then what it ran, for
        `verdict`, in the job's output `part`."""
        of = PARTS[step][package]
        (_, script, _), = targets_of(step)
        missing = self.workspace_missing(step)
        if missing is not None:
            return missing
        problem = self.pnpm_settings_problem()
        if problem:
            print(f"ci: {step}: {problem}")
            return 1
        scripts = {directory: found[script] for directory, _, found in self.manifests() if script in found}
        if sorted(scripts) != sorted(PARTS[step]):
            print(f"ci: {step}: `{script}` is in " + (", ".join(sorted(scripts)) or "no package")
                  + ", and PARTS in tools/ci/ci_steps.py names " + ", ".join(sorted(PARTS[step]))
                  + ": a package it doesn't name would never run in ci (T58)")
            return 1
        env = self.database_env() if step == "db-tests" else {}
        folder = tempfile.mkdtemp(prefix="ci-part-")
        try:
            listed, report = (os.path.join(folder, name) for name in ("listed.json", "report.json"))
            only = ["pnpm", "--filter", f"./{package}", "--fail-if-no-match"]
            shard = f"--shard={part}/{of}"
            if step == "web-smoke":
                every = only + ["exec", "playwright", "test", "--list", "--reporter=json"]
                run = only + ["run", script, shard, "--reporter=list,json"]
                envs = [{**env, "PLAYWRIGHT_JSON_OUTPUT_FILE": path} for path in (listed, report)]
            else:
                settings = VITEST_SCRIPT.match(scripts[package])
                if not settings:
                    print(f"ci: {step}: {package}'s `{script}` isn't `vitest run --config <file>`, so "
                          "its tests can't be listed to check the parts against")
                    return 1
                every = only + ["exec", "vitest", "list", "--filesOnly", f"--json={listed}",
                                "--config", settings.group(1)]
                run = only + ["run", script, shard, *self.report_to(step, report)]
                envs = [env, env]
            print(f"ci: {step}: part {part} of {of} of {package}'s `{script}`")
            for command, its_env in zip((every, run), envs):
                code = self.shell.run(command, env=its_env)
                if code != 0:
                    return code
            try:
                problem = self.not_the_same(step, package, self.listed_files(step, listed),
                                            self.test_files(step).get(package, set()))
                tests = [name for name, _ in self.part_tests(step, listed)]
                reported = self.part_tests(step, report)
            except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
                print(f"ci: {step}: can't read which tests there are and which ran: {error!r}")
                return 1
        finally:
            shutil.rmtree(folder, ignore_errors=True)
        if problem:
            print(f"ci: {problem}")
            return 1
        ran = [name for name, did in reported if did]
        if len(ran) != len(reported):
            print(f"ci: {step}: skipped, not run (T58): " + ", ".join(n for n, did in reported if not did))
            return 1
        for names, what in ((tests, "there are"), (ran, "ran in this part")):
            if len({key_of(name) for name in names}) != len(names):
                print(f"ci: {step}: two of the tests that {what} have one key")
                return 1
        if not ran or not set(ran) <= set(tests):
            print(f"ci: {step}: this part ran no test, or one that isn't among {package}'s {len(tests)}")
            return 1
        print(f"ci: {step}: part {part} of {of} ran {len(ran)} of {package}'s {len(tests)} "
              + ("tests" if step == "web-smoke" else "test files"))
        output = self.environ.get("GITHUB_OUTPUT")
        if output:
            with open(output, "a", encoding="utf-8") as f:
                f.write("part=" + json.dumps(
                    {"step": step, "package": package, "part": part, "of": of, "tests": len(tests),
                     "digest": digest_of(map(key_of, tests)), "ran": sorted(map(key_of, ran))},
                    separators=(",", ":")) + "\n")
        return 0

    def part_tests(self, step, path):
        """The tests a runner's JSON file holds, its list of every test or its report of a run, by name,
        and whether each ran. Vitest's are files, by their path in the repository, and a file ran if
        every test in it did (a list, unlike a report, is a JSON array)."""
        with open(path, encoding="utf-8") as f:
            document = json.load(f)
        if step == "web-smoke":
            return playwright_tests(document)
        files = [(entry["file"], False) for entry in document] if isinstance(document, list) else [
            (entry["name"], bool(entry["assertionResults"])
             and all(test["status"] == "passed" for test in entry["assertionResults"]))
            for entry in document["testResults"]]
        return [(self.from_root(file), ran) for file, ran in files]

    def listed_files(self, step, path):
        """The files that a runner's list of every test names, by their path in the repository."""
        if step != "web-smoke":
            return {name for name, _ in self.part_tests(step, path)}
        with open(path, encoding="utf-8") as f:
            document = json.load(f)
        return {self.from_root(os.path.join(document["config"]["rootDir"], file)) for file in playwright_files(document)}

    def from_root(self, file):
        return os.path.relpath(file, os.path.realpath(self.root))

    def present_targets(self):
        """The targets of TARGETS this tree has: (step, "", path) for each file, and
        (step, package name, script) for each workspace package that has a step's script."""
        manifests = self.manifests()
        # A script counts by its package's name, so each package needs a name of its own:
        # without one, or with another's, a package could lose a script unseen.
        named = {}
        for directory, name, _ in manifests:
            if not isinstance(name, str) or not name:
                raise ValueError(f"{directory}/package.json has no `name`")
            if name in named:
                raise ValueError(f"{named[name]} and {directory} are both named {name}")
            named[name] = directory
        present = set()
        for step, kind, target, _ in TARGETS:
            if kind == "file":
                if os.path.isfile(self.path(*target.split("/"))):
                    present.add((step, "", target))
                continue
            for _, name, scripts in manifests:
                if target in scripts:
                    present.add((step, name, target))
        return present

    def pnpm_settings_problem(self):
        """Why pnpm's settings can't be trusted to run the scripts as written, or None."""
        pnpmfiles = sorted(glob.glob(".pnpmfile*", root_dir=self.root))
        if pnpmfiles:
            return (f"{', '.join(pnpmfiles)} can change how scripts run; a pnpmfile is refused "
                    "here (T58)")
        try:
            patterns, denied, pinned = self.workspace_settings()
            ours = self.own_names()
        except (OSError, ValueError) as error:
            return str(error)
        for pin in pinned:
            if pin.split(">")[0] in ours:
                return (f"pnpm-workspace.yaml: overrides pins `{pin}`, a dependency of our own "
                        "package: change it in that package.json, where the lockfile holds it (T58)")
        # pnpm's own reading must be this check's, so no line means one thing here and another to
        # pnpm. `pnpm config get <setting> --json` prints `null` for a setting that isn't there.
        for setting, mine in (("packages", patterns), ("allowBuilds", denied or None),
                              ("overrides", pinned or None)):
            code, out = self.shell.output(["pnpm", "config", "get", setting, "--json"])
            try:
                theirs = json.loads(out) if code == 0 else None
            except ValueError:
                theirs = None
            if code != 0 or theirs != mine:
                return (f"pnpm reads pnpm-workspace.yaml's `{setting}` as {out.strip()!r}, and this "
                        f"check reads {json.dumps(mine)}: write the file so both read it the same")
        return None

    def pnpm(self, step, args, env=None):
        missing = self.workspace_missing(step)
        if missing is not None:
            return missing
        problem = self.pnpm_settings_problem()
        if problem:
            print(f"ci: {step}: {problem}")
            return 1
        return self.shell.run(["pnpm", *args], env=env)

    def root_script(self, script):
        return self.pnpm(script, ["run", script])

    def database_env(self):
        return {"DATABASE_URL": APP_URL, "DATABASE_ADMIN_URL": ADMIN_URL}

    def on_main(self):
        branch = self.environ.get("GITHUB_REF_NAME")
        if not branch:
            code, out = self.shell.output(["git", "rev-parse", "--abbrev-ref", "HEAD"])
            branch = out.strip() if code == 0 else ""
        return branch == "main"

    # Steps

    def node_problem(self):
        """Why the runner's Node or the repository's .nvmrc isn't toolchain.NODE_MAJOR, or the
        runner's is older than toolchain.NODE_VERSION; or None."""
        code, out = self.shell.output(["node", "--version"])
        found = re.fullmatch(r"v(\d+)\.(\d+)\.(\d+)", out.strip()) if code == 0 else None
        if not found or int(found.group(1)) != toolchain.NODE_MAJOR:
            return (f"the runner's node is {out.strip()!r}, not Node {toolchain.NODE_MAJOR} "
                    "(tools/ci/toolchain.py and the workflow disagree)")
        if tuple(map(int, found.groups())) < tuple(map(int, toolchain.NODE_VERSION.split("."))):
            return (f"the runner's node is {out.strip()!r}, older than {toolchain.NODE_VERSION} "
                    "(tools/ci/toolchain.py's NODE_VERSION)")
        if os.path.isfile(self.path(".nvmrc")):
            with open(self.path(".nvmrc"), encoding="utf-8") as f:
                pinned = f.read().strip()
            named = re.fullmatch(r"v?(\d+)(?:\.\d+){0,2}", pinned)
            if not named or int(named.group(1)) != toolchain.NODE_MAJOR:
                return (f".nvmrc names {pinned!r}, not Node {toolchain.NODE_MAJOR} "
                        "(tools/ci/toolchain.py's NODE_MAJOR)")
        return None

    def setup_pnpm(self):
        problem = self.node_problem()
        if problem:
            print(f"ci: setup-pnpm: {problem}")
            return 1
        missing = self.workspace_missing("setup-pnpm")
        if missing is not None:
            return missing
        with open(self.path("package.json"), encoding="utf-8") as f:
            manager = json.load(f).get("packageManager", "")
        match = PACKAGE_MANAGER.match(manager)
        if not match:
            print(f"ci: setup-pnpm: package.json's packageManager {manager!r} isn't pnpm@<x.y.z>")
            return 1
        version = match.group(1)
        here = (platform.system(), platform.machine())
        binary = PNPM_BINARIES.get(here)
        if binary is None:
            print(f"ci: setup-pnpm: pnpm's binary is taken for x86-64 Linux and arm64 macOS only, "
                  f"and this runner is {here[0]} {here[1]}")
            return 1
        with open(self.path("pnpm-lock.yaml"), encoding="utf-8") as f:
            try:
                digests = pnpm_digests(f.read(), version, binary)
            except ValueError as error:
                print(f"ci: setup-pnpm: {error}")
                return 1
        folder = tempfile.mkdtemp(prefix="pnpm-tarballs-")
        try:
            code = self.shell.run(["npm", "pack", "--loglevel=error", "--pack-destination", folder,
                                   *[f"{name}@{version}" for name in digests]])
            if code != 0:
                print("ci: setup-pnpm: npm pack failed")
                return code
            files = {}
            for name, digest in digests.items():
                path = os.path.join(folder, f"{name.lstrip('@').replace('/', '-')}-{version}.tgz")
                try:
                    with open(path, "rb") as f:
                        actual = hashlib.sha512(f.read()).digest()
                except OSError:
                    print(f"ci: setup-pnpm: npm pack wrote no {os.path.basename(path)}")
                    return 1
                if actual != digest:
                    print(f"ci: setup-pnpm: {name}@{version}'s tarball isn't the one pnpm-lock.yaml pins "
                          f"(sha512-{base64.b64encode(actual).decode()})")
                    return 1
                files[name] = path
            code = self.shell.run(["npm", "install", "--global", "--offline", *files.values()])
            if code != 0:
                return code
            problem = self.installed_pnpm_problem(files[binary], f"{binary}@{version}")
            if problem:
                print(f"ci: setup-pnpm: {problem}")
                return 1
            return 0
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def installed_pnpm_problem(self, tarball, package):
        """None when the `pnpm` on PATH, which every later pnpm step runs, is byte for byte the
        `package/pnpm` of the binary's checked tarball; else what's wrong. The wrapper's install
        script hard-links (or copies) that binary over the wrapper's `pnpm`, a placeholder with no
        shebang, so an npm that skips install scripts (npm 12 blocks them unless allowed) leaves
        the placeholder. `Shell.run` then skips the placeholder for any later pnpm on PATH, which
        would run unchecked, and fails with "Exec format error" only when there is none; a shell
        runs the placeholder as a script, whose `node bin/pnpm.mjs` runs the binary of an installed
        `@pnpm/exe.*` package (here the one npm installed from the checked tarball) or, with none
        installed, downloads one. Another pnpm earlier on PATH would also run unchecked (Tadayo PRs
        #156 and #168, their reviews)."""
        try:
            with tarfile.open(tarball, "r:gz") as tar:
                member = tar.extractfile("package/pnpm")
                if member is None:
                    raise KeyError("package/pnpm")
                expected = file_digest(member)
        except KeyError:
            return f"{package}'s checked tarball holds no package/pnpm"
        except (OSError, tarfile.TarError) as error:
            return f"{package}'s checked tarball can't be read: {error}"
        if not self.environ.get("PATH"):
            return "PATH is empty or unset, so which pnpm the later steps run can't be checked"
        found = shutil.which("pnpm", path=self.environ["PATH"])
        if found is None:
            return "npm's install left no pnpm on PATH"
        real = os.path.realpath(found)
        try:
            with open(real, "rb") as f:
                actual = file_digest(f)
        except OSError as error:
            return f"the pnpm on PATH ({found}) can't be read: {error}"
        if actual != expected:
            where = found if real == found else f"{found}, which is {real}"
            return (f"the pnpm on PATH ({where}) isn't the binary in {package}'s "
                    "checked tarball: npm may have skipped the wrapper's install script, which "
                    "puts that binary in place of `pnpm` (npm 12 blocks install scripts unless "
                    "they're allowed), or another pnpm comes first on PATH")
        return None

    def install(self):
        return self.pnpm("install", ["install", "--frozen-lockfile"])

    def audit_report(self, args):
        """(pnpm audit's counts by severity, its advisories' lines) for `pnpm audit <args> --json`,
        or (None, why) when it gives no report this reads: it took too long, it isn't JSON, or a
        count or an advisory isn't where pnpm 12 puts it. The counts are pnpm's metadata, which
        an ignore setting leaves whole, as it leaves out only the advisory's entry (Tadayo, 2026-11-28)."""
        cmd = ["pnpm", "audit", *args, f"--registry={AUDIT_REGISTRY}", "--json"]
        code, out = self.shell.report(cmd, AUDIT_SECONDS)
        if code is None:
            return None, f"`{' '.join(cmd)}` gave no answer in {AUDIT_SECONDS} seconds"
        if not out.strip():
            # pnpm 12.16.1 says a registry's bad answer (ERR_PNPM_AUDIT_BAD_RESPONSE) on standard
            # error alone, which the log shows just above, and prints no report (Tadayo's reading,
            # 2026-11-28; Mon Bro pins 12.26.0, and slice 3's audit runs it for real).
            return None, (f"`{' '.join(cmd)}` printed no report (exit {code}): pnpm's own error, "
                          "if it gave one, is just above")
        try:
            report = json.loads(out)
        except ValueError:
            report = None
        error = report.get("error") if isinstance(report, dict) else None
        if isinstance(error, dict):
            return None, (f"`{' '.join(cmd)}` failed (exit {code}): pnpm's error "
                          f"{str(error.get('code'))!r}")
        if not isinstance(report, dict):
            report = {}
        metadata = report.get("metadata")
        counts = metadata.get("vulnerabilities") if isinstance(metadata, dict) else None
        advisories = report.get("advisories")
        if (not isinstance(counts, dict) or not isinstance(advisories, dict)
                or any(type(counts.get(severity)) is not int or counts[severity] < 0
                       for severity in SEVERITIES)):
            return None, (f"`{' '.join(cmd)}` (exit {code}) gave no report this step reads: "
                          "it needs metadata.vulnerabilities, a count for each severity, and "
                          "advisories")
        listed = {severity: 0 for severity in SEVERITIES}
        lines = []
        for advisory in advisories.values():
            severity = advisory.get("severity") if isinstance(advisory, dict) else None
            if severity not in SEVERITIES:
                return None, (f"`{' '.join(cmd)}` lists an advisory whose severity "
                              f"{str(severity)!r} isn't one of {', '.join(SEVERITIES)}")
            listed[severity] += 1
            words = (f"{severity} {advisory.get('github_advisory_id') or advisory.get('id')} "
                     f"{advisory.get('module_name')}: {advisory.get('title')}")
            lines.append((SEVERITIES.index(severity), "  " + " ".join(words.split())))
        # A count is pnpm's or the list's, whichever is higher, so neither can hide an advisory.
        return ({severity: max(counts[severity], listed[severity]) for severity in SEVERITIES},
                [line for _, line in sorted(lines, key=lambda pair: -pair[0])])

    @staticmethod
    def counted(counts):
        return ", ".join(f"{counts[severity]} {severity}" for severity in reversed(SEVERITIES))

    def audit(self):
        missing = self.workspace_missing("audit")
        if missing is not None:
            return missing
        problem = self.pnpm_settings_problem()
        if problem:
            print(f"ci: audit: {problem}")
            return 1
        production, said = self.audit_report(["--prod"])
        if production is None:
            print(f"ci: audit: {said}, so the production dependencies are unchecked")
            return 1
        # The whole tree, for the log only: dev tools' advisories never reach the image
        # (the API's image installs with `--prod`, Stage 0's slice 8a), so they are printed, not failed on.
        everything, whole = self.audit_report([])
        if everything is None:
            print(f"ci: audit: the whole tree: {whole}; printed only, so the step goes on")
        else:
            print(f"ci: audit: the whole tree, dev tools' included, printed and not failed on: "
                  f"{self.counted(everything)}")
            for line in whole:
                print(line)
        print(f"ci: audit: the production dependencies: {self.counted(production)}")
        for line in said:
            print(line)
        failing = sum(production[severity] for severity in FAILING_SEVERITIES)
        if failing:
            print(f"ci: audit: failed: {failing} high or critical advisory(ies) in the production "
                  "dependencies, which the image installs: update them (pnpm-lock.yaml); one with "
                  "no fixed version yet is the founder's call (docs/LIMITATIONS.md)")
            return 1
        print("ci: audit: passed: no high or critical advisory in a production dependency")
        return 0

    def lint(self):
        return self.root_script("lint")

    def typecheck(self):
        return self.root_script("typecheck")

    def format(self):
        return self.root_script("format:check")

    def copy_lint(self):
        return self.root_script("lint:copy")

    def openapi(self):
        return self.package_step("openapi")

    def unit(self):
        return self.counted_step("unit")

    def web(self):
        return self.package_step("web")

    def db_check(self):
        code, out = self.shell.output(
            ["psql", ADMIN_URL, "-v", "ON_ERROR_STOP=1", "-tAc", VERSIONS_SQL])
        if code != 0:
            print(f"ci: db-check: the Postgres service didn't answer: {out.strip()}")
            return 1
        version, _, vector = out.strip().partition(" ")
        if not version.isdigit() or int(version) // 10000 != toolchain.POSTGRES_MAJOR:
            print(f"ci: db-check: the service runs Postgres {version}, not "
                  f"{toolchain.POSTGRES_MAJOR} (tools/ci/toolchain.py and ci.yml disagree)")
            return 1
        if vector != toolchain.VECTOR_VERSION:
            print(f"ci: db-check: the service offers vector {vector or 'none'}, not "
                  f"{toolchain.VECTOR_VERSION} (tools/ci/toolchain.py and ci.yml disagree)")
            return 1
        print(f"ci: db-check: Postgres {version}, vector {vector}")
        return 0

    def db_bootstrap(self):
        # Supabase's roles and its `postgres` on every run (ADR-020), so Postgres 17 runs this
        # before db/bootstrap.sql exists.
        code = self.shell.run(["psql", ADMIN_URL, "-v", "ON_ERROR_STOP=1", "-c", SUPABASE_SQL])
        if code != 0:
            return code
        code, out = self.shell.output(
            ["psql", BOOTSTRAP_URL, "-v", "ON_ERROR_STOP=1", "-tAc", NOT_SUPERUSER_SQL])
        if code != 0 or out.strip() != "f":
            print("ci: db-bootstrap: `postgres` must answer and not be a superuser, as on Supabase "
                  f"(ADR-020); it answered: {out.strip()!r}")
            return 1
        print("ci: db-bootstrap: `postgres` is made as Supabase makes it, not a superuser")
        code = self.shell.run(["psql", ADMIN_URL, "-v", "ON_ERROR_STOP=1", "-c", VECTOR_SQL])
        if code != 0:
            return code
        print(f"ci: db-bootstrap: vector {toolchain.VECTOR_VERSION} in the schema `extensions`")
        (_, bootstrap, slice_name), = targets_of("db-bootstrap")
        if not os.path.isfile(self.path(*bootstrap.split("/"))):
            return self.absent("db-bootstrap", bootstrap, slice_name)
        code = self.shell.run(["psql", BOOTSTRAP_URL, "-v", "ON_ERROR_STOP=1",
                               "-v", f"app_password={APP_PASSWORD}", "-f", bootstrap])
        if code != 0:
            return code
        return self.shell.run(["psql", BOOTSTRAP_URL, "-v", "ON_ERROR_STOP=1", "-c", APP_VECTOR_SQL])

    def db_tests(self):
        return self.package_step("db-tests", env=self.database_env(), one_at_a_time=True)

    def privacy(self):
        return self.counted_step("privacy", env=self.database_env())

    def tools_tests(self):
        tests = sorted(glob.glob(os.path.join("tools", "ci", "*_test.py"), root_dir=self.root))
        if not tests:
            print("ci: tools-tests: no tools/ci/*_test.py found")
            return 1
        # unittest exits 5 when a file runs no test, so a file that forgets unittest.main() or
        # holds pytest-style functions fails instead of passing empty. -I and discover with
        # tools/ci as the top level keep the root off the path, so neither a root unittest.py
        # nor a tools/__init__.py (outside guard 1's paths) can stand in for the tests.
        ci_dir = os.path.join("tools", "ci")
        failed = [t for t in tests
                  if self.shell.run([sys.executable, "-I", "-m", "unittest", "discover", "-s",
                                     ci_dir, "-t", ci_dir, "-p", os.path.basename(t)]) != 0]
        for test in failed:
            print(f"ci: tools-tests: {test} failed")
        return 1 if failed else 0

    def app(self):
        return self.counted_step("app")

    def web_smoke(self):
        return self.package_step("web-smoke")

    def guards(self):
        if self.on_main():
            print("ci: guards: skipped on main")
            return 0
        guard_1 = self.shell.run([sys.executable, "tools/ci/ci_config_guard.py"])
        guard_2 = self.shell.run([sys.executable, "tools/ci/journal_check.py", "--branch"])
        ratchet = self.shell.run([sys.executable, "tools/ci/ci_steps.py", "ratchet"])
        guard_3 = self.shell.run([sys.executable, "tools/ci/log_numbers.py"])
        return 1 if guard_1 or guard_2 or ratchet or guard_3 else 0

    def ratchet(self):
        code, out = self.shell.output(["git", "merge-base", "origin/main", "HEAD"])
        base = out.strip()
        if code != 0 or not re.fullmatch(r"[0-9a-f]{40,64}", base):
            print("ci: ratchet: can't find where this branch left origin/main "
                  "(fetch it with full history)")
            return 1
        scratch = tempfile.mkdtemp(prefix="ci-ratchet-")
        tree = os.path.join(scratch, "base")
        try:
            code, out = self.shell.output(["git", "worktree", "add", "--detach", tree, base])
            if code != 0:
                print(f"ci: ratchet: can't check out {base[:12]}: {out.strip()}")
                return 1
            try:
                before = Steps(tree, self.shell).present_targets()
                now = self.present_targets()
            except (OSError, ValueError) as error:
                print(f"ci: ratchet: can't read the targets: {error}")
                return 1
        finally:
            self.shell.output(["git", "worktree", "remove", "--force", tree])
            shutil.rmtree(scratch, ignore_errors=True)
        lost = sorted(before - now - RETIRED_TARGETS)
        for target in lost:
            print(f"ci: ratchet: {describe(target)} is on main at {base[:12]} but not on this "
                  "branch (T58). To retire it on purpose, add it to RETIRED_TARGETS in "
                  "tools/ci/ci_steps.py, in a CI-configuration PR of its own")
        if lost:
            return 1
        print(f"ci: ratchet: passed: each of the {len(before)} target(s) on main at {base[:12]} is "
              f"still here or retired ({len(now)} here)")
        return 0

    def verdict(self):
        try:
            needs = json.loads(self.environ.get("NEEDS", ""))
        except ValueError:
            print("ci: verdict: NEEDS isn't the workflow's toJSON(needs)")
            return 1
        if not isinstance(needs, dict) or not needs:
            print("ci: verdict: no jobs to judge")
            return 1
        bad = {job: (info or {}).get("result") for job, info in needs.items()
               if (info or {}).get("result") != "success"}
        for job, result in sorted(bad.items()):
            print(f"ci: verdict: {job} {result}")
        if bad:
            return 1
        problems = self.parts_problems([(info.get("outputs") or {}).get("part") for info in needs.values()])
        for problem in problems:
            print(f"ci: verdict: {problem}")
        if problems:
            return 1
        print("ci: verdict: every job succeeded: " + ", ".join(sorted(needs)))
        return 0

    @staticmethod
    def parts_problems(outputs, wanted=None):
        """What keeps the jobs' `part` outputs from being every part of PARTS, each once, that together
        ran every test once. The `web` workflow, which runs only the touched apps' parts, names them in
        `wanted` (tools/ci/web_evidence.py)."""
        wanted = PARTS if wanted is None else wanted
        problems, found = [], {}
        for text in outputs:
            if not text:
                continue  # a job that runs no part
            try:
                part = json.loads(text)
                where = (part["step"], part["package"])
                if where[1] not in wanted.get(where[0], {}):
                    raise ValueError("no such part")
                if not all(KEY.fullmatch(key) for key in part["ran"]):
                    raise ValueError("a test's key")
                found.setdefault(where, []).append(
                    (part["part"], part["of"], part["tests"], part["digest"], part["ran"]))
            except (ValueError, KeyError, TypeError) as error:
                problems.append(f"can't read a job's part ({error!r})")
        for step, packages in wanted.items():
            for package, of in packages.items():
                parts = found.get((step, package), [])
                name = f"{package}'s {step}"
                if sorted((part, total) for part, total, *_ in parts) != [(n, of) for n in range(1, of + 1)]:
                    problems.append(f"{name}: not each of its {of} part(s) once")
                    continue
                ran = [key for *_, keys in parts for key in keys]
                (tests, digest), *others = {(tests, digest) for _, _, tests, digest, _ in parts}
                if others:
                    problems.append(f"{name}: its parts don't agree on which tests there are")
                elif len(ran) != tests or digest_of(ran) != digest:
                    problems.append(f"{name}: its parts ran {len(ran)} test(s) ({len(set(ran))} different) "
                                    f"of {tests}, not each one once (T58)")
                else:
                    print(f"ci: verdict: {name}: {of} part(s) ran each of its {tests} once")
        return problems


STEPS = {
    "setup-pnpm": Steps.setup_pnpm, "install": Steps.install, "audit": Steps.audit,
    "lint": Steps.lint, "typecheck": Steps.typecheck, "format": Steps.format,
    "copy-lint": Steps.copy_lint,
    "openapi": Steps.openapi, "unit": Steps.unit, "web": Steps.web, "db-check": Steps.db_check,
    "db-bootstrap": Steps.db_bootstrap, "db-tests": Steps.db_tests, "privacy": Steps.privacy,
    "tools-tests": Steps.tools_tests, "app": Steps.app, "web-smoke": Steps.web_smoke,
    "guards": Steps.guards,
    "ratchet": Steps.ratchet, "verdict": Steps.verdict,
}


def main(argv):
    steps = Steps(os.path.dirname(os.path.dirname(HERE)), Shell(os.path.dirname(os.path.dirname(HERE))))
    if len(argv) == 2 and argv[1] in STEPS:
        return STEPS[argv[1]](steps)
    if len(argv) == 4 and argv[3] in map(str, range(1, PARTS.get(argv[1], {}).get(argv[2], 0) + 1)):
        return steps.part(argv[1], argv[2], int(argv[3]))
    print("usage: python3 tools/ci/ci_steps.py <step> [<package> <part>]\nsteps: " + ", ".join(STEPS)
          + "\nin parts: " + "; ".join(f"{step} {package} 1 to {of}" for step, packages in PARTS.items()
                                       for package, of in packages.items()))
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
