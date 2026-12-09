#!/usr/bin/env python3
"""Moves a branch's journal entries out of the hub after main brought the lanes' layout (ADR-037).

  git merge --no-commit origin/main
  python3 tools/ci/journal_port.py
  # then rewrite docs/journal/<lane>.md (state, audit rows, PR row) from what it printed,
  # `git add -A` and commit the merge

For a branch that started before the split. It reads the three versions git keeps during the
conflict: the merge base's hub (stage 1), the branch's (stage 2) and main's (stage 3); without a
conflict, the same three from HEAD, MERGE_HEAD and their merge base. Every log entry the branch
added to the hub becomes its own file in docs/journal/log/<lane>/, unchanged, named after its
heading (YYYY-MM-DD-HHMM-<branch>.md). The hub becomes main's, untouched. The branch's own lines
elsewhere in the hub (state block, PR rows, audit rows, section 0) aren't moved, since they now
live in the lane's file in another shape: the script prints them, for you to carry into
docs/journal/<lane>.md by hand (section 0 or 5 lines into your state, under "For the
orientation"). tools/ci/journal_check.py --branch accepts the moved entries, because their text
doesn't change. An entry whose heading can't name a file stops it before anything changes.

Exit 0 when it moved the entries, 1 when there is nothing to port or a stage is missing.

Tests: python3 tools/ci/journal_check_test.py (SplitMigrationTest)
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import journal_check as jc  # noqa: E402

HEADING_PARTS = re.compile(r"^#### (\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}) UTC · (shared|api|app|web) · (\S+) · ")


def show(spec):
    result = subprocess.run(["git", "show", spec], capture_output=True, text=True)
    return result.stdout if result.returncode == 0 else None


def versions():
    """The hub at the merge base, on the branch and on main, during the merge of main."""
    ours, theirs = show(f":2:{jc.JOURNAL}"), show(f":3:{jc.JOURNAL}")
    if ours is not None and theirs is not None:
        return show(f":1:{jc.JOURNAL}"), ours, theirs
    base = subprocess.run(["git", "merge-base", "HEAD", "MERGE_HEAD"], capture_output=True, text=True)
    if base.returncode != 0:
        return None, None, None
    return (show(f"{base.stdout.strip()}:{jc.JOURNAL}"), show(f"HEAD:{jc.JOURNAL}"),
            show(f"MERGE_HEAD:{jc.JOURNAL}"))


def entry_text(heading, body):
    lines = [heading] + [line for line, _ in body]
    while lines and not lines[-1].strip():
        lines.pop()
    return "\n".join(lines) + "\n"


def file_name(heading, taken):
    match = HEADING_PARTS.match(heading)
    if not match:
        return None
    day, hour, minute, lane, branch = match.groups()
    slug = re.sub(r"[^A-Za-z0-9._-]", "-", branch)
    base = f"{jc.LOG_DIR}/{lane}/{day}-{hour}{minute}-{slug}"
    name, n = base + ".md", 2
    while name in taken or os.path.exists(name):
        name, n = f"{base}-{n}.md", n + 1
    taken.add(name)
    return name


def changed_lines(base, ours):
    """The hub's lines outside the log that the branch added or changed, by section."""
    found = []
    titles = [line for line, fenced in jc.scan(ours) if not fenced and line.startswith("## ")]
    for title in titles:
        if title == "## 3. Log":
            continue
        before = {line for line, _ in jc.section(base, title)}
        lines = [line for line, _ in jc.section(ours, title) if line.strip() and line not in before]
        if lines:
            found.append((title, lines))
    return found


def report(base, ours):
    for title, lines in changed_lines(base or "", ours):
        print(f"\nThe branch's lines in the hub's {title!r}: carry them into docs/journal/<lane>.md "
              "(state, audit rows, PR row), or, for section 0 or 5, into your state under \"For the "
              "orientation\":")
        for line in lines:
            print("  " + line)


def main():
    top = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True)
    if top.returncode != 0:
        print("journal_port: not in a git repository", file=sys.stderr)
        return 1
    os.chdir(top.stdout.strip())
    base, ours, theirs = versions()
    if ours is None or theirs is None:
        print("journal_port: no merge of main in progress (run it after `git merge --no-commit "
              "origin/main`)", file=sys.stderr)
        return 1
    known = {jc.entry_key(h, b) for h, b in jc.entries(base)} if base else set()
    known |= {jc.entry_key(h, b) for h, b in jc.entries(theirs)}
    taken, planned, unnamed = set(), [], []
    for heading, body in jc.entries(ours):
        if jc.entry_key(heading, body) in known or " · handoff · " in heading:
            continue
        name = file_name(heading, taken)
        if name is None:
            unnamed.append(heading)
        else:
            planned.append((name, entry_text(heading, body)))
    if unnamed:
        for heading in unnamed:
            print(f"journal_port: can't name a file for {heading!r} (its heading doesn't follow the "
                  "template); fix it in the hub, then run this again. Nothing was changed.",
                  file=sys.stderr)
        return 1
    report(base, ours)
    for name, text in planned:
        os.makedirs(os.path.dirname(name), exist_ok=True)
        with open(name, "w", encoding="utf-8") as f:
            f.write(text)
    with open(jc.JOURNAL, "w", encoding="utf-8") as f:
        f.write(theirs)
    if not planned:
        print("\njournal_port: the branch added no entry to the hub; the hub is main's now", file=sys.stderr)
        return 1
    print("\nMoved, unchanged:")
    for name, _ in planned:
        print("  " + name)
    return 0


if __name__ == "__main__":
    sys.exit(main())
