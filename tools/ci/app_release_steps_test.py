#!/usr/bin/env python3
"""Tests of tools/ci/app_release_steps.py and .github/workflows/app-release.yml.

  python3 tools/ci/app_release_steps_test.py

The steps run against a fake shell (no Xcode, CocoaPods or Gradle here), a made-up archive, and a
fake App Store Connect; the API's token is signed by the real `openssl` with a key made for the
test, and checked with it.
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import contextlib
import http.client
import io
import json
import os
import plistlib
import re
import shutil
import stat
import struct
import subprocess
import sys
import tarfile
import tempfile
import unittest
import urllib.error
import urllib.request
from unittest import mock
import zipfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import app_release_steps as steps_module  # noqa: E402
import app_steps  # noqa: E402

KEY_ID = "ABCDE12345"
ISSUER = "11111111-2222-3333-4444-555555555555"
TEAM = "TEAMID1234"
BUILD = "12.1"
VERSION = "0.1.0"
HAS_OPENSSL = shutil.which("openssl") is not None


def png(width, height, chunk_first=True):
    """A PNG's start, with Xcode's own chunk before IHDR when asked."""
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    head = steps_module.PNG_SIGNATURE
    if chunk_first:
        head += chunk(b"CgBI", b"\0\0\0\0")
    return head + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))


def make_key():
    """A P-256 key as App Store Connect hands one out (PKCS#8 PEM), and its public half."""
    folder = tempfile.mkdtemp(prefix="asc-key-")
    try:
        ec = subprocess.run(["openssl", "ecparam", "-name", "prime256v1", "-genkey", "-noout"],
                            check=True, capture_output=True).stdout
        pkcs8 = subprocess.run(["openssl", "pkcs8", "-topk8", "-nocrypt"], input=ec, check=True,
                               capture_output=True).stdout
        public = subprocess.run(["openssl", "ec", "-pubout"], input=ec, check=True,
                                capture_output=True).stdout
        return pkcs8.decode(), public
    finally:
        shutil.rmtree(folder, ignore_errors=True)


def raw_to_der(raw):
    def integer(value):
        value = value.lstrip(b"\0") or b"\0"
        if value[0] & 0x80:
            value = b"\0" + value
        return b"\x02" + bytes([len(value)]) + value
    body = integer(raw[:32]) + integer(raw[32:])
    return b"\x30" + bytes([len(body)]) + body


def b64url_decode(text):
    import base64
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


class FakeShell:
    """Records commands. `codes` answers a command by its first word; `effects` runs a function
    on a command by its first word (to write what the real tool would); `captures` answers
    capture by first word. openssl runs for real."""

    def __init__(self, codes=None, effects=None, captures=None):
        self.commands, self.envs, self.cwds = [], [], []
        self.codes = codes or {}
        self.effects = effects or {}
        self.captures = captures or {}
        self.redact = lambda text: text

    def run(self, cmd, env=None, cwd=None, log=None):
        self.commands.append(list(cmd))
        self.envs.append(env)
        self.cwds.append(cwd)
        if cmd[0] in self.effects:
            self.effects[cmd[0]](cmd, env)
        return self.codes.get(cmd[0], 0)

    def capture(self, cmd, env=None, cwd=None, data=None):
        self.commands.append(list(cmd))
        self.envs.append(env)
        self.cwds.append(cwd)
        if cmd[0] == "openssl":
            result = subprocess.run(cmd, input=data, capture_output=True)
            return result.returncode, result.stdout, result.stderr
        answer = self.captures.get(cmd[0], (0, b"", b""))
        return answer(cmd) if callable(answer) else answer


class Answer(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


class FakeApi:
    """App Store Connect: `routes` maps a path to a list of answers (dicts, or an int for an HTTP
    error), taken in order; the last one repeats."""

    def __init__(self, routes):
        self.routes = {path: list(answers) for path, answers in routes.items()}
        self.requests = []
        self.objects = []

    def __call__(self, request, timeout=None):
        self.objects.append(request)
        path = request.full_url.split("?")[0][len(steps_module.API):]
        query = request.full_url.split("?")[1] if "?" in request.full_url else ""
        self.requests.append((path, query, request.get_header("Authorization")))
        answers = self.routes[path]
        answer = answers.pop(0) if len(answers) > 1 else answers[0]
        if isinstance(answer, int):
            body = json.dumps({"errors": [{"code": "NOT_FOUND" if answer == 404 else "X", "detail": "said"}]})
            raise urllib.error.HTTPError(request.full_url, answer, "error", {}, io.BytesIO(body.encode()))
        if isinstance(answer, Exception):
            raise answer
        return Answer(json.dumps(answer).encode())


class Scratch(unittest.TestCase):
    def setUp(self):
        self.top = tempfile.mkdtemp(prefix="app-release-")
        self.root = os.path.join(self.top, "repo")
        self.temp = os.path.join(self.top, "runner-temp")
        os.makedirs(os.path.join(self.root, "apps", "mobile"))
        os.makedirs(self.temp)
        self.write_app_json()
        # As GitHub's runner sets them for a run of main.
        self.environ = {"RUNNER_TEMP": self.temp, "RELEASE_ENVIRONMENT": "prod", "RELEASE_UPLOAD": "false",
                        "GITHUB_RUN_NUMBER": "12", "GITHUB_RUN_ATTEMPT": "1", "GITHUB_REF": "refs/heads/main",
                        "RUNNER_ENVIRONMENT": "github-hosted"}
        self.child = {"PATH": "/usr/bin:/bin", "EXPO_PUBLIC_MONBRO_API_URL": "https://elsewhere.example"}
        self.slept = []
        self.clock = [1_800_000_000.0]

    def tearDown(self):
        shutil.rmtree(self.top, ignore_errors=True)

    def write_app_json(self, version=VERSION, bundle_id=steps_module.BUNDLE_ID):
        with open(os.path.join(self.root, "apps", "mobile", "app.json"), "w", encoding="utf-8") as f:
            json.dump({"expo": {"name": "Mon Bro", "version": version, "ios": {"bundleIdentifier": bundle_id}}}, f)

    def steps(self, shell=None, api=None, gradle=None, **environ):
        env = dict(self.environ, **environ)
        self.shell = shell or FakeShell()

        def sleep(seconds):
            self.slept.append(seconds)
            self.clock[0] += seconds
        return steps_module.Steps(self.root, self.shell, environ=env, child_environ=self.child,
                                  opener=api or FakeApi({}), now=lambda: self.clock[0], sleep=sleep,
                                  gradle=gradle or app_steps.gradle)

    def run_step(self, name, **kwargs):
        steps = self.steps(**kwargs)
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = steps_module.STEPS[name](steps)
        return code, out.getvalue()

    # A made-up archive, as xcodebuild archive leaves one.
    def make_archive(self, out=None, info=None, applications=(), nested=(), icon=(120, 120),
                     bundle=b"\xc6\x1f\xbc\x03\xc1\x03\x19\x1f hermes"):
        out = out or os.path.join(self.temp, "app-release-out")
        archive = os.path.join(out, steps_module.ARCHIVE_NAME)
        app = os.path.join(archive, "Products", "Applications", steps_module.APP_PRODUCT)
        os.makedirs(app, exist_ok=True)
        with open(os.path.join(archive, "Info.plist"), "wb") as f:
            plistlib.dump({"ApplicationProperties": {"ApplicationPath": steps_module.ARCHIVED_APP,
                                                     "CFBundleIdentifier": steps_module.BUNDLE_ID}}, f)
        values = {"CFBundleIdentifier": steps_module.BUNDLE_ID, "CFBundleVersion": BUILD,
                  "CFBundleShortVersionString": VERSION,
                  "CFBundleIcons": {"CFBundlePrimaryIcon": {"CFBundleIconName": "AppIcon",
                                                            "CFBundleIconFiles": ["AppIcon60x60"]}}}
        values.update(info or {})
        with open(os.path.join(app, "Info.plist"), "wb") as f:
            plistlib.dump(values, f)
        if icon:
            with open(os.path.join(app, "AppIcon60x60@2x.png"), "wb") as f:
                f.write(png(*icon))
        with open(os.path.join(app, steps_module.BUNDLE), "wb") as f:
            f.write(bundle)
        os.makedirs(os.path.join(app, "Frameworks", "hermes.framework"), exist_ok=True)
        for name in applications:
            os.makedirs(os.path.join(os.path.dirname(app), name), exist_ok=True)
        for name in nested:
            os.makedirs(os.path.join(app, name), exist_ok=True)
        return archive, app


class Helpers(unittest.TestCase):
    def test_png_size_walks_to_ihdr(self):
        self.assertEqual(steps_module.png_size(png(120, 120)), (120, 120))
        self.assertEqual(steps_module.png_size(png(1024, 1024, chunk_first=False)), (1024, 1024))
        self.assertIsNone(steps_module.png_size(b"GIF89a"))
        self.assertIsNone(steps_module.png_size(steps_module.PNG_SIGNATURE + b"\0\0"))

    def test_der_signatures_become_r_and_s_of_32_bytes(self):
        r, s = b"\x80" + b"\x01" * 31, b"\x00" * 2 + b"\x02" * 30
        der = raw_to_der(r + s)
        self.assertEqual(der[3], 33)  # r's high bit set: DER puts a zero before it
        self.assertEqual(steps_module.der_signature_to_raw(der), r + s)
        short = raw_to_der(b"\x01" * 32 + b"\x00" * 31 + b"\x05")
        self.assertEqual(steps_module.der_signature_to_raw(short), b"\x01" * 32 + b"\x00" * 31 + b"\x05")
        for bad in (b"", b"\x31\x00", der[:-1], der + b"\0", b"\x30\x03\x02\x01",
                    b"\x30\x06\x02\x01\x01\x04\x01\x01",
                    raw_to_der(b"\x01" * 32 + b"\x01" * 32).replace(b"\x02\x20", b"\x02\x21\x01", 1)):
            with self.subTest(der=bad):
                with self.assertRaises(ValueError):
                    steps_module.der_signature_to_raw(bad)

    @unittest.skipUnless(HAS_OPENSSL, "openssl isn't installed")
    def test_the_token_is_es256_for_app_store_connect_and_openssl_verifies_it(self):
        pem, public = make_key()
        folder = tempfile.mkdtemp(prefix="asc-")
        try:
            key = os.path.join(folder, "key.p8")
            with open(key, "w", encoding="utf-8") as f:
                f.write(pem)

            def sign(message):
                return subprocess.run(["openssl", "dgst", "-sha256", "-sign", key], input=message,
                                      check=True, capture_output=True).stdout
            token = steps_module.api_token(KEY_ID, ISSUER, sign, 1_800_000_000.5)
            self.assertRegex(token, steps_module.TOKEN)
            head, body, signature = token.split(".")
            self.assertEqual(json.loads(b64url_decode(head)), {"alg": "ES256", "kid": KEY_ID, "typ": "JWT"})
            self.assertEqual(json.loads(b64url_decode(body)),
                             {"iss": ISSUER, "iat": 1_800_000_000, "exp": 1_800_000_600, "aud": "appstoreconnect-v1"})
            raw = b64url_decode(signature)
            self.assertEqual(len(raw), 64)
            with open(os.path.join(folder, "public.pem"), "wb") as f:
                f.write(public)
            with open(os.path.join(folder, "signature.der"), "wb") as f:
                f.write(raw_to_der(raw))
            verified = subprocess.run(["openssl", "dgst", "-sha256", "-verify", os.path.join(folder, "public.pem"),
                                       "-signature", os.path.join(folder, "signature.der")],
                                      input=f"{head}.{body}".encode(), capture_output=True)
            self.assertEqual(verified.returncode, 0, verified.stdout + verified.stderr)
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def test_entitlements_are_only_what_signing_adds(self):
        self.assertEqual(steps_module.entitlement_problems({}), [])
        self.assertEqual(steps_module.entitlement_problems({"application-identifier": "x", "get-task-allow": False}), [])
        self.assertIn("aps-environment", steps_module.entitlement_problems({"aps-environment": "production"})[0])
        exported = {"application-identifier": f"{TEAM}.com.monbro.app", "com.apple.developer.team-identifier": TEAM,
                    "beta-reports-active": True, "keychain-access-groups": [f"{TEAM}.*"], "get-task-allow": False}
        self.assertEqual(steps_module.entitlement_problems(exported, TEAM), [])
        self.assertEqual(len(steps_module.entitlement_problems(dict(exported, **{"get-task-allow": True}), TEAM)), 1)
        self.assertEqual(len(steps_module.entitlement_problems(exported, "OTHERTEAM1")), 2)
        self.assertIn("beta-reports-active", steps_module.entitlement_problems(exported)[0])

    def test_bundle_values_are_the_runs(self):
        info = {"CFBundleIdentifier": "com.monbro.app", "CFBundleVersion": BUILD, "CFBundleShortVersionString": VERSION}
        self.assertEqual(steps_module.bundle_problems(info, BUILD, VERSION), [])
        self.assertEqual(len(steps_module.bundle_problems(dict(info, CFBundleVersion="1"), BUILD, VERSION)), 1)
        self.assertEqual(len(steps_module.bundle_problems({}, BUILD, VERSION)), 3)

    def test_tar_members_are_folders_and_files_inside_the_archive(self):
        def member(name, kind=tarfile.REGTYPE):
            info = tarfile.TarInfo(name)
            info.type = kind
            return info
        self.assertIsNone(steps_module.unsafe_member(member("MonBro.xcarchive/Info.plist")))
        self.assertIsNone(steps_module.unsafe_member(member("MonBro.xcarchive", tarfile.DIRTYPE)))
        for bad in (member("/etc/x"), member("MonBro.xcarchive/../x"), member("Other/x"),
                    member("MonBro.xcarchive/link", tarfile.SYMTYPE), member("MonBro.xcarchive/h", tarfile.LNKTYPE),
                    member("MonBro.xcarchive/fifo", tarfile.FIFOTYPE), member("MonBro.xcarchive/c", tarfile.CHRTYPE),
                    member("MonBro.xcarchive/b", tarfile.BLKTYPE), member("MonBro.xcarchive/s", tarfile.GNUTYPE_SPARSE),
                    member("MonBro.xcarchive/k", tarfile.CONTTYPE)):
            with self.subTest(member=bad.name, kind=bad.type):
                self.assertIsNotNone(steps_module.unsafe_member(bad))

    def test_unpacked_members_keep_their_own_mode_alone(self):
        info = tarfile.TarInfo("MonBro.xcarchive/tool")
        info.mode, info.uid, info.gid, info.uname, info.gname = 0o6777, 501, 20, "builder", "staff"
        plain = steps_module.plain_member(info)
        self.assertEqual((plain.mode, plain.uid, plain.gid, plain.uname, plain.gname), (0o755, 0, 0, "", ""))
        info = tarfile.TarInfo("MonBro.xcarchive/Info.plist")
        info.mode = 0o644
        self.assertEqual(steps_module.plain_member(info).mode, 0o644)

    def test_quoted_lines_start_no_workflow_command(self):
        self.assertEqual(steps_module.quoted("::add-mask::x\n"), "| ::add-mask::x")
        self.assertEqual(steps_module.quoted("a ##[set-output name=x]"), "| a ## [set-output name=x]")

    def test_the_key_leaves_the_process_environment(self):
        environ = {"ASC_KEY_ID": KEY_ID, "ASC_ISSUER_ID": ISSUER, "ASC_KEY_P8": "k", "PATH": "/bin"}
        taken = steps_module.take_environment(environ)
        self.assertEqual(environ, {"PATH": "/bin"})
        self.assertEqual(taken["ASC_KEY_ID"], KEY_ID)

    def test_export_options_sign_automatically_for_app_store_connect(self):
        self.assertEqual(steps_module.export_options(TEAM, "upload"),
                         {"method": "app-store-connect", "destination": "upload", "teamID": TEAM,
                          "signingStyle": "automatic", "manageAppVersionAndBuildNumber": False, "uploadSymbols": True})

    def test_apples_answers_are_read_by_build_and_version(self):
        uploads = {"data": [
            {"attributes": {"cfBundleVersion": "11.1", "cfBundleShortVersionString": VERSION, "state": {"state": "COMPLETE"}}},
            {"attributes": {"cfBundleVersion": BUILD, "cfBundleShortVersionString": VERSION, "uploadedDate": "2026-12-08T12:00:00Z",
                            "state": {"state": "FAILED", "errors": [{"code": "90022", "description": "Missing icon"}],
                                      "warnings": [{"description": "Something"}]}}}]}
        self.assertEqual(steps_module.read_upload(uploads, BUILD, VERSION),
                         ("FAILED", ["90022: Missing icon"], ["Something"]))
        self.assertIsNone(steps_module.read_upload(uploads, BUILD, "0.2.0"))
        self.assertIsNone(steps_module.read_upload({"data": "nonsense"}, BUILD, VERSION))
        builds = {"data": [{"attributes": {"version": "11.1", "processingState": "VALID"}},
                           {"attributes": {"version": BUILD, "processingState": "PROCESSING"}}]}
        self.assertEqual(steps_module.read_build(builds, BUILD), "PROCESSING")
        self.assertIsNone(steps_module.read_build({"data": []}, BUILD))

    def test_an_api_error_names_apples_words_and_never_the_token(self):
        token = "eyJhbGciOiJFUzI1NiJ9.eyJpc3MiOiJ4In0.c2lnbmF0dXJlLWJ5dGVz"
        cases = {404: (False, True), 401: (False, False), 429: (True, False), 503: (True, False)}
        for status, (passing, missing) in cases.items():
            with self.subTest(status=status):
                with self.assertRaises(steps_module.ApiError) as raised:
                    steps_module.api_get("/v1/apps", {"filter[bundleId]": "com.monbro.app"}, token,
                                         opener=FakeApi({"/v1/apps": [status]}))
                self.assertIn(f"answered {status} to /v1/apps", str(raised.exception))
                self.assertIn("said", str(raised.exception))
                self.assertNotIn(token, str(raised.exception))
                self.assertEqual((raised.exception.passing, raised.exception.missing), (passing, missing))
        for dropped in (urllib.error.URLError("down"), http.client.RemoteDisconnected("gone"), TimeoutError()):
            with self.subTest(dropped=type(dropped).__name__):
                with self.assertRaises(steps_module.ApiError) as raised:
                    steps_module.api_get("/v1/apps", {}, token, opener=FakeApi({"/v1/apps": [dropped]}))
                self.assertTrue(raised.exception.passing)
        api = FakeApi({"/v1/apps": [{"data": []}]})
        self.assertEqual(steps_module.api_get("/v1/apps", {"filter[bundleId]": "com.monbro.app"}, token, opener=api),
                         {"data": []})
        self.assertEqual(api.requests, [("/v1/apps", "filter%5BbundleId%5D=com.monbro.app", "Bearer " + token)])
        # The token is never sent on to wherever a redirect points.
        self.assertIn("Authorization", api.objects[0].unredirected_hdrs)
        self.assertNotIn("Authorization", api.objects[0].headers)


class Inputs(Scratch):
    def test_the_plan_says_what_the_run_does(self):
        code, out = self.run_step("plan")
        self.assertEqual(code, 0, out)
        self.assertIn("com.monbro.app 0.1.0, build 12.1, prod: with EXPO_PUBLIC_MONBRO_ENV=prod, so without the Lab", out)
        self.assertIn("a dry run", out)
        code, out = self.run_step("plan", RELEASE_UPLOAD="true")
        self.assertEqual(code, 0, out)
        self.assertIn("uploaded, and Apple's processing state read back", out)

    def test_a_dev_build_is_never_uploaded(self):
        code, out = self.run_step("plan", RELEASE_ENVIRONMENT="dev", RELEASE_UPLOAD="true")
        self.assertEqual(code, 1)
        self.assertIn("a dev build is never uploaded", out)
        code, out = self.run_step("plan", RELEASE_ENVIRONMENT="dev")
        self.assertEqual(code, 0, out)
        self.assertIn("keeping the Lab", out)

    def test_misshapen_inputs_fail_the_plan(self):
        for name, value in (("RELEASE_ENVIRONMENT", "Prod"), ("RELEASE_ENVIRONMENT", ""), ("RELEASE_UPLOAD", "yes"),
                            ("GITHUB_RUN_NUMBER", "0"), ("GITHUB_RUN_ATTEMPT", "1; x")):
            with self.subTest(**{name: value}):
                self.assertEqual(self.run_step("plan", **{name: value})[0], 1)
        for version, bundle_id in (("0.1", "com.monbro.app"), ("0.1.0", "com.other.app")):
            with self.subTest(version=version, bundle_id=bundle_id):
                self.write_app_json(version, bundle_id)
                self.assertEqual(self.run_step("plan")[0], 1)

    def test_an_upload_runs_from_main_alone_and_a_dry_run_from_any_branch(self):
        for ref in ("refs/heads/app/st0-release", "refs/heads/main2", "refs/tags/v0.1.0", "refs/pull/30/merge", ""):
            with self.subTest(ref=ref):
                code, out = self.run_step("plan", RELEASE_UPLOAD="true", GITHUB_REF=ref)
                self.assertEqual(code, 1)
                self.assertIn("an upload runs from main alone", out)
                self.assertEqual(self.run_step("plan", GITHUB_REF=ref)[0], 0)

    def test_a_message_is_one_redacted_line_that_starts_no_workflow_command(self):
        steps = self.steps(ASC_KEY_ID=KEY_ID)
        with contextlib.redirect_stdout(io.StringIO()) as out:
            steps.say("upload", f"failed for {KEY_ID}\n::error::x ##[warning]y")
        self.assertEqual(out.getvalue(), "app-release: upload: failed for *** ::error::x ## [warning]y\n")

    def test_the_ids_and_tokens_never_show(self):
        steps = self.steps(ASC_KEY_ID=KEY_ID, ASC_ISSUER_ID=ISSUER)
        text = f"key {KEY_ID.lower()} issuer {ISSUER.upper()} token eyJabcdefghij.eyJabcdefghij.abcdefghijkl"
        self.assertEqual(steps.redact(text), "key *** issuer *** token ***")
        self.assertEqual(steps.redact("issuer " + ISSUER.replace("-", "")), "issuer ***")
        # The team, once read, and what Xcode prints of the account: a certificate's holder, the
        # team's name, an address.
        steps.team_id = TEAM
        self.assertEqual(steps.redact(f'team {TEAM.lower()}: "Apple Distribution: Some Person ({TEAM})", '
                                      'Team "Some Company", someone@example.com'),
                         'team ***: "Apple Distribution: *** (***)", Team "***", ***')


class Key(Scratch):
    def key_environ(self, pem="-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----"):
        return {"ASC_KEY_ID": KEY_ID, "ASC_ISSUER_ID": ISSUER, "ASC_KEY_P8": pem}

    def test_the_key_file_is_the_owners_alone_and_gone_after(self):
        steps = self.steps(**self.key_environ())
        with steps.key_file() as (path, key_id, issuer):
            self.assertEqual((key_id, issuer), (KEY_ID, ISSUER))
            self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)
            self.assertEqual(stat.S_IMODE(os.stat(os.path.dirname(path)).st_mode), 0o700)
            with open(path, encoding="utf-8") as f:
                self.assertTrue(f.read().endswith("-----END PRIVATE KEY-----\n"))
        self.assertFalse(os.path.lexists(steps.key_dir))
        with self.assertRaises(RuntimeError):
            with steps.key_file():
                raise RuntimeError("a command failed")
        self.assertFalse(os.path.lexists(steps.key_dir))

    def test_a_misshapen_key_or_no_runner_folder_writes_nothing(self):
        for name, value in (("ASC_KEY_ID", "short"), ("ASC_ISSUER_ID", "not-an-issuer"), ("ASC_KEY_P8", "plain text"),
                            ("RUNNER_TEMP", "")):
            with self.subTest(**{name: value}):
                steps = self.steps(**dict(self.key_environ(), **{name: value}))
                with self.assertRaises(ValueError):
                    with steps.key_file():
                        self.fail("the key was written")
                self.assertFalse(os.path.lexists(steps.key_dir))

    @unittest.skipUnless(HAS_OPENSSL, "openssl isn't installed")
    def test_each_request_gets_a_fresh_token_and_the_key_file_is_gone_between(self):
        pem, _ = make_key()
        seen = []
        api = FakeApi({"/v1/apps": [503, 503, {"data": [{"id": "6700000001", "attributes": {"bundleId": "com.monbro.app"}},
                                                         {"id": "6700000002", "attributes": {"bundleId": "com.monbro.app.x"}}]}]})

        def opener(request, timeout=None):
            seen.append(os.path.lexists(steps.key_dir))
            return api(request, timeout)
        steps = self.steps(api=opener, **self.key_environ(pem))
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(steps.app_id(), "6700000001")
        self.assertEqual(seen, [False, False, False])  # the key's file exists only while openssl signs
        self.assertEqual(self.slept, [30, 30])
        self.assertIn("asking again in 30 s (1 of 5)", out.getvalue())
        tokens = [auth.split(" ")[1] for _, _, auth in api.requests]
        self.assertEqual(len(tokens), 3)
        self.assertNotIn(tokens[0], out.getvalue())
        openssl = [cmd for cmd in self.shell.commands if cmd[0] == "openssl"]
        self.assertEqual(len(openssl), 3)
        self.assertNotIn("ASC_KEY_P8", self.shell.envs[0] or {})

    @unittest.skipUnless(HAS_OPENSSL, "openssl isn't installed")
    def test_requests_that_keep_failing_or_fail_otherwise_stop(self):
        pem, _ = make_key()
        steps = self.steps(api=FakeApi({"/v1/apps": [503]}), **self.key_environ(pem))
        with contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(steps_module.ApiError, "answered 503"):
                steps.app_id()
        self.assertEqual(len(self.slept), steps_module.TRIES - 1)
        self.slept.clear()
        steps = self.steps(api=FakeApi({"/v1/apps": [401]}), **self.key_environ(pem))
        with self.assertRaisesRegex(steps_module.ApiError, "answered 401"):
            steps.app_id()
        self.assertEqual(self.slept, [])

    @unittest.skipUnless(HAS_OPENSSL, "openssl isn't installed")
    def test_the_team_is_the_one_record_of_the_bundle_ids(self):
        pem, _ = make_key()
        record = {"attributes": {"identifier": "com.monbro.app", "seedId": TEAM}}
        prefix = {"attributes": {"identifier": "com.monbro.app.share", "seedId": "OTHERTEAM1"}}
        steps = self.steps(api=FakeApi({"/v1/bundleIds": [{"data": [prefix, record]}]}), **self.key_environ(pem))
        self.assertEqual(steps.team(), TEAM)
        for data in ([prefix], [record, dict(record, attributes={"identifier": "com.monbro.app", "seedId": "OTHERTEAM1"})],
                     [{"attributes": {"identifier": "com.monbro.app", "seedId": "lower"}}]):
            with self.subTest(data=data):
                steps = self.steps(api=FakeApi({"/v1/bundleIds": [{"data": data}]}), **self.key_environ(pem))
                with self.assertRaisesRegex(ValueError, "no single record"):
                    steps.team()


class Build(Scratch):
    def prebuilt(self, cmd, env):
        """What expo prebuild writes that the step reads."""
        folder = os.path.join(self.root, "apps", "mobile", "ios", "MonBro")
        os.makedirs(folder, exist_ok=True)
        with open(os.path.join(folder, "Info.plist"), "wb") as f:
            plistlib.dump({"CFBundleVersion": "1", "CFBundleShortVersionString": VERSION}, f)

    def pods(self, cmd, env):
        """What pod install writes that the step keeps."""
        with open(os.path.join(self.root, "apps", "mobile", "ios", "Podfile.lock"), "w", encoding="utf-8") as f:
            f.write("PODS:\n  - hermes-engine (0.88.1)\n")

    def test_prebuild_writes_the_build_number_then_installs_the_pods(self):
        shell = FakeShell(effects={"pnpm": self.prebuilt, "pod": self.pods})
        code, out = self.run_step("prebuild", shell=shell)
        self.assertEqual(code, 0, out)
        self.assertEqual(shell.commands, [["pnpm", "--dir", "apps/mobile", "exec", "expo", "prebuild", "--platform", "ios",
                                           "--no-install", "--clean"], ["pod", "install"]])
        self.assertEqual(shell.cwds[1], os.path.join(self.root, "apps", "mobile", "ios"))
        for env in shell.envs:
            self.assertEqual(env["EXPO_PUBLIC_MONBRO_ENV"], "prod")
            self.assertNotIn("EXPO_PUBLIC_MONBRO_API_URL", env)  # the app's own default, dev's
            self.assertEqual(env["EXPO_NO_TELEMETRY"], "1")
            self.assertEqual(env["DEVELOPER_DIR"], steps_module.DEVELOPER_DIR)
        with open(os.path.join(self.root, "apps", "mobile", "ios", "MonBro", "Info.plist"), "rb") as f:
            self.assertEqual(plistlib.load(f)["CFBundleVersion"], BUILD)
        # What CocoaPods resolved goes with the logs.
        with open(os.path.join(self.temp, "app-release-out", "logs", "Podfile.lock"), encoding="utf-8") as f:
            self.assertIn("hermes-engine (0.88.1)", f.read())

    def test_pods_that_leave_no_lock_fail(self):
        code, out = self.run_step("prebuild", shell=FakeShell(effects={"pnpm": self.prebuilt}))
        self.assertEqual(code, 1)
        self.assertIn("pod install wrote no Podfile.lock", out)

    def test_prebuild_stops_on_a_failure_or_another_version(self):
        shell = FakeShell(codes={"pnpm": 1})
        self.assertEqual(self.run_step("prebuild", shell=shell)[0], 1)
        self.assertEqual(len(shell.commands), 1)
        self.write_app_json("0.2.0")
        shell = FakeShell(effects={"pnpm": self.prebuilt})
        code, out = self.run_step("prebuild", shell=shell)
        self.assertEqual(code, 1)
        self.assertIn("not app.json's 0.2.0", out)
        self.assertEqual(len(shell.commands), 1)
        self.write_app_json()
        shell = FakeShell(effects={"pnpm": self.prebuilt}, codes={"pod": 1})
        self.assertEqual(self.run_step("prebuild", shell=shell)[0], 1)

    def test_the_dev_build_keeps_the_lab(self):
        shell = FakeShell(effects={"pnpm": self.prebuilt, "pod": self.pods})
        self.assertEqual(self.run_step("prebuild", shell=shell, RELEASE_ENVIRONMENT="dev")[0], 0)
        self.assertEqual(shell.envs[0]["EXPO_PUBLIC_MONBRO_ENV"], "dev")

    def archived(self, cmd, env):
        self.make_archive()
        with open(env["SOURCEMAP_FILE"], "w", encoding="utf-8") as f:
            f.write("{}")

    def test_the_archive_is_signed_ad_hoc_with_the_source_map_beside_it(self):
        shell = FakeShell(effects={"xcodebuild": self.archived})
        code, out = self.run_step("archive", shell=shell)
        self.assertEqual(code, 0, out)
        cmd, env = shell.commands[0], shell.envs[0]
        self.assertEqual(cmd[:2], ["xcodebuild", "archive"])
        for arg in ("-scheme", "MonBro", "-configuration", "Release", "generic/platform=iOS", "CODE_SIGN_STYLE=Manual",
                    "CODE_SIGN_IDENTITY=-", "AD_HOC_CODE_SIGNING_ALLOWED=YES", "PROVISIONING_PROFILE_SPECIFIER=",
                    "DEVELOPMENT_TEAM="):
            self.assertIn(arg, cmd)
        self.assertNotIn("-allowProvisioningUpdates", cmd)
        self.assertEqual(env["EXPO_PUBLIC_MONBRO_ENV"], "prod")
        self.assertEqual(env["SOURCEMAP_FILE"], os.path.join(self.temp, "app-release-out", "main.jsbundle.map"))

    def test_an_archive_without_its_app_or_its_map_fails(self):
        self.assertEqual(self.run_step("archive", shell=FakeShell(codes={"xcodebuild": 65}))[0], 65)
        code, out = self.run_step("archive", shell=FakeShell(effects={"xcodebuild": lambda cmd, env: self.make_archive()}))
        self.assertEqual(code, 1)
        self.assertIn("wrote no source map", out)
        shutil.rmtree(os.path.join(self.temp, "app-release-out"))
        code, out = self.run_step("archive", shell=FakeShell())
        self.assertEqual(code, 1)
        self.assertIn("holds no MonBro.app", out)


class Check(Scratch):
    def fake(self, entitlements=b"", check_code=0):
        return FakeShell(codes={"node": check_code}, captures={"codesign": (0, entitlements, b"")})

    def test_a_clean_archive_passes_and_its_bundle_is_checked_with_its_map(self):
        archive, _ = self.make_archive()
        with open(os.path.join(self.temp, "app-release-out", "main.jsbundle.map"), "w", encoding="utf-8") as f:
            f.write("{}")
        shell = self.fake()
        code, out = self.run_step("check", shell=shell)
        self.assertEqual(code, 0, out)
        node = [cmd for cmd in shell.commands if cmd[0] == "node"]
        bundle = os.path.join(self.temp, "app-release-out", "check", "main.jsbundle")
        self.assertEqual(node, [["node", "scripts/release-check.mts", bundle]])
        self.assertTrue(os.path.isfile(bundle + ".map"))
        self.assertEqual(shell.cwds[shell.commands.index(node[0])], os.path.join(self.root, "apps", "mobile"))
        self.assertNotIn("without its map", out)

    def test_a_dev_archive_is_checked_to_hold_the_lab_and_the_sign_job_reads_the_bytes_alone(self):
        self.make_archive()
        shell = self.fake()
        code, out = self.run_step("check", shell=shell, RELEASE_ENVIRONMENT="dev")
        self.assertEqual(code, 0, out)
        self.assertEqual([cmd for cmd in shell.commands if cmd[0] == "node"][0][-1], "--lab")
        self.assertIn("its bundle read without its map", out)

    def test_the_release_checks_failure_fails_the_step(self):
        self.make_archive()
        code, out = self.run_step("check", shell=self.fake(check_code=1))
        self.assertEqual(code, 1)
        self.assertIn("the release check failed on main.jsbundle", out)

    def test_each_wrong_thing_in_the_archive_is_named(self):
        cases = {
            "another bundle id": ({"info": {"CFBundleIdentifier": "com.other"}}, "its bundle id is 'com.other'"),
            "another build": ({"info": {"CFBundleVersion": "1"}}, "not the run's 12.1"),
            "another version": ({"info": {"CFBundleShortVersionString": "0.0.0"}}, "not app.json's 0.1.0"),
            "no icon name": ({"info": {"CFBundleIcons": {}}}, "CFBundleIconName is None"),
            "a small icon": ({"icon": (60, 60)}, "no 120-pixel iPhone icon"),
            "no icon file": ({"icon": None}, "no 120-pixel iPhone icon"),
            "another app": ({"applications": ("Other.app",)}, "not the app alone"),
            "an extension": ({"nested": ("PlugIns/Share.appex",)}, "PlugIns/Share.appex"),
        }
        for name, (shape, words) in cases.items():
            with self.subTest(case=name):
                shutil.rmtree(os.path.join(self.temp, "app-release-out"), ignore_errors=True)
                self.make_archive(**shape)
                shell = self.fake()
                code, out = self.run_step("check", shell=shell)
                self.assertEqual(code, 1, out)
                self.assertIn(words, out)
                self.assertFalse(any(cmd[0] == "node" for cmd in shell.commands))

    def test_an_entitlement_the_app_doesnt_declare_fails(self):
        self.make_archive()
        code, out = self.run_step("check", shell=self.fake(plistlib.dumps({"aps-environment": "production"})))
        self.assertEqual(code, 1)
        self.assertIn("entitlements the app doesn't declare: aps-environment", out)
        shell = FakeShell(captures={"codesign": (1, b"", b"not signed")})
        code, out = self.run_step("check", shell=shell)
        self.assertEqual(code, 1)
        self.assertIn("can't be read", out)

    def test_an_entitlements_file_in_the_app_is_checked_too(self):
        _, app = self.make_archive()
        os.makedirs(os.path.join(app, "Frameworks", "Extra.framework"))
        with open(os.path.join(app, "Frameworks", "Extra.framework", "Extra.xcent"), "wb") as f:
            plistlib.dump({"aps-environment": "production"}, f)
        code, out = self.run_step("check", shell=self.fake())
        self.assertEqual(code, 1)
        self.assertIn("Frameworks/Extra.framework/Extra.xcent: it holds entitlements the app doesn't declare: aps-environment", out)
        with open(os.path.join(app, "Frameworks", "Extra.framework", "Extra.xcent"), "wb") as f:
            plistlib.dump({"application-identifier": "x", "get-task-allow": False}, f)
        code, out = self.run_step("check", shell=self.fake())
        self.assertEqual(code, 0, out)

    def test_a_missing_archive_fails_plainly(self):
        code, out = self.run_step("check", shell=self.fake())
        self.assertEqual(code, 1)
        self.assertIn("the archive can't be read", out)


class PackAndUnpack(Scratch):
    def test_the_archive_goes_over_as_one_tar_and_comes_back_whole(self):
        archive, app = self.make_archive()
        code, out = self.run_step("pack")
        self.assertEqual(code, 0, out)
        packed = os.path.join(self.temp, "app-release-out", steps_module.PACKED_NAME)
        incoming = os.path.join(self.temp, "app-release-in")
        os.makedirs(incoming)
        shutil.move(packed, incoming)
        shutil.rmtree(os.path.join(self.temp, "app-release-out"))
        code, out = self.run_step("unpack")
        self.assertEqual(code, 0, out)
        with open(os.path.join(app, "Info.plist"), "rb") as f:
            self.assertEqual(plistlib.load(f)["CFBundleVersion"], BUILD)

    def test_pack_refuses_a_link(self):
        _, app = self.make_archive()
        os.symlink("/etc/passwd", os.path.join(app, "link"))
        code, out = self.run_step("pack")
        self.assertEqual(code, 1)
        self.assertIn("Products/Applications/MonBro.app/link", out)

    def write_tar(self, members, name=steps_module.PACKED_NAME):
        incoming = os.path.join(self.temp, "app-release-in")
        os.makedirs(incoming, exist_ok=True)
        with tarfile.open(os.path.join(incoming, name), "w") as packed:
            for member, data in members:
                packed.addfile(member, io.BytesIO(data) if data is not None else None)
        return incoming

    def test_unpack_refuses_anything_but_the_archive_s_folders_and_files(self):
        def file(name, data=b"x"):
            info = tarfile.TarInfo(name)
            info.size = len(data)
            return info, data

        def link(name):
            info = tarfile.TarInfo(name)
            info.type, info.linkname = tarfile.SYMTYPE, "/etc/passwd"
            return info, None
        for members in ([file("../escape")], [file("Other/x")], [link("MonBro.xcarchive/x")]):
            with self.subTest(members=[m.name for m, _ in members]):
                shutil.rmtree(os.path.join(self.temp, "app-release-in"), ignore_errors=True)
                self.write_tar(members)
                code, out = self.run_step("unpack")
                self.assertEqual(code, 1)
                self.assertIn("refused", out)
                self.assertFalse(os.path.exists(os.path.join(self.temp, "escape")))
        shutil.rmtree(os.path.join(self.temp, "app-release-in"))
        incoming = self.write_tar([file("MonBro.xcarchive/x")])
        with open(os.path.join(incoming, "extra"), "w", encoding="utf-8") as f:
            f.write("x")
        code, out = self.run_step("unpack")
        self.assertEqual(code, 1)
        self.assertIn("not the one file", out)

    def test_unpack_refuses_too_many_members_or_too_many_bytes(self):
        def file(name, data=b"xx"):
            info = tarfile.TarInfo(name)
            info.size = len(data)
            return info, data
        with mock.patch.object(steps_module, "MAX_MEMBERS", 2):
            self.write_tar([file(f"MonBro.xcarchive/{name}") for name in "abc"])
            code, out = self.run_step("unpack")
        self.assertEqual(code, 1)
        self.assertIn("more than 2 members", out)
        shutil.rmtree(os.path.join(self.temp, "app-release-in"))
        with mock.patch.object(steps_module, "MAX_BYTES", 3):
            self.write_tar([file("MonBro.xcarchive/a"), file("MonBro.xcarchive/b")])
            code, out = self.run_step("unpack")
        self.assertEqual(code, 1)
        self.assertIn("4 bytes, more than 3", out)
        # Nothing is unpacked before every member has been looked at.
        self.assertFalse(os.path.exists(os.path.join(self.temp, "app-release-out", "MonBro.xcarchive")))

    def test_set_id_bits_and_owners_are_dropped(self):
        info = tarfile.TarInfo("MonBro.xcarchive/tool")
        info.size, info.mode, info.uid = 1, 0o6777, 501
        self.write_tar([(info, b"x")])
        self.assertEqual(self.run_step("unpack")[0], 1)  # no app in it, but the file was unpacked
        mode = stat.S_IMODE(os.stat(os.path.join(self.temp, "app-release-out", "MonBro.xcarchive", "tool")).st_mode)
        self.assertEqual(mode & 0o7000, 0)


class SignAndUpload(Scratch):
    def setUp(self):
        super().setUp()
        if not HAS_OPENSSL:
            self.skipTest("openssl isn't installed")
        self.pem, _ = make_key()
        self.keys = {"ASC_KEY_ID": KEY_ID, "ASC_ISSUER_ID": ISSUER, "ASC_KEY_P8": self.pem, "RELEASE_UPLOAD": "true"}
        self.api = FakeApi({"/v1/bundleIds": [{"data": [{"attributes": {"identifier": "com.monbro.app", "seedId": TEAM}}]}]})

    def exported(self, entitlements, profile=True):
        def effect(cmd, env):
            folder = cmd[cmd.index("-exportPath") + 1]
            os.makedirs(folder, exist_ok=True)
            self.key_seen = os.path.isfile(cmd[cmd.index("-authenticationKeyPath") + 1])
            with zipfile.ZipFile(os.path.join(folder, "MonBro.ipa"), "w") as package:
                package.writestr("Payload/MonBro.app/Info.plist", b"")
                if profile:
                    package.writestr("Payload/MonBro.app/embedded.mobileprovision", b"profile")
        return FakeShell(effects={"xcodebuild": effect}, captures={"codesign": (0, plistlib.dumps(entitlements), b"")})

    def good(self):
        return {"application-identifier": f"{TEAM}.com.monbro.app", "com.apple.developer.team-identifier": TEAM,
                "beta-reports-active": True, "get-task-allow": False}

    def test_a_dry_run_signs_and_uploads_nothing(self):
        for step in ("export", "upload", "processing"):
            with self.subTest(step=step):
                shell = FakeShell()
                code, out = self.run_step(step, shell=shell)
                self.assertEqual(code, 0)
                self.assertIn("a dry run: skipped", out)
                self.assertEqual(shell.commands, [])

    def test_the_key_is_never_used_off_main_or_on_a_machine_of_its_own(self):
        self.make_archive()
        for step in ("export", "upload", "processing"):
            for name, value, words in (("GITHUB_REF", "refs/heads/app/st0-release", "an upload runs from main alone"),
                                       ("GITHUB_REF", "refs/tags/v0.1.0", "an upload runs from main alone"),
                                       ("RUNNER_ENVIRONMENT", "self-hosted", "on GitHub's own runners alone"),
                                       ("RUNNER_ENVIRONMENT", "", "on GitHub's own runners alone")):
                with self.subTest(step=step, **{name: value}):
                    shell, api = FakeShell(), FakeApi({})
                    code, out = self.run_step(step, shell=shell, api=api, **dict(self.keys, **{name: value}))
                    self.assertEqual(code, 1)
                    self.assertIn(words, out)
                    self.assertEqual((shell.commands, api.requests), ([], []))
                    self.assertFalse(os.path.lexists(os.path.join(self.temp, "app-release-key")))

    def test_export_signs_for_the_team_with_the_key_as_a_file_for_that_command_alone(self):
        self.make_archive()
        shell = self.exported(self.good())
        code, out = self.run_step("export", shell=shell, api=self.api, **self.keys)
        self.assertEqual(code, 0, out)
        cmd = [c for c in shell.commands if c[0] == "xcodebuild"][0]
        self.assertTrue(self.key_seen)
        self.assertFalse(os.path.lexists(os.path.join(self.temp, "app-release-key")))
        for arg in ("-exportArchive", "-allowProvisioningUpdates", "-authenticationKeyID", KEY_ID,
                    "-authenticationKeyIssuerID", ISSUER):
            self.assertIn(arg, cmd)
        with open(cmd[cmd.index("-exportOptionsPlist") + 1], "rb") as f:
            self.assertEqual(plistlib.load(f), steps_module.export_options(TEAM, "export"))
        self.assertNotIn(self.pem.splitlines()[1], out)
        self.assertNotIn(KEY_ID, out)
        for env in shell.envs:
            for name in steps_module.KEY_NAMES:
                self.assertNotIn(name, env or {})

    def test_an_export_without_a_profile_or_with_a_debugger_fails(self):
        for entitlements, profile, words in ((self.good(), False, "no provisioning profile"),
                                             (dict(self.good(), **{"get-task-allow": True}), True, "get-task-allow")):
            with self.subTest(words=words):
                self.make_archive()
                code, out = self.run_step("export", shell=self.exported(entitlements, profile), api=self.api, **self.keys)
                self.assertEqual(code, 1)
                self.assertIn(words, out)

    def test_upload_sends_the_archive_to_app_store_connect(self):
        self.make_archive()
        shell = self.exported(self.good())
        code, out = self.run_step("upload", shell=shell, api=self.api, **self.keys)
        self.assertEqual(code, 0, out)
        cmd = [c for c in shell.commands if c[0] == "xcodebuild"][0]
        with open(cmd[cmd.index("-exportOptionsPlist") + 1], "rb") as f:
            self.assertEqual(plistlib.load(f)["destination"], "upload")
        self.assertIn("build 12.1 is uploaded", out)

    def test_a_failed_xcodebuild_fails_and_the_key_is_still_removed(self):
        self.make_archive()
        code, _ = self.run_step("upload", shell=FakeShell(codes={"xcodebuild": 70}), api=self.api, **self.keys)
        self.assertEqual(code, 70)
        self.assertFalse(os.path.lexists(os.path.join(self.temp, "app-release-key")))


class Processing(Scratch):
    def setUp(self):
        super().setUp()
        if not HAS_OPENSSL:
            self.skipTest("openssl isn't installed")
        pem, _ = make_key()
        self.keys = {"ASC_KEY_ID": KEY_ID, "ASC_ISSUER_ID": ISSUER, "ASC_KEY_P8": pem, "RELEASE_UPLOAD": "true",
                     "GITHUB_STEP_SUMMARY": os.path.join(self.top, "summary.md")}
        self.apps = {"data": [{"id": "6700000001", "attributes": {"bundleId": "com.monbro.app"}}]}

    def upload(self, state, errors=(), warnings=()):
        return {"data": [{"attributes": {"cfBundleVersion": BUILD, "cfBundleShortVersionString": VERSION,
                                         "state": {"state": state, "errors": list(errors), "warnings": list(warnings)}}}]}

    def build(self, state):
        return {"data": [{"attributes": {"version": BUILD, "processingState": state}}]}

    def run_processing(self, uploads, builds):
        api = FakeApi({"/v1/apps": [self.apps], "/v1/apps/6700000001/buildUploads": uploads, "/v1/builds": builds})
        code, out = self.run_step("processing", api=api, **self.keys)
        summary = ""
        if os.path.isfile(self.keys["GITHUB_STEP_SUMMARY"]):
            with open(self.keys["GITHUB_STEP_SUMMARY"], encoding="utf-8") as f:
                summary = f.read()
        return code, out, summary, api

    def test_the_state_is_read_until_apple_says_valid(self):
        code, out, summary, api = self.run_processing(
            [{"data": []}, self.upload("PROCESSING"), self.upload("COMPLETE", warnings=[{"description": "A warning"}])],
            [{"data": []}, self.build("PROCESSING"), self.build("VALID")])
        self.assertEqual(code, 0, out)
        self.assertIn("the upload is not listed yet, the build is not listed yet", out)
        self.assertIn("the upload is PROCESSING, the build is PROCESSING", out)
        self.assertIn("Apple's state for build 12.1: VALID", out)
        self.assertIn("Apple's warning: A warning", out)
        self.assertIn("Apple's state for build 12.1: VALID", summary)
        self.assertEqual(self.slept, [30, 30])
        build_query = [q for p, q, _ in api.requests if p == "/v1/builds"][0]
        self.assertIn("filter%5Bversion%5D=12.1", build_query)
        self.assertIn("filter%5BpreReleaseVersion.version%5D=0.1.0", build_query)

    def test_apples_refusal_is_printed_with_its_reasons(self):
        code, out, summary, _ = self.run_processing(
            [self.upload("FAILED", errors=[{"code": "ITMS-90022", "description": "Missing required icon file"}])],
            [{"data": []}])
        self.assertEqual(code, 1)
        self.assertIn("Apple refused build 12.1: the upload is FAILED", out)
        self.assertIn("Apple's error: ITMS-90022: Missing required icon file", out)
        self.assertIn("- Error: ITMS-90022: Missing required icon file", summary)
        code, out, _, _ = self.run_processing([self.upload("COMPLETE")], [self.build("INVALID")])
        self.assertEqual(code, 1)
        self.assertIn("the build is INVALID", out)

    def test_without_the_uploads_resource_the_build_alone_is_read(self):
        code, out, _, api = self.run_processing([404], [self.build("PROCESSING"), self.build("VALID")])
        self.assertEqual(code, 0, out)
        self.assertIn("reading the build alone", out)
        self.assertEqual(sum(1 for p, _, _ in api.requests if p.endswith("/buildUploads")), 1)

    def test_a_build_apple_hasnt_decided_on_in_time_fails(self):
        code, out, summary, _ = self.run_processing([self.upload("PROCESSING")], [self.build("PROCESSING")])
        self.assertEqual(code, 1)
        self.assertIn(f"Apple hadn't decided on build 12.1 after {steps_module.PROCESSING_MINUTES} minutes", out)
        self.assertEqual(sum(self.slept), steps_module.PROCESSING_MINUTES * 60)
        self.assertIn("hadn't decided", summary)

    def test_apple_not_answering_counts_as_undecided_until_the_deadline(self):
        code, out, summary, _ = self.run_processing([503], [503])
        self.assertEqual(code, 1)
        self.assertIn("answered 503 to /v1/apps/6700000001/buildUploads: X said: not decided yet", out)
        self.assertIn("hadn't decided", summary)
        # The deadline counts from the step's start; a last round of asking may run past it, by at
        # most three requests' tries (the workflow's limit leaves room for them).
        self.assertGreaterEqual(sum(self.slept), steps_module.PROCESSING_MINUTES * 60)
        self.assertLessEqual(sum(self.slept), steps_module.PROCESSING_MINUTES * 60
                             + 3 * steps_module.TRIES * steps_module.POLL_SECONDS)

    def test_the_app_record_is_asked_for_again_when_apple_doesnt_answer(self):
        api = FakeApi({"/v1/apps": [503] * steps_module.TRIES + [self.apps],
                       "/v1/apps/6700000001/buildUploads": [self.upload("COMPLETE")], "/v1/builds": [self.build("VALID")]})
        code, out = self.run_step("processing", api=api, **self.keys)
        self.assertEqual(code, 0, out)
        self.assertIn("answered 503 to /v1/apps: X said: not decided yet", out)

    def test_a_refused_upload_listing_leaves_the_build_to_decide_but_a_refused_build_fails(self):
        code, out, _, _ = self.run_processing([403], [self.build("VALID")])
        self.assertEqual(code, 0, out)
        self.assertIn("answered 403 to /v1/apps/6700000001/buildUploads: X said: reading the build alone", out)
        code, out, _, _ = self.run_processing([self.upload("PROCESSING")], [403])
        self.assertEqual(code, 1)
        self.assertIn("answered 403 to /v1/builds", out)
        self.assertNotIn("not decided yet", out)

    def test_an_app_id_that_isnt_digits_fails(self):
        api = FakeApi({"/v1/apps": [{"data": [{"id": "67/../x", "attributes": {"bundleId": "com.monbro.app"}}]}]})
        code, out = self.run_step("processing", api=api, **self.keys)
        self.assertEqual(code, 1)
        self.assertIn("isn't digits", out)
        self.assertEqual([path for path, _, _ in api.requests], ["/v1/apps"])

    def test_no_single_app_record_fails(self):
        api = FakeApi({"/v1/apps": [{"data": []}]})
        code, out = self.run_step("processing", api=api, **self.keys)
        self.assertEqual(code, 1)
        self.assertIn("0 app records for com.monbro.app", out)


class Android(Scratch):
    def built(self, map_too=True, bundle=b"bytes"):
        def gradle(run, cwd, env, **kwargs):
            self.gradle_calls.append((cwd, env, kwargs))
            apk = os.path.join(self.root, "apps", "mobile", steps_module.ANDROID_APK)
            os.makedirs(os.path.dirname(apk), exist_ok=True)
            with zipfile.ZipFile(apk, "w") as package:
                if bundle is not None:
                    package.writestr(steps_module.ANDROID_BUNDLE, bundle)
            if map_too:
                path = os.path.join(self.root, "apps", "mobile", steps_module.ANDROID_MAP)
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "w", encoding="utf-8") as f:
                    f.write("{}")
        self.gradle_calls = []
        return gradle

    def test_the_apk_reads_central_once_and_its_bundle_is_checked(self):
        shell = FakeShell()
        code, out = self.run_step("android", shell=shell, gradle=self.built(), JAVA_HOME_17_X64="/jdk17")
        self.assertEqual(code, 0, out)
        (cwd, env, kwargs), = self.gradle_calls
        # Never retry_mirror, and an hour for the four ABIs.
        self.assertEqual(kwargs, {"command": steps_module.ANDROID_GRADLE, "timeout": steps_module.ANDROID_TIMEOUT})
        self.assertIn("-PreactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64", steps_module.ANDROID_GRADLE)
        self.assertEqual(cwd, os.path.join(self.root, "apps", "mobile", "android"))
        self.assertEqual(env["EXPO_PUBLIC_MONBRO_ENV"], "prod")
        self.assertNotIn("EXPO_PUBLIC_MONBRO_API_URL", env)
        self.assertEqual(shell.commands[0][:7], ["pnpm", "--dir", "apps/mobile", "exec", "expo", "prebuild", "--platform"])
        bundle = os.path.join(self.temp, "app-release-out", "android-check", "index.android.bundle")
        self.assertEqual(shell.commands[1], ["node", "scripts/release-check.mts", bundle])
        self.assertTrue(os.path.isfile(bundle + ".map"))
        self.assertTrue(os.path.isfile(os.path.join(self.temp, "app-release-out", "android", "mon-bro-prod-12.1.apk")))

    def test_the_dev_apk_is_checked_to_hold_the_lab(self):
        shell = FakeShell()
        self.assertEqual(self.run_step("android", shell=shell, gradle=self.built(), RELEASE_ENVIRONMENT="dev")[0], 0)
        self.assertEqual(shell.commands[1][-1], "--lab")

    def test_no_map_no_bundle_or_a_failed_check_fails(self):
        for gradle, shell, words in ((self.built(map_too=False), FakeShell(), "wrote no source map"),
                                     (self.built(bundle=None), FakeShell(), "can't be read"),
                                     (self.built(), FakeShell(codes={"node": 1}), "release check failed")):
            with self.subTest(words=words):
                shutil.rmtree(os.path.join(self.root, "apps", "mobile", "android"), ignore_errors=True)
                code, out = self.run_step("android", shell=shell, gradle=gradle)
                self.assertEqual(code, 1)
                self.assertIn(words, out)
                self.assertFalse(os.path.exists(os.path.join(self.temp, "app-release-out", "android")))

    def test_a_failed_gradle_build_fails(self):
        def gradle(run, cwd, env, **kwargs):
            raise app_steps.StepError("Gradle's build failed (exit 1, attempt 1 of 1)")
        code, out = self.run_step("android", gradle=gradle)
        self.assertEqual(code, 1)
        self.assertIn("attempt 1 of 1", out)


class RealShell(unittest.TestCase):
    """The shell main uses, running real commands: everything it prints is redacted, and no line
    of it can be read as a workflow command."""

    def setUp(self):
        self.top = tempfile.mkdtemp(prefix="app-release-shell-")
        self.addCleanup(shutil.rmtree, self.top, ignore_errors=True)
        self.shell = steps_module.Shell(self.top)
        steps = steps_module.Steps(self.top, self.shell, environ={"ASC_KEY_ID": KEY_ID, "ASC_ISSUER_ID": ISSUER,
                                                                   "RUNNER_TEMP": self.top},
                                   child_environ=dict(os.environ))
        steps.team_id = TEAM

    def python(self, lines, code=0):
        script = "import sys\n" + "".join(f"sys.stdout.write({line!r})\n" for line in lines) + f"sys.exit({code})\n"
        return [sys.executable, "-I", "-c", script]

    def test_what_a_command_prints_is_redacted_and_quoted(self):
        token = "eyJhbGciOiJFUzI1NiJ9.eyJpc3MiOiJ4In0.c2lnbmF0dXJlLWJ5dGVz"
        cmd = self.python([f"key {KEY_ID.lower()} issuer {ISSUER.replace('-', '')} team {TEAM}\n",
                           f'Signing Identity: "Apple Distribution: Some Person ({TEAM})"\n',
                           'Team "Some Company", someone@example.com\n',
                           f"Bearer {token}\n",
                           "ok\r::add-mask::abc\n",
                           "::error::x and ##[warning]y\n"])
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(self.shell.run(cmd), 0)
        printed = out.getvalue()
        for value in (KEY_ID, ISSUER.replace("-", ""), TEAM, "Some Person", "Some Company", "someone@example.com", token):
            self.assertNotIn(value.lower(), printed.lower())
        lines = printed.splitlines()
        self.assertTrue(lines[0].startswith("+ "), lines[0])  # the command, on one line
        for line in lines[1:]:
            self.assertTrue(line.startswith("| "), line)
        self.assertNotIn("##[", printed)
        self.assertIn("| ::add-mask::abc\n", printed)

    def test_with_a_log_it_keeps_everything_and_prints_what_matters(self):
        log = os.path.join(self.top, "logs", "build.log")
        cmd = self.python(["compiling\n", f"error: no profile for team {TEAM}\n", "** ARCHIVE FAILED **\n"], code=65)
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(self.shell.run(cmd, log=log), 65)
        printed = out.getvalue().splitlines()[1:]
        self.assertEqual(printed, ["| error: no profile for team ***", "| ** ARCHIVE FAILED **"])
        with open(log, encoding="utf-8") as f:
            kept = f.read()
        self.assertTrue(kept.startswith("+ "))
        self.assertTrue(kept.endswith("compiling\nerror: no profile for team ***\n** ARCHIVE FAILED **\n"))
        self.assertNotIn(TEAM, kept)

    def test_a_missing_tool_answers_127(self):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(self.shell.run(["no-such-tool-for-app-release"]), 127)
        self.assertIn("no-such-tool-for-app-release isn't installed", out.getvalue())
        self.assertEqual(self.shell.capture(["no-such-tool-for-app-release"])[0], 127)


class Main(unittest.TestCase):
    def test_usage(self):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(steps_module.main(["app_release_steps.py"]), 2)
            self.assertEqual(steps_module.main(["app_release_steps.py", "nonsense"]), 2)
        self.assertIn("steps: plan, toolchain, prebuild", out.getvalue())

    @unittest.skipUnless(os.name == "posix", "a shell script stands in for openssl")
    def test_main_takes_the_key_out_of_the_process_before_any_command_starts(self):
        """main as the workflow runs it, with a stand-in openssl on PATH that records what it was
        given and fails, so the step stops before any request."""
        top = tempfile.mkdtemp(prefix="app-release-main-")
        self.addCleanup(shutil.rmtree, top, ignore_errors=True)
        tools = os.path.join(top, "bin")
        os.makedirs(tools)
        saw = os.path.join(top, "openssl-saw")
        with open(os.path.join(tools, "openssl"), "w", encoding="utf-8") as f:
            f.write('#!/bin/sh\nenv > "$OPENSSL_SAW"\n[ -f "$4" ] && echo "the key file is there" >> "$OPENSSL_SAW"\nexit 1\n')
        os.chmod(os.path.join(tools, "openssl"), 0o755)
        body = "TESTKEYBODYTESTKEYBODY"
        environ = {"PATH": tools + os.pathsep + "/usr/bin:/bin", "OPENSSL_SAW": saw, "RUNNER_TEMP": top,
                   "RELEASE_ENVIRONMENT": "prod", "RELEASE_UPLOAD": "true", "GITHUB_REF": "refs/heads/main",
                   "RUNNER_ENVIRONMENT": "github-hosted", "GITHUB_RUN_NUMBER": "12", "GITHUB_RUN_ATTEMPT": "1",
                   "ASC_KEY_ID": KEY_ID, "ASC_ISSUER_ID": ISSUER,
                   "ASC_KEY_P8": f"-----BEGIN PRIVATE KEY-----\n{body}\n-----END PRIVATE KEY-----\n"}
        opener = mock.Mock(side_effect=AssertionError("no request goes out without a token"))
        with mock.patch.dict(os.environ, environ, clear=True), \
                mock.patch.object(steps_module.Steps.__init__, "__defaults__",
                                  (None, None, opener) + steps_module.Steps.__init__.__defaults__[3:]), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            code = steps_module.main(["app_release_steps.py", "export"])
            left = {name: os.environ.get(name) for name in steps_module.KEY_NAMES}
        self.assertEqual(code, 1)
        self.assertEqual(left, dict.fromkeys(steps_module.KEY_NAMES))
        opener.assert_not_called()
        self.assertIn("openssl couldn't sign the API's token with ASC_KEY_P8", out.getvalue())
        for value in (KEY_ID, ISSUER, body):
            self.assertNotIn(value, out.getvalue())
        with open(saw, encoding="utf-8") as f:
            seen = f.read()
        self.assertIn("the key file is there", seen)  # while openssl signs, and only then
        self.assertIn("RUNNER_TEMP=" + top, seen)
        for name in steps_module.KEY_NAMES:
            self.assertNotIn(name, seen)
        self.assertFalse(os.path.lexists(os.path.join(top, "app-release-key")))


class Workflow(unittest.TestCase):
    """app-release.yml agrees with the steps, and keeps the key where it belongs."""

    @classmethod
    def setUpClass(cls):
        with open(os.path.join(ROOT, ".github", "workflows", "app-release.yml"), encoding="utf-8") as f:
            cls.text = f.read()
        body = cls.text[cls.text.index("\njobs:\n") + len("\njobs:\n"):]
        parts = re.split(r"^  ([a-z-]+):\n", body, flags=re.M)
        cls.jobs = {parts[i]: parts[i + 1] for i in range(1, len(parts), 2)}

    def steps_of(self, job):
        return self.jobs[job].split("\n      - ")[1:]

    def test_it_runs_by_hand_alone_with_the_two_inputs(self):
        on = self.text[self.text.index("\non:\n"):self.text.index("\npermissions:")]
        self.assertTrue(on.startswith("\non:\n  workflow_dispatch:\n    inputs:\n"))
        self.assertNotIn("push", on)
        self.assertIn("      environment:\n", on)
        self.assertIn("        type: choice\n        required: true\n        default: prod\n"
                      "        options:\n          - prod\n          - dev\n", on)
        self.assertIn("      upload:\n", on)
        self.assertIn("        type: boolean\n        required: true\n        default: false\n", on)
        self.assertIn("  RELEASE_ENVIRONMENT: ${{ inputs.environment }}\n  RELEASE_UPLOAD: ${{ inputs.upload }}\n",
                      self.text)
        self.assertIn("concurrency:\n  group: app-release\n  cancel-in-progress: false\n", self.text)

    def test_three_jobs_that_only_read(self):
        self.assertEqual(sorted(self.jobs), ["android", "ios-build", "ios-sign"])
        self.assertIn("\npermissions: {}\n", self.text)
        for job, body in self.jobs.items():
            self.assertIn("    permissions:\n      contents: read\n", body, job)
            self.assertNotIn(": write", body, job)

    def test_the_key_reaches_three_steps_of_the_sign_job_alone(self):
        sign = self.jobs["ios-sign"]
        self.assertIn("    needs: ios-build\n    if: ${{ inputs.upload && inputs.environment == 'prod' && "
                      "github.ref == 'refs/heads/main' }}\n", sign)
        self.assertIn("    environment: release\n", sign)
        with_key = [step for step in self.steps_of("ios-sign") if "secrets." in step]
        self.assertEqual([re.search(r"app_release_steps\.py (\w+)", step).group(1) for step in with_key],
                         ["export", "upload", "processing"])
        for step in with_key:
            self.assertEqual(sorted(re.findall(r"secrets\.(\w+)", step)), sorted(steps_module.KEY_NAMES))
        self.assertEqual(self.text.count("secrets."), 9)
        for job in ("ios-build", "android"):
            self.assertNotIn("secrets.", self.jobs[job])
            self.assertNotIn("environment:", self.jobs[job])
        # The sign job installs nothing and runs nothing of the workspace's but the release check.
        for word in ("ci_steps.py", "pnpm", "run: |", "prebuild", "archive\n", "android"):
            self.assertNotIn(word, sign, word)
        uses = [re.search(r"uses: ([\w./-]+)@", step).group(1) for step in self.steps_of("ios-sign") if "uses: " in step]
        self.assertEqual(uses, ["actions/checkout", "actions/setup-node", "actions/download-artifact"])
        # Every step of it runs, in order, and a failure stops the job.
        for step in self.steps_of("ios-sign"):
            self.assertNotRegex(step, r"(?m)^\s*(- )?if:", step)
        self.assertNotIn("continue-on-error", self.text)

    def test_each_job_runs_its_steps_in_order(self):
        def runs(job):
            return [re.search(r"run: (.*)", step).group(1) for step in self.steps_of(job) if "run: " in step]
        step = "python3 -I tools/ci/app_release_steps.py "
        self.assertEqual(runs("ios-build"), [step + "plan", "python3 tools/ci/ci_steps.py setup-pnpm",
                                             "python3 tools/ci/ci_steps.py install", step + "toolchain",
                                             step + "prebuild", step + "archive", step + "check", step + "pack"])
        self.assertEqual(runs("ios-sign"), [step + name for name in
                                            ("toolchain", "unpack", "check", "export", "upload", "processing")])
        self.assertEqual(runs("android"), [step + "plan", "python3 tools/ci/ci_steps.py setup-pnpm",
                                           "python3 tools/ci/ci_steps.py install", step + "android"])
        for job in self.jobs:
            for name in re.findall(r"run: python3 -I tools/ci/app_release_steps\.py (\w+)", self.jobs[job]):
                self.assertIn(name, steps_module.STEPS)
            for item in self.steps_of(job):
                if "run: " in item:
                    self.assertRegex(item, r"timeout-minutes: \d+", item)

    def test_the_timeouts_leave_room_for_what_the_steps_wait(self):
        def minutes(job, name):
            item = [s for s in self.steps_of(job) if f"app_release_steps.py {name}" in s][0]
            return int(re.search(r"timeout-minutes: (\d+)", item).group(1))
        # Processing waits PROCESSING_MINUTES from its start, then a last round may ask three
        # resources, each up to TRIES times, each try up to API_TIMEOUT then POLL_SECONDS.
        last_round = 3 * steps_module.TRIES * (steps_module.API_TIMEOUT + steps_module.POLL_SECONDS)
        self.assertGreaterEqual(minutes("ios-sign", "processing") * 60,
                                steps_module.PROCESSING_MINUTES * 60 + last_round + 5 * 60)
        # Gradle's hour, with prebuild and the release check around it.
        self.assertGreaterEqual(minutes("android", "android") * 60, steps_module.ANDROID_TIMEOUT + 10 * 60)
        self.assertGreater(steps_module.ANDROID_TIMEOUT, app_steps.GRADLE_TIMEOUT)
        # Each job's own limit is above the sum of its steps', with room for the actions' steps.
        for job, body in self.jobs.items():
            with self.subTest(job=job):
                own = int(re.search(r"^    timeout-minutes: (\d+)", body, flags=re.M).group(1))
                steps = sum(int(m) for m in re.findall(r"^        timeout-minutes: (\d+)", body, flags=re.M))
                self.assertGreaterEqual(own, steps + 10)

    def test_the_ios_jobs_run_on_the_xcode_27_image_actionlint_is_told_of(self):
        for job in ("ios-build", "ios-sign"):
            self.assertIn("    runs-on: xcode-27\n", self.jobs[job])
        self.assertIn("    runs-on: ubuntu-24.04\n", self.jobs["android"])
        with open(os.path.join(ROOT, ".github", "actionlint.yaml"), encoding="utf-8") as f:
            settings = [line for line in f.read().splitlines() if line and not line.startswith("#")]
        self.assertEqual(settings, ["self-hosted-runner:", "  labels:", "    - xcode-27"])
        self.assertTrue(steps_module.DEVELOPER_DIR.startswith(f"/Applications/Xcode_{steps_module.XCODE_VERSION}.app/"))

    def test_the_archive_goes_from_build_to_sign_as_one_artifact_of_the_attempt(self):
        build, sign = self.jobs["ios-build"], self.jobs["ios-sign"]
        self.assertIn("      - if: ${{ inputs.upload && inputs.environment == 'prod' && github.ref == 'refs/heads/main' }}\n"
                      "        uses: actions/upload-artifact@", build)
        self.assertIn("          name: archive-${{ github.run_attempt }}\n"
                      f"          path: ${{{{ runner.temp }}}}/app-release-out/{steps_module.PACKED_NAME}\n", build)
        self.assertIn("          name: archive-${{ github.run_attempt }}\n"
                      "          path: ${{ runner.temp }}/app-release-in\n", sign)
        self.assertIn("          path: ${{ runner.temp }}/app-release-out/android\n", self.jobs["android"])

    def test_the_build_logs_and_podfile_lock_are_kept_from_every_run(self):
        self.assertIn("      - if: always()\n        uses: actions/upload-artifact@", self.jobs["ios-build"])
        self.assertIn("          name: ios-build-logs-${{ github.run_attempt }}\n"
                      "          path: ${{ runner.temp }}/app-release-out/logs\n", self.jobs["ios-build"])
        self.assertEqual(self.text.count("always()"), 1)

    def test_every_action_is_pinned_and_no_checkout_keeps_its_token(self):
        for line in self.text.splitlines():
            if "uses:" in line:
                self.assertRegex(line, r"uses: [\w./-]+@[0-9a-f]{40}  # v\d", line)
        self.assertEqual(self.text.count("actions/checkout@"), 3)
        self.assertEqual(self.text.count("persist-credentials: false"), 3)
        self.assertEqual(self.text.count("package-manager-cache: false"), 3)


if __name__ == "__main__":
    unittest.main()
