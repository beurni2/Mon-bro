#!/usr/bin/env python3
"""Guard 3 (ADR-037): no ADR, FQ or limitation is written twice in the three shared logs.

  python3 tools/ci/log_numbers.py [root]

docs/DECISIONS.md, docs/QUESTIONS.md and docs/LIMITATIONS.md merge by union (.gitattributes,
ADR-037): when two lanes' branches both add an item at the end, a local `git merge origin/main`
keeps both sides' lines instead of conflicting. That is the point, but it also keeps both sides
when two branches take the same number, or when each changes the same item differently: both
versions stay, one after the other, and no other check notices. This one does:

- docs/DECISIONS.md: each ADR heading (`## ADR-043 · …`) once;
- docs/QUESTIONS.md: each FQ entry (`- **FQ51. …**`) once, Decided and Open together;
- docs/LIMITATIONS.md: each row's Limit cell once. Its rows have no number, and a row two branches
  changed comes back as two rows with the same limit.

Lines inside fenced code blocks don't count (DECISIONS.md's format shows `## ADR-001` in one).
Numbers compare as numbers, so ADR-43 and ADR-043 are the same ADR. `root` defaults to the current
directory, which the guards step runs from (the repository's root).

Exit 0 when each appears once, 1 when one repeats (each printed with its lines), 2 when a log is
missing or its table has no Limit column.

Tests: python3 tools/ci/log_numbers_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import os
import re
import sys

DECISIONS = "docs/DECISIONS.md"
QUESTIONS = "docs/QUESTIONS.md"
LIMITATIONS = "docs/LIMITATIONS.md"

ADR_HEADING = re.compile(r"^#{1,6}\s*ADR-0*(\d+)\b")
FQ_ENTRY = re.compile(r"^\s*[-*]\s+\*\*FQ0*(\d+)\b")
FENCE = re.compile(r"^\s*(```|~~~)")
SEPARATOR = re.compile(r"^\|[\s:|-]+\|?\s*$")
CELL_BORDER = re.compile(r"(?<!\\)\|")


class Unreadable(Exception):
    pass


def outside_fences(text):
    """Yields (line number, line) for each line outside a fenced code block."""
    fenced = False
    for number, line in enumerate(text.splitlines(), start=1):
        if FENCE.match(line):
            fenced = not fenced
            continue
        if not fenced:
            yield number, line


def numbered(text, pattern):
    """Maps each number the pattern finds to the lines it's on."""
    found = {}
    for number, line in outside_fences(text):
        match = pattern.match(line)
        if match:
            found.setdefault(int(match.group(1)), []).append(number)
    return found


def cells(line):
    inner = line.strip()
    inner = inner[1:] if inner.startswith("|") else inner
    inner = inner[:-1] if inner.endswith("|") and not inner.endswith("\\|") else inner
    return [" ".join(cell.split()) for cell in CELL_BORDER.split(inner)]


def tables(text):
    """Yields each table as a list of (line number, line), its header first."""
    table = []
    for number, line in outside_fences(text):
        if line.lstrip().startswith("|"):
            table.append((number, line))
            continue
        if table:
            yield table
        table = []
    if table:
        yield table


def limits(text):
    """Maps each row's Limit cell to the lines it's on, over every table in the file."""
    found = {}
    for table in tables(text):
        header = cells(table[0][1])
        if "Limit" not in header:
            raise Unreadable(f"the table at line {table[0][0]} has no Limit column")
        column = header.index("Limit")
        for number, line in table[1:]:
            if SEPARATOR.match(line.strip()):
                continue
            row = cells(line)
            if column >= len(row):
                raise Unreadable(f"line {number} has no Limit cell")
            found.setdefault(row[column], []).append(number)
    return found


def read(root, path):
    try:
        with open(os.path.join(root, path), encoding="utf-8") as handle:
            return handle.read()
    except OSError as error:
        raise Unreadable(f"can't read it ({error.strerror})") from error


def repeats(root):
    """Returns (problems, counts): each repeat as a printable line, and how many items each log
    holds. Raises Unreadable naming the log that can't be read."""
    problems, counts = [], {}
    checks = [
        (DECISIONS, "ADRs", lambda text: numbered(text, ADR_HEADING), lambda n: f"ADR-{n:03d}"),
        (QUESTIONS, "FQs", lambda text: numbered(text, FQ_ENTRY), lambda n: f"FQ{n}"),
        (LIMITATIONS, "limitations", limits, lambda limit: f"the limitation «{limit[:80]}»"),
    ]
    for path, kind, find, name in checks:
        try:
            found = find(read(root, path))
        except Unreadable as error:
            raise Unreadable(f"{path}: {error}") from error
        counts[kind] = len(found)
        for key, lines in found.items():
            if len(lines) > 1:
                where = ", ".join(str(line) for line in lines)
                problems.append(f"{path}: {name(key)} is written {len(lines)} times (lines {where})")
    return problems, counts


def main(argv):
    root = argv[1] if len(argv) > 1 else "."
    try:
        problems, counts = repeats(root)
    except Unreadable as error:
        print(f"log numbers: {error}")
        return 2
    for problem in problems:
        print(f"log numbers: {problem}")
    if problems:
        print("log numbers: a union merge (ADR-037) kept two branches' versions. Keep one: if two "
              "branches took the same number, give the later one the next free number from the "
              "coordinator and change its references; if both changed one item, merge their "
              "changes into one. Say so in the commit's journal entry.")
        return 1
    print("log numbers: passed: " + ", ".join(f"{n} {kind}" for kind, n in counts.items()) +
          ", each written once")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
