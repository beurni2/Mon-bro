#!/usr/bin/env python3
"""The step deploy-dev.yml calls that ops.yml and ci.yml don't (docs/plans/stage-0-deploy.md,
section 4; slice 8c). Adapted from Tadayo's tools/ci/deploy_dev_steps.py (beurni2/tadayo at
9e4fda0, ADR-018): its wait-ci, its Http and its reading of ci's runs, unchanged but for this
repository's name.

  python3 tools/ci/deploy_dev_steps.py <step>

  wait-ci   waits for this commit's ci run on main (ci.yml, started by the same push) and passes
            once it has passed; fails at once if it failed, and after CI_POLLS looks if it
            hasn't finished

deploy-dev runs on every push to main. Its first job waits here for that commit's ci run, holding
no secret but the job's read-only token (`actions: read`, for the runs); the jobs after it migrate
dev, deploy the three apps and run the Supabase probe through ops_steps.py, as ops.yml's do.

Every request goes through Http, which never follows a redirect and has a timeout; the tests
replace it and the sleep with fakes, so nothing here needs the network to be tested. Nothing this
script prints holds the token or a request header (Http never lets out http.client's refusal of a
header value, which quotes it).

Tests: python3 tools/ci/deploy_dev_steps_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import http.client
import json
import os
import re
import sys
import time
from dataclasses import dataclass

REPOSITORY = "beurni2/Mon-bro"
BRANCH = "main"

GITHUB_API = "api.github.com"
USER_AGENT = "deploy-dev"
REQUEST_SECONDS = 30
# A main ci run took about 3 minutes on 2026-12-08. The last look comes 39 min 40 s after the
# first; ci.yml's longest job limit and its `ci` job's fit in that (CiFitsTheWaitTest).
CI_POLLS, CI_POLL_SECONDS = 120, 20

SHA = re.compile(r"[0-9a-f]{40}")
OK_CONCLUSIONS = {"success", "cancelled", "skipped"}


@dataclass(frozen=True)
class Answer:
    status: int
    headers: dict  # lower-case name: list of values, in order
    body: bytes


class Http:
    """HTTPS requests that never follow a redirect. The tests replace it with a fake."""

    def request(self, method, host, path, headers, body=None):
        connection = http.client.HTTPSConnection(host, timeout=REQUEST_SECONDS)
        try:
            try:
                connection.request(method, path, body=body, headers=headers)
            except ValueError as error:
                # http.client refuses a header value holding a line break with a ValueError whose
                # words, "Invalid header value …", quote it whole. Any other error goes on as it
                # came, a certificate's among them (an OSError and a ValueError at once, whose
                # words begin "[SSL").
                if not str(error).startswith("Invalid header"):
                    raise
                raise OSError("a request header holds a character HTTP doesn't allow") from None
            response = connection.getresponse()
            found = {}
            for name, value in response.getheaders():
                found.setdefault(name.lower(), []).append(value)
            return Answer(response.status, found, response.read())
        finally:
            connection.close()


def json_of(answer):
    try:
        return json.loads(answer.body)
    except ValueError:
        return None


class Steps:
    def __init__(self, root, environ=None, http=None, sleep=time.sleep):
        self.root = root
        self.environ = os.environ if environ is None else environ
        self.http = http or Http()
        self.sleep = sleep

    def value(self, name):
        return self.environ.get(name, "")

    def sha(self, step):
        sha = self.value("GITHUB_SHA")
        if not SHA.fullmatch(sha):
            print(f"deploy-dev: {step}: GITHUB_SHA isn't a commit's 40 hexadecimal digits")
            return None
        return sha

    # wait-ci

    def wait_ci(self):
        token = self.value("GITHUB_TOKEN")
        if not token:
            print("deploy-dev: wait-ci has no GITHUB_TOKEN: its step gives it the job's token")
            return 1
        sha = self.sha("wait-ci")
        if sha is None:
            return 1
        path = (f"/repos/{REPOSITORY}/actions/workflows/ci.yml/runs"
                f"?head_sha={sha}&branch={BRANCH}&event=push&per_page=100")
        headers = {"accept": "application/vnd.github+json", "authorization": f"Bearer {token}",
                   "x-github-api-version": "2022-11-28", "user-agent": USER_AGENT}
        for poll in range(1, CI_POLLS + 1):
            try:
                answer = self.http.request("GET", GITHUB_API, path, headers)
            except (OSError, http.client.HTTPException) as error:
                print(f"deploy-dev: wait-ci: couldn't ask GitHub for {sha[:12]}'s ci runs ({error})")
            else:
                if answer.status != 200:
                    print(f"deploy-dev: wait-ci: GitHub answered HTTP {answer.status} to the request "
                          f"for {sha[:12]}'s ci runs")
                    if answer.status < 500:
                        return 1
                else:
                    verdict = self.judge_runs(sha, json_of(answer))
                    if verdict is not None:
                        return verdict
            if poll < CI_POLLS:
                self.sleep(CI_POLL_SECONDS)
        print(f"deploy-dev: wait-ci: {sha[:12]}'s ci run hadn't finished after {CI_POLLS} looks, "
              f"{CI_POLL_SECONDS} seconds apart; nothing was deployed")
        return 1

    def judge_runs(self, sha, document):
        """0 when the commit's ci runs have passed, 1 when one failed or none passed, None while
        they aren't all finished or there is none yet."""
        listed = document.get("workflow_runs") if isinstance(document, dict) else None
        if not isinstance(listed, list):
            print("deploy-dev: wait-ci: GitHub's answer has no list of runs")
            return 1
        runs = [r for r in listed if isinstance(r, dict) and r.get("head_sha") == sha
                and r.get("head_branch") == BRANCH and r.get("event") == "push"
                and isinstance(r.get("id"), int) and not isinstance(r.get("id"), bool)]
        for run in runs:
            if run.get("status") == "completed" and run.get("conclusion") not in OK_CONCLUSIONS:
                print(f"deploy-dev: wait-ci: {sha[:12]}'s ci run {run['id']} failed "
                      f"({run.get('conclusion')}); nothing is deployed")
                return 1
        if not runs:
            print(f"deploy-dev: wait-ci: no ci run for {sha[:12]} on {BRANCH} yet")
            return None
        waiting = [r for r in runs if r.get("status") != "completed"]
        if waiting:
            print(f"deploy-dev: wait-ci: {sha[:12]}'s ci run {waiting[0]['id']} is {waiting[0].get('status')}")
            return None
        passed = [r for r in runs if r.get("conclusion") == "success"]
        if not passed:
            print(f"deploy-dev: wait-ci: every ci run for {sha[:12]} was cancelled or skipped; "
                  "run ci again, then this workflow")
            return 1
        print(f"deploy-dev: wait-ci: {sha[:12]}'s ci run {passed[0]['id']} passed")
        return 0


STEPS = {"wait-ci": Steps.wait_ci}


def main(argv):
    if len(argv) != 2 or argv[1] not in STEPS:
        print("usage: python3 tools/ci/deploy_dev_steps.py <step>\nsteps: " + ", ".join(STEPS))
        return 2
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return STEPS[argv[1]](Steps(root))


if __name__ == "__main__":
    sys.exit(main(sys.argv))
