#!/usr/bin/env python3
"""Checks docs/JOURNAL.md (CLAUDE.md, "The journal"; the rules at the top of the journal).

  python3 tools/ci/journal_check.py --branch
      The `ci` guard. It compares the branch with the point where it left main (its merge base
      with origin/main). It counts the branch's own commits: not merges, not commits made on
      GitHub's website (the founder's uploads and edits), and not commits whose entries are
      already on main (an earlier branch that main took in as a squash merge). It fails unless:
        1. docs/JOURNAL.md changed;
        2. the log gained at least one entry per counted commit (the handoff's entry doesn't
           count);
        3. every new entry has a well-formed heading and all six fields, each filled in;
        4. no commit changed or removed a line of the log that was there before it, and every
           line of main's log is still there: the log is append-only;
        5. every audit-map row is still there;
        6. the "Updated" line changed in the state block of each lane that added entries
           (shared: 1.1, api: 1.2, app: 1.3, web: 1.4).
      It needs the whole history (fetch-depth: 0). A blobless checkout (filter: blob:none)
      fetches each older journal on demand, and fails if a fetch fails. A branch with no
      counted commits passes.

  python3 tools/ci/journal_check.py --all
      Checks the journal as it is: its sections, and every entry's heading and fields. For
      audits, and for a check before pushing.

The lanes' layout (ADR-037). Once docs/journal/ exists, the journal is several files, so that no
two lanes ever edit the same one:
  - docs/JOURNAL.md, the hub: the rules, section 0, and the history up to the split (the old
    state, audit map, log and PR tables), frozen;
  - docs/journal/<lane>.md for shared, api, app and web: the lane's state ("## 1. State", whose
    first "**Updated:**" line is rewritten at every commit), its audit rows ("## 2. Audit map")
    and its PR table ("## 4. Pull requests");
  - docs/journal/log/<lane>/YYYY-MM-DD-HHMM-<branch>.md: one log entry per file, its heading's
    lane the folder's and its date and time the file name's. A file never changes once written.
  In this layout, --branch checks the same six rules over all these files: a branch adds entry
  files (never entries in the hub), changes or deletes no entry file, keeps every line of the
  hub's log and every audit row of every file, and rewrites the "Updated" line of each lane file
  whose lane added entries. An entry a branch wrote into the hub before the split may move into
  its own file (tools/ci/journal_port.py), unchanged. --all checks every file.

Exit 0 when the journal passes, 1 when it doesn't (each problem is printed), 2 on bad usage.

Tests: python3 tools/ci/journal_check_test.py
CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import collections
import os
import re
import subprocess
import sys

JOURNAL = "docs/JOURNAL.md"
SECTIONS = ["## 0. Orientation", "## 1. State of the project", "## 2. Audit map", "## 3. Log",
            "## 4. Pull requests, gates and evidence", "## 5. How to audit this project"]
FIELDS = ["Did", "Why", "Verified", "Not verified", "Decisions and questions", "Next"]
HEADING = re.compile(r"^#### \d{4}-\d{2}-\d{2}(?: \d{2}:\d{2} UTC)? · (shared|api|app|web|handoff)"
                     r" · \S+ · PR (?:#\d+|none)$")
FIELD_LINE = re.compile(r"^\*\*(" + "|".join(re.escape(f) for f in FIELDS) + r"):\*\*(.*)$")
FENCE = re.compile(r"^\s*```")
ROW_KEY = re.compile(r"^(T\d+|A\d{2}|P\d{2}|F\d{2}|UX\d{2}|AI-\d{2}|CAT-\d{2}"
                     r"|spec §\d+(?:\.\d+)?|ux §\d+|ai §\d+(?:\.\d+)?|cat §\d+(?:\.\d+)?)\b")
LANE_BLOCKS = {"shared": "### 1.1", "api": "### 1.2", "app": "### 1.3", "web": "### 1.4"}
WEB_COMMITTER = "noreply@github.com"  # commits made on GitHub's website
JOURNAL_DIR = "docs/journal"
LOG_DIR = JOURNAL_DIR + "/log"
LANES = ("shared", "api", "app", "web")
LANE_FILE = JOURNAL_DIR + "/{}.md"
LANE_SECTIONS = ["## 1. State", "## 2. Audit map", "## 4. Pull requests"]
ENTRY_PATH = re.compile(r"^" + re.escape(LOG_DIR) + r"/(shared|api|app|web)/"
                        r"(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})-[A-Za-z0-9._-]+\.md$")


def git(*args):
    result = subprocess.run(["git", *args], capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError("git " + " ".join(args) + " failed: " + result.stderr.strip())
    return result.stdout


def journal_at(rev):
    """The journal's text at a revision, or None where it doesn't exist. Whether it exists comes
    from the trees alone, so a journal that can't be read (a blobless checkout whose fetch on
    demand failed) raises, and main() reports it: it is never taken for an absent journal."""
    if subprocess.run(["git", "rev-parse", "--verify", "-q", f"{rev}:{JOURNAL}"],
                      capture_output=True).returncode != 0:
        return None
    return git("show", f"{rev}:{JOURNAL}")


def scan(text):
    """The text's lines, each with whether it sits inside a fenced code block (fences included)."""
    lines, fenced = [], False
    for line in text.splitlines():
        line = line.rstrip()
        if FENCE.match(line):
            lines.append((line, True))
            fenced = not fenced
        else:
            lines.append((line, fenced))
    return lines


def section(text, title):
    """The (line, fenced) pairs of one `## ` section, without its heading; [] if it's missing."""
    lines = scan(text)
    for i, (line, fenced) in enumerate(lines):
        if not fenced and (line == title or line.startswith(title + " ")):
            body = []
            for later, later_fenced in lines[i + 1:]:
                if not later_fenced and later.startswith("## "):
                    break
                body.append((later, later_fenced))
            return body
    return []


def log_history(text):
    """The log's entries as plain lines: from its first lane section on, code blocks included."""
    if text is None:
        return []
    lines = section(text, "## 3. Log")
    for i, (line, fenced) in enumerate(lines):
        if not fenced and line.startswith("### "):
            return [line for line, _ in lines[i:]]
    return []


def entries(text):
    """The log's entries as (heading, [(line, fenced)]), in the order they appear."""
    if text is None:
        return []
    found, current, started = [], None, False
    for line, fenced in section(text, "## 3. Log"):
        if not fenced and line.startswith("### "):
            started, current = True, None  # a lane's section starts; the intro is over
        elif not started:
            continue
        elif not fenced and line.startswith("#### "):
            current = (line, [])
            found.append(current)
        elif current is not None:
            current[1].append((line, fenced))
    return found


def headings(text, include_handoff=True):
    return collections.Counter(h for h, _ in entries(text)
                               if include_handoff or " · handoff · " not in h)


def lane_of(heading):
    match = HEADING.match(heading)
    return match.group(1) if match else None


def entry_problems(heading, body):
    problems = []
    if not HEADING.match(heading) or (lane_of(heading) != "handoff" and " UTC · " not in heading):
        problems.append(f"{heading!r}: the heading doesn't follow the template "
                        "(#### YYYY-MM-DD HH:MM UTC · lane · branch · PR #n or PR none)")
    content = collections.OrderedDict()
    current = None
    for line, fenced in body:
        match = None if fenced else FIELD_LINE.match(line)
        if match:
            current = match.group(1)
            content[current] = match.group(2).strip()
        elif current is not None and line.strip():
            content[current] += " " + line.strip()
    for field in FIELDS:
        if field not in content:
            problems.append(f"{heading!r}: the field **{field}:** is missing")
        elif not content[field]:
            problems.append(f"{heading!r}: the field **{field}:** is empty (write \"None\" if it has nothing)")
    return problems


def audit_rows(text):
    """The key of every audit-map row: T1, A01, P01, F01, UX01, AI-01, CAT-01, spec §12, spec §10.3,
    ux §11, ai §7.2, cat §8.1, or else the whole first cell."""
    keys = []
    for line, fenced in section(text, "## 2. Audit map"):
        if fenced or not line.startswith("|") or set(line) <= set("|-: "):
            continue
        first = line.strip("|").split("|")[0].strip()
        if not first or first in ("Rule", "Requirement", "Test", "Scenario", "Section"):
            continue
        match = ROW_KEY.match(first)
        keys.append(match.group(1) if match else first)
    return keys


def updated_line(text, lane):
    """The first "Updated" line of a lane's state block, or None."""
    in_block = False
    for line, fenced in section(text, "## 1. State of the project"):
        if fenced:
            continue
        if line.startswith("### "):
            in_block = line.startswith(LANE_BLOCKS[lane])
        elif in_block and line.startswith("**Updated:**"):
            return line
    return None


def is_subsequence(old, new):
    remaining = iter(new)
    return all(any(line == candidate for candidate in remaining) for line in old)


def check_all(text):
    problems = []
    positions = []
    plain = [line for line, fenced in scan(text) if not fenced]
    for title in SECTIONS:
        if title in plain:
            positions.append(plain.index(title))
        else:
            problems.append(f"the section {title!r} is missing")
    if positions != sorted(positions):
        problems.append("the sections are out of order")
    for heading, body in entries(text):
        problems.extend(entry_problems(heading, body))
    return problems


def check_branch():
    if subprocess.run(["git", "rev-parse", "--verify", "-q", "origin/main"],
                      capture_output=True).returncode != 0:
        return ["origin/main is missing, so the journal can't be compared. Check out with fetch-depth: 0."]
    base = git("merge-base", "origin/main", "HEAD").strip()
    if split_layout("HEAD"):
        return check_split_branch(base)
    if split_layout(base):
        return [f"{JOURNAL_DIR}/ is on main but not on this branch: merge main in (ADR-037)"]
    base_text = journal_at(base)  # None on the first PR, which adds the journal
    on_main = headings(base_text)
    problems = []
    counted = []
    for line in git("log", "--no-merges", "--format=%H %ce", f"{base}..HEAD").splitlines():
        sha, _, committer = line.partition(" ")
        if not sha or committer == WEB_COMMITTER:
            continue
        after, before = journal_at(sha), journal_at(f"{sha}^1")
        added = headings(after, include_handoff=False) - headings(before, include_handoff=False)
        if added and all(on_main[h] >= n for h, n in added.items()):
            continue  # this commit's entries are on main already: a squash merge took it in
        counted.append(sha)
        if before is not None and not is_subsequence(log_history(before), log_history(after)):
            problems.append(f"commit {sha[:7]} changed or removed an earlier log line: the log is "
                            "append-only (correct a mistake with a new entry)")
    if not counted:
        return problems
    head_text = journal_at("HEAD")
    if head_text is None:
        return problems + [f"{JOURNAL} is missing"]
    if base_text == head_text:
        return problems + [f"{JOURNAL} has no change on this branch. Every commit writes its journal "
                           "entry (CLAUDE.md, \"The journal\")."]
    new = headings(head_text, include_handoff=False) - headings(base_text, include_handoff=False)
    if sum(new.values()) < len(counted):
        problems.append(f"the branch has {len(counted)} commit(s) of its own but its log gained "
                        f"{sum(new.values())} entr(ies): every commit adds one")
    for heading, body in entries(head_text):
        if new.get(heading, 0) > 0:
            problems.extend(entry_problems(heading, body))
    if base_text is not None:
        if not is_subsequence(log_history(base_text), log_history(head_text)):
            problems.append("a line of main's log was changed or removed: the log is append-only")
        missing = collections.Counter(audit_rows(base_text)) - collections.Counter(audit_rows(head_text))
        if missing:
            problems.append("audit-map rows were deleted: " + ", ".join(sorted(missing)))
    for lane in sorted({lane_of(h) for h in new} - {None, "handoff"}):
        head_line = updated_line(head_text, lane)
        base_line = updated_line(base_text, lane) if base_text is not None else None
        if head_line is None:
            problems.append(f"the {lane} block of section 1 has no \"**Updated:**\" line")
        elif head_line == base_line or "by the handoff" in head_line:
            problems.append(f"the {lane} block's \"Updated\" line didn't change: rewrite your block of "
                            "the state, and its line (**Updated:** YYYY-MM-DD HH:MM UTC, <branch>)")
    return problems


# ---------------------------------------------------------------------------------------------
# The lanes' layout (ADR-037)


def split_layout(rev):
    """Whether a revision has the lanes' layout: a docs/journal/ folder."""
    return subprocess.run(["git", "rev-parse", "--verify", "-q", f"{rev}:{JOURNAL_DIR}"],
                          capture_output=True).returncode == 0


def text_at(rev, path):
    if subprocess.run(["git", "rev-parse", "--verify", "-q", f"{rev}:{path}"],
                      capture_output=True).returncode != 0:
        return None
    return git("show", f"{rev}:{path}")


def texts_at(rev, paths):
    """The text of each path at a revision, all read by one git process: the log has over a thousand files."""
    if not paths:
        return {}
    asked = "".join(f"{rev}:{path}\n" for path in paths).encode()
    result = subprocess.run(["git", "cat-file", "--batch"], input=asked, capture_output=True)
    if result.returncode != 0:
        raise RuntimeError("git cat-file --batch failed: " + result.stderr.decode().strip())
    texts, at = {}, 0
    for path in paths:
        # "<object> blob <size>", its bytes, then a line's end; "<what was asked> missing" for one git can't find.
        end = result.stdout.index(b"\n", at)
        header = result.stdout[at:end].decode()
        if not re.fullmatch(r"[0-9a-f]+ blob [0-9]+", header):
            raise RuntimeError(f"git cat-file --batch didn't read {rev}:{path}: {header}")
        start, size = end + 1, int(header.rsplit(" ", 1)[1])
        texts[path] = result.stdout[start:start + size].decode()
        at = start + size + 1
    return texts


def entry_paths(rev):
    """Every path under docs/journal/log/ at a revision."""
    out = git("ls-tree", "-r", "--name-only", rev, "--", LOG_DIR + "/")
    return [p for p in out.splitlines() if p]


def file_entries(text):
    """The entries of one entry file, as (heading, [(line, fenced)])."""
    found, current = [], None
    for line, fenced in scan(text):
        if not fenced and line.startswith("#### "):
            current = (line, [])
            found.append(current)
        elif current is not None:
            current[1].append((line, fenced))
    return found


def entry_key(heading, body):
    """An entry as its heading and its text, trailing blank lines left out, to follow a move."""
    lines = [line for line, _ in body]
    while lines and not lines[-1].strip():
        lines.pop()
    return (heading, tuple(lines))


def entry_file_problems(path, text):
    problems = []
    match = ENTRY_PATH.match(path)
    if not match:
        return [f"{path}: an entry file is named {LOG_DIR}/<lane>/YYYY-MM-DD-HHMM-<branch>.md"]
    found = file_entries(text)
    if len(found) != 1:
        return [f"{path}: an entry file holds exactly one entry (#### heading), not {len(found)}"]
    heading, body = found[0]
    problems.extend(f"{path}: {p}" for p in entry_problems(heading, body))
    lane, day, hour, minute = match.groups()
    branch = heading.split(" · ")[2] if heading.count(" · ") >= 3 else ""
    slug = re.sub(r"[^A-Za-z0-9._-]", "-", branch)
    stem = path.rsplit("/", 1)[1][len("YYYY-MM-DD-HHMM-"):-len(".md")]
    if stem != slug and not re.fullmatch(re.escape(slug) + r"-\d+", stem):
        problems.append(f"{path}: the file name's branch isn't the heading's ({slug})")
    if lane_of(heading) != lane:
        problems.append(f"{path}: the heading's lane isn't the folder's ({lane})")
    elif not heading.startswith(f"#### {day} {hour}:{minute} UTC · "):
        problems.append(f"{path}: the heading's date and time aren't the file name's "
                        f"({day} {hour}:{minute} UTC)")
    if lane_of(heading) == "handoff":
        problems.append(f"{path}: the handoff's entry stays in {JOURNAL}")
    return problems


class Snapshot:
    """The journal's files at one revision, read once."""

    def __init__(self, rev):
        self.rev = rev
        self.hub = journal_at(rev)
        self.files = texts_at(rev, entry_paths(rev))
        self.lanes = {lane: text_at(rev, LANE_FILE.format(lane)) for lane in LANES}

    def hub_entries(self):
        return entries(self.hub)

    def all_entries(self):
        found = list(self.hub_entries())
        for text in self.files.values():
            found.extend(file_entries(text))
        return found

    def headings(self):
        return collections.Counter(h for h, _ in self.all_entries() if " · handoff · " not in h)

    def audit(self):
        rows = {JOURNAL: audit_rows(self.hub or "")}
        for lane, text in self.lanes.items():
            rows[LANE_FILE.format(lane)] = audit_rows(text or "")
        return rows


def hub_log_without(text, moved):
    """The hub's log lines, leaving out the entries whose keys are in `moved`."""
    if text is None:
        return []
    keep, skipping, started = [], False, False
    keys = {k[0]: k for k in moved}
    body_of = {h: b for h, b in entries(text)}
    for line, fenced in section(text, "## 3. Log"):
        if not fenced and line.startswith("### "):
            started, skipping = True, False
        if not started:
            continue
        if not fenced and line.startswith("#### "):
            skipping = line in keys and entry_key(line, body_of[line]) == keys[line]
        if not skipping:
            keep.append(line)
    return keep


def lane_updated_line(text):
    if text is None:
        return None
    for line, fenced in section(text, "## 1. State"):
        if not fenced and line.startswith("**Updated:**"):
            return line
    return None


def check_split_all(root="."):
    problems = []
    with open(os.path.join(root, JOURNAL), encoding="utf-8") as f:
        problems.extend(check_all(f.read()))
    for lane in LANES:
        path = os.path.join(root, LANE_FILE.format(lane))
        if not os.path.isfile(path):
            problems.append(f"{LANE_FILE.format(lane)} is missing")
            continue
        with open(path, encoding="utf-8") as f:
            text = f.read()
        plain = [line for line, fenced in scan(text) if not fenced]
        for title in LANE_SECTIONS:
            if title not in plain:
                problems.append(f"{LANE_FILE.format(lane)}: the section {title!r} is missing")
        if lane_updated_line(text) is None:
            problems.append(f"{LANE_FILE.format(lane)}: its state has no \"**Updated:**\" line")
    log_root = os.path.join(root, LOG_DIR)
    for folder, _, names in os.walk(log_root):
        for name in sorted(names):
            full = os.path.join(folder, name)
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            with open(full, encoding="utf-8") as f:
                problems.extend(entry_file_problems(rel, f.read()))
    return problems


def journal_paths_changed(a, b):
    out = git("diff", "--name-status", "--no-renames", a, b, "--", JOURNAL, JOURNAL_DIR + "/")
    changes = []
    for line in out.splitlines():
        status, _, path = line.partition("\t")
        if path:
            changes.append((status[:1], path))
    return changes


def check_split_branch(base):
    problems = []
    main = Snapshot(base)
    on_main = main.headings()
    counted = []
    for line in git("log", "--no-merges", "--format=%H %ce", f"{base}..HEAD").splitlines():
        sha, _, committer = line.partition(" ")
        if not sha or committer == WEB_COMMITTER:
            continue
        parent = f"{sha}^1"
        changes = journal_paths_changed(parent, sha)
        added_files = [p for s, p in changes if s == "A" and p.startswith(LOG_DIR + "/")]
        touched = [p for s, p in changes if s in "MD" and p.startswith(LOG_DIR + "/")]
        hub_before, hub_after = journal_at(parent), journal_at(sha)
        before_keys = collections.Counter(entry_key(h, b) for h, b in entries(hub_before))
        after_keys = collections.Counter(entry_key(h, b) for h, b in entries(hub_after))
        file_keys = collections.Counter()
        for p in added_files:
            file_keys.update(entry_key(h, b) for h, b in file_entries(git("show", f"{sha}:{p}")))
        removed = before_keys - after_keys
        unmoved = removed - file_keys
        moved = removed - unmoved
        added = collections.Counter(k[0] for k in ((after_keys - before_keys) + (file_keys - moved))
                                    if " · handoff · " not in k[0])
        for p in touched:
            problems.append(f"commit {sha[:7]} changed or deleted the entry file {p}: the log is "
                            "append-only (correct a mistake with a new entry)")
        if unmoved or not is_subsequence(hub_log_without(hub_before, moved),
                                         log_history(hub_after)):
            problems.append(f"commit {sha[:7]} changed or removed an earlier log line: the log is "
                            "append-only (correct a mistake with a new entry)")
        if added and all(on_main[h] >= n for h, n in added.items()):
            continue  # this commit's entries are on main already: a squash merge took it in
        counted.append(sha)
    if not counted:
        return problems
    head = Snapshot("HEAD")
    if not journal_paths_changed(base, "HEAD"):
        return problems + [f"the journal ({JOURNAL} and {JOURNAL_DIR}/) has no change on this "
                           "branch. Every commit writes its journal entry (CLAUDE.md, \"The journal\")."]
    new = head.headings() - on_main
    if sum(new.values()) < len(counted):
        problems.append(f"the branch has {len(counted)} commit(s) of its own but its log gained "
                        f"{sum(new.values())} entr(ies): every commit adds one")
    hub_new = collections.Counter(h for h, _ in head.hub_entries()) - collections.Counter(
        h for h, _ in main.hub_entries())
    for heading in hub_new:
        problems.append(f"{heading!r} is in {JOURNAL}: since the split (ADR-037) each entry is its "
                        f"own file in {LOG_DIR}/<lane>/ (tools/ci/journal_port.py moves one)")
    for path, text in head.files.items():
        if path not in main.files:
            problems.extend(entry_file_problems(path, text))
        elif main.files[path] != text:
            problems.append(f"the entry file {path} changed: the log is append-only")
    for path in main.files:
        if path not in head.files:
            problems.append(f"the entry file {path} was deleted: the log is append-only")
    if not is_subsequence(log_history(main.hub), log_history(head.hub)):
        problems.append("a line of main's log was changed or removed: the log is append-only")
    head_rows = head.audit()
    for path, rows in main.audit().items():
        missing = collections.Counter(rows) - collections.Counter(head_rows.get(path, []))
        if missing:
            problems.append(f"audit-map rows were deleted from {path}: " + ", ".join(sorted(missing)))
    for lane in sorted({lane_of(h) for h in new} - {None, "handoff"}):
        head_line = lane_updated_line(head.lanes[lane])
        base_line = lane_updated_line(main.lanes[lane])
        if head.lanes[lane] is None:
            problems.append(f"{LANE_FILE.format(lane)} is missing")
        elif head_line is None:
            problems.append(f"{LANE_FILE.format(lane)} has no \"**Updated:**\" line in its state")
        elif head_line == base_line or "by the handoff" in head_line:
            problems.append(f"the \"Updated\" line of {LANE_FILE.format(lane)} didn't change: "
                            "rewrite your lane's state, and its line (**Updated:** YYYY-MM-DD "
                            "HH:MM UTC, <branch>)")
    return problems


def main(argv):
    if argv[1:] == ["--branch"]:
        try:
            problems = check_branch()
        except (OSError, RuntimeError) as error:
            problems = [str(error)]
    elif argv[1:] == ["--all"]:
        try:
            if os.path.isdir(JOURNAL_DIR):
                problems = check_split_all()
            else:
                with open(JOURNAL, encoding="utf-8") as f:
                    problems = check_all(f.read())
        except OSError as error:
            problems = [str(error)]
    else:
        print("usage: tools/ci/journal_check.py --branch | --all", file=sys.stderr)
        return 2
    for problem in problems:
        print(f"journal: {problem}", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
