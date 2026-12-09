#!/usr/bin/env python3
"""Counts design/reference/INVENTORY.md's families and states, by lane and by status (ADR-037).

  python3 tools/ci/inventory_counts.py [path]

The inventory once kept these counts in a paragraph that both the app and the web lanes rewrote,
so their PRs conflicted there. Counting replaces the paragraph: nobody writes the counts by hand,
and a lane that wants them (the app lane's design line in its journal file) runs this.

It reads the "## States" section: each family is a "### <id> · <name>" heading, followed by a line
naming its lane ("· app lane ·" or "· web lane ·"), then a table whose rows are the family's states,
with a Status column. A group without an id (the pages the specs imply) has a Lane column instead. Exit 0 with the counts printed; 1 when a family names no lane
or a row has no status, each printed.

Tests: python3 tools/ci/inventory_counts_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import collections
import re
import sys

INVENTORY = "design/reference/INVENTORY.md"
FAMILY = re.compile(r"^### ([A-Z]\d{2}) · ")
LANE = re.compile(r"· (app|web) lane ·")


def cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def count(text):
    """(families by lane, states by lane, statuses by lane, problems)."""
    families, states = collections.Counter(), collections.Counter()
    statuses = collections.defaultdict(collections.Counter)
    problems = []
    in_states, group, lane, header = False, None, None, None
    for line in text.splitlines():
        if line.startswith("## "):
            if in_states and group and lane is None:
                problems.append(f"{group}: its family names no lane")
            in_states, group, header = line.strip() == "## States", None, None
            continue
        if not in_states:
            continue
        if line.startswith("### "):
            if group and lane is None:
                problems.append(f"{group}: its family names no lane")
            match = FAMILY.match(line)
            group, lane, header = line[4:].strip(), None, None
            if not match:
                lane = "rows"  # a group without an id: each row names its lane
            continue
        if group and lane is None and line.strip() and not line.startswith("|"):
            found = LANE.search(line)
            if found:
                lane = found.group(1)
                families[lane] += 1
            continue
        if not group or not line.startswith("|") or set(line.strip()) <= set("|-: "):
            continue
        row = cells(line)
        if row[0] == "State":
            header = row
            continue
        if header is None or "Status" not in header:
            problems.append(f"{group}: {row[0]!r} sits in a table with no Status column")
            continue
        row_lane = lane
        if "Lane" in header:
            row_lane = row[header.index("Lane")] if len(row) > header.index("Lane") else ""
        if row_lane not in ("app", "web"):
            problems.append(f"{group}: {row[0]!r} names no lane (app or web)")
            continue
        column = header.index("Status")
        status = row[column] if len(row) > column else ""
        if not status:
            problems.append(f"{row[0]!r} has no status")
            continue
        states[row_lane] += 1
        statuses[row_lane][status] += 1
    if group and lane is None:
        problems.append(f"{group}: its family names no lane")
    return families, states, statuses, problems


def report(families, states, statuses):
    total = collections.Counter()
    for lane in statuses:
        total.update(statuses[lane])
    lines = [f"{sum(families.values())} families and {sum(states.values())} states "
             f"({states['app']} app, {states['web']} web)"]
    lines.append("All: " + ", ".join(f"{n} {s}" for s, n in sorted(total.items(), key=lambda kv: (-kv[1], kv[0]))))
    for lane in ("app", "web"):
        lines.append(f"{lane}: " + ", ".join(
            f"{n} {s}" for s, n in sorted(statuses[lane].items(), key=lambda kv: (-kv[1], kv[0]))))
    return "\n".join(lines)


def main(argv):
    path = argv[1] if len(argv) > 1 else INVENTORY
    try:
        with open(path, encoding="utf-8") as f:
            text = f.read()
    except OSError as error:
        print(f"inventory: {error}", file=sys.stderr)
        return 1
    families, states, statuses, problems = count(text)
    print(report(families, states, statuses))
    for problem in problems:
        print(f"inventory: {problem}", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
