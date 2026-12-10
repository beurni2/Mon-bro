#!/usr/bin/env python3
"""Guard 3 (ADR-037): no ADR, FQ or limitation is written twice in the three shared logs.

  python3 tools/ci/log_numbers.py [root]

docs/DECISIONS.md, docs/QUESTIONS.md and docs/LIMITATIONS.md merge by union (.gitattributes,
ADR-037): when two lanes' branches both add an item at the end, a local `git merge origin/main`
keeps both sides' lines instead of conflicting. That is the point, but it also keeps both sides of
a line two branches changed, silently. This guard finds what it can read of that:

- docs/DECISIONS.md: each ADR heading (`## ADR-043 · …`) once, and in each ADR at most one
  `Context:`, `Decision:`, `Alternatives:`, `Consequences:` and `Links:` line;
- docs/QUESTIONS.md: each FQ entry (`- **FQ51. …**`, in the first column) once, Decided and Open
  together, and in each entry at most one `**Default:**`, `Needed by` and `Decided by the founder`
  line;
- docs/LIMITATIONS.md: each row's Limit cell once, and every row as many cells as its header. Its
  rows have no number; a row whose Status two branches changed comes back as two rows with one
  limit.

So two branches taking one number, or both changing one heading, entry line, field line or Status,
fail here. Other lines kept twice don't: a line inside a field's text, or a row whose Limit one
branch changed while another changed its Status. Reading `git diff HEAD^1` of the three logs after
each merge of main (docs/GITHUB.md) stays the rule; this is its backstop.

Lines inside fenced code blocks don't count (DECISIONS.md's format shows `## ADR-001` in one); a
fence left open is an error. Numbers compare as numbers, so ADR-43 and ADR-043 are the same ADR.
`root` defaults to the current directory, which the guards step runs from (the repository's root).
The guards step runs this off main only, with the other guards; on main and on every branch, the
tools job's log_numbers_test.py (test_the_repository_s_logs_pass) reads the real logs too.

Exit 0 when each appears once, 1 when one repeats (each printed with its lines), 2 when a log
can't be read: missing, a fence left open, no Limit column, or a row whose cells don't match it.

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
ANY_HEADING = re.compile(r"^#{1,6}\s")
ADR_FIELDS = {name: re.compile(r"^%s:" % name)
              for name in ("Context", "Decision", "Alternatives", "Consequences", "Links")}
FQ_ENTRY = re.compile(r"^[-*]\s+\*\*FQ0*(\d+)\b")
FQ_FIELDS = {"Default": re.compile(r"^\s+[-*]\s+\*\*Default\b"),
             "Needed by": re.compile(r"^\s+[-*]\s+Needed by\b"),
             "Decided by the founder": re.compile(r"^\s+[-*]\s+Decided by the founder\b")}
FENCE = re.compile(r"^\s*(`{3,}|~{3,})")
SEPARATOR = re.compile(r"^\|[\s:|-]+\|?\s*$")
CELL_BORDER = re.compile(r"(?<!\\)\|")


class Unreadable(Exception):
    pass


def outside_fences(text):
    """Yields (line number, line) for each line outside a fenced code block. A fence closes only on
    the same character, at least as many; one still open at the end raises Unreadable."""
    fence = None
    for number, line in enumerate(text.splitlines(), start=1):
        mark = FENCE.match(line)
        if mark and fence is None:
            fence = (mark.group(1), number)
            continue
        if mark and mark.group(1)[0] == fence[0][0] and len(mark.group(1)) >= len(fence[0]):
            fence = None
            continue
        if fence is None:
            yield number, line
    if fence is not None:
        raise Unreadable(f"the fence at line {fence[1]} is never closed")


def items(text, entry):
    """Maps each number the entry pattern finds to its copies, each (its line, its own lines): the
    (line number, line) pairs after it, up to the next entry or heading."""
    found, current = {}, None
    for number, line in outside_fences(text):
        match = entry.match(line)
        if match:
            current = (number, [])
            found.setdefault(int(match.group(1)), []).append(current)
        elif ANY_HEADING.match(line):
            current = None
        elif current is not None:
            current[1].append((number, line))
    return found


def repeated(text, entry, fields, name):
    """Each number written twice, and each field written twice inside one item, as printable
    lines; with how many numbers the file holds."""
    problems = []
    found = items(text, entry)
    for key, copies in found.items():
        if len(copies) > 1:
            where = ", ".join(str(line) for line, _ in copies)
            problems.append(f"{name(key)} is written {len(copies)} times (lines {where})")
        for _, own in copies:
            for field, pattern in fields.items():
                at = [number for number, line in own if pattern.match(line)]
                if len(at) > 1:
                    where = ", ".join(str(number) for number in at)
                    problems.append(f"{name(key)} has {len(at)} {field} lines (lines {where})")
    return problems, len(found)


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


def limit_repeats(text):
    """Each Limit cell written twice, over every table in the file, as printable lines; with how
    many limits the file holds."""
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
            if len(row) != len(header):
                raise Unreadable(f"line {number} doesn't have its header's {len(header)} cells "
                                 f"(it has {len(row)})")
            found.setdefault(row[column], []).append(number)
    problems = []
    for limit, lines in found.items():
        if len(lines) > 1:
            where = ", ".join(str(line) for line in lines)
            problems.append(f"the limitation «{limit[:80]}» is written {len(lines)} times (lines {where})")
    return problems, len(found)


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
        (DECISIONS, "ADRs", lambda text: repeated(text, ADR_HEADING, ADR_FIELDS, lambda n: f"ADR-{n:03d}")),
        (QUESTIONS, "FQs", lambda text: repeated(text, FQ_ENTRY, FQ_FIELDS, lambda n: f"FQ{n}")),
        (LIMITATIONS, "limitations", limit_repeats),
    ]
    for path, kind, check in checks:
        try:
            found, counts[kind] = check(read(root, path))
        except Unreadable as error:
            raise Unreadable(f"{path}: {error}") from error
        problems += [f"{path}: {problem}" for problem in found]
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
              "changes into one line. Say so in the commit's journal entry.")
        return 1
    print("log numbers: passed: " + ", ".join(f"{n} {kind}" for kind, n in counts.items()) +
          ", each written once")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
