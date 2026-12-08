#!/usr/bin/env python3
"""The steps of the `app-release` workflow (docs/TECH-DESIGN.md sections 2, 10 and 11;
docs/plans/stage-0.md, slice 10; docs/plans/stage-0-app-release.md, part 2): the app's iPhone
build archived, checked and uploaded to App Store Connect, Apple's processing state read back, and
an Android APK.

  python3 -I tools/ci/app_release_steps.py <step>

.github/workflows/app-release.yml stays thin: each of its steps calls one step here. The run is
started by hand, on a chosen branch, with two inputs that reach the steps as environment
variables, never as text in a command:

  RELEASE_ENVIRONMENT  prod: built with EXPO_PUBLIC_MONBRO_ENV=prod, so Metro leaves the Lab out
                       (apps/mobile/metro.config.js `keepsLab`), and checked for it; the only
                       build uploaded, so nothing of the Lab reaches Apple. dev: a release build
                       that keeps the Lab, checked with `--lab`, which proves the check sees the
                       Lab in a native bundle; never uploaded. Both point at dev's API (the app's
                       default) until prod exists.
  RELEASE_UPLOAD       true: sign the prod archive for App Store Connect, upload it and read
                       Apple's processing state, only in a run of `main` (GITHUB_REF), so only
                       reviewed code that the founder approved holds the key (ADR-036). false: a
                       dry run, on any branch, which builds and checks and touches nothing at
                       Apple.

Three jobs. The App Store Connect API key never shares a machine with the build: the build runs
the workspace's tools (Expo CLI, Metro, CocoaPods, the pods' scripts), so its job holds no secret.
The sign job starts from a fresh checkout on a fresh runner, takes only the archive, as data, runs
no file of the build's (only this checkout's steps, its release check and Xcode), and runs only on
an upload of prod, in the GitHub environment `release`, which holds the key.

  ios-build  (GitHub's Xcode 27 image, no secret)
  plan       Reads the inputs, the run's build number and the app's static config (version and
             bundle id), says what the run will do, and fails before any build when something
             is missing or misshapen, or when an upload is asked for of dev or outside `main`.
  toolchain  The pinned Xcode (XCODE_VERSION, selected by its path), or fails.
  prebuild   `expo prebuild --platform ios` for the environment, the run's build number written
             as CFBundleVersion (prebuild writes "1"), then `pod install`, whose Podfile.lock
             (each pod's version and checksum) is kept with the logs the workflow attaches.
  archive    `xcodebuild archive` for a generic iPhone, in the Release configuration, signed ad
             hoc (CODE_SIGN_IDENTITY=-): no certificate, profile or account. The bundle phase runs
             Metro and Hermes with the environment's variables and writes the bundle's composed
             source map (SOURCEMAP_FILE) beside the archive.
  check      Reads the archived app, and fails unless: the archive names this app as its own and
             holds no other; the app carries no other app, extension or service bundle; its
             bundle id, version and build number are the run's; it names its icon and holds the
             120-pixel iPhone icon file App Store Connect asks for (ITMS-90022); its entitlements
             are only what signing adds, in its signature and in any .xcent file the app holds;
             and its embedded bundle passes the release check
             (apps/mobile/scripts/release-check.mts: for prod, no Lab file in its source map and
             none of the Lab's marks in its bytes; for dev, with --lab, every mark there).
  pack       Puts the archive in one tar file for the sign job. Only folders and plain files go
             in: a link, or anything else, fails the step, so a dry run shows it too.

  ios-sign   (an upload of prod only; a fresh runner; environment `release`)
  toolchain  As above, on the new runner.
  unpack     Reads the tar the build job made, which is data from a job that ran other people's
             code: the downloaded folder must hold that one plain file, every member must be a
             folder or a plain file inside MonBro.xcarchive (no link, device or sparse file), at
             most MAX_MEMBERS of them and MAX_BYTES in all, and it is unpacked, without owners or
             set-id bits, into a folder the download never touched.
  check      As above, again, on the unpacked archive, so the archive signed is the one this job
             read. The source map stayed behind, so the release check reads the bundle's bytes.
  export     `xcodebuild -exportArchive` to a folder, signed by Xcode's automatic signing with the
             API key (a distribution certificate Apple keeps, and Xcode-managed profiles), for
             the team that App Store Connect's record of the bundle id names (its seedId; no
             variable holds the team). Then reads the exported app: a profile, the team's
             application identifier, no get-task-allow, nothing signing doesn't add.
  upload     `xcodebuild -exportArchive` with `destination: upload`: signed again from the same
             archive with the same inputs, as Xcode gives no way to upload the checked .ipa
             itself without another tool; Apple's own checks follow in processing.
  processing Reads the upload and the build back through App Store Connect's API until Apple
             has decided, and prints Apple's state, with Apple's errors and warnings when it
             holds the build (FQ26). Fails when Apple refuses it, or hasn't decided in
             PROCESSING_MINUTES from the step's start; an API that doesn't answer for a while
             counts as undecided, and the workflow's limit leaves room for a last round of asking
             that began just before the deadline.

  android    (Ubuntu) `expo prebuild --platform android` and Gradle's assembleRelease, one
             universal APK for all four ABIs (TECH-DESIGN section 2), reading Maven Central
             itself, once (app_steps.gradle without its mirror retry; ADR-034), within
             ANDROID_TIMEOUT; the release check over the APK's
             index.android.bundle (with its source map); the APK copied out for the workflow to
             attach. Signed with the debug key prebuild's template gives release builds: an APK
             to install by hand, never for a store (the App Bundle waits for Google Play's upload
             key in Stage 5; FQ24, ADR-036). Gradle's own output is printed as Gradle writes it,
             unquoted (app_steps.gradle), in a job that holds no secret.

The build number is `<run number>.<run attempt>`, so no two runs, and no two attempts of one,
upload the same number. Re-running the sign job alone gives it a later attempt than the archive's,
and it finds no archive of its own attempt: re-run all jobs.

The key. Only export, upload and processing are given it, only in a run of `main`, and only on
one of GitHub's own runners (RUNNER_ENVIRONMENT), never a self-hosted one that took the label.
Before any command runs, the three values are taken out of the process's environment
(take_environment), so no child process
inherits them: xcodebuild gets the key as a file and the two ids as arguments, and the API's token
is signed by `openssl` from that file. The file exists only for the length of one command, or of
one request to the API, in a folder of the runner's temporary directory that only its owner can
read, and the step fails if it is still there afterwards. No step prints the key or a token, and
nothing that holds them is uploaded. The ids (the issuer's with or without its hyphens), the team
once it is read, an Apple certificate's holder, a quoted team name, e-mail addresses and anything
shaped like a token are replaced in what the steps say and in every line of a command's output,
whatever their case (redact): GitHub's own masking matches a secret's exact text only, and the
repository's logs are public. The API's token rides only on the request to Apple, never on a
redirect. A command is printed on one line after "+ ", and its output quoted (quoted), so no line
of either is read by the runner as a workflow command.

Adapted from Tadayo's tools/ci/ios_release_steps.py (beurni2/tadayo at 9e4fda0, ADR-018), read and
never run: the two jobs, the ad hoc archive, the tar handed over as data, the key's file, the
redaction, the entitlement and icon checks.

Exit 0 when the step passes or is skipped, 1 when it fails, 2 on bad usage.

Tests: python3 tools/ci/app_release_steps_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import base64
import contextlib
import http.client
import json
import os
import plistlib
import re
import shutil
import struct
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.parsers.expat
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(HERE)  # after the standard library, never before it
import app_steps  # noqa: E402

APP = app_steps.APP
ENVIRONMENTS = ("prod", "dev")
UPLOADS = ("prod",)  # the environments a run may upload: never the Lab
BUNDLE_ID = "com.monbro.app"
# expo prebuild names the Xcode project, its scheme and the app after the app's name ("Mon Bro"),
# without the space.
PROJECT = "MonBro"
APP_PRODUCT = PROJECT + ".app"
ARCHIVED_APP = "Applications/" + APP_PRODUCT
ARCHIVE_NAME = PROJECT + ".xcarchive"
PACKED_NAME = ARCHIVE_NAME + ".tar"
BUNDLE = "main.jsbundle"
# GitHub's Xcode 27 image (actions/runner-images, images/macos/xcode-27-arm64-Readme.md, image
# 20261123.0387.2, read 2026-12-08): Xcode 27.2 at this path, 27.1 the default. Expo SDK 58 asks
# for Xcode 26.4 or later (docs.expo.dev/versions/latest).
XCODE_VERSION = "27.2"
DEVELOPER_DIR = "/Applications/Xcode_27.2.app/Contents/Developer"
ICON_NAME = "AppIcon"
ICON_PIXELS = 120
# What an archived app may hold in its entitlements: what signing adds. The app declares none
# (expo prebuild's MonBro.entitlements is empty), so anything else is a capability nobody asked
# for, which automatic signing could go on to turn on at Apple.
ARCHIVED_ENTITLEMENTS = {"application-identifier", "com.apple.developer.team-identifier", "get-task-allow"}
EXPORTED_ENTITLEMENTS = ARCHIVED_ENTITLEMENTS | {"beta-reports-active", "keychain-access-groups"}
NESTED_SUFFIXES = (".app", ".appex", ".xpc")
TEAM_ID = re.compile(r"[A-Z0-9]{10}")
KEY_ID = re.compile(r"[A-Z0-9]{10}")
ISSUER_ID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
RUN_NUMBER = re.compile(r"[1-9][0-9]{0,8}")
APP_ID = re.compile(r"[1-9][0-9]{0,19}")
MAIN = "refs/heads/main"  # the only ref an upload runs from (ADR-036)
VERSION = re.compile(r"(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})")
KEY_START = "-----BEGIN PRIVATE KEY-----"
# What export, upload and processing are given, and no child process may inherit.
KEY_NAMES = ("ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_KEY_P8")
# A token signed with the key, as App Store Connect's API takes one.
TOKEN = re.compile(r"eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}")
HIDDEN = "***"
# What xcodebuild's signing lines can say of the people behind the team.
HOLDER = re.compile(r"(Apple (?:Distribution|Development)|iPhone (?:Distribution|Developer)): [^\n(\"]*")
TEAM_NAME = re.compile(r"([Tt]eam \")[^\"\n]*(\")")
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
UNREADABLE = (OSError, ValueError, KeyError, plistlib.InvalidFileException,
              xml.parsers.expat.ExpatError, zipfile.BadZipFile, tarfile.TarError)
# Python's own check of a tar member, where this Python has it (3.12, and later 3.9s).
DATA_ONLY = {"filter": "data"} if hasattr(tarfile, "data_filter") else {}
# The tar's members and size, well above an archive's (350 entries and 195 MB in run 48056545821).
MAX_MEMBERS = 50_000
MAX_BYTES = 4 * 1024 ** 3
PLAIN_TYPES = (tarfile.REGTYPE, tarfile.AREGTYPE, tarfile.DIRTYPE)
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
LOG_TAIL = 80
# What a build log's reader needs from xcodebuild's thousands of lines.
SHOWN = re.compile(r"\berror\b:|\*\* [A-Z ]+ (SUCCEEDED|FAILED) \*\*|^Error:|BUILD FAILED")
FAILED_COMMANDS = "The following build commands failed:"

# App Store Connect's API (its OpenAPI document 4.6.1, read 2026-12-08: /v1/bundleIds, /v1/apps,
# /v1/apps/{id}/buildUploads, /v1/builds).
API = "https://api.appstoreconnect.apple.com"
API_TIMEOUT = 30
TOKEN_SECONDS = 10 * 60  # Apple takes at most 20 minutes; each request gets a fresh one
POLL_SECONDS = 30
# Below the step's timeout in app-release.yml by more than a last round of requests can take
# (two of them, each TRIES times API_TIMEOUT, with the waits between).
PROCESSING_MINUTES = 45
TRIES = 5  # requests in a row that may fail on the way (a 5xx, 429, a dropped connection)

# The Android APK: universal, all four ABIs (TECH-DESIGN section 2), so it installs on a 32-bit
# phone as on the emulator.
ANDROID_GRADLE = ["./gradlew", "--no-daemon", "--stacktrace", "assembleRelease",
                  "-PreactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64"]
# Four ABIs took 19 and 28 minutes on GitHub (run 48056545821), against 10 to 14 for the
# emulator's one, so the universal build gets its own limit, under the step's in app-release.yml.
ANDROID_TIMEOUT = 60 * 60
ANDROID_APK = "android/app/build/outputs/apk/release/app-release.apk"
ANDROID_MAP = "android/app/build/generated/sourcemaps/react/release/index.android.bundle.map"
ANDROID_BUNDLE = "assets/index.android.bundle"


# Pure helpers, tested on their own.

def png_size(data):
    """(width, height) of a PNG, or None. Xcode writes an app's PNGs with a chunk of its own
    before IHDR, so the chunks are walked until IHDR."""
    if not data.startswith(PNG_SIGNATURE):
        return None
    at = len(PNG_SIGNATURE)
    while at + 8 <= len(data):
        length, kind = struct.unpack(">I4s", data[at:at + 8])
        if kind == b"IHDR":
            if length < 8 or at + 16 > len(data):
                return None
            return struct.unpack(">II", data[at + 8:at + 16])
        at += 12 + length
    return None


def table(value):
    """`value` when it is a dictionary, else an empty one: a plist's shape is never assumed."""
    return value if isinstance(value, dict) else {}


def primary_icon(info):
    return table(table(info.get("CFBundleIcons")).get("CFBundlePrimaryIcon"))


def icon_name(info):
    """The app icon's name, where asset compilation writes it for an iPhone app, or at the top."""
    return primary_icon(info).get("CFBundleIconName", info.get("CFBundleIconName"))


def icon_files(info):
    """The app icon's file names, as its Info.plist lists them (without @2x and .png)."""
    files = primary_icon(info).get("CFBundleIconFiles")
    return [f for f in files if isinstance(f, str)] if isinstance(files, list) else []


def bundle_problems(info, build, version):
    """What's wrong with the app's Info.plist values."""
    problems = []
    if info.get("CFBundleIdentifier") != BUNDLE_ID:
        problems.append(f"its bundle id is {info.get('CFBundleIdentifier')!r}, not {BUNDLE_ID}")
    if info.get("CFBundleVersion") != build:
        problems.append(f"its build number is {info.get('CFBundleVersion')!r}, not the run's {build}")
    if info.get("CFBundleShortVersionString") != version:
        problems.append(f"its version is {info.get('CFBundleShortVersionString')!r}, not app.json's {version}")
    return problems


def entitlement_problems(entitlements, team=None):
    """What's wrong with the app's entitlements. With a team, the app is signed for App Store
    Connect, and its team, its application identifier and get-task-allow are checked too."""
    problems = []
    allowed = ARCHIVED_ENTITLEMENTS if team is None else EXPORTED_ENTITLEMENTS
    extra = sorted(str(key) for key in entitlements if key not in allowed)
    if extra:
        problems.append("it holds entitlements the app doesn't declare: " + ", ".join(extra))
    if team is not None:
        if entitlements.get("com.apple.developer.team-identifier") != team:
            problems.append("its team isn't the one App Store Connect names for the bundle id")
        if entitlements.get("application-identifier") != f"{team}.{BUNDLE_ID}":
            problems.append(f"its application identifier isn't that team's {BUNDLE_ID}")
        if entitlements.get("get-task-allow"):
            problems.append("it allows a debugger (get-task-allow)")
    return problems


def nested_code(app):
    """The apps, extensions and services inside an app, as paths from it, sorted."""
    found = []
    for folder, names, _ in os.walk(app):
        for name in names:
            if name.lower().endswith(NESTED_SUFFIXES):
                found.append(os.path.relpath(os.path.join(folder, name), app))
    return sorted(found)


def export_options(team, destination):
    return {"method": "app-store-connect", "destination": destination, "teamID": team,
            "signingStyle": "automatic", "manageAppVersionAndBuildNumber": False,
            "uploadSymbols": True}


def take_environment(environ):
    """A copy of the environment for the steps to read, with the key's three values removed
    from `environ` itself, so that nothing this process starts inherits them."""
    taken = dict(environ)
    for name in KEY_NAMES:
        environ.pop(name, None)
    return taken


def unsafe_member(member):
    """Why a tar member may not be unpacked, or None: only folders and plain files, each inside
    the archive's own folder."""
    parts = member.name.split("/")
    if member.name.startswith("/") or ".." in parts or parts[0] != ARCHIVE_NAME:
        return f"{member.name!r} is outside {ARCHIVE_NAME}"
    if member.type not in PLAIN_TYPES:
        return f"{member.name!r} is neither a folder nor a plain file"
    return None


def plain_member(member):
    """The member as it is unpacked: its own mode alone, no owner, no set-id bits."""
    member.mode &= 0o755
    member.uid = member.gid = 0
    member.uname = member.gname = ""
    return member


def quoted(line):
    """A line of a command's output as it is printed: after a bar, since the runner reads a
    workflow command (`::name::`) only at a line's start, and with the older form (`##[name]`),
    which it finds anywhere in a line, broken."""
    return "| " + line.rstrip("\n").replace("##[", "## [")


def b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def der_signature_to_raw(der):
    """An ECDSA P-256 signature as `openssl dgst -sign` writes it (DER: a SEQUENCE of two
    INTEGERs), as JWT's ES256 takes it: r and s, 32 bytes each. ValueError on anything else."""
    def length(at):
        if at >= len(der):
            raise ValueError("the signature ends early")
        first = der[at]
        if first < 0x80:
            return first, at + 1
        count = first & 0x7F
        if count not in (1, 2) or at + 1 + count > len(der):
            raise ValueError("the signature's length is misshapen")
        return int.from_bytes(der[at + 1:at + 1 + count], "big"), at + 1 + count

    if not der or der[0] != 0x30:
        raise ValueError("the signature isn't a DER sequence")
    total, at = length(1)
    if at + total != len(der):
        raise ValueError("the signature's length isn't its size")
    parts = []
    for _ in range(2):
        if at >= len(der) or der[at] != 0x02:
            raise ValueError("the signature doesn't hold two integers")
        size, at = length(at + 1)
        value = der[at:at + size]
        at += size
        if size == 0 or len(value) != size:
            raise ValueError("an integer of the signature is misshapen")
        value = value.lstrip(b"\0")
        if len(value) > 32:
            raise ValueError("an integer of the signature is longer than P-256's")
        parts.append(value.rjust(32, b"\0"))
    if at != len(der):
        raise ValueError("the signature has bytes after its two integers")
    return b"".join(parts)


def api_token(key_id, issuer, sign, now):
    """A token for App Store Connect's API: a JWT signed with ES256 by `sign` (bytes to DER)."""
    header = {"alg": "ES256", "kid": key_id, "typ": "JWT"}
    issued = int(now)
    payload = {"iss": issuer, "iat": issued, "exp": issued + TOKEN_SECONDS, "aud": "appstoreconnect-v1"}
    signing_input = ".".join(b64url(json.dumps(part, separators=(",", ":")).encode("utf-8"))
                             for part in (header, payload))
    return signing_input + "." + b64url(der_signature_to_raw(sign(signing_input.encode("ascii"))))


def details(entries):
    """Apple's errors, warnings or infos (StateDetail: code and description), as lines."""
    lines = []
    for entry in entries if isinstance(entries, list) else []:
        entry = table(entry)
        code, text = entry.get("code"), entry.get("description")
        lines.append(" ".join(str(part) for part in (code and f"{code}:", text) if part) or "(no text)")
    return lines


def read_upload(answer, build, version):
    """The build upload of this build and version in an answer of /v1/apps/{id}/buildUploads, as
    (state, errors, warnings), or None while there is none."""
    found = [table(entry) for entry in answer.get("data") or [] if isinstance(entry, dict)]
    found = [entry for entry in found
             if table(entry.get("attributes")).get("cfBundleVersion") == build
             and table(entry.get("attributes")).get("cfBundleShortVersionString") == version]
    if not found:
        return None
    found.sort(key=lambda entry: str(table(entry.get("attributes")).get("uploadedDate") or ""))
    state = table(table(found[-1].get("attributes")).get("state"))
    return (str(state.get("state")), details(state.get("errors")), details(state.get("warnings")))


def read_build(answer, build):
    """The processing state of this build in an answer of /v1/builds, or None while it has none."""
    for entry in answer.get("data") or []:
        attributes = table(table(entry).get("attributes"))
        if attributes.get("version") == build:
            return str(attributes.get("processingState"))
    return None


class ApiError(Exception):
    def __init__(self, text, passing=False, missing=False):
        super().__init__(text)
        self.passing = passing  # worth asking again: a 5xx, a 429, a dropped connection
        self.missing = missing  # 404: the resource isn't there


def api_get(path, query, token, opener=urllib.request.urlopen):
    """GET App Store Connect's `path` with `query`; its JSON answer, or ApiError naming Apple's
    error (never the token)."""
    url = API + path + ("?" + urllib.parse.urlencode(query) if query else "")
    request = urllib.request.Request(url, headers={"Accept": "application/json"})
    # Never sent on to wherever a redirect points.
    request.add_unredirected_header("Authorization", "Bearer " + token)
    try:
        with opener(request, timeout=API_TIMEOUT) as answer:
            body = answer.read()
    except urllib.error.HTTPError as error:
        try:
            errors = json.loads(error.read() or b"{}").get("errors") or []
            said = "; ".join(" ".join(str(table(e).get(k)) for k in ("code", "detail") if table(e).get(k))
                             for e in errors)
        except (ValueError, AttributeError, OSError):
            said = ""
        raise ApiError(f"App Store Connect answered {error.code} to {path}" + (f": {said}" if said else ""),
                       passing=error.code == 429 or error.code >= 500, missing=error.code == 404) from None
    except (urllib.error.URLError, OSError, http.client.HTTPException) as error:
        reason = getattr(error, "reason", type(error).__name__)
        raise ApiError(f"App Store Connect couldn't be reached for {path} ({reason})", passing=True) from None
    try:
        value = json.loads(body)
    except ValueError:
        raise ApiError(f"App Store Connect's answer to {path} isn't JSON") from None
    if not isinstance(value, dict):
        raise ApiError(f"App Store Connect's answer to {path} isn't an object")
    return value


class LogFilter:
    """Which lines of a build log to print: SHOWN's, and the list of commands xcodebuild says
    failed, its indented lines and its count."""

    def __init__(self):
        self.listing = False

    def show(self, line):
        if self.listing and (line.startswith("\t") or re.match(r"\([0-9]+ failures?\)", line)):
            return True
        self.listing = FAILED_COMMANDS in line
        return self.listing or bool(SHOWN.search(line))


class Shell:
    """Runs commands in the repository, every line they print passed through `redact` and
    printed as `quoted` gives it. With a log file, all of a command's output goes there and
    only the lines LogFilter shows are printed. The tests replace it with a recording fake."""

    def __init__(self, root):
        self.root = root
        self.redact = lambda text: text

    def run(self, cmd, env=None, cwd=None, log=None):
        # The command on one line, quoted like its output.
        shown_cmd = self.redact("+ " + " ".join(" ".join(arg.splitlines()) for arg in cmd)).replace("##[", "## [")
        print(shown_cmd, flush=True)
        try:
            out = None
            if log is not None:
                os.makedirs(os.path.dirname(log), exist_ok=True)
                out = open(log, "a", encoding="utf-8")
                out.write(shown_cmd + "\n")
                out.flush()
            with subprocess.Popen(cmd, cwd=cwd or self.root, env=env, stdout=subprocess.PIPE,
                                  stderr=subprocess.STDOUT, text=True, errors="replace") as process:
                shown = LogFilter()
                for line in process.stdout:
                    line = self.redact(line)
                    if out is not None:
                        out.write(line)
                        out.flush()  # a step killed by its timeout still leaves its log
                    if out is None or shown.show(line):
                        print(quoted(line), flush=True)
                return process.wait()
        except FileNotFoundError:
            print(f"app-release: {cmd[0]} isn't installed", flush=True)
            return 127
        finally:
            if log is not None and out is not None:
                out.close()

    def capture(self, cmd, env=None, cwd=None, data=None):
        """Runs cmd and answers its exit code, output and errors, as bytes."""
        try:
            result = subprocess.run(cmd, cwd=cwd or self.root, env=env, input=data, capture_output=True)
        except FileNotFoundError:
            return 127, b"", f"{cmd[0]} isn't installed".encode()
        return result.returncode, result.stdout, result.stderr


class Steps:
    def __init__(self, root, shell, environ=None, child_environ=None, opener=urllib.request.urlopen,
                 now=time.time, sleep=time.sleep, gradle=app_steps.gradle):
        self.root = root
        self.shell = shell
        # What the steps read (the key among it), and what the commands they start inherit (the
        # process's own environment, from which main took the key).
        self.environ = os.environ if environ is None else environ
        self.child_environ = os.environ if child_environ is None else child_environ
        self.opener, self.now, self.sleep, self.gradle = opener, now, sleep, gradle
        temp = self.environ.get("RUNNER_TEMP") or "/tmp"
        self.out = os.path.join(temp, "app-release-out")
        self.incoming = os.path.join(temp, "app-release-in")
        self.key_dir = os.path.join(temp, "app-release-key")
        self.team_id = None  # redacted too, once team() has read it
        shell.redact = self.redact

    # Helpers

    def say(self, step, text):
        # One line, whatever a tool's own message held, so none of it starts a line.
        text = " ".join(self.redact(text).splitlines())
        print(f"app-release: {step}: " + text.replace("##[", "## ["), flush=True)

    def redact(self, text):
        """`text` without the key's ids, in any case, or anything shaped like a token."""
        values = []
        for name, shape in (("ASC_KEY_ID", KEY_ID), ("ASC_ISSUER_ID", ISSUER_ID)):
            value = self.environ.get(name, "")
            if shape.fullmatch(value):
                values += [value, value.replace("-", "")]
        if self.team_id:
            values.append(self.team_id)
        for value in values:
            text = re.sub(re.escape(value), HIDDEN, text, flags=re.IGNORECASE)
        text = HOLDER.sub(lambda found: f"{found.group(1)}: {HIDDEN} ", text)
        text = TEAM_NAME.sub(lambda found: f"{found.group(1)}{HIDDEN}{found.group(2)}", text)
        text = EMAIL.sub(HIDDEN, text)
        return TOKEN.sub(HIDDEN, text)

    def path(self, *parts):
        return os.path.join(self.root, *parts)

    def inputs(self):
        """(environment, upload), or raises ValueError."""
        environment = self.environ.get("RELEASE_ENVIRONMENT", "")
        if environment not in ENVIRONMENTS:
            raise ValueError(f"RELEASE_ENVIRONMENT is {environment!r}, not one of " + ", ".join(ENVIRONMENTS))
        upload = self.environ.get("RELEASE_UPLOAD", "")
        if upload not in ("true", "false"):
            raise ValueError(f"RELEASE_UPLOAD is {upload!r}, not true or false")
        if upload == "true" and environment not in UPLOADS:
            raise ValueError(f"a {environment} build is never uploaded: it keeps the Lab, and only a "
                             "prod build, without it, goes to Apple")
        if upload == "true" and self.environ.get("GITHUB_REF") != MAIN:
            raise ValueError(f"an upload runs from main alone, and this run is of "
                             f"{self.environ.get('GITHUB_REF') or 'no ref'!r}: a dry run builds any branch")
        return environment, upload == "true"

    def signing_runner(self):
        """Raises ValueError unless this is one of GitHub's own runners: the key never goes to a
        self-hosted machine that took the xcode-27 label."""
        if self.environ.get("RUNNER_ENVIRONMENT") != "github-hosted":
            raise ValueError("the key is used on GitHub's own runners alone, and RUNNER_ENVIRONMENT is "
                             f"{self.environ.get('RUNNER_ENVIRONMENT')!r}")

    def build_number(self):
        number = self.environ.get("GITHUB_RUN_NUMBER", "")
        attempt = self.environ.get("GITHUB_RUN_ATTEMPT", "")
        if not RUN_NUMBER.fullmatch(number) or not RUN_NUMBER.fullmatch(attempt):
            raise ValueError("GITHUB_RUN_NUMBER and GITHUB_RUN_ATTEMPT aren't a run's")
        return f"{number}.{attempt}"

    def app_version(self):
        """app.json's version, after checking its bundle id is BUNDLE_ID; ValueError otherwise.
        The config is static (app_steps.py's preview refuses an app.config)."""
        with open(self.path(APP, "app.json"), encoding="utf-8") as f:
            expo = table(table(json.load(f)).get("expo"))
        version = expo.get("version")
        if not isinstance(version, str) or not VERSION.fullmatch(version):
            raise ValueError(f"app.json's version is {version!r}, not three numbers")
        if table(expo.get("ios")).get("bundleIdentifier") != BUNDLE_ID:
            raise ValueError(f"app.json's ios.bundleIdentifier isn't {BUNDLE_ID}")
        return version

    def release_env(self, environment, extra=None):
        """The environment the build's commands run in: the process's own, without any
        EXPO_PUBLIC_ variable the runner may hold (the app's API address stays its default, dev's),
        with Expo's telemetry off and EXPO_PUBLIC_MONBRO_ENV the run's environment."""
        env = {k: v for k, v in self.child_environ.items() if not k.startswith("EXPO_PUBLIC_")}
        env.update(app_steps.QUIET)
        env["EXPO_PUBLIC_MONBRO_ENV"] = environment
        env.update(extra or {})
        return env

    def xcode_env(self, extra=None):
        env = dict(self.child_environ)
        env["DEVELOPER_DIR"] = DEVELOPER_DIR
        env.update(extra or {})
        return env

    def key(self):
        """(key id, issuer id, the key's text), or raises ValueError. Never printed."""
        key_id = self.environ.get("ASC_KEY_ID", "")
        issuer = self.environ.get("ASC_ISSUER_ID", "")
        text = self.environ.get("ASC_KEY_P8", "")
        if not KEY_ID.fullmatch(key_id):
            raise ValueError("ASC_KEY_ID (environment release) isn't a key id")
        if not ISSUER_ID.fullmatch(issuer):
            raise ValueError("ASC_ISSUER_ID (environment release) isn't an issuer id")
        if not text.strip().startswith(KEY_START):
            raise ValueError("ASC_KEY_P8 (environment release) isn't a .p8 file's whole text")
        return key_id, issuer, text

    @contextlib.contextmanager
    def key_file(self):
        """The key as a file for one command: (its path, key id, issuer id). Removed after; if it
        can't be, RuntimeError, which fails the step."""
        if not self.environ.get("RUNNER_TEMP"):
            raise ValueError("RUNNER_TEMP isn't set, and the key is never written to a shared "
                             "temporary folder")
        key_id, issuer, text = self.key()
        shutil.rmtree(self.key_dir, ignore_errors=True)
        os.makedirs(self.key_dir, mode=0o700)
        path = os.path.join(self.key_dir, f"AuthKey_{key_id}.p8")
        try:
            with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
                f.write(text if text.endswith("\n") else text + "\n")
            yield path, key_id, issuer
        finally:
            shutil.rmtree(self.key_dir, ignore_errors=True)
            if os.path.lexists(self.key_dir):
                raise RuntimeError("the key's folder couldn't be removed")

    def token(self):
        """A fresh token for the API, signed by openssl from the key's file, which exists only
        while it signs."""
        with self.key_file() as (path, key_id, issuer):
            def sign(message):
                code, out, _ = self.shell.capture(["openssl", "dgst", "-sha256", "-sign", path],
                                                  env=self.child_environ, data=message)
                if code != 0:
                    raise ValueError("openssl couldn't sign the API's token with ASC_KEY_P8")
                return out
            return api_token(key_id, issuer, sign, self.now())

    def get(self, path, query):
        """The API's answer, each request with a fresh token; ApiError when it fails TRIES times
        in a row on the way, or once otherwise."""
        for attempt in range(1, TRIES + 1):
            try:
                return api_get(path, query, self.token(), opener=self.opener)
            except ApiError as error:
                if not error.passing or attempt == TRIES:
                    raise
                self.say("api", f"{error}; asking again in {POLL_SECONDS} s ({attempt} of {TRIES})")
                self.sleep(POLL_SECONDS)

    def team(self):
        """The team that App Store Connect's record of the bundle id names (its seedId, the App
        ID prefix, which is the team's id); ValueError when there is none. Never printed."""
        answer = self.get("/v1/bundleIds", {"filter[identifier]": BUNDLE_ID,
                                            "fields[bundleIds]": "identifier,seedId", "limit": "200"})
        seeds = {table(table(entry).get("attributes")).get("seedId")
                 for entry in answer.get("data") or []
                 if table(table(entry).get("attributes")).get("identifier") == BUNDLE_ID}
        if len(seeds) != 1 or not TEAM_ID.fullmatch(str(next(iter(seeds)))):
            raise ValueError(f"App Store Connect has no single record of {BUNDLE_ID} with a team id")
        self.team_id = str(seeds.pop())
        return self.team_id

    def app_id(self):
        answer = self.get("/v1/apps", {"filter[bundleId]": BUNDLE_ID, "fields[apps]": "bundleId",
                                       "limit": "200"})
        ids = [str(table(entry).get("id")) for entry in answer.get("data") or []
               if table(table(entry).get("attributes")).get("bundleId") == BUNDLE_ID]
        if len(ids) != 1:
            raise ValueError(f"App Store Connect has {len(ids)} app records for {BUNDLE_ID}, not one")
        if not APP_ID.fullmatch(ids[0]):
            raise ValueError(f"App Store Connect's id for {BUNDLE_ID} isn't digits")
        return ids[0]

    def ios(self, *parts):
        return self.path(APP, "ios", *parts)

    def archive_path(self):
        return os.path.join(self.out, ARCHIVE_NAME)

    def packed_path(self):
        return os.path.join(self.out, PACKED_NAME)

    def app_path(self):
        return os.path.join(self.archive_path(), "Products", "Applications", APP_PRODUCT)

    def source_map(self):
        return os.path.join(self.out, BUNDLE + ".map")

    def log(self, name):
        return os.path.join(self.out, "logs", name)

    def tail(self, name):
        try:
            with open(self.log(name), encoding="utf-8", errors="replace") as f:
                lines = f.readlines()
        except OSError:
            return
        print(f"--- the last {LOG_TAIL} lines of {name} ---")
        for line in lines[-LOG_TAIL:]:
            print(quoted(self.redact(line)))

    @staticmethod
    def read_plist(path):
        with open(path, "rb") as f:
            value = plistlib.load(f)
        if not isinstance(value, dict):
            raise ValueError(f"{os.path.basename(path)} isn't a dictionary")
        return value

    def entitlements(self, bundle):
        """The bundle's signed entitlements; an empty dictionary when it is signed with none."""
        code, out, err = self.shell.capture(["codesign", "-d", "--entitlements", "-", "--xml", bundle],
                                            env=self.xcode_env())
        if code != 0:
            raise ValueError(f"codesign can't read {os.path.basename(bundle)}'s signature: "
                             f"{err.decode('utf-8', 'replace').strip()[:200]}")
        if not out.strip():
            return {}
        value = plistlib.loads(out)
        if not isinstance(value, dict):
            raise ValueError("the entitlements aren't a dictionary")
        return value

    def release_check(self, step, bundle, environment):
        """apps/mobile/scripts/release-check.mts over one bundle (its map beside it, when there is
        one): no Lab in prod; with --lab, every mark of it in dev."""
        cmd = ["node", "scripts/release-check.mts", bundle] + (["--lab"] if environment == "dev" else [])
        code = self.shell.run(cmd, env=self.child_environ, cwd=self.path(APP))
        if code != 0:
            self.say(step, f"the release check failed on {os.path.basename(bundle)} (exit {code})")
        return code

    # The steps

    def plan(self):
        try:
            environment, upload = self.inputs()
            build = self.build_number()
            version = self.app_version()
        except (OSError, ValueError) as error:
            self.say("plan", str(error))
            return 1
        lab = ("with EXPO_PUBLIC_MONBRO_ENV=prod, so without the Lab" if environment == "prod"
               else "keeping the Lab, checked to hold it, never uploaded")
        self.say("plan", f"{BUNDLE_ID} {version}, build {build}, {environment}: {lab}; "
                         + ("the iPhone build signed for App Store Connect, uploaded, and Apple's "
                            "processing state read back" if upload else
                            "a dry run: built and checked, nothing signed for Apple and nothing uploaded"))
        return 0

    def toolchain(self):
        if not os.path.isdir(DEVELOPER_DIR):
            self.say("toolchain", f"Xcode {XCODE_VERSION} isn't on this runner at {DEVELOPER_DIR}")
            return 1
        code, out, err = self.shell.capture(["xcodebuild", "-version"], env=self.xcode_env())
        lines = out.decode("utf-8", "replace").strip().splitlines()
        if code != 0 or not lines or lines[0] != f"Xcode {XCODE_VERSION}":
            self.say("toolchain", f"expected Xcode {XCODE_VERSION}, got "
                                  f"{(lines[0] if lines else err.decode('utf-8', 'replace').strip())!r}")
            return 1
        self.say("toolchain", " ".join(lines))
        return 0

    def prebuild(self):
        try:
            environment, _ = self.inputs()
            build = self.build_number()
            version = self.app_version()
        except (OSError, ValueError) as error:
            self.say("prebuild", str(error))
            return 1
        # CocoaPods asks for a UTF-8 locale.
        env = self.release_env(environment, {"DEVELOPER_DIR": DEVELOPER_DIR, "LANG": "en_US.UTF-8",
                                             "LC_ALL": "en_US.UTF-8"})
        code = self.shell.run(["pnpm", "--dir", APP, "exec", "expo", "prebuild", "--platform", "ios",
                               "--no-install", "--clean"], env=env)
        if code != 0:
            self.say("prebuild", "expo prebuild failed")
            return code
        plist = self.ios(PROJECT, "Info.plist")
        try:
            info = self.read_plist(plist)
            if info.get("CFBundleShortVersionString") != version:
                raise ValueError(f"prebuild wrote the version {info.get('CFBundleShortVersionString')!r}, "
                                 f"not app.json's {version}")
            info["CFBundleVersion"] = build
            with open(plist, "wb") as f:
                plistlib.dump(info, f)
        except UNREADABLE as error:
            self.say("prebuild", f"{PROJECT}/Info.plist: {error}")
            return 1
        code = self.shell.run(["pod", "install"], env=env, cwd=self.ios(), log=self.log("pods.log"))
        if code != 0:
            self.say("prebuild", "pod install failed")
            self.tail("pods.log")
            return code
        # What CocoaPods resolved, each pod's version and checksum, kept with the logs: prebuild
        # --clean writes the iOS project afresh, so no Podfile.lock is committed to pin them.
        if not os.path.isfile(self.ios("Podfile.lock")):
            self.say("prebuild", "pod install wrote no Podfile.lock")
            return 1
        os.makedirs(os.path.dirname(self.log("Podfile.lock")), exist_ok=True)
        shutil.copyfile(self.ios("Podfile.lock"), self.log("Podfile.lock"))
        self.say("prebuild", f"{PROJECT}.xcworkspace for {environment}, build {build}")
        return 0

    def archive(self):
        try:
            environment, _ = self.inputs()
            build = self.build_number()
        except ValueError as error:
            self.say("archive", str(error))
            return 1
        shutil.rmtree(self.archive_path(), ignore_errors=True)
        if os.path.lexists(self.source_map()):
            os.remove(self.source_map())
        os.makedirs(self.out, exist_ok=True)
        # Ad hoc: no certificate, profile or account. The bundle phase reads the environment.
        env = self.release_env(environment, {"DEVELOPER_DIR": DEVELOPER_DIR, "SOURCEMAP_FILE": self.source_map()})
        code = self.shell.run(
            ["xcodebuild", "archive", "-workspace", self.ios(PROJECT + ".xcworkspace"), "-scheme", PROJECT,
             "-configuration", "Release", "-destination", "generic/platform=iOS",
             "-archivePath", self.archive_path(), "-derivedDataPath", os.path.join(self.out, "DerivedData"),
             "CODE_SIGN_STYLE=Manual", "CODE_SIGN_IDENTITY=-", "AD_HOC_CODE_SIGNING_ALLOWED=YES",
             "PROVISIONING_PROFILE_SPECIFIER=", "DEVELOPMENT_TEAM="],
            env=env, log=self.log("archive.log"))
        if code != 0:
            self.say("archive", "xcodebuild archive failed")
            self.tail("archive.log")
            return code
        if not os.path.isdir(self.app_path()):
            self.say("archive", f"the archive holds no {APP_PRODUCT}")
            return 1
        if not os.path.isfile(self.source_map()):
            self.say("archive", f"the bundle phase wrote no source map at {self.source_map()}")
            return 1
        self.say("archive", f"{APP_PRODUCT}, build {build}, {environment}")
        return 0

    def check(self):
        try:
            environment, _ = self.inputs()
            build = self.build_number()
            version = self.app_version()
            problems = self.archive_problems(build, version)
        except UNREADABLE as error:
            self.say("check", f"the archive can't be read: {error}")
            return 1
        for problem in problems:
            self.say("check", problem)
        if problems:
            return 1
        # The release check reads a copy, with the source map beside it where the build left one.
        folder = os.path.join(self.out, "check")
        shutil.rmtree(folder, ignore_errors=True)
        os.makedirs(folder)
        bundle = os.path.join(folder, BUNDLE)
        source = os.path.join(self.app_path(), BUNDLE)
        if not os.path.isfile(source) or os.path.islink(source):
            self.say("check", f"the app holds no {BUNDLE}")
            return 1
        shutil.copyfile(source, bundle)
        if os.path.isfile(self.source_map()):
            shutil.copyfile(self.source_map(), bundle + ".map")
        code = self.release_check("check", bundle, environment)
        if code != 0:
            return code
        self.say("check", f"the {environment} archive holds what it must and nothing it mustn't"
                          + ("" if os.path.isfile(bundle + ".map") else " (its bundle read without its map)"))
        return 0

    def archive_problems(self, build, version):
        app = self.app_path()
        info = self.read_plist(os.path.join(app, "Info.plist"))
        archived = self.read_plist(os.path.join(self.archive_path(), "Info.plist"))
        properties = table(archived.get("ApplicationProperties"))
        problems = []
        if properties.get("ApplicationPath") != ARCHIVED_APP:
            problems.append(f"the archive names {properties.get('ApplicationPath')!r} as its app, not {ARCHIVED_APP}")
        if properties.get("CFBundleIdentifier") != BUNDLE_ID:
            problems.append(f"the archive's app is {properties.get('CFBundleIdentifier')!r}, not {BUNDLE_ID}")
        apps = sorted(os.listdir(os.path.dirname(app)))
        if apps != [APP_PRODUCT]:
            problems.append(f"the archive's Applications holds {apps!r}, not the app alone")
        nested = nested_code(app)
        if nested:
            problems.append(f"the app carries other code bundles: {nested!r}")
        problems += [f"the app: {p}" for p in bundle_problems(info, build, version)]
        # The icon (ITMS-90022, ITMS-90713).
        if icon_name(info) != ICON_NAME:
            problems.append(f"the app's CFBundleIconName is {icon_name(info)!r}, not {ICON_NAME}")
        sizes = {}
        for name in icon_files(info):
            if "/" in name:  # a file of the app itself, never a path out of it
                continue
            path = os.path.join(app, f"{name}@2x.png")
            if os.path.isfile(path):
                with open(path, "rb") as f:
                    sizes[name] = png_size(f.read(4096))
        if (ICON_PIXELS, ICON_PIXELS) not in sizes.values():
            problems.append(f"the app holds no {ICON_PIXELS}-pixel iPhone icon file among the ones "
                            f"its Info.plist names ({sizes or 'none'})")
        problems += [f"the app: {p}" for p in entitlement_problems(self.entitlements(app))]
        # Entitlements a file in the archive could hand the export, besides the signature's.
        for folder, _, names in os.walk(app):
            for name in sorted(n for n in names if n.endswith(".xcent")):
                path = os.path.join(folder, name)
                shown = os.path.relpath(path, app)
                problems += [f"{shown}: {p}" for p in entitlement_problems(self.read_plist(path))]
        return problems

    def pack(self):
        if not os.path.isdir(self.app_path()):
            self.say("pack", "there is no archive: the archive step didn't finish")
            return 1
        strays = []
        for folder, names, files in os.walk(self.archive_path()):
            for name in names + files:
                path = os.path.join(folder, name)
                if os.path.islink(path) or not (os.path.isdir(path) or os.path.isfile(path)):
                    strays.append(os.path.relpath(path, self.archive_path()))
        if strays:
            self.say("pack", "the archive holds what isn't a folder or a plain file, which the sign "
                             "job refuses: " + ", ".join(sorted(strays)[:10]))
            return 1
        with tarfile.open(self.packed_path(), "w") as packed:
            packed.add(self.archive_path(), arcname=ARCHIVE_NAME)
        self.say("pack", f"{PACKED_NAME}, {os.path.getsize(self.packed_path())} bytes")
        return 0

    def unpack(self):
        try:
            # The folder the workflow downloaded into holds the one tar, a plain file, and
            # nothing else; it is unpacked into a folder the artifact never touched.
            held = sorted(os.listdir(self.incoming))
            packed_path = os.path.join(self.incoming, PACKED_NAME)
            if held != [PACKED_NAME] or os.path.islink(self.incoming) \
                    or os.path.islink(packed_path) or not os.path.isfile(packed_path):
                self.say("unpack", f"refused: the build job's artifact holds {held!r}, not the one "
                                   f"file {PACKED_NAME}")
                return 1
            shutil.rmtree(self.archive_path(), ignore_errors=True)
            if os.path.lexists(self.archive_path()) or os.path.islink(self.out):
                self.say("unpack", "refused: something is already where the archive goes")
                return 1
            os.makedirs(self.out, exist_ok=True)
            with tarfile.open(packed_path, "r:") as packed:
                members = []
                for member in packed:
                    members.append(member)
                    if len(members) > MAX_MEMBERS:
                        self.say("unpack", f"refused: more than {MAX_MEMBERS} members")
                        return 1
                problems = [p for p in map(unsafe_member, members) if p]
                total = sum(member.size for member in members)
                if total > MAX_BYTES:
                    problems.append(f"its members hold {total} bytes, more than {MAX_BYTES}")
                if problems:
                    self.say("unpack", "refused: " + "; ".join(problems[:10]))
                    return 1
                for member in members:
                    packed.extract(plain_member(member), self.out, numeric_owner=True, **DATA_ONLY)
        except UNREADABLE as error:
            self.say("unpack", f"the build job's archive can't be read: {error}")
            return 1
        if not os.path.isdir(self.app_path()):
            self.say("unpack", f"the archive holds no {APP_PRODUCT}")
            return 1
        self.say("unpack", f"{ARCHIVE_NAME}, {len(members)} entries")
        return 0

    def export(self):
        try:
            _, upload = self.inputs()
            if not upload:
                self.say("export", "a dry run: skipped")
                return 0
            self.signing_runner()
            team = self.team()
        except (OSError, ValueError, RuntimeError, ApiError) as error:
            self.say("export", str(error))
            return 1
        folder = os.path.join(self.out, "export")
        code = self.export_archive("export", team, folder)
        if code != 0:
            return code
        try:
            problems = self.exported_problems(folder, team)
        except UNREADABLE as error:
            self.say("export", f"the exported app can't be read: {error}")
            return 1
        finally:
            shutil.rmtree(folder, ignore_errors=True)
            shutil.rmtree(os.path.join(self.out, "payload"), ignore_errors=True)
        for problem in problems:
            self.say("export", problem)
        if problems:
            return 1
        self.say("export", "signed for App Store Connect, with a distribution profile and the team's "
                           "application identifier")
        return 0

    def exported_problems(self, folder, team):
        packages = sorted(n for n in os.listdir(folder) if n.endswith(".ipa"))
        if len(packages) != 1:
            raise ValueError(f"expected one .ipa in the export, found {packages}")
        payload = os.path.join(self.out, "payload")
        shutil.rmtree(payload, ignore_errors=True)
        with zipfile.ZipFile(os.path.join(folder, packages[0])) as package:
            for member in package.namelist():
                target = os.path.realpath(os.path.join(payload, member))
                if not target.startswith(os.path.realpath(payload) + os.sep):
                    raise ValueError("the .ipa holds a path outside itself")
            package.extractall(payload)
        app = os.path.join(payload, "Payload", APP_PRODUCT)
        problems = []
        nested = nested_code(app)
        if nested:
            problems.append(f"the app carries other code bundles: {nested!r}")
        if not os.path.isfile(os.path.join(app, "embedded.mobileprovision")):
            problems.append("the app holds no provisioning profile")
        problems += [f"the app: {p}" for p in entitlement_problems(self.entitlements(app), team)]
        return problems

    def upload(self):
        try:
            _, upload = self.inputs()
            if not upload:
                self.say("upload", "a dry run: skipped")
                return 0
            self.signing_runner()
            team = self.team()
            build = self.build_number()
        except (OSError, ValueError, RuntimeError, ApiError) as error:
            self.say("upload", str(error))
            return 1
        folder = os.path.join(self.out, "upload")
        code = self.export_archive("upload", team, folder)
        shutil.rmtree(folder, ignore_errors=True)
        if code == 0:
            self.say("upload", f"build {build} is uploaded; the next step reads Apple's processing state")
        return code

    def export_archive(self, destination, team, folder):
        """`xcodebuild -exportArchive` to a folder (export) or to App Store Connect (upload)."""
        if not os.path.isdir(self.app_path()):
            self.say(destination, "there is no archive: the archive step didn't finish")
            return 1
        shutil.rmtree(folder, ignore_errors=True)
        options = os.path.join(self.out, f"{destination}-options.plist")
        log = f"{destination}.log"
        try:
            os.makedirs(self.out, exist_ok=True)
            with open(options, "wb") as f:
                plistlib.dump(export_options(team, destination), f)
            with self.key_file() as (path, key_id, issuer):
                code = self.shell.run(
                    ["xcodebuild", "-exportArchive", "-archivePath", self.archive_path(),
                     "-exportPath", folder, "-exportOptionsPlist", options,
                     "-allowProvisioningUpdates", "-authenticationKeyPath", path,
                     "-authenticationKeyID", key_id, "-authenticationKeyIssuerID", issuer],
                    env=self.xcode_env(), log=self.log(log))
        except (OSError, ValueError, RuntimeError) as error:
            self.say(destination, str(error))
            return 1
        if code != 0:
            self.say(destination, "xcodebuild -exportArchive failed")
            self.tail(log)
        return code

    def processing(self):
        """Apple's verdict on the uploaded build: the upload's state (with Apple's errors and
        warnings) and the build's processing state, read every POLL_SECONDS until Apple decides.
        The API not answering for a while counts as not decided yet."""
        try:
            _, upload = self.inputs()
            if not upload:
                self.say("processing", "a dry run: skipped")
                return 0
            self.signing_runner()
            build = self.build_number()
            version = self.app_version()
        except (OSError, ValueError) as error:
            self.say("processing", str(error))
            return 1
        deadline = self.now() + PROCESSING_MINUTES * 60
        app_id, uploads_readable, last, warnings = None, True, None, []
        while True:
            upload_state = build_state = None
            try:
                if app_id is None:
                    app_id = self.app_id()
                if uploads_readable:
                    try:
                        upload_state = read_upload(self.get(
                            f"/v1/apps/{app_id}/buildUploads",
                            {"filter[cfBundleVersion]": build, "filter[platform]": "IOS",
                             "fields[buildUploads]": "cfBundleShortVersionString,cfBundleVersion,state,uploadedDate",
                             "limit": "20"}), build, version)
                    except ApiError as error:
                        if error.passing:
                            raise
                        uploads_readable = False  # an extra: the build's own state still decides
                        self.say("processing", f"{error}: reading the build alone")
                build_state = read_build(self.get(
                    "/v1/builds", {"filter[app]": app_id, "filter[version]": build,
                                   "filter[preReleaseVersion.version]": version,
                                   "fields[builds]": "version,processingState", "limit": "20"}), build)
            except ApiError as error:
                if not error.passing:
                    self.say("processing", str(error))
                    return 1
                self.say("processing", f"{error}: not decided yet, as far as this run can tell")
            except (ValueError, RuntimeError) as error:
                self.say("processing", str(error))
                return 1
            if upload_state is not None:
                warnings = upload_state[2]
            seen = (upload_state and upload_state[0], build_state)
            if seen != last:
                self.say("processing", f"build {build} ({version}): the upload is "
                                       f"{seen[0] or 'not listed yet'}, the build is {build_state or 'not listed yet'}")
                last = seen
            failed_upload = upload_state is not None and upload_state[0] == "FAILED"
            if failed_upload or build_state in ("FAILED", "INVALID"):
                errors = upload_state[1] if upload_state else []
                self.report(build, version, f"Apple refused build {build}: the upload is "
                                            f"{seen[0] or 'not listed'}, the build is {build_state or 'not listed'}",
                            errors, warnings)
                return 1
            if build_state == "VALID":
                self.report(build, version, f"Apple's state for build {build}: VALID", [], warnings)
                return 0
            if self.now() >= deadline:
                self.report(build, version, f"Apple hadn't decided on build {build} after {PROCESSING_MINUTES} "
                                            f"minutes: the upload is {seen[0] or 'not listed'}, the build is "
                                            f"{build_state or 'not listed'}; App Store Connect shows it when it does",
                            [], warnings)
                return 1
            self.sleep(POLL_SECONDS)

    def report(self, build, version, verdict, errors, warnings):
        """Apple's verdict printed, with its errors and warnings, and written to the run's summary."""
        self.say("processing", verdict)
        for label, lines in (("error", errors), ("warning", warnings)):
            for line in lines:
                self.say("processing", f"Apple's {label}: {line}")
        summary = self.environ.get("GITHUB_STEP_SUMMARY")
        if summary:
            lines = [f"### {BUNDLE_ID} {version}, build {build}", "", self.redact(verdict).replace("`", "'"), ""]
            for label, entries in (("Error", errors), ("Warning", warnings)):
                lines += [f"- {label}: " + self.redact(line).replace("`", "'") for line in entries]
            with open(summary, "a", encoding="utf-8") as f:
                f.write("\n".join(lines) + "\n")

    def android(self):
        try:
            environment, _ = self.inputs()
            build = self.build_number()
            self.app_version()
        except (OSError, ValueError) as error:
            self.say("android", str(error))
            return 1
        env = app_steps.android_env(self.release_env(environment))
        code = self.shell.run(["pnpm", "--dir", APP, "exec", "expo", "prebuild", "--platform", "android",
                               "--no-install", "--clean"], env=env)
        if code != 0:
            self.say("android", "expo prebuild failed")
            return code
        try:
            # One attempt, reading Maven Central itself (ADR-034): never the mirror's retry.
            self.gradle(subprocess.run, self.path(APP, "android"), env, command=ANDROID_GRADLE,
                        timeout=ANDROID_TIMEOUT)
        except app_steps.StepError as error:
            self.say("android", str(error))
            return 1
        apk = self.path(APP, ANDROID_APK)
        folder = os.path.join(self.out, "android-check")
        shutil.rmtree(folder, ignore_errors=True)
        os.makedirs(folder)
        bundle = os.path.join(folder, "index.android.bundle")
        try:
            with zipfile.ZipFile(apk) as package, package.open(ANDROID_BUNDLE) as source, \
                    open(bundle, "wb") as target:
                shutil.copyfileobj(source, target)
        except (OSError, KeyError, zipfile.BadZipFile) as error:
            self.say("android", f"the APK's {ANDROID_BUNDLE} can't be read: {error}")
            return 1
        if not os.path.isfile(self.path(APP, ANDROID_MAP)):
            self.say("android", f"the build wrote no source map at {ANDROID_MAP}")
            return 1
        shutil.copyfile(self.path(APP, ANDROID_MAP), bundle + ".map")
        code = self.release_check("android", bundle, environment)
        if code != 0:
            return code
        out = os.path.join(self.out, "android")
        shutil.rmtree(out, ignore_errors=True)
        os.makedirs(out)
        name = f"mon-bro-{environment}-{build}.apk"
        shutil.copyfile(apk, os.path.join(out, name))
        self.say("android", f"{name}, {os.path.getsize(apk)} bytes, universal (four ABIs), "
                            "signed with the debug key: to install by hand, never for a store")
        return 0


STEPS = {"plan": Steps.plan, "toolchain": Steps.toolchain, "prebuild": Steps.prebuild,
         "archive": Steps.archive, "check": Steps.check, "pack": Steps.pack, "unpack": Steps.unpack,
         "export": Steps.export, "upload": Steps.upload, "processing": Steps.processing,
         "android": Steps.android}


def main(argv):
    if len(argv) != 2 or argv[1] not in STEPS:
        print("usage: python3 -I tools/ci/app_release_steps.py <step>\nsteps: " + ", ".join(STEPS))
        return 2
    root = os.path.dirname(os.path.dirname(HERE))
    steps = Steps(root, Shell(root), environ=take_environment(os.environ))
    try:
        return STEPS[argv[1]](steps)
    except Exception as error:  # whatever a step didn't foresee fails it, in one plain line
        steps.say(argv[1], f"failed on {type(error).__name__}")
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
