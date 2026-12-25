#!/usr/bin/env python3
"""The `app` and `app-preview` workflows' logic (docs/TECH-DESIGN.md sections 2 and 10;
docs/plans/stage-0.md, slice 7): the app's Lab on Android's emulator, screenshotted, on `evidence`;
and each branch as an EAS Update, with its Expo Go link.

  python3 tools/ci/app_steps.py gate
  python3 tools/ci/app_steps.py kvm
  python3 tools/ci/app_steps.py maestro --dest DIR
  python3 tools/ci/app_steps.py build --out DIR [--retry-mirror]
  python3 tools/ci/app_steps.py shoot --apk FILE --out DIR --display {390,320,390-200} --part {1,2}
  python3 tools/ci/app_steps.py sheets --folder DIR
  python3 tools/ci/app_steps.py publish --source DIR
  python3 tools/ci/app_steps.py eas-cli --dest DIR
  python3 tools/ci/app_steps.py preview --eas DIR --out DIR
  python3 tools/ci/app_steps.py publish-preview --source DIR

`app` (pushes that change the app, the packages it ships, its references, the workspace's root files
or the scripts it runs, TRIGGERS, and by hand):
- `gate` says whether the branch has the app (apps/mobile/package.json). Without it, the other
  jobs are skipped while neither `main` nor this branch has ever had it, and the gate fails once
  either has (T58).
- `kvm` fails plainly when the runner has no hardware acceleration for the emulator
  (docs/LIMITATIONS.md), and lets the runner's user open /dev/kvm.
- `maestro` installs Maestro's CLI at MAESTRO_VERSION, checking its SHA-256; a download refused for a
  moment or cut off is asked for again (`download`).
- `build` runs `expo prebuild --platform android` and a Gradle release build of the same code, a
  standalone APK (signed with the debug key that prebuild's template gives release builds; for
  the emulator's ABI only, so a phone refuses it). app.yml's `build` job makes it once and hands
  it to the emulators' jobs (ADR-075). With `--retry-mirror`, which that job alone passes, a
  build that failed to download something is tried once more from Google's copy of Maven Central
  (`gradle`; ADR-034). Every other build reads Central itself, once: app-release's APK among them
  (tools/ci/app_release_steps.py), which calls `gradle` without it.
- `shoot`, inside the emulator: installs the APK, asks the app for its Lab's states (the mobile
  package's `lab:states` script, which prints a JSON list of `{"id": ..., "reference": ...}`), and
  at the display `--display` names (one of VARIANTS: 390 points, 320 points, 390 with 200 % text)
  has Maestro open each state of the Lab's part `--part` names (PARTS of them, `part_of`; app.yml
  gives each part of each display a job and an emulator of its own) at `<scheme>://lab/<id>`, wait
  for the element whose testID is `lab-ready-<id>`, and take a screenshot,
  `shots/<id>-<variant>.png`, kept only when whole (`whole_png`); when Maestro stops at a display
  with states unshot, one more flow of those alone, then others of what is
  still unshot while each gets further, at most MORE_FLOWS after the first, in the time the
  display left unused (`again`). The status bar is in Android's demo mode (DEMO), its clock alone
  showing, set once SystemUI's first-start clear of its settings is over
  (`settle`), so that a state that didn't change can make the same file byte for byte, which
  `evidence` stores once.
- `sheets`: labelled contact sheets, one per screen (a state's id up to its first "-", `family`)
  and display, `contact-<screen>-<variant>.jpg`, cut into pages under 24 000 pixels when one would
  be taller (`-p<n>`, tools/ci/web_evidence.py `pages`); and each state's 390 screenshot beside its
  `reference` (a render or final frame under design/reference/), with ImageMagick. When the other
  screens' screenshots repeat byte for byte, a run that changes one screen changes only its sheets.
- `publish`, the one job that may write: checks the folder, writes the README, and puts it under
  `<branch>/<short-sha>/app/` on `evidence`, keeping an `expo-go.md` that `app-preview` put there.

`app-preview` (by hand, on a branch; GitHub environment `preview`, which holds EXPO_TOKEN):
- `eas-cli` installs EAS CLI from tools/ci/eas-cli/'s lockfile, every package pinned by integrity,
  without the token and running no install script.
- `preview` refuses a dynamic app config (`app.config*`), checks that the app's runtime version is
  Expo Go's (`exposdk:<sdk>`, the runtime version policy `sdkVersion`), links the EAS project (`eas
  init`, which creates it under the token's account the first time), publishes the branch as an
  EAS Update for Android and iOS, writes the Expo Go link,
  `exp://u.expo.dev/<project-id>/group/<group-id>`, with a link to its QR code, to the run's
  summary, and hands the ids to the next job in `preview.json`. Expo Go opens it only for the
  account that owns the project (docs/LIMITATIONS.md). This step runs the branch's code (its
  config plugins, Metro and Babel) with the token: run the workflow only on a branch you trust.
- `publish-preview` checks those ids and writes `expo-go.md` from them under
  `<branch>/<short-sha>/app/` on `evidence`.

The token for `evidence` is the publish jobs' own GITHUB_TOKEN (tools/ci/web_evidence.py `push`).

Tests: python3 tools/ci/app_steps_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import argparse
import glob
import hashlib
import http.client
import json
import os
import re
import shutil
import socket
import ssl
import stat
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from xml.etree import ElementTree

import web_evidence as evidence

APP = "apps/mobile"
# A change under these paths can change the app's screenshots; app.yml's trigger lists them, in this
# order.
# What the app's build reads: its folder, the shared packages it ships, the workspace's root files and
# lockfile, and the scripts the workflow runs (as web.yml lists its own). Not packages/contracts, which
# the app reads for its types and its tests alone, nor design/reference, which nothing the app ships
# reads: its frames only go beside the screenshots, and the slice that builds from a frame changes the
# app (`test_the_app_ships_only_packages_that_start_its_run`,
# `test_the_app_ships_nothing_of_the_design_references`). Of the 60 runs on `main` from 23 to 25
# December 2026, the contract and the inventory's text started 33 that could change no screenshot,
# three machines for 35 minutes each (ADR-075).
TRIGGERS = (f"{APP}/**", "packages/design-tokens/**", "packages/domain/**", "package.json",
            "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.base.json", ".nvmrc", ".github/workflows/app.yml",
            "tools/ci/app_steps.py", "tools/ci/gradle-mirror.init.gradle", "tools/ci/web_evidence.py",
            "tools/ci/ci_steps.py", "tools/ci/toolchain.py")
# Each display, as the emulator is told: `wm size`, `wm density` and the system's font scale.
# At density 480 (3 pixels a point), 1170 pixels are 390 points and 960 are 320.
VARIANTS = {
    "390": ("1170x2532", "480", "1.0"),
    "320": ("960x1704", "480", "1.0"),
    "390-200": ("1170x2532", "480", "2.0"),
}
MAESTRO_VERSION = "2.13.0"
MAESTRO_URL = f"https://github.com/mobile-dev-inc/maestro/releases/download/cli-{MAESTRO_VERSION}/maestro.zip"
MAESTRO_SHA256 = "ccc536679ed35e3a84b7e9e5c364f2371204c291fb331fec8c00e3e496dda5ff"
EAS_CLI_VERSION = "28.2.0"
# Letters, digits, "-" and "_": no character Maestro would read as a regular expression in `id:`.
STATE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,99}")
REFERENCE = re.compile(r"design/reference/(?:[A-Za-z0-9][A-Za-z0-9 ._-]*/)*[A-Za-z0-9][A-Za-z0-9 ._-]*\.(png|jpe?g)")
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
SCHEME = re.compile(r"[a-z][a-z0-9+.-]*")
PACKAGE = re.compile(r"[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+")
# The app's name as Android shows it, quoted into a Maestro pattern: no backslash or quote.
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9 '.-]{0,59}")
SHOT = re.compile(rf"({STATE.pattern})-({'|'.join(re.escape(v) for v in sorted(VARIANTS, key=len, reverse=True))})\.png")
# A screen's sheet at a display: `contact-<screen>-<variant>.jpg`, or its pages (`-p1`, `-p2`, ...).
FAMILY = re.compile(r"[A-Za-z0-9][A-Za-z0-9_]*")
SHEET = re.compile(rf"contact-({FAMILY.pattern})-({'|'.join(re.escape(v) for v in sorted(VARIANTS, key=len, reverse=True))})"
                   r"(?:-p([1-9][0-9]?))?\.jpg")
SHEET_WIDTH, SHEET_COLUMNS = 390, 6
BESIDE = re.compile(rf"beside-({STATE.pattern})\.jpg")
PREVIEW = "expo-go.md"
# What the update job hands to the publishing job: ids only; the Markdown is written by publish.
PREVIEW_DATA = "preview.json"
MAX_PREVIEW_BYTES = 4 * 1024
RUNTIME = re.compile(r"exposdk:[0-9]+\.0\.0")
# Time limits, each below its step's, so a command that hangs is stopped with its output in the
# log and the diagnosis runs (docs/LIMITATIONS.md: sessions read logs only). On GitHub's runners,
# every green `app` run of 2026-12-16 (16 runs, 48 displays of 273 to 297 states; docs/LIMITATIONS.md,
# 2026-12-16, Maestro's speed), Maestro opens a display's first state 16 to 39 s after it starts,
# then takes 1.4 to 2.4 s a state on average (9.4 s at most); a display gets 90 s and 3.85 s a
# state, 1.6 times the slowest display's average, the rule 2026-12-10's measure set from one run
# (it gave 4.5 s from 2.8); one day's runs differ that much at the same display (1.7 to 2.4 s at
# 390 points), so a new measure takes every comparable run. Taken again on 2026-12-24 (40 runs, 120
# displays of 488 to 492 states; docs/LIMITATIONS.md), it holds: 1.5 to 2.4 s a state in one flow,
# 2.6 with the flows after a dropout, and the slowest display used two thirds of its time. Each
# display's states are cut into PARTS, each with a job and an emulator of its own (app.yml's
# `shots`; one job a display until 580 states filled its hour, ADR-075): MAX_STATES, about the most
# the emulator step's timeout holds at PARTS, keeps `settle` and one part inside it
# (`test_the_emulator_step_has_time_for_the_largest_lab`), and MORE_FLOWS's flows of 70 states
# cover a part. A screenshot is 85 to 260 KB (169 KB on average): 1 000 states make 3 000 of them,
# about 500 MB, but a state that didn't change since an earlier run can make the same file (DEMO),
# which `evidence` holds once, when nothing else on the screen moves
# (docs/LIMITATIONS.md, 2026-12-11: scroll bars and the emulator's anti-aliasing still do).
MAX_STATES = 1000
PARTS = 2
DISPLAY_START, PER_STATE = 90, 3.85
ADB_TIMEOUT, INSTALL_TIMEOUT, TOOL_TIMEOUT, DIAGNOSE_TIMEOUT = 30, 180, 120, 30
GRADLE_TIMEOUT = 40 * 60
RETRY_ROOM = 15 * 60  # a whole build took 10 to 14 minutes on GitHub's runners
# Maestro's, Expo CLI's and EAS CLI's own analytics, off (T63).
QUIET = {"MAESTRO_CLI_NO_ANALYTICS": "1", "EXPO_NO_TELEMETRY": "1", "DISABLE_EAS_ANALYTICS": "1"}


def display_timeout(states):
    return DISPLAY_START + PER_STATE * states


def say(text):
    print(f"app-steps: {text}", flush=True)


class StepError(Exception):
    """A step that can't go on, with what to do about it."""


# ---- gate -------------------------------------------------------------------------------------

def has_app(root="."):
    return os.path.isfile(os.path.join(root, APP, "package.json"))


def app_history(cwd=None, git=evidence.git):
    """Whether the app has ever been on main or on this branch. Path-limited history reads trees
    only, so the gate's blobless checkout answers without fetching anything; any doubt fails."""
    if git("rev-parse", "--verify", "-q", "origin/main^{commit}", cwd=cwd, check=False).returncode != 0:
        raise StepError("this checkout has no origin/main: the gate needs main's history (fetch-depth 0)")
    result = git("log", "-1", "--format=%H", "--no-renames", "HEAD", "origin/main", "--",
                 f"{APP}/package.json", cwd=cwd, check=False)
    if result.returncode != 0:
        raise StepError(f"git couldn't read {APP}'s history: {result.stderr.strip()[:300]}")
    return bool(result.stdout.strip())


def gate(root=".", history=app_history):
    """True to run the app's jobs. False to skip them while the app has never been on main or on
    this branch. StepError once it has been and isn't here (T58): a branch behind a main that has
    it, a branch that deletes it, or main after a merge that did."""
    if has_app(root):
        say(f"{APP} is here: building and shooting it")
        return True
    if history(root):
        raise StepError(f"{APP} isn't here, but main or this branch has had it: merge main, or bring the app "
                        "back (T58)")
    say(f"no {APP} on this branch, and never on main: nothing to shoot")
    return False


# ---- the app's own facts ----------------------------------------------------------------------

def app_config(run=subprocess.run):
    """The app's public Expo config, as Expo resolves it (`expo config --json`)."""
    result = run(["pnpm", "--dir", APP, "exec", "expo", "config", "--json", "--type", "public"],
                 capture_output=True, text=True, timeout=TOOL_TIMEOUT)
    if result.returncode != 0:
        raise StepError(f"expo config failed: {result.stderr.strip()[-2000:]}")
    try:
        config = json.loads(result.stdout)
    except ValueError as error:
        raise StepError(f"expo config printed no JSON: {error}") from None
    if not isinstance(config, dict):
        raise StepError("expo config printed something other than an object")
    return config


def app_name(config):
    name = config.get("name")
    if not isinstance(name, str) or not NAME.fullmatch(name):
        raise StepError(f"the app config's name isn't one the steps can quote: {name!r}")
    return name


def android_facts(config):
    """The Android package and the deep-link scheme the Lab opens with."""
    package = (config.get("android") or {}).get("package")
    scheme = config.get("scheme")
    if isinstance(scheme, list):
        scheme = scheme[0] if scheme else None
    if not isinstance(package, str) or not PACKAGE.fullmatch(package):
        raise StepError("the app config has no android.package")
    if not isinstance(scheme, str) or not SCHEME.fullmatch(scheme):
        raise StepError("the app config has no scheme for the Lab's links")
    return package, scheme


def parse_states(text, root="."):
    """The Lab's states from `lab:states`'s output, refusing anything the steps can't use safely."""
    try:
        items = json.loads(text)
    except ValueError as error:
        raise StepError(f"lab:states printed no JSON: {error}") from None
    if not isinstance(items, list) or not items:
        raise StepError("lab:states printed no state")
    if len(items) > MAX_STATES:
        raise StepError(f"lab:states printed {len(items)} states, more than {MAX_STATES}")
    states, seen, screens = [], set(), {}
    for item in items:
        if not isinstance(item, dict) or set(item) - {"id", "reference"}:
            raise StepError(f"a state is an object with an id and, if any, a reference: {item!r}")
        state, reference = item.get("id"), item.get("reference")
        if not isinstance(state, str) or not STATE.fullmatch(state):
            raise StepError(f"not a state id: {state!r}")
        if state.lower() in seen:
            raise StepError(f"the state {state} is listed twice")
        seen.add(state.lower())
        screen = family(state)
        if screens.setdefault(screen.lower(), screen) != screen:
            # Their sheets' names would differ only in case.
            raise StepError(f"the screens {screens[screen.lower()]} and {screen} differ only in case")
        if reference is not None:
            if not isinstance(reference, str) or not REFERENCE.fullmatch(reference) or ".." in reference:
                raise StepError(f"{state}'s reference isn't an image under design/reference/: {reference!r}")
            path = os.path.join(root, reference)
            if not os.path.isfile(path) or os.path.islink(path):
                raise StepError(f"{state}'s reference isn't in the repository: {reference}")
        states.append({"id": state, "reference": reference})
    return states


def part_of(states, part, parts=PARTS):
    """Part `part` (from 1) of the Lab's states cut into `parts` runs of neighbours, as even as they
    go: every state in one part and one alone."""
    if not 1 <= part <= parts:
        raise StepError(f"no part {part} of {parts}")
    return states[(part - 1) * len(states) // parts:part * len(states) // parts]


def lab_states(run=subprocess.run):
    result = run(["pnpm", "--dir", APP, "run", "--silent", "lab:states"], capture_output=True, text=True,
                 timeout=TOOL_TIMEOUT)
    if result.returncode != 0:
        raise StepError(f"the app's lab:states script failed: {result.stderr.strip()[-2000:]}")
    return parse_states(result.stdout)


# ---- kvm, maestro, build ----------------------------------------------------------------------

KVM_RULE = 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"\n'


def kvm(device="/dev/kvm", run=subprocess.run, can_open=lambda path: os.access(path, os.R_OK | os.W_OK),
        attempts=10, wait=time.sleep):
    """Lets the runner's user open the emulator's hardware acceleration. udev applies the rule
    after `trigger` returns, so the step waits for its queue, then looks again for a few seconds."""
    if not os.path.exists(device):
        raise StepError(f"no {device}: this runner has no hardware acceleration for Android's emulator")
    run(["sudo", "tee", "/etc/udev/rules.d/99-kvm4all.rules"], input=KVM_RULE, text=True,
        stdout=subprocess.DEVNULL, check=True)
    run(["sudo", "udevadm", "control", "--reload-rules"], check=True)
    run(["sudo", "udevadm", "trigger", "--name-match=kvm"], check=True)
    run(["sudo", "udevadm", "settle", "--timeout=30"], check=True)
    for attempt in range(attempts):
        if can_open(device):
            say(f"{device} is ready")
            return
        if attempt + 1 < attempts:
            wait(1)
    raise StepError(f"{device} is there but this user can't open it, {attempts} s after udev settled")


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def safe_extract(archive, dest):
    """Unzips into dest, refusing any member that would land outside it or is a link."""
    root = os.path.realpath(dest)
    with zipfile.ZipFile(archive) as z:
        for member in z.infolist():
            target = os.path.realpath(os.path.join(dest, member.filename))
            if target != root and not target.startswith(root + os.sep):
                raise StepError(f"the archive's {member.filename!r} would land outside {dest}")
            if stat.S_ISLNK(member.external_attr >> 16):
                raise StepError(f"the archive's {member.filename!r} is a link")
        z.extractall(dest)


# GitHub answers 403 or 429 to one runner it holds back, while the others download the same file
# (docs/LIMITATIONS.md, 2026-12-25), and a connection can be cut. What was downloaded is still
# checked against its SHA-256, once, and never asked for again because it's wrong. A connection that
# says nothing for DOWNLOAD_STALL seconds counts as cut: urllib waits for ever unless it's told.
DOWNLOAD_WAITS = (15, 45, 90)
DOWNLOAD_STALL = 60
DOWNLOAD_HELD_BACK = (403, 408, 429)


def download(url, dest, fetch=urllib.request.urlretrieve, wait=time.sleep):
    """Puts what's at url in the file dest: after a refusal that may pass or a cut connection, it asks
    again after each of DOWNLOAD_WAITS; any other answer, such as a file that isn't there, ends it."""
    for pause in (*DOWNLOAD_WAITS, None):
        before = socket.getdefaulttimeout()
        socket.setdefaulttimeout(DOWNLOAD_STALL)
        try:
            fetch(url, dest)
            return
        except (urllib.error.URLError, http.client.HTTPException, ssl.SSLError, ConnectionError, TimeoutError) as error:
            code = getattr(error, "code", None)  # an HTTP answer's
            passing = code is None or code >= 500 or code in DOWNLOAD_HELD_BACK
            if pause is None or not passing:
                raise StepError(f"{url}: {error}") from error
            say(f"{url}: {error}; asking again in {pause} s")
        finally:
            socket.setdefaulttimeout(before)
        wait(pause)


def install_maestro(dest, fetch=download, expected=MAESTRO_SHA256, path_file=None):
    os.makedirs(dest, exist_ok=True)
    archive = os.path.join(dest, "maestro.zip")
    fetch(MAESTRO_URL, archive)
    found = sha256(archive)
    if found != expected:
        raise StepError(f"Maestro {MAESTRO_VERSION}'s archive has SHA-256 {found}, not {expected}")
    safe_extract(archive, dest)
    os.remove(archive)
    binary = os.path.join(dest, "maestro", "bin", "maestro")
    if not os.path.isfile(binary):
        raise StepError("Maestro's archive has no maestro/bin/maestro")
    os.chmod(binary, 0o755)
    if path_file:
        with open(path_file, "a", encoding="utf-8") as f:
            f.write(os.path.dirname(binary) + "\n")
    say(f"Maestro {MAESTRO_VERSION} in {os.path.dirname(binary)}")
    return binary


# --stacktrace: a failed download's cause (such as Central's 429) is in the log, not only "not found".
GRADLE = ["./gradlew", "--no-daemon", "--stacktrace", "assembleRelease", "-PreactNativeArchitectures=x86_64"]
# The second attempt's init script: Maven Central read from Google's copy (the script says why).
MIRROR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "gradle-mirror.init.gradle")
RETRY_WAIT = 30
# What Gradle says when a plugin or dependency couldn't be downloaded, rather than a build error.
DOWNLOAD_FAILED = re.compile(r"could not (resolve|get|head|download)\b|read timed out|connection reset|"
                             r"remote host terminated|status code (429|5\d\d)", re.IGNORECASE)


def text_of(output):
    return output.decode("utf-8", "replace") if isinstance(output, bytes) else (output or "")


def gradle(run, cwd, env, *, retry_mirror=False, command=GRADLE, timeout=GRADLE_TIMEOUT, now=time.monotonic,
           wait=time.sleep):
    """Gradle's release build (`command`), its output printed when it ends. One attempt, reading
    Maven Central itself, unless `retry_mirror` is asked for, which only the emulator's screenshot
    APK does (app.yml's `build` job, `build --retry-mirror`; ADR-034, ADR-075): a build signed for a
    store, sent to one or installed on a phone never reads Google's copy. With it, a build that failed to
    download a plugin or a dependency is tried once more, after RETRY_WAIT seconds, with what it
    did download kept and Maven Central read from Google's copy (MIRROR): Central refuses GitHub's
    shared runner addresses for a while when they ask too much (runs 47919056266 and 47941210265),
    so the same request again fails. A dependency that doesn't exist reads the same and costs one
    more configuration phase. Any other failure stops at once. Every attempt shares one deadline,
    `timeout` from the first, and a build still running then is stopped with what it printed."""
    deadline = now() + timeout
    attempts = 2 if retry_mirror else 1
    args = list(command)
    for attempt in range(1, attempts + 1):
        try:
            result = run(args, cwd=cwd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                         timeout=max(1, deadline - now()))
        except subprocess.TimeoutExpired as expired:
            sys.stdout.write(text_of(expired.output))
            raise StepError(f"Gradle's build was still running after {timeout // 60} minutes") from None
        sys.stdout.write(result.stdout or "")
        sys.stdout.flush()
        if result.returncode == 0:
            return
        if attempt < attempts and DOWNLOAD_FAILED.search(result.stdout or "") and deadline - now() > RETRY_ROOM:
            say(f"build: Gradle couldn't download something; trying again in {RETRY_WAIT} s with Maven "
                f"Central read from Google's copy ({attempt + 1} of {attempts})")
            wait(RETRY_WAIT)
            args = list(command) + ["--init-script", MIRROR]
            continue
        raise StepError(f"Gradle's build failed (exit {result.returncode}, attempt {attempt} of {attempts})")


def android_env(env=None):
    """The environment for an Android build: the runner's (or `env`), Expo's QUIET, and Java 17
    where the runner names one (JAVA_HOME_17_X64)."""
    env = {**(os.environ if env is None else env), **QUIET}
    if env.get("JAVA_HOME_17_X64"):
        env["JAVA_HOME"] = env["JAVA_HOME_17_X64"]
    return env


def build(out, run=subprocess.run, env=None, *, retry_mirror=False):
    """The standalone APK, for the emulator's x86_64 only, copied to out/app.apk."""
    env = android_env(env)
    package, _ = android_facts(app_config(run))
    run(["pnpm", "--dir", APP, "exec", "expo", "prebuild", "--platform", "android", "--no-install", "--clean"],
        check=True, env=env)
    gradle(run, os.path.join(APP, "android"), env, retry_mirror=retry_mirror)
    apk = os.path.join(APP, "android", "app", "build", "outputs", "apk", "release", "app-release.apk")
    if not os.path.isfile(apk):
        raise StepError(f"the build made no {apk}")
    os.makedirs(out, exist_ok=True)
    shutil.copyfile(apk, os.path.join(out, "app.apk"))
    say(f"built {package} ({os.path.getsize(apk)} bytes)")


# ---- shoot ------------------------------------------------------------------------------------

# Android's "<app> isn't responding" dialog for another app (on the emulator, Pixel Launcher's,
# runs 47913080157 and 47937174821) covers the app, and Maestro sees only the dialog. `shoot` stops
# new ones (`hide_error_dialogs`), and each flow first closes one already up. The app's own dialog
# is left alone: the app then fails, as it would on a phone.
OTHERS_NOT_RESPONDING = "(?!\\Q{name}\\E isn't).* isn't responding"
# Before the app is installed: other apps' error dialogs hidden.
PREPARE = ["adb", "shell", "settings put global hide_error_dialogs 1"]
# SystemUI's tuner, the first time it starts on a new emulator, writes `sysui_tuner_version` and 5 s
# later clears every tuner setting: demo mode ended and no longer allowed (`sysui_demo_allowed` 0),
# `icon_blacklist` emptied (AOSP's TunerServiceImpl `upgradeTuner` and `clearAllFromUser`). The shots
# begin a second after boot, so that clear undid the first display's demo mode: its real clock, Wi-Fi
# and signal in every shot (`app` runs 48680600987 on `2f73c62` and 48685326094 on `3034d28`;
# docs/LIMITATIONS.md, 2026-12-10). `settle` waits for it before anything is set.
TUNER_CHECK = ["adb", "shell", "echo version=$(settings get secure sysui_tuner_version)"
                                " allowed=$(settings get global sysui_demo_allowed)"]
# Seconds, by the clock: for the tuner's version, then for its clear once the version is there.
# `settle` never takes more than SETTLE_LIMIT (and a second's wait) however slow adb is.
TUNER_START, TUNER_CLEAR = 60, 30
SETTLE_LIMIT = TUNER_START + TUNER_CLEAR


def tuner_facts(text):
    """`TUNER_CHECK`'s answer, each value by its name: "null" for one not printed."""
    facts = dict(word.split("=", 1) for word in text.split() if "=" in word)
    return facts.get("version") or "null", facts.get("allowed") or "null"


def settle(run, wait=time.sleep, now=time.monotonic):
    """Waits, after boot, for SystemUI's tuner to clear its settings once, so that the demo mode set
    after it holds. Only that clear writes `sysui_demo_allowed` 0 before `DEMO` sets it; on an
    emulator whose tuner was set up before (no clear to come), it waits `TUNER_CLEAR` seconds. Each
    look gets at most the time left, so a hanging adb can't stretch it."""
    start = now()
    seen = None
    while True:
        deadline = start + (TUNER_START if seen is None else min(seen + TUNER_CLEAR, SETTLE_LIMIT))
        left = deadline - now()
        try:
            text = run(TUNER_CHECK, capture_output=True, text=True, check=False,
                       timeout=max(1, min(ADB_TIMEOUT, left))).stdout
        except subprocess.TimeoutExpired:
            text = ""
        version, allowed = tuner_facts(text)
        elapsed = now() - start
        if allowed == "0":
            say(f"SystemUI's tuner cleared its settings ({elapsed:.0f} s)")
            return
        if seen is None and version != "null":
            seen = elapsed
            continue
        if seen is not None and now() >= start + min(seen + TUNER_CLEAR, SETTLE_LIMIT):
            say(f"SystemUI's tuner set up, no clear in {now() - start - seen:.0f} s: none to come")
            return
        if seen is None and now() >= start + TUNER_START:
            say(f"SystemUI's tuner not seen in {elapsed:.0f} s: demo mode may not hold on the first display")
            return
        wait(1)


def flow(package, scheme, name, states, variant):
    """One Maestro flow for a display: another app's not-responding dialog closed, then each state
    opened by its link, awaited, screenshotted."""
    lines = [f"appId: {json.dumps(package)}", "---",
             "- runFlow:",
             "    when:",
             "      visible:",
             f"        text: {json.dumps(OTHERS_NOT_RESPONDING.format(name=name))}",
             "    commands:",
             "      - tapOn:",
             '          id: "android:id/aerr_close"']
    for item in states:
        state = item["id"]
        lines += [
            f"- openLink: {json.dumps(f'{scheme}://lab/{state}')}",
            "- extendedWaitUntil:",
            "    visible:",
            f"      id: {json.dumps(f'lab-ready-{state}')}",
            "    timeout: 30000",
            "- waitForAnimationToEnd",
            f"- takeScreenshot: {json.dumps(f'{state}-{variant}')}",
        ]
    return "\n".join(lines) + "\n"


def display(variant):
    size, density, font = VARIANTS[variant]
    return [["adb", "shell", "wm", "size", size], ["adb", "shell", "wm", "density", density],
            ["adb", "shell", "settings", "put", "system", "font_scale", font]]


# Android's demo mode for the status bar (SystemUI), set after each display change: the same clock
# (8:40, as the fixtures' "now") and no notification icon, with every icon on the right hidden by
# its slot (`icon_blacklist`, which SystemUI reads whatever demo mode says), so that only the app's
# own pixels change between runs. Without it every screenshot differed in its status bar, and
# `evidence` kept a new copy of every state on every run. Demo mode's own network command didn't
# hold the mobile icon on API 35: the emulator's radio still showed, its bars and "3G" changing
# within a run (`c0c3919`, `85fa5cd`). With the network slots hidden, each display had one status
# bar in a run, but the first display's satellite icon sat 7 pixels apart from one run to the next
# (`dd099c1`, `efaecae`, and again after `1e3534d` hid the "satellite" slot, which doesn't reach
# it). SystemUI shows that icon (its opportunistic satellite icon) once every connection has been
# out of service for 10 seconds, unless Wi-Fi is active or the phone is in airplane mode. Real
# airplane mode would tell the app it's offline (src/api/online.ts), so demo mode shows a full,
# connected Wi-Fi instead, which SystemUI alone sees, and its slot hides it: the right side shows
# nothing. The battery is still set full, in case its slot ever shows (docs/LIMITATIONS.md,
# 2026-12-10).
HIDDEN_ICONS = "mobile,wifi,airplane,ethernet,vpn,location,sync,battery"
DEMO_BROADCAST = "am broadcast -a com.android.systemui.demo -e command"
DEMO = ["adb", "shell", " && ".join([
    "settings put global sysui_demo_allowed 1",
    f"settings put secure icon_blacklist {HIDDEN_ICONS}",
    f"{DEMO_BROADCAST} enter",
    f"{DEMO_BROADCAST} clock -e hhmm 0840",
    f"{DEMO_BROADCAST} battery -e level 100 -e plugged false",
    f"{DEMO_BROADCAST} network -e wifi show -e level 4 -e fully true -e mobile hide -e airplane hide",
    f"{DEMO_BROADCAST} notifications -e visible false",
])]
# A failed or slow DEMO costs only the byte-for-byte repeat: the screenshots stay true, so `shoot`
# says so and goes on. Its five broadcasts each wait to be delivered (the first took 8 s once).
DEMO_TIMEOUT = 60
# Demo mode ended and the hidden icons shown again, each even if the other fails. On a phone run by
# hand, `sysui_demo_allowed` and `hide_error_dialogs` stay 1: `settings put` them back to 0.
RESET = [["adb", "shell", f"{DEMO_BROADCAST} exit; settings delete secure icon_blacklist"],
         ["adb", "shell", "wm", "size", "reset"], ["adb", "shell", "wm", "density", "reset"],
         ["adb", "shell", "settings", "put", "system", "font_scale", "1.0"]]


def find_shot(name, places):
    """Where Maestro put `name`: its working folder, or anywhere under its output folder."""
    for place in places:
        direct = os.path.join(place, name)
        if os.path.isfile(direct):
            return direct
        found = sorted(glob.glob(os.path.join(place, "**", name), recursive=True))
        if found:
            return found[0]
    return None


def screen_text(xml_text, limit=60):
    """The elements on the emulator's screen that Maestro could find: each one's class, id, text,
    description and bounds."""
    try:
        root = ElementTree.fromstring(xml_text)
    except ElementTree.ParseError:
        return [f"no window hierarchy: {xml_text.strip()[:160] or 'empty'}"]
    found = []
    for node in root.iter("node"):
        named = [f"{key}={node.get(key)!r}" for key in ("resource-id", "text", "content-desc") if node.get(key)]
        if named:
            found.append(" ".join([node.get("class", "?"), *named, node.get("bounds", "")]))
    return found[:limit] or ["the window hierarchy names no element"]


def diagnose(run, folder, variant, lines=150):
    """What the emulator showed when a display's flow failed: the activity on top, the elements on
    the screen and the last of the log's errors and JavaScript lines. Written to the job's log as
    well as the failure artifact, because the session can't download artifacts (their storage
    host isn't reachable from it). The emulator holds only the Lab's fixtures, so the log can show
    it."""
    def output(args):
        try:
            return run(args, capture_output=True, text=True, check=False, timeout=DIAGNOSE_TIMEOUT).stdout or ""
        except (OSError, subprocess.SubprocessError) as error:
            return f"{args[1:4]}: {error}"
    found = [line.strip() for line in output(["adb", "shell", "dumpsys", "activity", "activities"]).splitlines()
             if "ResumedActivity" in line][:2]
    output(["adb", "shell", "uiautomator", "dump", "/sdcard/window.xml"])
    found += screen_text(output(["adb", "exec-out", "cat", "/sdcard/window.xml"]))
    found += output(["adb", "logcat", "-d", "-t", "1000", "ReactNativeJS:V", "ReactNative:V", "Expo:V",
                     "AndroidRuntime:V", "*:E"]).splitlines()[-lines:]
    with open(os.path.join(folder, f"diagnosis-{variant}.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(found) + "\n")
    for line in found:
        say(f"{variant}: {line}")


# When Maestro stops at a display with states unshot, one more flow of those states alone. GitHub's
# emulator sometimes drops out for an instant late in a run (adbd refusing Maestro's driver, or adb
# losing the device for half a second), and Maestro has no way back: each time in a "Take screenshot"
# step, the state ready on screen (docs/LIMITATIONS.md, 2026-12-11). A later flow has the same
# ready check, so a state that never gets ready fails it again; one ready only now and then passes
# it, which the run's summary shows as a warning. Not after a flow that ran out of time: that isn't a
# dropout. It runs only in the time the displays so far left unused, so the step's worst case stays
# the display's own (`test_the_emulator_step_has_time_for_the_largest_lab`): Maestro's driver
# and the app stopped first (one adb command), and a diagnosis if it fails too.
# Since 2026-12-16 the driver drops out every few minutes on some runs, the second flow too
# (docs/LIMITATIONS.md, 2026-12-16: `app` runs 49700291081 and 49704647214), so a later flow that
# stops having got further (a state shot, or a picture cut short by a dropout) is followed by
# another of what is still unshot, up to MORE_FLOWS after the first, each in the time left. One
# that got nothing, not even a cut picture, ends them: its first state never got ready, which no
# further flow mends; so does one that ran out of time. Eight after the first: dropouts came as
# close as 72 states apart (`app` run 51420579200; 98 dropouts over the 120 displays measured on
# 2026-12-24, three flows after the first at most), so nine flows of 70 (630 states) cover the
# largest part; each still runs only in the time left.
AGAIN_EXTRA = ADB_TIMEOUT + 4 * DIAGNOSE_TIMEOUT
MORE_FLOWS = 8
ORDINALS = ("second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth")  # one for each of MORE_FLOWS
MAESTRO_DRIVER = "dev.mobile.maestro"  # and its instrumentation, MAESTRO_DRIVER + ".test"
# A PNG's last chunk: IEND, no data, its CRC.
PNG_END = (0).to_bytes(4, "big") + b"IEND" + bytes.fromhex("ae426082")


def whole_png(path):
    """Whether `path` is a whole PNG: its signature and header, and IEND at its end. Maestro makes a
    "Take screenshot" step's file before the picture arrives, so a flow stopped in that step leaves
    an empty or cut file under the state's name (`app` run 48887180180, both attempts)."""
    try:
        evidence.png_size(path)
        with open(path, "rb") as f:
            f.seek(-len(PNG_END), os.SEEK_END)
            return f.read() == PNG_END
    except (OSError, ValueError):
        return False


def display_worst(variant, states):
    """The most one display may take: its settings, the app stopped, demo mode, its flow and the
    diagnosis of a failure (`diagnose`'s four adb commands)."""
    return ((len(display(variant)) + 1) * ADB_TIMEOUT + DEMO_TIMEOUT + display_timeout(states)
            + 4 * DIAGNOSE_TIMEOUT)


def shoot(apk, out, run=subprocess.run, maestro="maestro", wait=time.sleep, now=time.monotonic,
          variants=tuple(VARIANTS), part=None):
    """The Lab's states at each of `variants`, or `part` of them (`part_of`): the workflow gives each
    part of each display a job of its own. states.json lists the whole Lab either way: `sheets`
    then misses any part that never came."""
    if not variants or any(variant not in VARIANTS for variant in variants):
        raise StepError(f"not displays to shoot: {list(variants)!r}; each is one of {', '.join(VARIANTS)}")
    if part is not None:
        part_of([], part)  # refused before anything runs
    config = app_config(run)
    package, scheme = android_facts(config)
    name = app_name(config)
    states = lab_states(run)
    shots = os.path.join(out, "shots")
    os.makedirs(shots, exist_ok=True)
    with open(os.path.join(out, "states.json"), "w", encoding="utf-8") as f:
        json.dump(states, f)
    if part is not None:
        whole, states = len(states), part_of(states, part)
        say(f"part {part} of {PARTS}: {len(states)} of the Lab's {whole} states")
        if not states:  # a Lab of fewer states than PARTS
            return
    settle(run, wait)
    run(PREPARE, check=True, timeout=ADB_TIMEOUT)
    run(["adb", "install", "-r", apk], check=True, timeout=INSTALL_TIMEOUT)
    work = tempfile.mkdtemp(prefix="app-shots-")
    failed = []

    def unshot(variant):
        return [item for item in states
                if not os.path.isfile(os.path.join(shots, f"{item['id']}-{variant}.png"))]

    def shoot_flow(chosen, variant, tag, limit):
        """Maestro's flow of `chosen` at `variant`, its whole screenshots moved to `shots` and a cut
        one deleted (so a later flow's search can't find it): whether it passed, whether it ran out
        of time, and whether it cut a picture short."""
        flow_file = os.path.join(work, f"lab-{tag}.yaml")
        with open(flow_file, "w", encoding="utf-8") as f:
            f.write(flow(package, scheme, name, chosen, variant))
        output = os.path.join(work, f"output-{tag}")
        hung = cut = False
        try:
            finished = run([maestro, "test", "--test-output-dir", output, flow_file], cwd=work, timeout=limit)
            passed = finished.returncode == 0
        except subprocess.TimeoutExpired:
            say(f"Maestro was still running at {tag} after {limit:g} s")
            passed, hung = False, True
        for item in chosen:
            shot = f"{item['id']}-{variant}.png"
            found = find_shot(shot, [work, output])
            if found and whole_png(found):
                shutil.move(found, os.path.join(shots, shot))
            elif found:
                say(f"{shot}: not a whole picture (Maestro stopped while taking it), deleted")
                os.remove(found)
                cut = True
        return passed, hung, cut

    def again(variant, lost, room, number):
        """Flow `number` after the first (1 for the second flow) of the states Maestro lost at
        `variant`, if it fits in `room` seconds: whether it ran, and `shoot_flow`'s answers."""
        limit = display_timeout(len(lost))
        nth = ORDINALS[number - 1]
        if AGAIN_EXTRA + limit > room:
            say(f"Maestro stopped at {variant}; no time left for a {nth} flow of its {len(lost)} unshot")
            return False, False, False, False
        # A warning on the run's summary, not only in the log: a state ready only now and then passes
        # a later flow, and should be seen. Once a display (GitHub keeps 10 warnings a step).
        if number == 1:
            print(f"::warning::Maestro stopped at {variant} with {len(lost)} of {len(states)} unshot "
                  f"({', '.join(item['id'] for item in lost[:5])}): one more flow of those alone", flush=True)
        else:
            say(f"Maestro stopped again at {variant} with {len(lost)} unshot: a {nth} flow of those alone")
        try:
            run(["adb", "shell", f"am force-stop {MAESTRO_DRIVER}.test; am force-stop {MAESTRO_DRIVER}; "
                 f"am force-stop {package}"], timeout=ADB_TIMEOUT)
        except subprocess.TimeoutExpired:
            say(f"adb shell am force-stop: no answer in {ADB_TIMEOUT} s")
        tag = f"{variant}-again" if number == 1 else f"{variant}-again{number}"
        passed, hung, cut = shoot_flow(lost, variant, tag, limit)
        if passed:
            say(f"{variant}: a {nth} flow shot the {len(lost)} Maestro lost")
        else:
            diagnose(run, work, tag)
        return True, passed, hung, cut

    # Each display may take its own worst case and what the displays before it left unused (one
    # display a call in CI).
    deadline = now()
    try:
        for variant in variants:
            deadline += display_worst(variant, len(states))
            for command in display(variant):
                run(command, check=True, timeout=ADB_TIMEOUT)
            run(["adb", "shell", "am", "force-stop", package], check=True, timeout=ADB_TIMEOUT)
            try:
                run(DEMO, check=True, timeout=DEMO_TIMEOUT)
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as stopped:
                say(f"demo mode not set at {variant} ({type(stopped).__name__}): its status bar may differ")
            say(f"{len(states)} states at {variant}")
            passed, hung, _ = shoot_flow(states, variant, variant, display_timeout(len(states)))
            if not passed:
                diagnose(run, work, variant)
                lost, more = unshot(variant), 0
                while lost and not hung and more < MORE_FLOWS:
                    ran, passed, hung, cut = again(variant, lost, deadline - now(), more + 1)
                    if not ran:
                        break
                    more += 1
                    still = unshot(variant)
                    if passed or (len(still) == len(lost) and not cut):
                        break
                    lost = still
                if not passed:
                    after = ("" if not more else " (and its second flow)" if more == 1
                             else f" (and its {more} more flows)")
                    failed.append(variant + after)
    finally:
        for command in RESET:
            try:
                run(command, timeout=ADB_TIMEOUT)
            except subprocess.TimeoutExpired:
                say(f"{' '.join(command)}: no answer in {ADB_TIMEOUT} s")
        # Maestro's output (its logs and the screens it saw) stays for the failure artifact.
        if failed:
            shutil.copytree(work, os.path.join(out, "maestro"), dirs_exist_ok=True)
        shutil.rmtree(work, ignore_errors=True)
    missing = [f"{item['id']}-{variant}.png" for variant in variants for item in unshot(variant)]
    if failed or missing:
        problems = [f"Maestro failed at {', '.join(failed)}"] if failed else []
        if missing:
            problems.append(f"screenshots missing ({len(missing)}): {', '.join(missing[:10])}")
        raise StepError("; ".join(problems))
    say(f"{len(states) * len(variants)} screenshots")


# ---- sheets -----------------------------------------------------------------------------------

def image(path):
    """ImageMagick's name for a file, read only as the type its name says."""
    return ("png:" if path.lower().endswith(".png") else "jpg:") + path


def family(state):
    """The screen a state belongs to: its id up to the first "-" ("B02" for
    "B02-code-indisponible", "components" for "components-boutons")."""
    return state.split("-")[0]


def sheet_name(screen, variant, page=None):
    return f"contact-{screen}-{variant}{f'-p{page}' if page else ''}.jpg"


def sheets(folder, run=subprocess.run):
    """Each screen's contact sheet at each display, in pages when one would be too tall, and each
    state's 390 screenshot beside its reference."""
    with open(os.path.join(folder, "states.json"), encoding="utf-8") as f:
        states = parse_states(f.read())
    os.remove(os.path.join(folder, "states.json"))
    shots = os.path.join(folder, "shots")
    label = ["-font", "DejaVu-Sans", "-pointsize", "14", "-background", "#FAF8F2", "-quality", "82"]
    screens = {}
    for item in states:  # each screen's states in the Lab's order
        screens.setdefault(family(item["id"]), []).append(item["id"])
    for screen, ids in screens.items():
        for variant in VARIANTS:
            files = [os.path.join(shots, f"{state}-{variant}.png") for state in ids]
            columns = min(SHEET_COLUMNS, len(files))
            cut = evidence.pages(files, columns, SHEET_WIDTH)
            if len(cut) > evidence.MAX_PAGES:
                raise StepError(f"{len(cut)} pages of {screen}'s {variant} screenshots: more than {evidence.MAX_PAGES}")
            for number, page in enumerate(cut, 1):
                name = sheet_name(screen, variant, number if len(cut) > 1 else None)
                # The label settings come before the images they name.
                run(["montage", "-label", "%t", *label[:4], *(image(p) for p in page),
                     "-tile", f"{columns}x", "-geometry", f"{SHEET_WIDTH}x+8+8", *label[4:],
                     f"jpg:{os.path.join(folder, name)}"],
                    check=True)
    for item in states:
        if item["reference"]:
            shot = os.path.join(shots, f"{item['id']}-390.png")
            run(["montage", "-label", "%t", *label[:4], image(shot), image(item["reference"]),
                 "-tile", "2x", "-geometry", "390x+8+8", *label[4:],
                 f"jpg:{os.path.join(folder, 'beside-' + item['id'] + '.jpg')}"], check=True)
    say("contact sheets made")


# ---- publish ----------------------------------------------------------------------------------

def check(folder):
    """What `shoot` and `sheets` made: the screenshots, the sheets and the side-by-sides. Anything
    else is refused."""
    shots, sheet_names, beside = [], [], []
    for name in sorted(os.listdir(folder)):
        path = os.path.join(folder, name)
        if name == "shots" and stat.S_ISDIR(os.lstat(path).st_mode):
            for shot in sorted(os.listdir(path)):
                if not SHOT.fullmatch(shot) or not evidence.is_file(os.path.join(path, shot), evidence.PNG):
                    raise ValueError(f"not a screenshot: {os.path.join(path, shot)}")
                shots.append(shot)
        elif SHEET.fullmatch(name) and evidence.is_file(path, evidence.JPEG):
            sheet_names.append(name)
        elif BESIDE.fullmatch(name) and evidence.is_file(path, evidence.JPEG):
            beside.append(name)
        else:
            raise ValueError(f"not evidence: {path}")
    if not shots:
        raise ValueError(f"no screenshots in {folder}")
    states = {SHOT.fullmatch(s).group(1) for s in shots}
    # Every state at every display, and a sheet for each display: a partial run publishes nothing.
    missing = sorted(f"{state}-{variant}.png" for state in states for variant in VARIANTS
                     if f"{state}-{variant}.png" not in shots)
    if missing:
        raise ValueError(f"screenshots missing: {', '.join(missing[:10])}")
    # Each screen's sheet at each display, whole or in pages numbered from 1, and no other sheet.
    pages = {}
    for name in sheet_names:
        screen, variant, page = SHEET.fullmatch(name).groups()
        pages.setdefault((screen, variant), []).append(int(page) if page else 0)
    wanted = {(family(state), variant) for state in states for variant in VARIANTS}
    for key in sorted(wanted | set(pages)):
        numbers = sorted(pages.get(key, []))
        whole_or_pages = numbers == [0] or (len(numbers) > 1 and numbers == list(range(1, len(numbers) + 1)))
        if key not in wanted or not whole_or_pages:
            raise ValueError(f"not a contact sheet for each screen and display: {key[0]} at {key[1]} has "
                             f"{', '.join(sheet_name(*key, n or None) for n in numbers) or 'none'}")
    for name in beside:
        if BESIDE.fullmatch(name).group(1) not in states:
            raise ValueError(f"a side-by-side for a state with no screenshot: {name}")
    return shots, sheet_names, beside


DISPLAYS = {"390": "390 points", "320": "320 points", "390-200": "390 points with 200 % text"}


def sheet_order(name):
    """A sheet's place in the README: by screen, display, then page number (`-p2` before `-p10`)."""
    screen, variant, page = SHEET.fullmatch(name).groups()
    return screen, list(VARIANTS).index(variant), int(page or 0)


def readme(branch, sha, run_url, shots, sheet_names, beside):
    states = len({SHOT.fullmatch(s).group(1) for s in shots})
    lines = [f"# {branch} at {sha[:7]}: the app's screenshots", "",
             f"Taken by the `app` workflow ({run_url}) at commit `{sha}`: a standalone Android build "
             "(`expo prebuild` and Gradle) on Android's emulator, two for each display, where Maestro "
             "opened each of the Lab's states by its link. Each state at 390 points, at 320 points, and "
             "at 390 with 200 % text. The status bar is set in Android's demo mode (8:40, and no other icon); the log says "
             "when it couldn't be.", "",
             f"- `shots/`: {len(shots)} screenshots of {states} states."]
    for name in sorted(sheet_names, key=sheet_order):
        screen, variant, page = SHEET.fullmatch(name).groups()
        lines.append(f"- `{name}`: {screen}'s contact sheet at {DISPLAYS[variant]}"
                     f"{f', page {page}' if page else ''}.")
    lines += [f"- `{name}`: the state at 390 points beside its reference." for name in beside]
    lines.append(f"- `{PREVIEW}`, when there: the branch's Expo Go link, from the `app-preview` workflow.")
    return "\n".join(lines) + "\n"


def publish(source, remote, branch, sha, run_url, token=None, attempts=5, wait=None):
    target = evidence.evidence_path(branch, sha, "app")
    shots, sheet_names, beside = check(source)
    text = readme(branch, sha, run_url, shots, sheet_names, beside)
    extra = {} if wait is None else {"wait": wait}
    return evidence.push(source, remote, target, f"{branch} {sha[:7]}: app screenshots", readme_text=text,
                         token=token, attempts=attempts, keep=(PREVIEW,), label="app", **extra)


# ---- app-preview ------------------------------------------------------------------------------

EAS_PIN = os.path.join(os.path.dirname(os.path.abspath(__file__)), "eas-cli")


def install_eas(dest, run=subprocess.run, pin=EAS_PIN):
    """EAS CLI with its whole tree pinned by integrity: `npm ci` from the committed lockfile in
    tools/ci/eas-cli/, with no install script run. It's installed before the token is in reach,
    but it then runs with the token, so nothing in it may be resolved afresh."""
    os.makedirs(dest, exist_ok=True)
    for name in ("package.json", "package-lock.json"):
        shutil.copyfile(os.path.join(pin, name), os.path.join(dest, name))
    run(["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"], cwd=dest, check=True)
    binary = os.path.join(dest, "node_modules", ".bin", "eas")
    installed = os.path.join(dest, "node_modules", "eas-cli", "package.json")
    if not os.path.exists(binary) or not os.path.isfile(installed):
        raise StepError(f"npm installed no eas in {dest}")
    with open(installed, encoding="utf-8") as f:
        manifest = json.load(f)
    version = manifest.get("version") if isinstance(manifest, dict) else None
    if version != EAS_CLI_VERSION:
        raise StepError(f"npm installed EAS CLI {version}, not the pinned {EAS_CLI_VERSION}")
    say(f"EAS CLI {EAS_CLI_VERSION}, from tools/ci/eas-cli/package-lock.json")
    return binary


def expo_go_runtime(config):
    """Expo Go's runtime version for the app's SDK, once the app's own resolves to it."""
    sdk = config.get("sdkVersion")
    if not isinstance(sdk, str) or not re.fullmatch(r"[0-9]+\.0\.0", sdk):
        raise StepError(f"the app config has no SDK version: {sdk!r}")
    wanted = f"exposdk:{sdk}"
    runtime = config.get("runtimeVersion")
    if runtime != {"policy": "sdkVersion"} and runtime != wanted:
        raise StepError(f"the app's runtimeVersion is {runtime!r}: Expo Go opens only updates for {wanted}, "
                        'so set it to {"policy": "sdkVersion"} in app.json')
    return wanted


def project_id(config):
    """The EAS project's id, from the app config `eas init` linked."""
    found = ((config.get("extra") or {}).get("eas") or {}).get("projectId")
    if not isinstance(found, str) or not UUID.fullmatch(found):
        raise StepError("eas init left no project id in the app config (extra.eas.projectId)")
    return found


def update_group(text, runtime):
    """The one update group `eas update --json` published, for Android and iOS at Expo Go's runtime."""
    try:
        updates = json.loads(text)
    except ValueError as error:
        raise StepError(f"eas update printed no JSON: {error}") from None
    if not isinstance(updates, list) or not updates or not all(isinstance(u, dict) for u in updates):
        raise StepError("eas update published nothing")
    groups = {u.get("group") for u in updates}
    if len(groups) != 1:
        raise StepError(f"eas update published {len(groups)} groups, not one")
    group = groups.pop()
    if not isinstance(group, str) or not UUID.fullmatch(group):
        raise StepError(f"not an update group: {group!r}")
    platforms = sorted(str(u.get("platform")) for u in updates)
    if platforms != ["android", "ios"]:
        raise StepError(f"eas update published for {', '.join(platforms)}, not Android and iOS")
    runtimes = {u.get("runtimeVersion") for u in updates}
    if runtimes != {runtime}:
        raise StepError(f"eas update published for runtime {', '.join(map(str, runtimes))}, not {runtime}")
    return group


def preview_text(branch, sha, run_url, project, group, runtime):
    link = f"exp://u.expo.dev/{project}/group/{group}"
    qr = f"https://qr.expo.dev/eas-update?projectId={project}&groupId={group}"
    return "\n".join([
        f"# {branch} at {sha[:7]}: the Expo Go preview", "",
        f"Published by the `app-preview` workflow ({run_url}) at commit `{sha}`, as the EAS Update "
        f"group `{group}` on the EAS branch `{branch}`, for Android and iOS, at runtime `{runtime}`.", "",
        f"- Open it in Expo Go, signed in to the account that owns the project: `{link}`",
        f"- Its QR code, for a phone's camera: {qr}", "",
        f"![The QR code that opens this update in Expo Go]({qr})", "",
    ])


def preview(eas, out, branch, sha, run_url, run=subprocess.run, env=None, summary=None):
    """Publishes the branch for Expo Go, with EXPO_TOKEN in this step's environment. A dynamic app
    config (`app.config` with any extension, or a folder of that name, as Expo resolves it) is
    refused, as the contract asks for the static app.json. That doesn't make the step safe for
    code no one trusts: the app's config plugins, Metro and Babel still run with the token."""
    if not has_app():
        raise StepError(f"no {APP} on this branch: nothing to publish")
    dynamic = sorted(name for name in os.listdir(APP) if name == "app.config" or name.startswith("app.config."))
    if dynamic:
        raise StepError(f"{APP}/{dynamic[0]} is a dynamic app config: keep the app's config in app.json alone")
    env = dict(os.environ if env is None else env)
    if not env.get("EXPO_TOKEN"):
        raise StepError("EXPO_TOKEN is missing: the job runs in the GitHub environment `preview`, which holds it")
    runtime = expo_go_runtime(app_config(run))
    # No git for EAS: `eas init` writes the project id to app.json, which a clean tree would refuse.
    env.update(QUIET, EAS_NO_VCS="1", EAS_PROJECT_ROOT=os.path.abspath(APP), CI="1")
    run([eas, "init", "--non-interactive", "--force"], cwd=APP, env=env, check=True)
    project = project_id(app_config(run))
    result = run([eas, "update", "--branch", branch, "--message", f"{branch} {sha[:7]}",
                  "--environment", "preview", "--platform", "all", "--non-interactive", "--json"],
                 cwd=APP, env=env, capture_output=True, text=True)
    sys.stdout.write(result.stderr[-20000:] if result.stderr else "")  # EAS's progress, for the log
    if result.returncode != 0:
        raise StepError(f"eas update failed (exit {result.returncode})")
    group = update_group(result.stdout, runtime)
    text = preview_text(branch, sha, run_url, project, group, runtime)
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, PREVIEW_DATA), "w", encoding="utf-8") as f:
        json.dump({"project": project, "group": group, "runtime": runtime}, f)
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write(text)
    say(f"published group {group}: exp://u.expo.dev/{project}/group/{group}")
    return group


def check_preview(folder):
    """The update job's ids, and nothing else: the publishing job writes the Markdown from them."""
    names = sorted(os.listdir(folder))
    path = os.path.join(folder, PREVIEW_DATA)
    if names != [PREVIEW_DATA] or not stat.S_ISREG(os.lstat(path).st_mode) or os.path.getsize(path) > MAX_PREVIEW_BYTES:
        raise ValueError(f"not the update job's {PREVIEW_DATA} alone: {', '.join(names)}")
    with open(path, encoding="utf-8") as f:
        try:
            data = json.load(f)
        except ValueError:
            raise ValueError(f"{PREVIEW_DATA} isn't JSON") from None
    if (not isinstance(data, dict) or sorted(data) != ["group", "project", "runtime"]
            or not all(isinstance(v, str) for v in data.values())
            or not UUID.fullmatch(data["project"]) or not UUID.fullmatch(data["group"])
            or not RUNTIME.fullmatch(data["runtime"])):
        raise ValueError(f"{PREVIEW_DATA} holds something other than a project, a group and Expo Go's runtime")
    return data


def publish_preview(source, remote, branch, sha, run_url, token=None, attempts=5, wait=None):
    data = check_preview(source)
    target = evidence.evidence_path(branch, sha, "app")
    page = tempfile.mkdtemp(prefix="app-preview-")
    try:
        with open(os.path.join(page, PREVIEW), "w", encoding="utf-8") as f:
            f.write(preview_text(branch, sha, run_url, data["project"], data["group"], data["runtime"]))
        extra = {} if wait is None else {"wait": wait}
        return evidence.push(page, remote, target, f"{branch} {sha[:7]}: Expo Go preview", token=token,
                             attempts=attempts, replace=False, label="Expo Go preview", **extra)
    finally:
        shutil.rmtree(page, ignore_errors=True)


# ---- main -------------------------------------------------------------------------------------

def main(argv, env=None):
    env = os.environ if env is None else env
    # No abbreviations: `--retry-mirror` is asked for by its whole name or not at all (ADR-034).
    parser = argparse.ArgumentParser(prog="app_steps.py", allow_abbrev=False)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("gate")
    sub.add_parser("kvm")
    sub.add_parser("maestro").add_argument("--dest", required=True)
    build_args = sub.add_parser("build", allow_abbrev=False)
    build_args.add_argument("--out", required=True)
    build_args.add_argument("--retry-mirror", action="store_true",
                            help="a failed download is tried once more from Google's copy of Maven Central "
                                 "(ADR-034: the emulator's screenshot APK alone)")
    shoot_args = sub.add_parser("shoot", allow_abbrev=False)
    shoot_args.add_argument("--apk", required=True)
    shoot_args.add_argument("--out", required=True)
    shoot_args.add_argument("--display", required=True, choices=list(VARIANTS),
                            help="the one display this job shoots")
    shoot_args.add_argument("--part", required=True, type=int, choices=range(1, PARTS + 1),
                            help="the part of the Lab's states this job shoots: each has a job of its own")
    sub.add_parser("sheets").add_argument("--folder", required=True)
    sub.add_parser("publish").add_argument("--source", required=True)
    sub.add_parser("eas-cli").add_argument("--dest", required=True)
    preview_args = sub.add_parser("preview")
    preview_args.add_argument("--eas", required=True)
    preview_args.add_argument("--out", required=True)
    sub.add_parser("publish-preview").add_argument("--source", required=True)
    args = parser.parse_args(argv)
    os.environ.update(QUIET)
    if env.get("GITHUB_REF_TYPE") != "branch":
        say(f"runs on a branch only, not a {env.get('GITHUB_REF_TYPE') or 'missing ref type'}")
        return 1
    branch, sha = env["GITHUB_REF_NAME"], env["GITHUB_SHA"]
    server, repository = env["GITHUB_SERVER_URL"], env["GITHUB_REPOSITORY"]
    run_url = f"{server}/{repository}/actions/runs/{env['GITHUB_RUN_ID']}"
    remote = f"{server}/{repository}.git"
    try:
        evidence.evidence_path(branch, sha, "app")  # a branch with no safe evidence path stops here
        if args.command == "gate":
            go = gate()
            with open(env["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
                f.write(f"run={'true' if go else 'false'}\n")
        elif args.command == "kvm":
            kvm()
        elif args.command == "maestro":
            install_maestro(args.dest, path_file=env.get("GITHUB_PATH"))
        elif args.command == "build":
            build(args.out, retry_mirror=args.retry_mirror)
        elif args.command == "shoot":
            shoot(args.apk, args.out, variants=(args.display,), part=args.part)
        elif args.command == "sheets":
            sheets(args.folder)
        elif args.command == "publish":
            return publish(args.source, remote, branch, sha, run_url, token=env.get("GITHUB_TOKEN"))
        elif args.command == "eas-cli":
            install_eas(args.dest)
        elif args.command == "preview":
            eas = os.path.join(args.eas, "node_modules", ".bin", "eas")
            preview(eas, args.out, branch, sha, run_url, summary=env.get("GITHUB_STEP_SUMMARY"))
        elif args.command == "publish-preview":
            return publish_preview(args.source, remote, branch, sha, run_url, token=env.get("GITHUB_TOKEN"))
    except (StepError, ValueError, RuntimeError, OSError, subprocess.SubprocessError) as error:
        say(f"{args.command}: {' '.join(str(error).split())}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
