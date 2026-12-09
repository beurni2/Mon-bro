#!/usr/bin/env python3
"""Moves a branch's journal entries out of the hub after main brought the lanes' layout (ADR-037).

  git merge --no-commit origin/main
  python3 tools/ci/journal_port.py
  # then rewrite docs/journal/<lane>.md (state, audit rows, PR row) from what it printed,
  # `git add -A` and commit the merge

For a branch that started before the split. It reads the three versions git keeps during the
conflict: the merge base's hub (stage 1), the branch's (stage 2) and main's (stage 3); without a
conflict, the same three from HEAD, MERGE_HEAD and their merge base. Every log
entry the branch added to the hub becomes its own file in docs/journal/log/<lane>/, unchanged,
named after its heading (YYYY-MM-DD-HHMM-<branch>.md). The hub becomes main's, untouched. The
branch's own state block, PR rows and audit rows in the hub aren't moved, since they now live in
the lane's file in another shape: the script prints them, for you to carry into
docs/journal/<lane>.md by hand. tools/ci/journal_check.py --branch accepts the moved entries,
because their text doesn't change.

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


def changed_lines(base, ours, title):
    """Lines of one hub section that the branch added or changed."""
    before = {line for line, _ in jc.section(base, title)}
    return [line for line, _ in jc.section(ours, title) if line.strip() and line not in before]


def main():
    base, ours, theirs = versions()
    if ours is None or theirs is None:
        print("journal_port: no merge of main in progress (run it after `git merge --no-commit "
              "origin/main`)", file=sys.stderr)
        return 1
    known = {jc.entry_key(h, b) for h, b in jc.entries(base)} if base else set()
    known |= {jc.entry_key(h, b) for h, b in jc.entries(theirs)}
    taken, moved = set(), []
    for heading, body in jc.entries(ours):
        if jc.entry_key(heading, body) in known or " · handoff · " in heading:
            continue
        name = file_name(heading, taken)
        if name is None:
            print(f"journal_port: can't name a file for {heading!r}; move it by hand", file=sys.stderr)
            continue
        os.makedirs(os.path.dirname(name), exist_ok=True)
        with open(name, "w", encoding="utf-8") as f:
            f.write(entry_text(heading, body))
        moved.append(name)
    with open(jc.JOURNAL, "w", encoding="utf-8") as f:
        f.write(theirs)
    if not moved:
        print("journal_port: the branch added no entry to the hub; the hub is main's now", file=sys.stderr)
        return 1
    print("Moved, unchanged:")
    for name in moved:
        print("  " + name)
    for title in ("## 1. State of the project", "## 2. Audit map",
                  "## 4. Pull requests, gates and evidence"):
        lines = changed_lines(base or "", ours, title)
        if lines:
            print(f"\nThe branch's lines in the hub's {title!r}, to carry into docs/journal/<lane>.md:")
            for line in lines:
                print("  " + line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
