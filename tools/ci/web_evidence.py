#!/usr/bin/env python3
"""The `web` workflow's logic (docs/TECH-DESIGN.md section 10; docs/plans/stage-0.md, slice 10):
the web apps' screenshots, taken by their own smoke tests, pushed to the `evidence` branch.

  python3 tools/ci/web_evidence.py shoot --out DIR
  python3 tools/ci/web_evidence.py publish --source DIR

`shoot` runs on a read-only token. It finds the web apps the push touched (both when it touches
`packages/`, this script or the workflow, when it can't tell, or when the workflow is run by hand),
runs each one's `pnpm test:smoke`, whose tests write `screens/<state>-<width>.png`, and copies them
to DIR/<app>/.

`publish` runs on a token that may write, in a job that installs nothing from the workspace. It puts
DIR's screenshots under `<branch>/<short-sha>/web/` on `evidence`, with one contact sheet per app and
width (ImageMagick's `montage`) and a README, as one commit. If the push is refused because
`evidence` moved, it starts again from the new tip, never forcing (docs/LIMITATIONS.md: a
concurrency group can drop a pending run, so the push retries on its own).

The token reaches git through GIT_CONFIG_* variables, never a command line or a URL.

Tests: python3 tools/ci/web_evidence_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import argparse
import base64
import glob
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

APPS = {"site": "apps/site", "studio": "apps/studio"}
# A change here touches every web app.
SHARED = ("packages/", ".github/workflows/web.yml", "tools/ci/web_evidence.py")
WIDTHS = ("1280", "390", "320", "390-200")
EVIDENCE = "evidence"
BOT = ("github-actions[bot]", "41898282+github-actions[bot]@users.noreply.github.com")
ZERO = "0" * 40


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


def diff_base(before, sha, cwd=None):
    """The commit to compare the push with: the one before it when the clone has it, else where
    the branch left origin/main; None when neither is known."""
    if before and before != ZERO and git("cat-file", "-e", f"{before}^{{commit}}", cwd=cwd, check=False).returncode == 0:
        return before
    result = git("merge-base", "origin/main", sha, cwd=cwd, check=False)
    if result.returncode != 0:
        return None
    return result.stdout.strip() or None


def apps_for_run(event, before, sha, cwd=None):
    if event != "push":
        return sorted(APPS)
    base = diff_base(before, sha, cwd=cwd)
    if base is None:
        return sorted(APPS)
    out = git("diff", "--name-only", "--no-renames", "-z", f"{base}..{sha}", cwd=cwd).stdout
    return touched_apps(p for p in out.split("\0") if p)


def evidence_path(branch, sha):
    """`<branch>/<short-sha>/web`, for a branch name made only of safe path segments."""
    segment = r"[A-Za-z0-9._-]+"
    parts = branch.split("/")
    if (not re.fullmatch(rf"{segment}(/{segment})*", branch) or branch == EVIDENCE
            or any(part in (".", "..") for part in parts)):
        raise ValueError(f"no evidence path for the branch {branch!r}")
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError(f"not a commit: {sha!r}")
    return f"{branch}/{sha[:7]}/web"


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
        subprocess.run(["montage", *shots, "-label", "%t", "-font", "DejaVu-Sans", "-pointsize", "14",
                        *size, "-background", "#FAF8F2", "-quality", "82", sheet], check=True)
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


def stage(source, folder, branch, sha, run_url, sheets=contact_sheets):
    """The evidence folder for this run, built once, before any push."""
    apps = sorted(d for d in os.listdir(source) if d in APPS and os.path.isdir(os.path.join(source, d)))
    if not apps:
        raise ValueError(f"no app's screenshots in {source}")
    counts, made = {}, []
    for app in apps:
        files = sorted(f for f in os.listdir(os.path.join(source, app)) if f.endswith(".png"))
        if not files:
            raise ValueError(f"no screenshots in {os.path.join(source, app)}")
        os.makedirs(os.path.join(folder, app))
        for name in files:
            shutil.copyfile(os.path.join(source, app, name), os.path.join(folder, app, name))
        counts[app] = (len(files), len(states(files)))
        made += sheets(folder, app)
    with open(os.path.join(folder, "README.md"), "w", encoding="utf-8") as out:
        out.write(readme(branch, sha, run_url, counts, made))
    return apps


def auth_env(token, base=None):
    """git's environment: the token as an HTTP header for github.com, added after any GIT_CONFIG_*
    entries already there."""
    env = {**(os.environ if base is None else base), "GIT_TERMINAL_PROMPT": "0"}
    if token:
        basic = base64.b64encode(f"x-access-token:{token}".encode()).decode()
        index = int(env.get("GIT_CONFIG_COUNT", "0") or "0")
        env.update({"GIT_CONFIG_COUNT": str(index + 1),
                    f"GIT_CONFIG_KEY_{index}": "http.https://github.com/.extraheader",
                    f"GIT_CONFIG_VALUE_{index}": f"AUTHORIZATION: basic {basic}"})
    return env


def publish(source, remote, branch, sha, run_url, token=None, sheets=contact_sheets, attempts=5,
            wait=time.sleep):
    """Commits the run's folder to `evidence` and pushes it; 0 once it's there, 1 if every push
    was refused."""
    target = evidence_path(branch, sha)
    env = auth_env(token)
    with tempfile.TemporaryDirectory() as work:
        folder = os.path.join(work, "stage")
        os.makedirs(folder)
        apps = stage(source, folder, branch, sha, run_url, sheets)
        repo = os.path.join(work, "evidence")
        git("init", "-q", repo)
        git("remote", "add", "origin", remote, cwd=repo)
        for attempt in range(attempts):
            git("fetch", "-q", "--depth=1", "origin", EVIDENCE, cwd=repo, env=env)
            git("checkout", "-q", "-B", EVIDENCE, "FETCH_HEAD", cwd=repo)
            here = os.path.join(repo, target)
            shutil.rmtree(here, ignore_errors=True)
            shutil.copytree(folder, here)
            git("add", "-A", "--", target, cwd=repo)
            if git("diff", "--cached", "--quiet", cwd=repo, check=False).returncode == 0:
                print(f"web-evidence: {target} is already on {EVIDENCE}")
                return 0
            bot = {**env, "GIT_AUTHOR_NAME": BOT[0], "GIT_AUTHOR_EMAIL": BOT[1],
                   "GIT_COMMITTER_NAME": BOT[0], "GIT_COMMITTER_EMAIL": BOT[1]}
            git("commit", "-q", "-m", f"{branch} {sha[:7]}: web screenshots ({', '.join(apps)})", cwd=repo, env=bot)
            if git("push", "-q", "origin", f"HEAD:refs/heads/{EVIDENCE}", cwd=repo, env=env,
                   check=False).returncode == 0:
                print(f"web-evidence: pushed {target} ({', '.join(apps)})")
                return 0
            print(f"web-evidence: push {attempt + 1} of {attempts} refused; starting again from {EVIDENCE}'s tip")
            wait(2 ** attempt)
    return 1


def shoot(out, event, before, sha, run=subprocess.run):
    apps = apps_for_run(event, before, sha)
    print("web-evidence: shooting " + ", ".join(apps))
    for app in apps:
        directory = APPS[app]
        if run(["pnpm", "--filter", f"./{directory}", "run", "test:smoke"]).returncode != 0:
            print(f"web-evidence: {app}'s smoke tests failed")
            return 1
        shots = sorted(glob.glob(os.path.join(directory, "screens", "*.png")))
        if not shots:
            print(f"web-evidence: {app}'s smoke tests wrote no screenshot")
            return 1
        os.makedirs(os.path.join(out, app), exist_ok=True)
        for path in shots:
            shutil.copyfile(path, os.path.join(out, app, os.path.basename(path)))
    return 0


def main(argv):
    parser = argparse.ArgumentParser(prog="web_evidence.py")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("shoot").add_argument("--out", required=True)
    sub.add_parser("publish").add_argument("--source", required=True)
    args = parser.parse_args(argv)
    env = os.environ
    if args.command == "shoot":
        return shoot(args.out, env.get("GITHUB_EVENT_NAME", ""), env.get("BEFORE", ""), env["GITHUB_SHA"])
    server, repository = env["GITHUB_SERVER_URL"], env["GITHUB_REPOSITORY"]
    run_url = f"{server}/{repository}/actions/runs/{env['GITHUB_RUN_ID']}"
    return publish(args.source, f"{server}/{repository}.git", env["GITHUB_REF_NAME"], env["GITHUB_SHA"],
                   run_url, token=env.get("GITHUB_TOKEN"))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
