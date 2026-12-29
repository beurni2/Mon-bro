#!/usr/bin/env python3
"""What watch.yml runs, each time a `ci` run ends and when GitHub's timer starts it: asks Mon Bro's server whether what it
does by itself goes on (`GET /v1/health/work`; spec §33; docs/plans/stage-6-service-page.md; FQ152), and tells the
founder through GitHub when it doesn't.

  python3 tools/ci/watch_steps.py look

  look    asks the server, up to LOOKS times a minute apart, and stops at the first good answer. When none came, opens one
          issue assigned to the founder, whom GitHub then sends an e-mail, unless one is open already: a repair can take
          hours, and one e-mail is enough. When all is well and an issue is open, closes it, which sends the other e-mail.
          With TRIAL set to "true" (a run started by hand with « trial » ticked), it asks the server nothing and opens the
          issue as a trial, so that both e-mails are seen to come: the next run closes it.

The issue is public, like the repository: it says that something waits, or that the server doesn't answer, and where in
Studio to read what. It never says what, for whom or since when (T13); the server doesn't tell this script either. It's
locked, so that a stranger's words don't reach the founder's mailbox.

Only an issue that this workflow opened counts: it carries LABEL, which GitHub takes from nobody without a role in the
repository, and its author is GitHub's own robot. Anybody can open an issue in a public repository, and one of theirs
neither keeps a warning from being sent nor is closed by this script.

A run that fails also e-mails somebody, each time: for the timer's, whoever last changed its hours, and for the others
whoever started them or pushed what `ci` ran on. All are the founder, whose account signs the merges and the lanes'
pushes. So whatever the server says ends in the one issue, and only GitHub's own trouble fails the run.

Every request goes through deploy_dev_steps.Http, which follows no redirect and has a timeout. The tests replace it and
the sleep with fakes. The job's token goes to GitHub alone, never to the server, and is never printed.

Tests: python3 tools/ci/watch_steps_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import http.client
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from deploy_dev_steps import GITHUB_API, REPOSITORY, Http, json_of  # noqa: E402

SERVER = "monbro-api-dev.fly.dev"
STUDIO_PAGE = "https://monbro-studio-dev.fly.dev/reglages/ia/service"
USER_AGENT = "watch"
# A deploy can leave the server without an answer for some seconds, never for two minutes.
LOOKS, LOOK_SECONDS = 3, 60
AGAIN_SECONDS = 10
GITHUB_TRIES = 3

FOUNDER = "beurni2"
LABEL = "mon-bro-waits"
ROBOT = "github-actions[bot]"
LABELS = f"/repos/{REPOSITORY}/labels"
ISSUES = f"/repos/{REPOSITORY}/issues"

LATE, SILENT, TRIAL = "late", "silent", "trial"
TITLES = {
    LATE: "Mon Bro has fallen behind on the test server",
    SILENT: "Mon Bro's test server doesn't answer as it should",
    TRIAL: "A trial: Mon Bro has NOT fallen behind",
}
LEAVE_IT = "Please don't write here and don't reply to the e-mail: this page is public."
CLOSES = f"Leave it open: GitHub closes it by itself, and e-mails you, once all is well again. {LEAVE_IT}\n"
BODIES = {
    LATE: "Something that Mon Bro does by itself has waited for more than half an hour.\n\n"
          f"[« Travail automatique » in Studio]({STUDIO_PAGE}) says what waits. If nothing has moved an hour from now, "
          f"tell Claude in the project.\n\n{CLOSES}",
    SILENT: "The app, Studio and the public pages may not reach Mon Bro's server.\n\n"
            f"If it lasts more than an hour, tell Claude in the project.\n\n{CLOSES}",
    TRIAL: "This is how GitHub will tell you when Mon Bro falls behind. There is nothing to do.\n\n"
           "The next check closes this page, and GitHub e-mails you that too. "
           f"{LEAVE_IT}\n",
}


class Steps:
    def __init__(self, environ=None, http=None, sleep=time.sleep):
        self.environ = os.environ if environ is None else environ
        self.http = http or Http()
        self.sleep = sleep
        self.token = ""

    def look(self):
        self.token = self.environ.get("GITHUB_TOKEN", "")
        if not self.token:
            print("watch: look has no GITHUB_TOKEN: its step gives it the job's token")
            return 1
        trouble = TRIAL if self.environ.get("TRIAL") == "true" else self.trouble()
        said, issue = self.open_issue()
        if not said:
            return 1
        if issue is None:
            return self.open(trouble) if trouble else 0
        if trouble is None:
            return self.close(issue["number"], "all is well again")
        # A trial left open says that there's nothing to do: it mustn't stand for real trouble.
        if trouble != TRIAL and issue.get("title") == TITLES[TRIAL]:
            return self.close(issue["number"], "a trial gives way to real trouble") or self.open(trouble)
        print(f"watch: issue {issue['number']} is open already, so nobody is told again")
        return 0

    def server(self, path):
        """The status of the server's answer to a GET, or None when none came."""
        try:
            status = self.http.request("GET", SERVER, path, {"user-agent": USER_AGENT}).status
        except (OSError, http.client.HTTPException) as error:
            print(f"watch: {path}: no answer ({type(error).__name__})")
            return None
        print(f"watch: {path}: HTTP {status}")
        return status

    def trouble(self):
        """None when all is well, else LATE or SILENT."""
        seen = []
        for look in range(1, LOOKS + 1):
            seen.append(self.server("/v1/health/work"))
            if seen[-1] == 200:
                return None
            if look < LOOKS:
                self.sleep(LOOK_SECONDS)
        # The server says « late » with a 503, and answers 503 to both questions when its database doesn't answer.
        return LATE if 503 in seen and self.alive() else SILENT

    def alive(self):
        if self.server("/v1/health") == 200:
            return True
        self.sleep(AGAIN_SECONDS)
        return self.server("/v1/health") == 200

    def github(self, method, path, body=None, tries=1):
        """GitHub's answer: its status and its JSON, or (None, None) after `tries` times without one."""
        headers = {"accept": "application/vnd.github+json", "authorization": f"Bearer {self.token}",
                   "x-github-api-version": "2022-11-28", "user-agent": USER_AGENT}
        sent = None if body is None else json.dumps(body).encode()
        for attempt in range(1, tries + 1):
            try:
                answer = self.http.request(method, GITHUB_API, path, headers, sent)
            except (OSError, http.client.HTTPException) as error:
                print(f"watch: {method} {path}: GitHub gave no answer ({type(error).__name__})")
            else:
                if answer.status < 300:
                    return answer.status, json_of(answer)
                print(f"watch: {method} {path}: GitHub answered HTTP {answer.status}")
                if answer.status < 500:
                    return answer.status, None
            if attempt < tries:
                self.sleep(AGAIN_SECONDS)
        return None, None

    def open_issue(self):
        """Whether GitHub said, and the open issue this workflow opened, or None."""
        _, listed = self.github("GET", f"{ISSUES}?state=open&labels={LABEL}&per_page=100", tries=GITHUB_TRIES)
        if not isinstance(listed, list):
            print("watch: GitHub gave no list of issues")
            return False, None
        for issue in listed:
            if isinstance(issue, dict) and isinstance(issue.get("user"), dict) and issue["user"].get("login") == ROBOT \
                    and "pull_request" not in issue and isinstance(issue.get("number"), int):
                return True, issue
        return True, None

    def open(self, trouble):
        # An issue without its label would never be found again: another would open at each look, and none would close.
        # So the label is made first; GitHub answers 422 when it's there.
        status, _ = self.github("POST", LABELS, {"name": LABEL, "color": "B3261E",
                                                 "description": "Opened and closed by the watch workflow"},
                                tries=GITHUB_TRIES)
        if status not in (201, 422):
            return 1
        # Once: a second try could open a second issue when only the answer was lost. The next run sees whether
        # there is one.
        _, made = self.github("POST", ISSUES, {"title": TITLES[trouble], "body": BODIES[trouble],
                                               "assignees": [FOUNDER], "labels": [LABEL]})
        if not isinstance(made, dict) or not isinstance(made.get("number"), int):
            return 1
        number = made["number"]
        print(f"watch: issue {number} tells the founder: {trouble}")
        self.github("PUT", f"{ISSUES}/{number}/lock", tries=GITHUB_TRIES)
        return 0

    def close(self, number, why):
        status, _ = self.github("PATCH", f"{ISSUES}/{number}", {"state": "closed", "state_reason": "completed"},
                                tries=GITHUB_TRIES)
        if status != 200:
            return 1
        print(f"watch: {why}: issue {number} is closed")
        return 0


STEPS = {"look": Steps.look}


def main(argv):
    if len(argv) != 2 or argv[1] not in STEPS:
        print(f"usage: watch_steps.py <step>; steps: {', '.join(STEPS)}")
        return 2
    return STEPS[argv[1]](Steps())


if __name__ == "__main__":
    sys.exit(main(sys.argv))
