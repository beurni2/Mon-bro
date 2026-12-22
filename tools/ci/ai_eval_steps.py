#!/usr/bin/env python3
"""The `ai-eval` workflow's publish job (docs/plans/stage-2a-evaluation.md section 8; ai §18.1): the AI
evaluation's report, written by `ops ai-eval` in the job before, pushed to the `evidence` branch for
Gate B's report.

  python3 tools/ci/ai_eval_steps.py publish --source DIR

It runs on a token that may write and nothing else, in a job that installs nothing. It checks that DIR
holds the script's two files and no other, regular files of a sane size: report.md, which begins as the
report does, and scores.json, whose run's id and time name the folder. Then it puts them, with a README
naming the commit and the workflow's run, under `gates/gate-b/ai/<day>-<run id>/` as one commit
(web_evidence.py `push`, which never forces). The day is dev's clock's when the run was asked for, and
that clock may be ahead. A run's report written again (`--run`) replaces its own folder, and no other.

Tests: python3 tools/ci/ai_eval_steps_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import argparse
import json
import os
import re
import stat
import sys

import web_evidence as evidence

FOLDER = "gates/gate-b/ai"
REPORT, SCORES = "report.md", "scores.json"
TITLE = "# AI evaluation\n"
# 750 cases take about half a megabyte.
MAX_BYTES = 5 * 1024 * 1024
RUN_ID = re.compile(r"aev_[A-Za-z0-9_-]{1,60}")
ASKED = re.compile(r"(20[0-9]{2}-[01][0-9]-[0-3][0-9])T[0-9:.]+Z")
MAIN = "refs/heads/main"


def text_of(folder, name):
    """A regular file's text, not a link's, of a sane size."""
    path = os.path.join(folder, name)
    info = os.lstat(path)
    if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_BYTES:
        raise ValueError(f"{name} isn't a regular file of {MAX_BYTES} bytes at most")
    with open(path, encoding="utf-8") as f:
        return f.read()


def check(folder):
    """The run's own folder under FOLDER, once DIR holds the two files as the script writes them."""
    found = sorted(os.listdir(folder))
    if found != [REPORT, SCORES]:
        raise ValueError(f"expected {REPORT} and {SCORES} alone, and found {found}")
    if not text_of(folder, REPORT).startswith(TITLE):
        raise ValueError(f"{REPORT} doesn't begin as the report does")
    run = json.loads(text_of(folder, SCORES))
    if not isinstance(run, dict) or not isinstance(run.get("scores"), list):
        raise ValueError(f"{SCORES} isn't a run's scores")
    asked = ASKED.fullmatch(str(run.get("askedAt")))
    if not RUN_ID.fullmatch(str(run.get("id"))) or asked is None:
        raise ValueError(f"{SCORES} names no run")
    return f"{asked.group(1)}-{run['id']}"


def readme(name, sha, run_url):
    return (f"# {name}\n\nThe AI evaluation's report from `ops ai-eval` at `{sha[:7]}` "
            f"([the workflow's run]({run_url})). The day in the folder's name is `dev`'s clock's, which may "
            f"be ahead.\n\n- `{REPORT}`: the figures beside ai §18.1's targets.\n"
            f"- `{SCORES}`: each synthetic case's scores.\n")


def publish(source, remote, sha, run_url, token=None, **push):
    """0 once the run's folder is on `evidence`; 1 if every attempt failed."""
    name = check(source)
    return evidence.push(source, remote, f"{FOLDER}/{name}", f"main {sha[:7]}: AI evaluation {name}",
                         readme_text=readme(name, sha, run_url), token=token, label="ai-eval", **push)


def main(argv, env=None):
    env = os.environ if env is None else env
    parser = argparse.ArgumentParser(prog="ai_eval_steps.py")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("publish").add_argument("--source", required=True)
    args = parser.parse_args(argv)
    if env.get("GITHUB_REF") != MAIN:
        print(f"ai-eval: publishes only main's runs, and this one is {env.get('GITHUB_REF')!r}")
        return 1
    server, repository = env["GITHUB_SERVER_URL"], env["GITHUB_REPOSITORY"]
    run_url = f"{server}/{repository}/actions/runs/{env['GITHUB_RUN_ID']}"
    try:
        return publish(args.source, f"{server}/{repository}.git", env["GITHUB_SHA"], run_url,
                       token=env.get("GITHUB_TOKEN"))
    except (OSError, ValueError) as error:
        print(f"ai-eval: nothing published: {error}")
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
