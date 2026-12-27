#!/usr/bin/env python3
"""The `web` workflow's logic (docs/TECH-DESIGN.md section 10; docs/plans/stage-0.md, slice 10):
the web apps' screenshots, taken by their own smoke tests, pushed to the `evidence` branch.

  python3 tools/ci/web_evidence.py parts
  python3 tools/ci/web_evidence.py shoot --app APP --part N --out DIR
  python3 tools/ci/web_evidence.py join --source DIR --out DIR
  python3 tools/ci/web_evidence.py publish --source DIR

The first three run on a read-only token, `shoot` in several jobs side by side (ADR-074).

`parts` finds the web apps the branch touched since it left main (on main, the push; both apps when
it touches a shared path, when it can't tell, or when the workflow is run by hand), and writes the
parts of their smoke tests to its job's output `parts`: the same parts as `ci`'s (`PARTS`,
tools/ci/ci_steps.py).

`shoot` runs one part of an app's `pnpm test:smoke`, whose tests write `screens/<state>-<width>.png`,
as `ci` runs it (`Steps.part`), and fails if a test failed or was skipped. Then it puts in
DIR/<app>-<n>/ the part's screenshots (`screens/`) and which tests it ran (`part.json`).

`join` puts the parts back together. It makes nothing unless every part in $PARTS, the output of
`parts`, is in its source and no other, each app's parts ran every one of its tests once between them
(`Steps.parts_problems`, as `ci`'s last job), and no two parts took a screenshot of one name, so none
is left out or lost under another. Then it puts each app's screenshots in DIR/<app>/ and the contact
sheets (ImageMagick's `montage`) in DIR: one per app and width, cut into pages
(`contact-<app>-<width>-p<n>.jpg`) when one would be taller than ImageMagick allows.

`publish` runs on a token that may write, in a job that installs nothing from the workspace and
reads no image: it checks that DIR holds only what `join` makes (PNG screenshots and JPEG sheets,
regular files with safe names and sizes), writes the README itself, and puts the folder under
`<branch>/<short-sha>/web/` on `evidence` as one commit, fetching only that folder. If the push is refused because `evidence`
moved, it starts again from the new tip, never forcing (docs/LIMITATIONS.md: a concurrency group can
drop a pending run, so the push retries on its own).

The token reaches git through GIT_CONFIG_* variables, never a command line or a URL, and git reads
no global or system configuration. `push` and `evidence_path` also serve the `app` and
`app-preview` workflows (tools/ci/app_steps.py), under `<branch>/<short-sha>/app/`, and `push` the
`ai-eval` workflow (tools/ci/ai_eval_steps.py), under `gates/gate-b/ai/`.

Tests: python3 tools/ci/web_evidence_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import argparse
import base64
import glob
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ci_steps  # noqa: E402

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
SHOT = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*\.png")
SHEET = re.compile(rf"contact-({'|'.join(APPS)})-({'|'.join(WIDTHS)})(?:-p([1-9][0-9]?))?\.jpg")
PNG = b"\x89PNG\r\n\x1a\n"
JPEG = b"\xff\xd8\xff"
MAX_BYTES = 20 * 1024 * 1024  # far above a full-page screenshot or a sheet
# ImageMagick's policy refuses an image over 32 768 pixels high or wide (Ubuntu's policy.xml,
# 32KP). `montage` with a tile size (`640x`, the 1280 sheets) makes every tile as tall as the
# sheet's tallest; without one, each row is as tall as its own tallest tile; its columns are as
# wide as its widest (measured with ImageMagick 6.9.12). A page holds the rows that fit under
# SHEET_HEIGHT, each tile counted with its label and margins (TILE_EXTRA, measured at 37).
# docs/LIMITATIONS.md.
IMAGE_LIMIT = 32768
SHEET_HEIGHT = 24000
TILE_EXTRA = 40
MAX_PAGES = 99  # SHEET's page numbers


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


def evidence_path(branch, sha, kind="web"):
    """`<branch>/<short-sha>/<kind>` (`web`, or the `app` workflows' `app`), for a branch name made
    only of safe path segments, none starting with a dot or a dash."""
    segment = r"[A-Za-z0-9][A-Za-z0-9._-]*"
    if (not re.fullmatch(rf"{segment}(/{segment})*", branch) or branch == EVIDENCE
            or branch.split("/")[0] in RESERVED):
        raise ValueError(f"no evidence path for the branch {branch!r}")
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError(f"not a commit: {sha!r}")
    if kind not in ("web", "app"):
        raise ValueError(f"no evidence folder of the kind {kind!r}")
    return f"{branch}/{sha[:7]}/{kind}"


def is_file(path, magic):
    """A regular file, not a link, of a sane size, that starts with these bytes."""
    info = os.lstat(path)
    if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_BYTES:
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


def png_size(path):
    """A PNG's width and height, from its header, or ValueError for anything else."""
    with open(path, "rb") as f:
        head = f.read(24)
    if len(head) < 24 or head[:8] != PNG or head[8:16] != (13).to_bytes(4, "big") + b"IHDR":
        raise ValueError(f"not a screenshot: {path}")
    width, height = int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big")
    if width == 0 or height == 0:
        raise ValueError(f"not a screenshot: {path}")
    return width, height


def sheet_height(tiles, columns, uniform):
    """A sheet's height for these tiles' heights, in order: every row as tall as the tallest tile
    when `uniform` (montage given a tile size), else each row as tall as its own tallest."""
    rows = [tiles[start:start + columns] for start in range(0, len(tiles), columns)]
    return len(rows) * max(tiles) if uniform else sum(max(row) for row in rows)


def pages(shots, columns, scaled_width=None, budget=SHEET_HEIGHT):
    """The shots, in order, cut into pages under `budget` pixels high (`sheet_height`): a tile is
    the shot, scaled to `scaled_width` when given (which makes the tiles uniform), with its label
    and margins. A shot taller than the budget gets a page of its own. ValueError for a shot no
    sheet can hold under ImageMagick's limit: larger than it, or so wide that its columns would
    pass it."""
    made, page, tiles = [], [], []
    for shot in shots:
        width, height = png_size(shot)
        if max(width, height) > IMAGE_LIMIT or columns * ((scaled_width or width) + 16) > IMAGE_LIMIT:
            raise ValueError(f"too large for a contact sheet ({width}x{height}): {shot}")
        tile = (height * scaled_width // width if scaled_width else height) + TILE_EXTRA
        if page and sheet_height([*tiles, tile], columns, scaled_width is not None) > budget:
            made.append(page)
            page, tiles = [], []
        page.append(shot)
        tiles.append(tile)
    if page:
        made.append(page)
    return made


def contact_sheets(folder, app, budget=SHEET_HEIGHT):
    """The JPEGs of each width of the app's screenshots, each labelled with its file's name: one
    per width, or its pages (`-p1`, `-p2`, ...) when one would be taller than `budget`."""
    made = []
    for width in WIDTHS:
        shots = sorted(glob.glob(os.path.join(folder, app, f"*-{width}.png")))
        if not shots:
            continue
        columns, scaled = (3, 640) if width == "1280" else (6, None)
        size = ["-tile", f"{columns}x", "-geometry", f"{scaled}x+8+8" if scaled else "+8+8"]
        cut = pages(shots, columns, scaled, budget)
        if len(cut) > MAX_PAGES:
            raise ValueError(f"{len(cut)} pages of {app}'s {width} screenshots: more than {MAX_PAGES}")
        for number, page in enumerate(cut, 1):
            name = f"contact-{app}-{width}.jpg" if len(cut) == 1 else f"contact-{app}-{width}-p{number}.jpg"
            # The label settings come before the images they name; png: reads each file as a PNG only.
            subprocess.run(["montage", "-label", "%t", "-font", "DejaVu-Sans", "-pointsize", "14",
                            *(f"png:{shot}" for shot in page), *size, "-background", "#FAF8F2",
                            "-quality", "82", f"jpg:{os.path.join(folder, name)}"], check=True)
            made.append(name)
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


def sheet_order(name):
    """A sheet's place: by app, then width, then page number (`-p2` before `-p10`)."""
    match = SHEET.fullmatch(name)
    return match.group(1), WIDTHS.index(match.group(2)), int(match.group(3) or 0)


def check(folder):
    """What a folder `join` made holds: each app's screenshots, and the contact sheets. Anything
    else in it is refused."""
    shots, sheets = {}, []
    for name in sorted(os.listdir(folder)):
        path = os.path.join(folder, name)
        if name in APPS and stat.S_ISDIR(os.lstat(path).st_mode):
            shots[name] = screenshots(path)
            if not shots[name]:
                raise ValueError(f"no screenshots in {path}")
        elif SHEET.fullmatch(name) and is_file(path, JPEG):
            sheets.append(name)
        else:
            raise ValueError(f"not evidence: {path}")
    if not shots:
        raise ValueError(f"no app's screenshots in {folder}")
    sheets.sort(key=sheet_order)
    for sheet in sheets:
        if SHEET.fullmatch(sheet).group(1) not in shots:
            raise ValueError(f"a contact sheet for an app with no screenshots: {sheet}")
    return shots, sheets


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


def publish(source, remote, branch, sha, run_url, token=None, attempts=5, wait=time.sleep):
    """Commits the run's folder, with its README, to `evidence` and pushes it; 0 once it's there,
    1 if every attempt failed."""
    target = evidence_path(branch, sha)
    shots, sheets = check(source)
    apps = sorted(shots)
    counts = {app: (len(names), len(states(names))) for app, names in shots.items()}
    text = readme(branch, sha, run_url, counts, sheets)
    return push(source, remote, target, f"{branch} {sha[:7]}: web screenshots ({', '.join(apps)})",
                readme_text=text, token=token, attempts=attempts, wait=wait, label=", ".join(apps))


def push(source, remote, target, message, readme_text=None, token=None, attempts=5, wait=time.sleep,
         replace=True, keep=(), label=""):
    """Puts the files of `source` under `target` on `evidence` as one commit, with `readme_text` as
    its README.md if given, and pushes it; 0 once it's there, 1 if every attempt failed. With
    `replace`, whatever `target` held before goes, except the top-level names in `keep`; without
    it, the files are added beside what's there. Used by every workflow that publishes evidence."""
    env = auth_env(token)
    bot = {**env, "GIT_AUTHOR_NAME": BOT[0], "GIT_AUTHOR_EMAIL": BOT[1],
           "GIT_COMMITTER_NAME": BOT[0], "GIT_COMMITTER_EMAIL": BOT[1]}
    done = f"{target} ({label})" if label else target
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
            if replace and os.path.isdir(here):
                for name in os.listdir(here):
                    if name in keep:
                        continue
                    path = os.path.join(here, name)
                    if os.path.isdir(path) and not os.path.islink(path):
                        shutil.rmtree(path)
                    else:
                        os.remove(path)
            shutil.copytree(source, here, dirs_exist_ok=True)
            if readme_text is not None:
                with open(os.path.join(here, "README.md"), "w", encoding="utf-8") as f:
                    f.write(readme_text)
            git("add", "-A", "--", target, cwd=repo, env=env)
            if git("diff", "--cached", "--quiet", cwd=repo, env=env, check=False).returncode == 0:
                say(f"{target} is already on {EVIDENCE}")
                return 0
            git("commit", "-q", "-m", message, cwd=repo, env=bot)
            pushed = git("push", "-q", "origin", f"HEAD:refs/heads/{EVIDENCE}", cwd=repo, env=env, check=False)
            if pushed.returncode == 0:
                say(f"pushed {done}")
                return 0
            say(f"attempt {attempt + 1} of {attempts}: push refused ({pushed.stderr.strip()}); "
                f"starting again from {EVIDENCE}'s tip")
    return 1


def parts_of(apps):
    """The parts of these apps' smoke tests, each run by a job of its own."""
    return [{"app": app, "part": part} for app in apps
            for part in range(1, ci_steps.PARTS["web-smoke"][APPS[app]] + 1)]


def smoke_part(app, part):
    """Runs one part of an app's smoke tests as `ci` does: its exit code, and what `ci`'s job would hand
    its last job, the tests it ran and a digest of the tests there are."""
    root = os.path.dirname(os.path.dirname(HERE))
    with tempfile.TemporaryDirectory() as folder:
        output = os.path.join(folder, "output")
        steps = ci_steps.Steps(root, ci_steps.Shell(root), environ={**os.environ, "GITHUB_OUTPUT": output})
        code = steps.part("web-smoke", APPS[app], part)
        if code != 0:
            return code, None
        with open(output, encoding="utf-8") as f:
            return 0, f.read().removeprefix("part=")


def shoot(out, app, part, smoke=smoke_part):
    """Runs one part of an app's smoke tests, then puts in `out`/<app>-<part>/ the screenshots they
    wrote and which tests ran."""
    say(f"shooting {app}, part {part}")
    code, ran = smoke(app, part)
    if code != 0:
        say(f"{app}'s smoke tests failed in part {part}")
        return 1
    screens = os.path.join(APPS[app], "screens")
    shots = screenshots(screens) if os.path.isdir(screens) else []
    folder = os.path.join(out, f"{app}-{part}")
    os.makedirs(os.path.join(folder, "screens"))
    for name in shots:
        shutil.copyfile(os.path.join(screens, name), os.path.join(folder, "screens", name))
    with open(os.path.join(folder, "part.json"), "w", encoding="utf-8") as f:
        f.write(ran)
    say(f"{app}, part {part}: {len(shots)} screenshots")
    return 0


def join(source, out, parts, sheets=contact_sheets):
    """Puts the parts of a run together in `out`, with the contact sheets; 1, and nothing made, unless
    each of `parts` is there, alone, and together they hold every test and every screenshot once."""
    wanted = {f"{part['app']}-{part['part']}": part["app"] for part in parts}
    found = sorted(os.listdir(source))
    if not wanted or found != sorted(wanted):
        say("the parts here are " + (", ".join(found) or "none") + ", not " + (", ".join(sorted(wanted)) or "any"))
        return 1
    ran, shots = [], {}
    for folder in found:
        with open(os.path.join(source, folder, "part.json"), encoding="utf-8") as f:
            ran.append(f.read())
        screens = os.path.join(source, folder, "screens")
        for name in screenshots(screens) if os.path.isdir(screens) else []:
            shots.setdefault((wanted[folder], name), []).append(os.path.join(screens, name))
    apps = sorted(set(wanted.values()))
    smoke = ci_steps.PARTS["web-smoke"]
    problems = ci_steps.Steps.parts_problems(ran, {"web-smoke": {APPS[app]: smoke[APPS[app]] for app in apps}})
    problems += [f"{app}'s smoke tests wrote no screenshot" for app in apps if app not in {a for a, _ in shots}]
    problems += [f"{app}'s {name} was taken by two parts" for (app, name), paths in sorted(shots.items())
                 if len(paths) > 1]
    for problem in problems:
        say(problem)
    if problems:
        return 1
    for app in apps:
        os.makedirs(os.path.join(out, app))
    for (app, name), (path,) in shots.items():
        shutil.copyfile(path, os.path.join(out, app, name))
    for app in apps:
        sheets(out, app)
    return 0


def main(argv):
    parser = argparse.ArgumentParser(prog="web_evidence.py")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("parts")
    shooting = sub.add_parser("shoot")
    shooting.add_argument("--app", required=True, choices=sorted(APPS))
    shooting.add_argument("--part", required=True, type=int)
    shooting.add_argument("--out", required=True)
    joining = sub.add_parser("join")
    joining.add_argument("--source", required=True)
    joining.add_argument("--out", required=True)
    sub.add_parser("publish").add_argument("--source", required=True)
    args = parser.parse_args(argv)
    env = os.environ
    if env.get("GITHUB_REF_TYPE") != "branch":
        say(f"runs on a branch only, not a {env.get('GITHUB_REF_TYPE') or 'missing ref type'}")
        return 1
    server, repository = env["GITHUB_SERVER_URL"], env["GITHUB_REPOSITORY"]
    branch, sha = env["GITHUB_REF_NAME"], env["GITHUB_SHA"]
    if args.command == "parts":
        parts = parts_of(apps_for_run(env.get("GITHUB_EVENT_NAME", ""), branch, env.get("BEFORE", ""), sha))
        say("shooting " + ", ".join(f"{part['app']} {part['part']}" for part in parts))
        with open(env["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write("parts=" + json.dumps(parts, separators=(",", ":")) + "\n")
        return 0
    if args.command == "shoot":
        return shoot(args.out, args.app, args.part)
    if args.command == "join":
        return join(args.source, args.out, json.loads(env["PARTS"]))
    run_url = f"{server}/{repository}/actions/runs/{env['GITHUB_RUN_ID']}"
    return publish(args.source, f"{server}/{repository}.git", branch, sha, run_url, token=env.get("GITHUB_TOKEN"))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
