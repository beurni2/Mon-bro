#!/usr/bin/env python3
"""The `web` workflow's logic (docs/TECH-DESIGN.md section 10; docs/plans/stage-0.md, slice 10):
the web apps' screenshots, taken by their own smoke tests, pushed to the `evidence` branch.

  python3 tools/ci/web_evidence.py shoot --out DIR
  python3 tools/ci/web_evidence.py publish --source DIR

`shoot` runs on a read-only token. It finds the web apps the branch touched since it left main (on
main, the push; both apps when it touches a shared path, when it can't tell, or when the workflow is
run by hand), runs each one's `pnpm test:smoke`, whose tests write `screens/<state>-<width>.png`, and
fails if any failed. Then it builds the run's whole evidence folder in DIR: each app's screenshots in
DIR/<app>/, one contact sheet per app and width (ImageMagick's `montage`) and a README.

`publish` runs on a token that may write, in a job that installs nothing from the workspace and
reads no image: it checks that DIR holds only what `shoot` makes (PNG screenshots, JPEG sheets and
the README, regular files with safe names), then puts it under `<branch>/<short-sha>/web/` on
`evidence` as one commit, fetching only that folder. If the push is refused because `evidence`
moved, it starts again from the new tip, never forcing (docs/LIMITATIONS.md: a concurrency group can
drop a pending run, so the push retries on its own).

The token reaches git through GIT_CONFIG_* variables, never a command line or a URL, and git reads
no global or system configuration.

Tests: python3 tools/ci/web_evidence_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import argparse
import base64
import glob
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time

APPS = {"site": "apps/site", "studio": "apps/studio"}
# A change here can change every web app's screenshots.
SHARED = ("packages/", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.base.json",
          ".nvmrc", ".github/workflows/web.yml", "tools/ci/web_evidence.py", "tools/ci/ci_steps.py",
          "tools/ci/toolchain.py")
WIDTHS = ("1280", "390", "320", "390-200")
EVIDENCE = "evidence"
# First folders of `evidence` kept for something else: gate reports (docs/MILESTONES.md, "Joint gates").
RESERVED = ("gates",)
BOT = ("github-actions[bot]", "41898282+github-actions[bot]@users.noreply.github.com")
ZERO = "0" * 40
SHOT = re.compile(r"[A-Za-z0-9._-]+\.png")
SHEET = re.compile(rf"contact-({'|'.join(APPS)})-({'|'.join(WIDTHS)})\.jpg")
PNG = b"\x89PNG\r\n\x1a\n"
JPEG = b"\xff\xd8\xff"


def say(text):
    print(f"web-evidence: {text}", flush=True)


def git(*args, cwd=None, env=None, check=True):
    result = subprocess.run(["git", *args], cwd=cwd, env=env, capture_output=True, text=True)
    if check and result.returncode != 0:
        raise RuntimeError(f"git {args[0]} failed: {result.stderr.strip()}")
    return result


def touched_apps(paths):
    """The web apps these changed paths touch: every app for a shared path or for none at all."""
    paths = list(paths)
    if not paths or any(p.startswith(SHARED) for p in paths):
        return sorted(APPS)
    apps = sorted(name for name, directory in APPS.items()
                  if any(p.startswith(directory + "/") for p in paths))
    return apps or sorted(APPS)


def diff_base(branch, before, sha, cwd=None):
    """What to compare the commit with: on main, the commit before the push; on a branch, where it
    left origin/main, so that a cancelled run or a merge of main changes nothing; None when unknown."""
    if branch == "main":
        if before and before != ZERO and git("cat-file", "-e", f"{before}^{{commit}}", cwd=cwd, check=False).returncode == 0:
            return before
        return None
    result = git("merge-base", "origin/main", sha, cwd=cwd, check=False)
    return (result.stdout.strip() or None) if result.returncode == 0 else None


def apps_for_run(event, branch, before, sha, cwd=None):
    if event != "push":
        return sorted(APPS)
    base = diff_base(branch, before, sha, cwd=cwd)
    if base is None:
        return sorted(APPS)
    out = git("diff", "--name-only", "--no-renames", "-z", f"{base}..{sha}", cwd=cwd).stdout
    return touched_apps(p for p in out.split("\0") if p)


def evidence_path(branch, sha):
    """`<branch>/<short-sha>/web`, for a branch name made only of safe path segments."""
    segment = r"[A-Za-z0-9._-]+"
    parts = branch.split("/")
    if (not re.fullmatch(rf"{segment}(/{segment})*", branch) or branch == EVIDENCE
            or parts[0] in RESERVED or any(part in (".", "..") for part in parts)):
        raise ValueError(f"no evidence path for the branch {branch!r}")
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError(f"not a commit: {sha!r}")
    return f"{branch}/{sha[:7]}/web"


def is_file(path, magic=b""):
    """A regular file, not a link, that starts with these bytes."""
    if not stat.S_ISREG(os.lstat(path).st_mode):
        return False
    with open(path, "rb") as f:
        return f.read(len(magic)) == magic


def screenshots(directory):
    """The PNG files in this folder, refusing anything else in it."""
    names = sorted(os.listdir(directory))
    for name in names:
        if not SHOT.fullmatch(name) or not is_file(os.path.join(directory, name), PNG):
            raise ValueError(f"not a screenshot: {os.path.join(directory, name)}")
    return names


def states(files):
    """The states these screenshots show: each file's name less its width."""
    names = set()
    for name in files:
        stem = name[:-len(".png")]
        for width in sorted(WIDTHS, key=len, reverse=True):
            if stem.endswith("-" + width):
                stem = stem[:-len(width) - 1]
                break
        names.add(stem)
    return sorted(names)


def contact_sheets(folder, app):
    """One JPEG per width of the app's screenshots, each labelled with its file's name."""
    made = []
    for width in WIDTHS:
        shots = sorted(glob.glob(os.path.join(folder, app, f"*-{width}.png")))
        if not shots:
            continue
        sheet = os.path.join(folder, f"contact-{app}-{width}.jpg")
        size = ["-tile", "3x", "-geometry", "640x+8+8"] if width == "1280" else ["-tile", "6x", "-geometry", "+8+8"]
        # The label settings come before the images they name; png: reads each file as a PNG only.
        subprocess.run(["montage", "-label", "%t", "-font", "DejaVu-Sans", "-pointsize", "14",
                        *(f"png:{shot}" for shot in shots), *size, "-background", "#FAF8F2",
                        "-quality", "82", f"jpg:{sheet}"], check=True)
        made.append(os.path.basename(sheet))
    return made


def readme(branch, sha, run_url, counts, sheets):
    lines = [f"# {branch} at {sha[:7]}: the web apps' screenshots", "",
             f"Taken by the `web` workflow ({run_url}) at commit `{sha}`: each app's Playwright smoke "
             "tests (`apps/<app>/e2e/`) against the built app and, for Studio, the contract's mock. "
             "Each state at 390 and 320 points, 390 with 200 % text, and 1280, unless its test "
             "names fewer.", ""]
    for app, (shots, names) in sorted(counts.items()):
        lines.append(f"- `{app}/`: {shots} screenshots of {names} states.")
    for sheet in sheets:
        lines.append(f"- `{sheet}`: a contact sheet.")
    return "\n".join(lines) + "\n"


def check(folder):
    """The apps in a folder `shoot` made, refusing anything else in it."""
    apps, readme_seen = [], False
    for name in sorted(os.listdir(folder)):
        path = os.path.join(folder, name)
        if name in APPS and stat.S_ISDIR(os.lstat(path).st_mode):
            if not screenshots(path):
                raise ValueError(f"no screenshots in {path}")
            apps.append(name)
        elif name == "README.md" and is_file(path):
            readme_seen = True
        elif not (SHEET.fullmatch(name) and is_file(path, JPEG)):
            raise ValueError(f"not evidence: {path}")
    if not apps or not readme_seen:
        raise ValueError(f"no app's screenshots and README in {folder}")
    return apps


def auth_env(token, base=None):
    """git's environment: no global or system configuration, and the token as an HTTP header for
    github.com, added after any GIT_CONFIG_* entries already there."""
    env = {**(os.environ if base is None else base), "GIT_TERMINAL_PROMPT": "0",
           "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}
    if token:
        basic = base64.b64encode(f"x-access-token:{token}".encode()).decode()
        index = int(env.get("GIT_CONFIG_COUNT", "0") or "0")
        env.update({"GIT_CONFIG_COUNT": str(index + 1),
                    f"GIT_CONFIG_KEY_{index}": "http.https://github.com/.extraheader",
                    f"GIT_CONFIG_VALUE_{index}": f"AUTHORIZATION: basic {basic}"})
    return env


def publish(source, remote, branch, sha, token=None, attempts=5, wait=time.sleep):
    """Commits the run's folder to `evidence` and pushes it; 0 once it's there, 1 if every attempt
    failed."""
    target = evidence_path(branch, sha)
    apps = check(source)
    env = auth_env(token)
    bot = {**env, "GIT_AUTHOR_NAME": BOT[0], "GIT_AUTHOR_EMAIL": BOT[1],
           "GIT_COMMITTER_NAME": BOT[0], "GIT_COMMITTER_EMAIL": BOT[1]}
    with tempfile.TemporaryDirectory() as work:
        repo = os.path.join(work, "evidence")
        git("init", "-q", repo, env=env)
        git("remote", "add", "origin", remote, cwd=repo, env=env)
        # Only this run's folder is checked out; the rest of `evidence` stays on the server.
        git("sparse-checkout", "set", "--no-cone", f"/{target}/", cwd=repo, env=env)
        for attempt in range(attempts):
            if attempt:
                wait(2 ** (attempt - 1))
            fetched = git("fetch", "-q", "--depth=1", "--filter=blob:none", "origin", EVIDENCE,
                          cwd=repo, env=env, check=False)
            if fetched.returncode != 0:
                say(f"attempt {attempt + 1} of {attempts}: fetching {EVIDENCE} failed: {fetched.stderr.strip()}")
                continue
            git("checkout", "-q", "-B", EVIDENCE, "FETCH_HEAD", cwd=repo, env=env)
            here = os.path.join(repo, target)
            shutil.rmtree(here, ignore_errors=True)
            shutil.copytree(source, here)
            git("add", "-A", "--", target, cwd=repo, env=env)
            if git("diff", "--cached", "--quiet", cwd=repo, env=env, check=False).returncode == 0:
                say(f"{target} is already on {EVIDENCE}")
                return 0
            git("commit", "-q", "-m", f"{branch} {sha[:7]}: web screenshots ({', '.join(apps)})", cwd=repo, env=bot)
            if git("push", "-q", "origin", f"HEAD:refs/heads/{EVIDENCE}", cwd=repo, env=env,
                   check=False).returncode == 0:
                say(f"pushed {target} ({', '.join(apps)})")
                return 0
            say(f"attempt {attempt + 1} of {attempts}: push refused; starting again from {EVIDENCE}'s tip")
    return 1


def shoot(out, event, branch, before, sha, run_url, run=subprocess.run, sheets=contact_sheets):
    """Runs every touched app's smoke tests, then builds the evidence folder in `out`."""
    apps = apps_for_run(event, branch, before, sha)
    say("shooting " + ", ".join(apps))
    failed = [app for app in apps
              if run(["pnpm", "--filter", f"./{APPS[app]}", "run", "test:smoke"]).returncode != 0]
    if failed:
        say("smoke tests failed: " + ", ".join(failed))
        return 1
    counts, made = {}, []
    for app in apps:
        screens = os.path.join(APPS[app], "screens")
        shots = screenshots(screens) if os.path.isdir(screens) else []
        if not shots:
            say(f"{app}'s smoke tests wrote no screenshot")
            return 1
        os.makedirs(os.path.join(out, app))
        for name in shots:
            shutil.copyfile(os.path.join(screens, name), os.path.join(out, app, name))
        counts[app] = (len(shots), len(states(shots)))
        made += sheets(out, app)
    with open(os.path.join(out, "README.md"), "w", encoding="utf-8") as f:
        f.write(readme(branch, sha, run_url, counts, made))
    return 0


def main(argv):
    parser = argparse.ArgumentParser(prog="web_evidence.py")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("shoot").add_argument("--out", required=True)
    sub.add_parser("publish").add_argument("--source", required=True)
    args = parser.parse_args(argv)
    env = os.environ
    server, repository = env["GITHUB_SERVER_URL"], env["GITHUB_REPOSITORY"]
    branch, sha = env["GITHUB_REF_NAME"], env["GITHUB_SHA"]
    if args.command == "shoot":
        run_url = f"{server}/{repository}/actions/runs/{env['GITHUB_RUN_ID']}"
        return shoot(args.out, env.get("GITHUB_EVENT_NAME", ""), branch, env.get("BEFORE", ""), sha, run_url)
    return publish(args.source, f"{server}/{repository}.git", branch, sha, token=env.get("GITHUB_TOKEN"))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
