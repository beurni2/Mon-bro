#!/usr/bin/env python3
"""The steps deploy-dev.yml calls that ops.yml and ci.yml don't, and the check that begins every
job of ops.yml, and so deploy-dev.yml's and ai-eval.yml's script's (docs/plans/stage-0-deploy.md,
section 4; slice 8c).
Adapted from Tadayo's tools/ci/deploy_dev_steps.py (beurni2/tadayo at 9e4fda0, ADR-018): its
wait-ci, its check-head, its Http and its reading of ci's runs, but for this repository's name.

  python3 tools/ci/deploy_dev_steps.py <step>

  wait-ci       waits for this commit's ci run on main (ci.yml, started by the same push) and
                passes once it has passed; fails at once if it failed, and after CI_POLLS looks if
                it hasn't finished
  check-commit  passes only while this run's commit is main's head and its ci run on main has
                passed, both asked of GitHub once (a lost connection or a server error asked again,
                API_TRIES times); the first attempt of a push's jobs after migrate isn't asked
                about the head

deploy-dev runs on every push to main. Its first job waits here for that commit's ci run, holding
no secret but the job's read-only token (`actions: read`, for the runs); the jobs after it migrate
dev, deploy the API, then deploy Studio and the site and run the Supabase probe side by side
(ADR-074), through ops_steps.py, as ops.yml's do.

check-commit runs first in every job of ops.yml, so in deploy-dev's after the wait, before
anything changes dev and before any secret is read, with the job's read-only token alone in its own
step's environment. A re-run keeps its first attempt's commit, so without it a re-run of an older
run, of either workflow, would run that commit's older code on dev (an older bootstrap's grants, an
older image over a newer one), and a run by hand would run main's head before, or without, its ci
run passing (PR #28's reviews). It asks about the head on every attempt of a run by hand and of
deploy-dev's migrate, so an older commit's run that reaches the group after a newer one's (GitHub
doesn't guarantee their order, docs/LIMITATIONS.md) changes nothing. It doesn't on the first
attempt of a push's jobs after migrate (AFTER_MIGRATE): once a run has migrated, it deploys what
it migrated, and a newer push's run follows it in the group; asking there would leave dev's schema
ahead of its code until the newer run got there.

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
# A main ci run took about 3 minutes on 2026-12-08 and 21 to 29 on 2026-12-24, before ADR-074 split
# its jobs: 7.4 in the first run after, on its branch (51686001390). The last look
# comes 39 min 40 s after the first; ci.yml's longest job limit and its `ci` job's fit in that
# (CiFitsTheWaitTest).
CI_POLLS, CI_POLL_SECONDS = 120, 20
# check-commit's two questions, each asked again after a lost connection or a server error: at
# worst 4 * REQUEST_SECONDS + 3 * 10 seconds each (ops_steps_test's DeployLimitsTest counts them).
API_TRIES, API_RETRY_SECONDS = 4, 10

SHA = re.compile(r"[0-9a-f]{40}")
ATTEMPT = re.compile(r"[1-9][0-9]*")
# deploy-dev's runs are pushes' and ops's are by hand: check-commit runs in no other.
EVENTS = ("push", "workflow_dispatch")
# deploy-dev's jobs after migrate, by their OPS_SCRIPT: on a push's first attempt, the only ones
# that don't ask about main's head (deploy_dev_steps_test.py holds this to the workflow's order).
AFTER_MIGRATE = ("deploy-api", "deploy-studio", "deploy-site", "supabase-probe")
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

    def github_headers(self, token):
        return {"accept": "application/vnd.github+json", "authorization": f"Bearer {token}",
                "x-github-api-version": "2022-11-28", "user-agent": USER_AGENT}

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
        path, headers = runs_path(sha), self.github_headers(token)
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
                    verdict = self.judge_runs("wait-ci", sha, json_of(answer))
                    if verdict is not None:
                        return verdict
            if poll < CI_POLLS:
                self.sleep(CI_POLL_SECONDS)
        print(f"deploy-dev: wait-ci: {sha[:12]}'s ci run hadn't finished after {CI_POLLS} looks, "
              f"{CI_POLL_SECONDS} seconds apart; nothing was deployed")
        return 1

    def judge_runs(self, step, sha, document):
        """0 when the commit's ci runs have passed, 1 when one failed or none passed, None while
        they aren't all finished or there is none yet."""
        listed = document.get("workflow_runs") if isinstance(document, dict) else None
        if not isinstance(listed, list):
            print(f"deploy-dev: {step}: GitHub's answer has no list of runs")
            return 1
        runs = [r for r in listed if isinstance(r, dict) and r.get("head_sha") == sha
                and r.get("head_branch") == BRANCH and r.get("event") == "push"
                and isinstance(r.get("id"), int) and not isinstance(r.get("id"), bool)]
        for run in runs:
            if run.get("status") == "completed" and run.get("conclusion") not in OK_CONCLUSIONS:
                print(f"deploy-dev: {step}: {sha[:12]}'s ci run {run['id']} failed "
                      f"({run.get('conclusion')}); nothing is deployed")
                return 1
        if not runs:
            print(f"deploy-dev: {step}: no ci run for {sha[:12]} on {BRANCH} yet")
            return None
        waiting = [r for r in runs if r.get("status") != "completed"]
        if waiting:
            print(f"deploy-dev: {step}: {sha[:12]}'s ci run {waiting[0]['id']} is {waiting[0].get('status')}")
            return None
        passed = [r for r in runs if r.get("conclusion") == "success"]
        if not passed:
            print(f"deploy-dev: {step}: every ci run for {sha[:12]} was cancelled or skipped; "
                  "run ci again, then this workflow")
            return 1
        print(f"deploy-dev: {step}: {sha[:12]}'s ci run {passed[0]['id']} passed")
        return 0

    # check-commit

    def check_commit(self):
        """0 while this run's commit is main's head (not asked in a push's first attempt after its
        migrate) and its ci run on main has passed; 1 otherwise, before anything changes dev."""
        token = self.value("GITHUB_TOKEN")
        if not token:
            print("deploy-dev: check-commit has no GITHUB_TOKEN: its step gives it the job's token")
            return 1
        sha = self.sha("check-commit")
        if sha is None:
            return 1
        attempt, event = self.value("GITHUB_RUN_ATTEMPT"), self.value("GITHUB_EVENT_NAME")
        if not ATTEMPT.fullmatch(attempt) or event not in EVENTS:
            print("deploy-dev: check-commit: GITHUB_RUN_ATTEMPT must be a run's attempt and GITHUB_EVENT_NAME "
                  f"one of {', '.join(EVENTS)}")
            return 1
        headers = self.github_headers(token)
        script = self.value("OPS_SCRIPT")
        if event == "push" and attempt == "1" and script in AFTER_MIGRATE:
            print(f"deploy-dev: check-commit: {script} in the first attempt of {sha[:12]}'s push run, after "
                  "its migrate, so main's head isn't asked")
        else:
            document = self.ask("check-commit", f"/repos/{REPOSITORY}/branches/{BRANCH}", headers,
                                f"{BRANCH}'s head")
            if document is None or self.judge_head(sha, document, event, attempt) != 0:
                return 1
        document = self.ask("check-commit", runs_path(sha), headers, f"{sha[:12]}'s ci runs")
        if document is None:
            return 1
        verdict = self.judge_runs("check-commit", sha, document)
        if verdict is None:
            print(f"deploy-dev: check-commit: nothing changes dev until {sha[:12]}'s ci run on {BRANCH} "
                  "has passed: start this again then")
            return 1
        return verdict

    def ask(self, step, path, headers, what):
        """GitHub's JSON answer to a GET, asked again after a lost connection or a server error;
        None after saying why there is none."""
        for attempt in range(1, API_TRIES + 1):
            try:
                answer = self.http.request("GET", GITHUB_API, path, headers)
            except (OSError, http.client.HTTPException) as error:
                problem = f"couldn't ask GitHub for {what} ({error})"
            else:
                if answer.status == 200:
                    document = json_of(answer)
                    if document is None:
                        print(f"deploy-dev: {step}: GitHub's answer for {what} isn't JSON")
                    return document
                problem = f"GitHub answered HTTP {answer.status} to the request for {what}"
                if answer.status < 500:
                    print(f"deploy-dev: {step}: {problem}")
                    return None
            if attempt < API_TRIES:
                print(f"deploy-dev: {step}: {problem}; asking again in {API_RETRY_SECONDS} seconds")
                self.sleep(API_RETRY_SECONDS)
            else:
                print(f"deploy-dev: {step}: {problem}, {API_TRIES} times")
        return None

    def judge_head(self, sha, document, event, attempt):
        commit = document.get("commit") if isinstance(document, dict) else None
        head = commit.get("sha") if isinstance(commit, dict) else None
        if not isinstance(head, str) or not SHA.fullmatch(head):
            print(f"deploy-dev: check-commit: GitHub's answer about {BRANCH} names no commit")
            return 1
        if head != sha:
            print(f"deploy-dev: check-commit: {BRANCH} is at {head[:12]} now, not {sha[:12]}, so this "
                  f"{event} run (attempt {attempt}) changes nothing on dev: {head[:12]}'s own deploy-dev run "
                  "deploys it (if that run ended cancelled, run it again)")
            return 1
        print(f"deploy-dev: check-commit: {sha[:12]} is {BRANCH}'s head")
        return 0

def runs_path(sha):
    """The commit's ci runs started by a push to main."""
    return (f"/repos/{REPOSITORY}/actions/workflows/ci.yml/runs"
            f"?head_sha={sha}&branch={BRANCH}&event=push&per_page=100")


STEPS = {"wait-ci": Steps.wait_ci, "check-commit": Steps.check_commit}


def main(argv):
    if len(argv) != 2 or argv[1] not in STEPS:
        print("usage: python3 tools/ci/deploy_dev_steps.py <step>\nsteps: " + ", ".join(STEPS))
        return 2
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return STEPS[argv[1]](Steps(root))


if __name__ == "__main__":
    sys.exit(main(sys.argv))
