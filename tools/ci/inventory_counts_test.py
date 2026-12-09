#!/usr/bin/env python3
"""Tests for tools/ci/inventory_counts.py. Run: python3 tools/ci/inventory_counts_test.py

CI configuration: change this file only in its own PR (docs/INVARIANTS.md T58).
"""

import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import inventory_counts as ic  # noqa: E402

SAMPLE = """# Inventory

## Known differences

| Id | Where | What the render does | The rule | What the build does |
|---|---|---|---|---|
| KD1 | B04 | x | y | z |

## States

### B01 · Welcome (Bienvenue)

ux §24 · app lane · Stage 0. The spec's variants: New guest.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B01 / Nouvel invité | `B01-nouvel-invite` | New guest | | `screens/x.png` | built | a | b |
| B01 / Lien conservé | `B01-lien-conserve` | Link | | | received 1 | |

### S01 · Overview (Vue d'ensemble)

ux §27 · web lane · Stage 0.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S01 / Bureau | `S01-bureau` | Desk | | | spec only | |

### Pages the specs imply without an id

| State | Slug | Lane | Stage | Status | Notes |
|---|---|---|---|---|---|
| Site / Aide | `Site-aide` | web | 8 | new | Support contact |
"""


class InventoryCountsTest(unittest.TestCase):
    def test_counts_by_lane_and_status(self):
        families, states, statuses, problems = ic.count(SAMPLE)
        self.assertEqual(problems, [])
        self.assertEqual(dict(families), {"app": 1, "web": 1})
        self.assertEqual(dict(states), {"app": 2, "web": 2})
        self.assertEqual(dict(statuses["app"]), {"built": 1, "received 1": 1})
        self.assertEqual(dict(statuses["web"]), {"spec only": 1, "new": 1})
        self.assertIn("2 families and 4 states (2 app, 2 web)", ic.report(families, states, statuses))

    def test_known_differences_are_not_states(self):
        _, states, _, _ = ic.count(SAMPLE)
        self.assertEqual(sum(states.values()), 4)

    def test_a_family_without_a_lane_is_a_problem(self):
        text = SAMPLE.replace("ux §27 · web lane · Stage 0.", "ux §27 · Stage 0.")
        _, _, _, problems = ic.count(text)
        self.assertTrue(any("S01 / Bureau" in p for p in problems), problems)
        self.assertTrue(any("names no lane" in p and "S01" in p for p in problems), problems)

    def test_an_empty_family_without_a_lane_is_a_problem(self):
        text = SAMPLE.replace("### Pages the specs imply", "### W09 · Empty\n\nNo lane here.\n\n### Pages the specs imply")
        _, _, _, problems = ic.count(text)
        self.assertTrue(any("W09" in p for p in problems), problems)

    def test_a_row_without_a_status_is_a_problem(self):
        text = SAMPLE.replace("| spec only |", "|  |")
        _, _, _, problems = ic.count(text)
        self.assertTrue(any("has no status" in p for p in problems), problems)

    def test_the_repository_inventory_counts_cleanly(self):
        path = os.path.join(HERE, "..", "..", ic.INVENTORY)
        result = subprocess.run([sys.executable, "-I", os.path.join(HERE, "inventory_counts.py"), path],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("families and", result.stdout)

    def test_cli_exit_code_on_a_problem(self):
        with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False, encoding="utf-8") as f:
            f.write(SAMPLE.replace("| spec only |", "|  |"))
        try:
            result = subprocess.run([sys.executable, "-I", os.path.join(HERE, "inventory_counts.py"), f.name],
                                    capture_output=True, text=True)
            self.assertEqual(result.returncode, 1)
        finally:
            os.unlink(f.name)


if __name__ == "__main__":
    unittest.main(verbosity=1)
