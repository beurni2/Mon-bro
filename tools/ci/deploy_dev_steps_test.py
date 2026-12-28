#!/usr/bin/env python3
"""Tests for tools/ci/deploy_dev_steps.py and .github/workflows/deploy-dev.yml.
Run: python3 tools/ci/deploy_dev_steps_test.py
Adapted from Tadayo's tools/ci/deploy_dev_steps_test.py (beurni2/tadayo at 9e4fda0, ADR-018): its
wait-ci, check-head, Http and ci.yml tests, and its reading of the workflow.

wait-ci and check-commit run against a fake Http that answers from a script and records every
request, and a fake sleep that counts, so nothing here needs the network or GitHub. WorkflowFileTest reads
deploy-dev.yml whole with ops_steps_test's strict reader and holds every key and value to the ones
built here: after the wait, each job is ops.yml's job for its script (ops_steps_test.script_job),
so each secret is named only in the one step that uses it, and the database's never in a job that
holds a Fly token. CiFitsTheWaitTest reads ci.yml's jobs (ci_jobs) and holds their limits within
wait-ci's looks.
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import contextlib
import io
import json
import os
import re
import ssl
import sys
import unittest
import unittest.mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import deploy_dev_steps as steps_module  # noqa: E402
import ops_steps  # noqa: E402
from ops_steps_test import parse_yaml, pins, script_job  # noqa: E402

Answer = steps_module.Answer
SHA = "0123456789abcdef0123456789abcdef01234567"
OTHER_SHA = "fedcba9876543210fedcba9876543210fedcba98"
TOKEN = "secret-token-value"


def answer(status, body=b"", headers=None):
    if isinstance(body, (dict, list)):
        body = json.dumps(body).encode()
    return Answer(status, {k: (v if isinstance(v, list) else [v]) for k, v in (headers or {}).items()}, body)


class FakeHttp:
    """Answers each request from a function of (method, host, path, body); records them all."""

    def __init__(self, respond):
        self.respond = respond
        self.requests = []

    def request(self, method, host, path, headers, body=None):
        self.requests.append({"method": method, "host": host, "path": path, "headers": dict(headers), "body": body})
        result = self.respond(method, host, path, body)
        if isinstance(result, BaseException):
            raise result
        return result


class Sleeps:
    def __init__(self):
        self.calls = []

    def __call__(self, seconds):
        self.calls.append(seconds)


def call(step, environ, respond=None):
    """Runs one step; returns (exit code, what it printed, the http fake, the sleeps)."""
    http = FakeHttp(respond or (lambda *a: AssertionError("no request expected")))
    sleeps = Sleeps()
    steps = steps_module.Steps(ROOT, environ=environ, http=http, sleep=sleeps)
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = getattr(steps, step)()
    return code, out.getvalue(), http, sleeps


def ci_run(run_id, status="completed", conclusion="success", sha=SHA, branch="main", event="push"):
    return {"id": run_id, "status": status, "conclusion": conclusion, "head_sha": sha,
            "head_branch": branch, "event": event}


def runs_answer(*runs):
    return answer(200, {"total_count": len(runs), "workflow_runs": list(runs)})


def sequence(*answers):
    """A respond function that gives these answers in turn, then fails the test."""
    given = list(answers)

    def respond(method, host, path, body):
        if not given:
            return AssertionError(f"an unexpected request: {method} {host}{path}")
        return given.pop(0)
    return respond


class WaitCiTest(unittest.TestCase):
    environ = {"GITHUB_TOKEN": TOKEN, "GITHUB_SHA": SHA}

    def test_it_asks_github_for_this_commit_s_push_runs_on_main_with_the_job_s_token(self):
        code, out, http, sleeps = call("wait_ci", self.environ, sequence(runs_answer(ci_run(7))))
        self.assertEqual(code, 0, out)
        [request] = http.requests
        self.assertEqual((request["method"], request["host"], request["body"]), ("GET", "api.github.com", None))
        self.assertEqual(request["path"], f"/repos/beurni2/Mon-bro/actions/workflows/ci.yml/runs"
                                          f"?head_sha={SHA}&branch=main&event=push&per_page=100")
        self.assertEqual(request["headers"], {"accept": "application/vnd.github+json",
                                              "authorization": f"Bearer {TOKEN}",
                                              "x-github-api-version": "2022-11-28", "user-agent": "deploy-dev"})
        self.assertEqual(out, f"deploy-dev: wait-ci: {SHA[:12]}'s ci run 7 passed\n")
        self.assertEqual(sleeps.calls, [])

    def test_it_waits_while_there_is_no_run_or_one_is_still_running(self):
        code, out, http, sleeps = call("wait_ci", self.environ, sequence(
            runs_answer(), runs_answer(ci_run(7, "queued", None)), runs_answer(ci_run(7, "in_progress", None)),
            runs_answer(ci_run(7))))
        self.assertEqual(code, 0, out)
        self.assertEqual(len(http.requests), 4)
        self.assertEqual(sleeps.calls, [20, 20, 20])
        self.assertEqual(out.splitlines(), [
            f"deploy-dev: wait-ci: no ci run for {SHA[:12]} on main yet",
            f"deploy-dev: wait-ci: {SHA[:12]}'s ci run 7 is queued",
            f"deploy-dev: wait-ci: {SHA[:12]}'s ci run 7 is in_progress",
            f"deploy-dev: wait-ci: {SHA[:12]}'s ci run 7 passed",
        ])

    def test_a_passed_run_beside_one_still_running_is_waited_on(self):
        code, out, http, sleeps = call("wait_ci", self.environ, sequence(
            runs_answer(ci_run(7), ci_run(8, "in_progress", None)), runs_answer(ci_run(7), ci_run(8))))
        self.assertEqual(code, 0, out)
        self.assertEqual(sleeps.calls, [20])
        self.assertEqual(out.splitlines(), [f"deploy-dev: wait-ci: {SHA[:12]}'s ci run 8 is in_progress",
                                            f"deploy-dev: wait-ci: {SHA[:12]}'s ci run 7 passed"])

    def test_a_failed_run_fails_at_once_whatever_its_siblings(self):
        for conclusion in ("failure", "timed_out", "action_required", "startup_failure", "stale", "neutral", None):
            with self.subTest(conclusion=conclusion):
                code, out, http, sleeps = call("wait_ci", self.environ, sequence(
                    runs_answer(ci_run(7, "in_progress", None), ci_run(8, "completed", conclusion), ci_run(9))))
                self.assertEqual(code, 1, out)
                self.assertIn(f"ci run 8 failed ({conclusion}); nothing is deployed", out)
                self.assertEqual(sleeps.calls, [])

    def test_runs_of_another_commit_branch_or_event_are_not_this_commit_s(self):
        others = [ci_run(1, conclusion="failure", sha=OTHER_SHA), ci_run(2, conclusion="failure", branch="api/x"),
                  ci_run(3, conclusion="failure", event="workflow_dispatch"),
                  ci_run(4, "in_progress", None, sha=OTHER_SHA),
                  {**ci_run(5, conclusion="failure"), "id": "5"}, {**ci_run(6, conclusion="failure"), "id": True},
                  "not a run"]
        code, out, http, sleeps = call("wait_ci", self.environ, sequence(runs_answer(*others, ci_run(10))))
        self.assertEqual(code, 0, out)
        self.assertIn("ci run 10 passed", out)
        # Only those: no run of this commit yet, however many others.
        code, out, http, sleeps = call("wait_ci", self.environ,
                                       sequence(runs_answer(*others), runs_answer(*others, ci_run(10))))
        self.assertEqual(code, 0, out)
        self.assertEqual(sleeps.calls, [20])

    def test_only_cancelled_or_skipped_runs_fail(self):
        code, out, _, _ = call("wait_ci", self.environ, sequence(
            runs_answer(ci_run(7, conclusion="cancelled"), ci_run(8, conclusion="skipped"))))
        self.assertEqual(code, 1, out)
        self.assertIn("every ci run for 0123456789ab was cancelled or skipped", out)
        code, out, _, _ = call("wait_ci", self.environ, sequence(
            runs_answer(ci_run(7, conclusion="cancelled"), ci_run(8))))
        self.assertEqual(code, 0, out)
        self.assertIn("ci run 8 passed", out)

    def test_it_gives_up_after_its_last_look(self):
        code, out, http, sleeps = call("wait_ci", self.environ, lambda *a: runs_answer(ci_run(7, "in_progress", None)))
        self.assertEqual(code, 1, out)
        self.assertEqual(len(http.requests), 120)
        self.assertEqual(sleeps.calls, [20] * 119)
        self.assertIn("hadn't finished after 120 looks, 20 seconds apart; nothing was deployed", out)

    def test_a_server_error_or_a_lost_connection_is_asked_again_and_a_refusal_is_not(self):
        code, out, http, sleeps = call("wait_ci", self.environ, sequence(
            answer(502), OSError("connection reset"), runs_answer(ci_run(7))))
        self.assertEqual(code, 0, out)
        self.assertEqual(len(http.requests), 3)
        self.assertEqual(sleeps.calls, [20, 20])
        self.assertIn("couldn't ask GitHub for 0123456789ab's ci runs (connection reset)", out)
        for status in (301, 401, 403, 404, 422):
            with self.subTest(status=status):
                code, out, http, _ = call("wait_ci", self.environ, sequence(answer(status)))
                self.assertEqual(code, 1, out)
                self.assertIn(f"GitHub answered HTTP {status}", out)
                self.assertEqual(len(http.requests), 1)

    def test_an_answer_without_a_list_of_runs_fails(self):
        for body in (b"not json", {"message": "x"}, {"workflow_runs": "x"}, []):
            with self.subTest(body=body):
                code, out, _, _ = call("wait_ci", self.environ, sequence(answer(200, body)))
                self.assertEqual(code, 1, out)
                self.assertIn("GitHub's answer has no list of runs", out)

    def test_a_missing_token_or_commit_fails_before_any_request(self):
        for environ in ({"GITHUB_SHA": SHA}, {"GITHUB_TOKEN": TOKEN}, {"GITHUB_TOKEN": TOKEN, "GITHUB_SHA": "main"},
                        {"GITHUB_TOKEN": TOKEN, "GITHUB_SHA": SHA.upper()},
                        {"GITHUB_TOKEN": TOKEN, "GITHUB_SHA": SHA + "\n"}):
            with self.subTest(environ=environ):
                code, out, http, _ = call("wait_ci", environ)
                self.assertEqual(code, 1, out)
                self.assertEqual(http.requests, [])

    def test_the_token_is_never_printed(self):
        for respond in (sequence(runs_answer(ci_run(7))), sequence(answer(403, {"message": TOKEN})),
                        sequence(OSError("x"), runs_answer(ci_run(7, conclusion="failure")))):
            code, out, _, _ = call("wait_ci", self.environ, respond)
            self.assertNotIn(TOKEN, out)


BRANCH_PATH = "/repos/beurni2/Mon-bro/branches/main"
RUNS_PATH = f"/repos/beurni2/Mon-bro/actions/workflows/ci.yml/runs?head_sha={SHA}&branch=main&event=push&per_page=100"


def head(sha=SHA):
    return answer(200, {"name": "main", "commit": {"sha": sha, "url": "https://api.github.com/x"}, "protected": True})


class CheckCommitTest(unittest.TestCase):
    """check-commit, first in migrate's and the deploys' jobs of ops.yml and deploy-dev.yml: an
    older commit's re-run, or a commit whose ci run hasn't passed, changes nothing on dev (PR #28's
    review, findings 1 and 2). Tadayo's check-head tests, adapted."""

    rerun = {"GITHUB_TOKEN": TOKEN, "GITHUB_SHA": SHA, "GITHUB_EVENT_NAME": "push", "GITHUB_RUN_ATTEMPT": "2",
             "OPS_SCRIPT": "deploy-api"}
    by_hand = {**rerun, "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_RUN_ATTEMPT": "1"}
    first_push = {**rerun, "GITHUB_RUN_ATTEMPT": "1"}

    def test_a_re_run_a_run_by_hand_or_a_push_s_migrate_passes_at_main_s_head_once_ci_passed(self):
        for environ in (self.rerun, self.by_hand, {**self.by_hand, "GITHUB_RUN_ATTEMPT": "3"},
                        {**self.first_push, "OPS_SCRIPT": "migrate"}, {**self.first_push, "OPS_SCRIPT": ""},
                        {**self.by_hand, "OPS_SCRIPT": "staff"}, {**self.rerun, "OPS_SCRIPT": "supabase-probe"}):
            with self.subTest(environ=environ):
                code, out, http, sleeps = call("check_commit", environ, sequence(head(), runs_answer(ci_run(7))))
                self.assertEqual(code, 0, out)
                self.assertEqual([(r["method"], r["host"], r["path"], r["body"]) for r in http.requests],
                                 [("GET", "api.github.com", BRANCH_PATH, None), ("GET", "api.github.com", RUNS_PATH, None)])
                for request in http.requests:
                    self.assertEqual(request["headers"], {"accept": "application/vnd.github+json",
                                                          "authorization": f"Bearer {TOKEN}",
                                                          "x-github-api-version": "2022-11-28",
                                                          "user-agent": "deploy-dev"})
                self.assertEqual(out.splitlines(), [f"deploy-dev: check-commit: {SHA[:12]} is main's head",
                                                    f"deploy-dev: check-commit: {SHA[:12]}'s ci run 7 passed"])
                self.assertEqual(sleeps.calls, [])

    def test_a_push_s_first_attempt_after_its_migrate_asks_only_about_ci(self):
        for script in steps_module.AFTER_MIGRATE:
            with self.subTest(script=script):
                environ = {**self.first_push, "OPS_SCRIPT": script}
                code, out, http, sleeps = call("check_commit", environ, sequence(runs_answer(ci_run(7))))
                self.assertEqual(code, 0, out)
                self.assertEqual([r["path"] for r in http.requests], [RUNS_PATH])
                self.assertIn(f"{script} in the first attempt of {SHA[:12]}'s push run, after its migrate", out)
                code, out, http, _ = call("check_commit", environ, sequence(runs_answer(ci_run(7, conclusion="failure"))))
                self.assertEqual(code, 1, out)

    def test_a_push_s_migrate_on_its_first_attempt_refuses_once_main_has_moved(self):
        # An older commit's run that reached the group after a newer one's changes nothing.
        code, out, http, _ = call("check_commit", {**self.first_push, "OPS_SCRIPT": "migrate"},
                                  sequence(head(OTHER_SHA)))
        self.assertEqual(code, 1, out)
        self.assertEqual([r["path"] for r in http.requests], [BRANCH_PATH])
        self.assertIn("this push run (attempt 1) changes nothing on dev", out)

    def test_the_jobs_after_migrate_are_deploy_dev_s_after_migrate(self):
        self.assertEqual(list(steps_module.AFTER_MIGRATE), CHAIN[CHAIN.index("migrate") + 1:])

    def test_another_head_fails_at_once_and_ci_isn_t_asked(self):
        for environ in (self.rerun, self.by_hand):
            with self.subTest(environ=environ):
                code, out, http, sleeps = call("check_commit", environ, sequence(head(OTHER_SHA)))
                self.assertEqual(code, 1, out)
                self.assertEqual((len(http.requests), sleeps.calls), (1, []))
                self.assertIn(f"main is at {OTHER_SHA[:12]} now, not {SHA[:12]}", out)
                self.assertIn(f"attempt {environ['GITHUB_RUN_ATTEMPT']}) changes nothing on dev", out)
                self.assertIn("run it again", out)

    def test_ci_must_have_passed_and_is_looked_at_once(self):
        for runs, said in (((), "no ci run for"), ((ci_run(7, "in_progress", None),), "ci run 7 is in_progress"),
                           ((ci_run(7), ci_run(8, "queued", None)), "ci run 8 is queued"),
                           ((ci_run(7, conclusion="failure"),), "ci run 7 failed (failure)"),
                           ((ci_run(7, conclusion="cancelled"),), "was cancelled or skipped")):
            with self.subTest(runs=runs):
                code, out, http, sleeps = call("check_commit", self.by_hand, sequence(head(), runs_answer(*runs)))
                self.assertEqual(code, 1, out)
                self.assertEqual((len(http.requests), sleeps.calls), (2, []))
                self.assertIn(said, out)
        code, out, _, _ = call("check_commit", self.by_hand, sequence(head(), runs_answer(ci_run(7, "queued", None))))
        self.assertIn("nothing changes dev until 0123456789ab's ci run on main has passed: start this again then", out)

    def test_a_server_error_or_a_lost_connection_is_asked_again_and_a_refusal_is_not(self):
        code, out, http, sleeps = call("check_commit", self.by_hand, sequence(
            OSError("reset"), answer(502), head(), answer(503), runs_answer(ci_run(7))))
        self.assertEqual(code, 0, out)
        self.assertEqual(sleeps.calls, [10, 10, 10])
        self.assertIn("couldn't ask GitHub for main's head (reset); asking again in 10 seconds", out)
        for respond in (sequence(*[answer(503)] * 4), sequence(head(), *[answer(500)] * 4)):
            code, out, http, sleeps = call("check_commit", self.by_hand, respond)
            self.assertEqual(code, 1, out)
            self.assertEqual(sleeps.calls, [10] * 3)
            self.assertIn("4 times", out)
        for status in (301, 401, 403, 404):
            for respond in (sequence(answer(status)), sequence(head(), answer(status))):
                with self.subTest(status=status):
                    code, out, http, sleeps = call("check_commit", self.by_hand, respond)
                    self.assertEqual(code, 1, out)
                    self.assertEqual(sleeps.calls, [])
                    self.assertIn(f"HTTP {status}", out)

    def test_an_answer_that_names_no_commit_or_no_runs_fails(self):
        for body in ({}, {"commit": None}, {"commit": {"sha": "abc"}}, {"commit": {"sha": SHA.upper()}}, []):
            with self.subTest(body=body):
                code, out, _, _ = call("check_commit", self.by_hand, sequence(answer(200, body)))
                self.assertEqual(code, 1, out)
                self.assertIn("names no commit", out)
        code, out, _, _ = call("check_commit", self.by_hand, sequence(answer(200, b"<html>")))
        self.assertEqual(code, 1, out)
        self.assertIn("GitHub's answer for main's head isn't JSON", out)
        for body in ({"message": "x"}, {"workflow_runs": "x"}):
            code, out, _, _ = call("check_commit", self.by_hand, sequence(head(), answer(200, body)))
            self.assertEqual(code, 1, out)
            self.assertIn("GitHub's answer has no list of runs", out)

    def test_what_says_which_run_this_is_must_be_there_before_any_request(self):
        # Without OPS_SCRIPT, the head is asked (the first test), so it isn't among these.
        broken = [{k: v for k, v in self.rerun.items() if k != name} for name in self.rerun if name != "OPS_SCRIPT"]
        broken += [{**self.rerun, "GITHUB_SHA": "main"}, {**self.rerun, "GITHUB_RUN_ATTEMPT": "0"},
                   {**self.rerun, "GITHUB_RUN_ATTEMPT": "1 "}, {**self.rerun, "GITHUB_RUN_ATTEMPT": "x"},
                   {**self.rerun, "GITHUB_EVENT_NAME": "pull_request"}, {**self.rerun, "GITHUB_EVENT_NAME": "schedule"}]
        for environ in broken:
            with self.subTest(environ=environ):
                code, out, http, _ = call("check_commit", environ)
                self.assertEqual(code, 1, out)
                self.assertEqual(http.requests, [])

    def test_the_token_is_never_printed(self):
        for respond in (sequence(head(), runs_answer(ci_run(7))), sequence(answer(403, {"message": TOKEN})),
                        sequence(OSError("x"), head(OTHER_SHA))):
            code, out, _, _ = call("check_commit", self.by_hand, respond)
            self.assertNotIn(TOKEN, out)


def ci_jobs(lines):
    """Each job under ci.yml's `jobs:` with its own keys, the lines at the job's indentation (four
    spaces), each with its text after the colon. Any other line at two spaces or four or fewer
    fails, as does a job or a job's key written twice, so no job and none of a job's keys goes
    unread: a job key written another way (`  "node":`) or a key out of place can't hide one."""
    if "jobs:" not in lines:
        raise AssertionError("ci.yml has no top-level `jobs:`")
    first = lines.index("jobs:") + 1
    jobs, current = {}, None
    for number, line in enumerate(lines[first:], first + 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if not line.startswith(" "):
            break  # the next top-level key
        indent = len(line) - len(line.lstrip(" "))
        job = re.match(r"^  ([A-Za-z0-9_-]+):\s*(?:#.*)?$", line)
        key = re.match(r"^    ([A-Za-z0-9_-]+):(.*)$", line)
        if job:
            current = job.group(1)
            if current in jobs:
                raise AssertionError(f"line {number}: the job {current} is written twice")
            jobs[current] = {}
        elif key and current is not None:
            name = key.group(1)
            if name in jobs[current]:
                raise AssertionError(f"line {number}: {current}'s {name} is written twice")
            jobs[current][name] = key.group(2).split(" #")[0].strip()
        elif indent <= 4:
            raise AssertionError(f"line {number}: can't read {line.strip()!r} as a job or a job's key")
    return jobs


def ci_job_limits(lines):
    """Each job's `timeout-minutes`, in whole minutes. A job without one fails, since GitHub would
    give it 360 minutes, and so does anything that would make the jobs other than `ci` run one after
    another, where the bound takes them as side by side: a `needs:` on any job but `ci`, or a
    `strategy:` (a matrix may run its jobs in turn)."""
    problems, limits = [], {}
    for name, keys in ci_jobs(lines).items():
        minutes = keys.get("timeout-minutes")
        if minutes is None or not re.fullmatch(r"[0-9]+", minutes):
            problems.append(f"{name} has no timeout-minutes in whole minutes")
        else:
            limits[name] = int(minutes)
        if "needs" in keys and name != "ci":
            problems.append(f"{name} needs another job")
        if "strategy" in keys:
            problems.append(f"{name} has a strategy")
    if problems:
        raise AssertionError("ci.yml: " + "; ".join(problems))
    return limits


class CiFitsTheWaitTest(unittest.TestCase):
    """wait-ci's last look comes (CI_POLLS - 1) * CI_POLL_SECONDS after its first, so a main ci run
    that passes later than that finds deploy-dev gone, and nothing deploys. A passing run takes at
    most its longest job's limit and then the `ci` job's, which runs after every other job, the
    others side by side (ci_job_limits refuses what would run them in turn). Queueing for a runner
    and the hand-offs between jobs come on top, which no limit bounds: at 20 and 5 minutes they
    have 14 minutes 40 seconds. A main ci run took 21 to 29 minutes on 2026-12-24, and 7.4 on its
    branch once ADR-074 had split its jobs, the privacy matrix's the longest."""

    def ci_yml_lines(self):
        with open(os.path.join(ROOT, ".github", "workflows", "ci.yml"), encoding="utf-8") as f:
            return f.read().splitlines()

    def test_ci_yml_s_longest_job_and_its_ci_job_fit_in_the_wait(self):
        limits = ci_job_limits(self.ci_yml_lines())
        self.assertIn("ci", limits, "ci.yml has no `ci` job")
        longest = max(minutes for name, minutes in limits.items() if name != "ci")
        wait = (steps_module.CI_POLLS - 1) * steps_module.CI_POLL_SECONDS
        self.assertLessEqual((longest + limits["ci"]) * 60, wait,
                             f"ci.yml's longest job ({longest} minutes) and its ci job "
                             f"({limits['ci']}) outlast wait-ci's {wait} seconds")
        # And deploy-dev's wait job outlasts the looks, with five minutes to spare for the checkout
        # and the requests themselves (each about a second; at most REQUEST_SECONDS, past which
        # GitHub's API is down, and a job stopped at its limit fails as surely as a step).
        minutes = int(parse_yaml(workflow())["jobs"]["ci"]["timeout-minutes"])
        self.assertLessEqual(wait + 5 * 60, minutes * 60)

    def test_the_reader_takes_each_job_s_own_limit_and_refuses_a_job_without_one(self):
        lines = ["jobs:", "  node:", "    timeout-minutes: 15", "    # a comment", "    steps:",
                 "      - run: x", "        timeout-minutes: 99", "", "  ci:  # the verdict",
                 "    needs: [node]", "    timeout-minutes: 5  # minutes", "on:", "  x:",
                 "    timeout-minutes: 7"]
        self.assertEqual(ci_job_limits(lines), {"node": 15, "ci": 5})
        for lines, message in [
                (["jobs:", "  node:", "    timeout-minutes: 15", "  tools:", "    steps:",
                  "      - timeout-minutes: 30"], "tools has no timeout-minutes"),
                (["jobs:", "  tools:", "    timeout-minutes: ${{ 30 }}"], "tools has no timeout-minutes"),
                (["on:", "  push:"], "no top-level `jobs:`")]:
            with self.subTest(lines=lines), self.assertRaisesRegex(AssertionError, message):
                ci_job_limits(lines)

    def test_the_reader_refuses_jobs_that_could_run_in_turn(self):
        # The bound takes every job but `ci` as side by side: one that needs another, or a matrix,
        # could run after it and take both limits.
        for lines, message in [
                (["jobs:", "  node:", "    timeout-minutes: 15", "  postgres:", "    needs: node",
                  "    timeout-minutes: 30"], "postgres needs another job"),
                (["jobs:", "  node:", "    timeout-minutes: 15", "    strategy:", "      matrix:"],
                 "node has a strategy")]:
            with self.subTest(lines=lines), self.assertRaisesRegex(AssertionError, message):
                ci_job_limits(lines)

    def test_the_reader_refuses_what_it_can_t_read(self):
        for lines, message in [
                (["jobs:", "  node:", "    timeout-minutes: 15", "  node:", "    timeout-minutes: 15"],
                 "the job node is written twice"),
                (["jobs:", "  node:", "    timeout-minutes: 15", "    timeout-minutes: 99"],
                 "node's timeout-minutes is written twice"),
                (["jobs:", '  "node":', "    timeout-minutes: 15"], "can't read"),
                (["jobs:", "  node: {}"], "can't read"),
                (["jobs:", "    timeout-minutes: 99"], "can't read")]:
            with self.subTest(lines=lines), self.assertRaisesRegex(AssertionError, message):
                ci_jobs(lines)


class RecordingConnection:
    """Stands in for http.client.HTTPSConnection, recording how Http uses it."""
    made = []

    def __init__(self, host, timeout=None, **rest):
        self.host, self.timeout, self.rest = host, timeout, rest
        self.sent, self.closed = [], False
        RecordingConnection.made.append(self)

    def request(self, method, path, body=None, headers=None):
        self.sent.append((method, path, body, dict(headers or {})))
        if self.host == "lost.example":
            raise OSError("reset")

    def getresponse(self):
        return RecordingResponse()

    def close(self):
        self.closed = True


class RecordingResponse:
    status = 301

    def getheaders(self):
        return [("Content-Type", "a"), ("Location", "https://elsewhere.example/"), ("content-type", "b")]

    def read(self):
        return b"moved"


class HttpTest(unittest.TestCase):
    """The real Http, which carries the job's token, over a recording connection."""

    def setUp(self):
        RecordingConnection.made = []
        self.real = steps_module.http.client.HTTPSConnection
        steps_module.http.client.HTTPSConnection = RecordingConnection
        self.addCleanup(setattr, steps_module.http.client, "HTTPSConnection", self.real)

    def test_it_asks_once_over_https_with_a_timeout_and_closes(self):
        got = steps_module.Http().request("GET", "api.example", "/x?y=1", {"authorization": "Bearer t"})
        [made] = RecordingConnection.made
        self.assertEqual((made.host, made.timeout, made.rest), ("api.example", 30, {}))
        self.assertEqual(made.sent, [("GET", "/x?y=1", None, {"authorization": "Bearer t"})])
        self.assertTrue(made.closed)
        # A redirect is an answer like any other: nothing follows it.
        self.assertEqual((got.status, got.body), (301, b"moved"))

    def test_it_keeps_every_value_of_a_header_under_its_lower_case_name(self):
        got = steps_module.Http().request("GET", "api.example", "/", {})
        self.assertEqual(got.headers, {"content-type": ["a", "b"], "location": ["https://elsewhere.example/"]})

    def test_a_lost_connection_still_closes_it(self):
        with self.assertRaises(OSError):
            steps_module.Http().request("GET", "lost.example", "/", {})
        [made] = RecordingConnection.made
        self.assertTrue(made.closed)

    def test_a_header_value_http_refuses_is_an_error_that_never_quotes_it(self):
        # The real connection: http.client checks each header as it is put, before it connects,
        # and its ValueError quotes the value whole.
        steps_module.http.client.HTTPSConnection = self.real
        for value in ("Bearer pasted-token\n", "Bearer pasted-token\r\nx-other: 1"):
            with self.subTest(value=value):
                with self.assertRaises(OSError) as raised:
                    steps_module.Http().request("GET", "unused.invalid", "/", {"authorization": value})
                self.assertNotIn("pasted-token", str(raised.exception))
                self.assertTrue(raised.exception.__suppress_context__)
                self.assertIsNone(raised.exception.__cause__)

    def test_any_other_error_goes_on_as_it_came(self):
        # A certificate's error is an OSError and a ValueError at once; it, and a ValueError that
        # isn't http.client's refusal of a header, keep their own words.
        for error in (ssl.SSLCertVerificationError("certificate verify failed: Hostname mismatch"),
                      UnicodeError("label too long")):
            with self.subTest(error=error):
                def refuse(connection, method, path, body=None, headers=None, error=error):
                    raise error
                with unittest.mock.patch.object(RecordingConnection, "request", refuse):
                    with self.assertRaises(type(error)) as raised:
                        steps_module.Http().request("GET", "api.example", "/", {"authorization": "Bearer t"})
                self.assertIs(raised.exception, error)
                [made] = RecordingConnection.made
                self.assertTrue(made.closed)
                RecordingConnection.made = []


def workflow():
    with open(os.path.join(ROOT, ".github", "workflows", "deploy-dev.yml"), encoding="utf-8") as f:
        return f.read()


# After the wait: the schema before the API that reads it, and the API before what comes after it, side
# by side (ADR-074): Studio and the site, which call it, and the probe, which checks the schema migrate
# left (docs/plans/stage-0-deploy.md, section 4).
CHAIN = ["migrate", "deploy-api", "deploy-studio", "deploy-site", "supabase-probe"]
PROBE_IF = "${{ !cancelled() && needs.migrate.result == 'success' }}"


def expected_jobs():
    pinned = pins()
    jobs = {"ci": {"name": "wait for ci", "runs-on": "ubuntu-24.04", "timeout-minutes": "45",
                   "permissions": {"contents": "read", "actions": "read"},
                   "steps": [{"uses": pinned["actions/checkout"],
                              "with": {"persist-credentials": "false"}},
                             {"name": "wait-ci", "env": {"GITHUB_TOKEN": "${{ github.token }}"},
                              "run": "python3 tools/ci/deploy_dev_steps.py wait-ci"}]}}
    needs = {"migrate": "ci", "deploy-api": "migrate", "deploy-studio": "deploy-api", "deploy-site": "deploy-api",
             # The probe whenever migrate has passed, a failed deploy or not: it checks the schema
             # migrate left (PR #28's review, finding 4).
             "supabase-probe": ["migrate", "deploy-api"]}
    for name in CHAIN:
        jobs[name] = {**script_job(name), "needs": needs[name], "env": {"OPS_SCRIPT": name}}
    jobs["supabase-probe"]["if"] = PROBE_IF
    return jobs


# What makes git give up on a download that has all but stopped, for actions/checkout to ask again.
GIVES_UP = {"GIT_HTTP_LOW_SPEED_LIMIT": "1000", "GIT_HTTP_LOW_SPEED_TIME": "60"}
# actions/checkout v7.0.1, src/retry-helper.ts: three tries, up to twenty seconds between two.
CHECKOUT_TRIES, CHECKOUT_PAUSE = 3, 20


class WorkflowFileTest(unittest.TestCase):
    """deploy-dev.yml, read whole: every key and value is the one built here, so each secret is
    named only in the step that uses it (docs/TECH-DESIGN.md section 11)."""

    def setUp(self):
        self.text = workflow()
        self.document = parse_yaml(self.text)

    def test_it_reads_as_a_yaml_library_would(self):
        try:
            import yaml
        except ImportError:
            if os.environ.get("GITHUB_ACTIONS") == "true":
                self.fail("no yaml library on ci's runner (ops_steps_test.py says why it must be there)")
            self.skipTest("no yaml library here")
        theirs = yaml.safe_load(self.text)
        theirs["on"] = theirs.pop(True)  # YAML 1.1 reads the key `on` as true

        def text(value):
            if isinstance(value, dict):
                return {k: text(v) for k, v in value.items()}
            if isinstance(value, list):
                return [text(v) for v in value]
            return str(value).lower() if isinstance(value, bool) else str(value)
        self.assertEqual(text(theirs), self.document)

    def test_the_file_holds_these_keys_and_no_other(self):
        self.assertEqual(list(self.document), ["name", "on", "permissions", "concurrency", "env", "defaults", "jobs"])
        self.assertEqual(self.document["name"], "deploy-dev")
        self.assertEqual(self.document["permissions"], {})
        self.assertEqual(self.document["env"], GIVES_UP)
        self.assertEqual(self.document["defaults"], {"run": {"shell": "bash"}})

    def test_every_try_of_a_download_that_stands_still_fits_the_checkout_s_limit(self):
        tries = CHECKOUT_TRIES * int(GIVES_UP["GIT_HTTP_LOW_SPEED_TIME"]) + (CHECKOUT_TRIES - 1) * CHECKOUT_PAUSE
        limits = [int(step["timeout-minutes"]) for job in self.document["jobs"].values() for step in job["steps"]
                  if step.get("uses", "").startswith("actions/checkout@") and "timeout-minutes" in step]
        self.assertEqual(len(limits), len(CHAIN))
        self.assertLessEqual(tries, min(limits) * 60)

    def test_ci_gives_up_on_such_a_download_too(self):
        with open(os.path.join(ROOT, ".github", "workflows", "ci.yml"), encoding="utf-8") as f:
            text = f.read()
        top = re.search(r"^env:\n(.*?)^(?=[a-z])", text, re.M | re.S)
        self.assertIsNotNone(top, "ci.yml has no top-level `env:`")
        lines = [line.split("#")[0].strip() for line in top.group(1).splitlines()]
        self.assertEqual([line for line in lines if line], [f"{name}: {value}" for name, value in GIVES_UP.items()])
        # No job and no step sets them otherwise.
        self.assertEqual(text.count("GIT_HTTP_LOW_SPEED"), len(GIVES_UP))

    def test_no_job_s_files_come_in_a_download_nothing_asks_for_again(self):
        # actions/checkout asks again for its first download alone, and `filter` or `sparse-checkout` leaves
        # files for a second one. The guards' history is ci_steps.py's (GuardsStepTest).
        with open(os.path.join(ROOT, ".github", "workflows", "ci.yml"), encoding="utf-8") as f:
            ci = f.read()
        for name, text in (("ci.yml", ci), ("deploy-dev.yml", self.text)):
            with self.subTest(workflow=name):
                asked = re.findall(r"^      - uses: actions/checkout@.*\n((?:        .*\n)+)", text, re.M)
                self.assertEqual(len(asked), text.count("actions/checkout@"))
                given = {line.split("#")[0].strip() for step in asked for line in step.splitlines()}
                self.assertEqual(given, {"with:", "persist-credentials: false"}
                                 | ({"timeout-minutes: 5"} if name == "deploy-dev.yml" else set()))

    def test_it_runs_only_on_a_push_to_main(self):
        self.assertEqual(self.document["on"], {"push": {"branches": ["main"]}})

    def test_the_whole_run_holds_ops_yml_s_group_and_is_never_cancelled(self):
        # The run, not a job: a group taken job by job is let go between them, where an ops run or
        # another commit's job could take it, and GitHub's one waiting place could cancel the rest
        # of a run halfway.
        with open(os.path.join(ROOT, ".github", "workflows", "ops.yml"), encoding="utf-8") as f:
            ops = parse_yaml(f.read())
        self.assertEqual(self.document["concurrency"], {"group": "ops-dev", "cancel-in-progress": "false"})
        self.assertEqual(self.document["concurrency"], ops["concurrency"])
        for name, job in self.document["jobs"].items():
            with self.subTest(job=name):
                self.assertNotIn("concurrency", job)
        self.assertIn("changes\n# nothing on dev: check-commit, first in every job after the wait", self.text)
        self.assertIn("it can cancel the head's waiting run: run that one again then", self.text)

    def test_its_jobs_and_steps_are_these_exactly(self):
        expected = expected_jobs()
        self.assertEqual(list(self.document["jobs"]), list(expected))
        for name in expected:
            with self.subTest(job=name):
                self.assertEqual(self.document["jobs"][name], expected[name])

    def test_each_job_after_the_wait_is_ops_yml_s_job_for_its_script(self):
        with open(os.path.join(ROOT, ".github", "workflows", "ops.yml"), encoding="utf-8") as f:
            ops = parse_yaml(f.read())["jobs"]
        for name in CHAIN:
            with self.subTest(job=name):
                theirs = {k: v for k, v in ops[name].items() if k != "if"}
                ours = {k: v for k, v in self.document["jobs"][name].items() if k not in ("needs", "env", "if")}
                self.assertEqual(ours, theirs)

    def test_the_database_s_secrets_and_the_fly_tokens_are_never_on_one_runner(self):
        token = "${{ github.token }}"
        named = {name: {v for step in job["steps"] for v in step.get("env", {}).values()} - {token}
                 for name, job in self.document["jobs"].items()}
        self.assertEqual(named["ci"], set())
        for name, values in named.items():
            with self.subTest(job=name):
                fly = {v for v in values if "FLY_API_TOKEN" in v}
                self.assertLessEqual(len(fly), 1)
                if fly:
                    self.assertEqual(values, fly)
        # The job's token is alone in wait-ci's and check-commit's steps, and only those jobs may
        # read runs.
        for name, job in self.document["jobs"].items():
            for step in job["steps"]:
                if token in step.get("env", {}).values():
                    with self.subTest(job=name, step=step.get("name")):
                        self.assertEqual(step["env"], {"GITHUB_TOKEN": token})
                        self.assertIn(step["name"], ("wait-ci", "check-commit"))
        for name, job in self.document["jobs"].items():
            with self.subTest(job=name):
                self.assertEqual(job["permissions"], {"contents": "read", "actions": "read"})

    def test_every_expression_in_the_file_is_one_this_test_knows(self):
        found = sorted(re.findall(r"\$\{\{.*?\}\}", self.text))
        self.assertEqual(self.text.count("${{"), len(found))
        wanted = ["${{ github.token }}", PROBE_IF]
        for name in CHAIN:
            wanted += ["${{ secrets.%s }}" % ops_steps.SECRETS[v] for v in ops_steps.SCRIPTS[name].variables]
            wanted.append("${{ github.token }}")
        self.assertEqual(found, sorted(wanted))

    def test_the_pins_are_ci_yml_s(self):
        pinned = pins()
        uses = re.findall(r"uses: (\S+)", self.text)
        self.assertEqual(len(uses), 1 + 2 * len(CHAIN))
        self.assertTrue(set(uses) <= set(pinned.values()))


class UsageTest(unittest.TestCase):
    def test_each_step_s_name_runs_its_own_method(self):
        self.assertEqual(steps_module.STEPS, {"wait-ci": steps_module.Steps.wait_ci,
                                              "check-commit": steps_module.Steps.check_commit})

    def test_unknown_step(self):
        for argv in (["deploy_dev_steps.py"], ["deploy_dev_steps.py", "deploy"], ["deploy_dev_steps.py", "wait-ci", "x"],
                     ["deploy_dev_steps.py", "check_commit"]):
            with self.subTest(argv=argv):
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    self.assertEqual(steps_module.main(argv), 2)
                self.assertIn("steps: wait-ci, check-commit", out.getvalue())


if __name__ == "__main__":
    unittest.main()
