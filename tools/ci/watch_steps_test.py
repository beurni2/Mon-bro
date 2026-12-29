#!/usr/bin/env python3
"""Tests for tools/ci/watch_steps.py and .github/workflows/watch.yml.
Run: python3 tools/ci/watch_steps_test.py

The script runs against a fake server and a fake GitHub that keeps its issues, and a fake sleep that counts, so nothing
here needs the network. WorkflowFileTest reads watch.yml whole with ops_steps_test's strict reader.
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import contextlib
import io
import json
import os
import re
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import deploy_dev_steps  # noqa: E402
import watch_steps  # noqa: E402
from deploy_dev_steps_test import asked_twice  # noqa: E402
from ops_steps_test import parse_yaml, pins  # noqa: E402

TOKEN = "secret-token-value"
REPO, LABELS = "/repos/beurni2/Mon-bro/issues", "/repos/beurni2/Mon-bro/labels"
LATE, SILENT = "Mon Bro has fallen behind on the test server", "Mon Bro's test server doesn't answer as it should"
TRIED = "A trial: Mon Bro has NOT fallen behind"
WORK, HEALTH = "/v1/health/work", "/v1/health"
SILENCE = OSError("connection reset by a server whose name isn't printed")


def an_issue(number, login="github-actions[bot]", **more):
    return {"number": number, "state": "open", "title": watch_steps.TITLES["late"], "user": {"login": login},
            "labels": ["mon-bro-waits"], **more}


class World:
    """The server, by its paths' answers in turn (the last one goes on), and GitHub, which keeps its issues and labels."""

    def __init__(self, work, health=(200,), issues=(), github=None, labels=()):
        self.answers = {WORK: list(work), HEALTH: list(health)}
        self.issues, self.labels = list(issues), set(labels)
        self.github = github or {}
        self.asked, self.sent, self.slept = [], [], []

    def request(self, method, host, path, headers, body=None):
        if host == "monbro-api-dev.fly.dev":
            self.asked.append(path)
            assert method == "GET" and body is None
            assert TOKEN not in json.dumps(headers), "the job's token is GitHub's alone"
            given = self.answers[path]
            said = given.pop(0) if len(given) > 1 else given[0]
            if isinstance(said, BaseException):
                raise said
            return deploy_dev_steps.Answer(said, {}, b"")
        assert host == "api.github.com" and headers["authorization"] == f"Bearer {TOKEN}"
        body = None if body is None else json.loads(body)
        self.sent.append((method, path, body))
        refused = self.github.get((method, path.split("?")[0]), [])
        if refused:
            said = refused.pop(0)
            if isinstance(said, BaseException):
                raise said
            return deploy_dev_steps.Answer(said, {}, b"{}")
        status, answer = self.kept(method, path, body)
        return deploy_dev_steps.Answer(status, {}, b"" if answer is None else json.dumps(answer).encode())

    def kept(self, method, path, body):
        """What GitHub does with a request it takes. It lists by label, and drops a label it doesn't know."""
        if (method, path) == ("GET", f"{REPO}?state=open&labels=mon-bro-waits&per_page=100"):
            return 200, [one for one in self.issues if not isinstance(one, dict)
                         or (one.get("state", "open") == "open" and "mon-bro-waits" in one.get("labels", ()))]
        if (method, path) == ("POST", LABELS):
            known = body["name"] in self.labels
            self.labels.add(body["name"])
            return (422, {}) if known else (201, {"name": body["name"]})
        if (method, path) == ("POST", REPO):
            self.issues.append(an_issue(77 + len(self.issues), title=body["title"],
                                        labels=[label for label in body["labels"] if label in self.labels]))
            return 201, self.issues[-1]
        number = int(path.removeprefix(f"{REPO}/").removesuffix("/lock"))
        one = next(one for one in self.issues if isinstance(one, dict) and one["number"] == number)
        if (method, path) == ("PUT", f"{REPO}/{number}/lock"):
            one["locked"] = True
            return 204, None
        assert (method, path) == ("PATCH", f"{REPO}/{number}"), (method, path)
        one.update(body)
        return 200, one

    def open(self):
        return [one for one in self.issues if isinstance(one, dict) and one.get("state") == "open"]

    def told(self):
        """What the founder is e-mailed: the titles of the issues opened, and « closed » for each one closed."""
        return [body["title"] if method == "POST" else "closed" for method, path, body in self.sent
                if (method, path) == ("POST", REPO) or method == "PATCH"]


def look(world, environ=None):
    out = io.StringIO()
    steps = watch_steps.Steps({"GITHUB_TOKEN": TOKEN} if environ is None else environ, world, world.slept.append)
    with contextlib.redirect_stdout(out):
        code = steps.look()
    return code, out.getvalue()


class LookTest(unittest.TestCase):
    def looks(self, world, *told, code=0, environ=None):
        world.sent.clear()
        got, out = look(world, environ)
        self.assertEqual((got, world.told()), (code, list(told)), out)
        return out

    def test_all_is_well(self):
        world = World([200])
        self.looks(world)
        self.assertEqual((world.asked, world.slept, len(world.sent)), ([WORK], [], 1))

    def test_something_waits(self):
        world = World([503])
        self.looks(world, LATE)
        self.assertEqual((world.asked, world.slept), ([WORK, WORK, WORK, HEALTH], [60, 60]))
        [(_, _, body)] = [sent for sent in world.sent if sent[:2] == ("POST", REPO)]
        self.assertEqual((body["assignees"], body["labels"]), (["beurni2"], ["mon-bro-waits"]))
        self.assertTrue(world.open()[0]["locked"])

    def test_it_tells_once_then_says_when_it_s_over_then_tells_again(self):
        # From a repository that has never had the label. The founder's e-mails, look by look.
        world = World([503])
        self.looks(world, LATE)
        self.looks(world)
        world.answers = {WORK: [SILENCE], HEALTH: [SILENCE]}
        self.looks(world)
        world.answers = {WORK: [200], HEALTH: [200]}
        self.looks(world, "closed")
        self.looks(world)
        world.answers[WORK] = [503]
        self.looks(world, LATE)
        self.assertEqual(len(world.open()), 1)

    def test_the_server_doesn_t_answer_as_it_should(self):
        # Its database out of reach is a 503 to both questions. An answer it never gives is told too: a failed run would
        # e-mail the founder at each look.
        for name, world in {"nothing at all": World([SILENCE], [SILENCE]), "no database": World([503], [503]),
                            "a gateway": World([502], [502]), "only the work silent": World([SILENCE]),
                            "no such page": World([404]), "too many questions": World([429]),
                            "somewhere else": World([301], [301])}.items():
            with self.subTest(name):
                self.looks(world, SILENT)
                self.looks(world)

    def test_one_late_answer_among_silences_is_late(self):
        for work, health in (([503, 503, SILENCE], [200]), ([SILENCE, 503, 502], [200]), ([503], [SILENCE, 200])):
            with self.subTest(work=work, health=health):
                self.looks(World(work, health), LATE)

    def test_a_short_silence_tells_nobody(self):
        for first in ([SILENCE, 200], [503, 503, 200], [502, SILENCE, 200]):
            with self.subTest(first=first):
                world = World(first)
                self.looks(world)
                self.assertEqual(len(world.asked), len(first))

    def test_a_trial_then_the_next_look_closes_it(self):
        trial = {"GITHUB_TOKEN": TOKEN, "TRIAL": "true"}
        world = World([200])
        self.looks(world, TRIED, environ=trial)
        self.looks(world, environ=trial)
        self.assertEqual(world.asked, [])
        # A run that nobody started by hand has no such box: GitHub writes nothing, and false when it isn't ticked.
        for unticked in ("", "false"):
            self.looks(world, *([] if unticked else ["closed"]), environ={**trial, "TRIAL": unticked})

    def test_a_trial_never_stands_for_real_trouble(self):
        trial = {"GITHUB_TOKEN": TOKEN, "TRIAL": "true"}
        world = World([503])
        self.looks(world, TRIED, environ=trial)
        self.looks(world, "closed", LATE)
        self.looks(world, environ=trial)
        self.assertEqual([one["title"] for one in world.open()], [LATE])

    def test_somebody_else_s_issue_neither_hides_a_warning_nor_is_closed(self):
        others = [an_issue(5, "a-stranger"), an_issue(6, "beurni2"), an_issue(7, pull_request={}),
                  {"number": 8, "labels": ["mon-bro-waits"]}, "x"]
        world = World([503], issues=others, labels=["mon-bro-waits"])
        self.looks(world, LATE)
        self.looks(World([200], issues=others))

    def test_what_the_public_issue_says(self):
        # Whole, so that nobody adds what waits, for whom or since when without changing this test (T13).
        studio = "https://monbro-studio-dev.fly.dev/reglages/ia/service"
        asks = "Please don't write here and don't reply to the e-mail: this page is public.\n"
        closes = "Leave it open: GitHub closes it by itself, and e-mails you, once all is well again. " + asks
        self.assertEqual(watch_steps.TITLES, {"late": LATE, "silent": SILENT, "trial": TRIED})
        self.assertEqual(watch_steps.BODIES, {
            "late": "Something that Mon Bro does by itself has waited for more than half an hour.\n\n"
                    f"[« Travail automatique » in Studio]({studio}) says what waits. If nothing has moved an hour from "
                    f"now, tell Claude in the project.\n\n{closes}",
            "silent": "The app, Studio and the public pages may not reach Mon Bro's server.\n\n"
                      f"If it lasts more than an hour, tell Claude in the project.\n\n{closes}",
            "trial": "This is how GitHub will tell you when Mon Bro falls behind. There is nothing to do.\n\n"
                     "The next check closes this page, and GitHub e-mails you that too. " + asks})

    def test_github_s_trouble(self):
        # What can be asked twice without doing it twice is, after a lost connection or a server's error.
        world = World([200], issues=[an_issue(41)], github={("GET", REPO): [SILENCE, 502], ("PATCH", f"{REPO}/41"): [500]})
        self.looks(world, "closed", "closed")
        self.assertEqual((world.slept, world.open()), ([10, 10, 10], []))
        world = World([503], github={("POST", LABELS): [SILENCE]})
        self.looks(world, LATE)
        # Whatever it refuses fails the run, and opens nothing that couldn't be found again.
        for name, github, sent in (("no list", {("GET", REPO): [502] * 3}, 3), ("list refused", {("GET", REPO): [403]}, 1),
                                   ("no label", {("POST", LABELS): [403]}, 2)):
            with self.subTest(name):
                world = World([503], github=github)
                self.looks(world, code=1)
                self.assertEqual(len(world.sent), sent)
        for name, said in (("not opened", 502), ("answer lost", SILENCE)):
            with self.subTest(name):
                self.looks(World([503], github={("POST", REPO): [said]}), LATE, code=1)
        world = World([200], issues=[an_issue(41)], github={("PATCH", f"{REPO}/41"): [404]})
        self.looks(world, "closed", code=1)
        # A trial that can't be closed: the next look tries again, and opens the real one then.
        world = World([503], issues=[an_issue(41, title=TRIED)], github={("PATCH", f"{REPO}/41"): [404]})
        self.looks(world, "closed", code=1)
        self.looks(world, "closed", LATE)
        # An issue that couldn't be locked still tells.
        self.looks(World([503], github={("PUT", f"{REPO}/77/lock"): [403]}), LATE)

    def test_a_list_that_isn_t_one(self):
        self.looks(World([503], github={("GET", REPO): [200]}), code=1)

    def test_it_never_prints_the_token_or_an_error_s_words(self):
        for world in (World([SILENCE], [SILENCE], github={("POST", REPO): [SILENCE]}),
                      World([200], github={("GET", REPO): [401]})):
            _, out = look(world)
            self.assertNotIn(TOKEN, out)
            self.assertNotIn("whose name", out)

    def test_without_a_token(self):
        world = World([503])
        code, out = look(world, {})
        self.assertEqual((code, world.asked, world.sent), (1, [], []))
        self.assertIn("GITHUB_TOKEN", out)


class WorkflowFileTest(unittest.TestCase):
    def setUp(self):
        with open(os.path.join(ROOT, ".github", "workflows", "watch.yml"), encoding="utf-8") as f:
            self.text = f.read()
        self.document = parse_yaml(self.text)

    def test_it_holds_exactly_this(self):
        checkout = {"uses": pins()["actions/checkout"],
                    "with": {"persist-credentials": "false", "sparse-checkout": "tools/ci"}}
        self.assertEqual(self.document, {
            "name": "watch",
            "on": {"schedule": [{"cron": "11,41 * * * *"}],
                   "workflow_run": {"workflows": ["ci"], "types": ["completed"]}, "workflow_dispatch": {"inputs": {"trial": {
                "description": "Open the issue as a trial, to see that its e-mail comes. The next run closes it.",
                "type": "boolean", "default": "false"}}}},
            "permissions": {},
            "concurrency": {"group": "watch", "queue": "max", "cancel-in-progress": "false"},
            "defaults": {"run": {"shell": "bash"}},
            "jobs": {"look": {
                "name": "look", "if": "github.ref == 'refs/heads/main'", "runs-on": "ubuntu-24.04",
                "timeout-minutes": "19", "permissions": {"contents": "read", "issues": "write"},
                "steps": [*asked_twice(checkout),
                          {"name": "look", "timeout-minutes": "13",
                           "env": {"GITHUB_TOKEN": "${{ github.token }}", "TRIAL": "${{ inputs.trial }}"},
                           "run": "python3 tools/ci/watch_steps.py look"}]}}})
        self.assertEqual(re.findall(r"\$\{\{.*?\}\}", self.text), ["${{ github.token }}", "${{ inputs.trial }}"])

    def test_the_run_it_follows_is_still_called_that(self):
        # GitHub knows it by its name alone: another name, and this trigger stops without a word.
        with open(os.path.join(ROOT, ".github", "workflows", "ci.yml"), encoding="utf-8") as f:
            names = re.findall(r"^name: (.*)$", f.read(), flags=re.M)
        self.assertEqual(names, self.document["on"]["workflow_run"]["workflows"])

    def test_the_look_fits_in_its_limit(self):
        w, d = watch_steps, deploy_dev_steps
        # Every question to the server unanswered, then the longest way through GitHub, each request at its worst: the
        # list, a trial closed, the label, the issue, its lock.
        server = (w.LOOKS + 2) * d.REQUEST_SECONDS + (w.LOOKS - 1) * w.LOOK_SECONDS + w.AGAIN_SECONDS
        thrice = w.GITHUB_TRIES * d.REQUEST_SECONDS + (w.GITHUB_TRIES - 1) * w.AGAIN_SECONDS
        self.assertLess(server + 4 * thrice + d.REQUEST_SECONDS, 13 * 60)


class UsageTest(unittest.TestCase):
    def test_its_one_step(self):
        self.assertEqual(watch_steps.STEPS, {"look": watch_steps.Steps.look})
        for argv in (["watch_steps.py"], ["watch_steps.py", "x"], ["watch_steps.py", "look", "x"]):
            with contextlib.redirect_stdout(io.StringIO()) as out:
                self.assertEqual(watch_steps.main(argv), 2)
            self.assertIn("steps: look", out.getvalue())


if __name__ == "__main__":
    unittest.main()
