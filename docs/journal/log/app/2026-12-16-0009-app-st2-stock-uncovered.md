#### 2026-12-16 00:09 UTC · app · app/st2-stock-uncovered · PR #166

**Did:** Compared the `app` run of `79afc73` (49672790178, passed) with the frames: `M11-stock-manquant` and `M11-historique-manquant` whole at 390 and 320 points and at 200 % (`evidence` `app/st2-stock-uncovered/79afc73/app/shots/`). Fixed their one flaw: M11's stock list broke its line inside a count, « Manquant · » above a lone « 2 » at 200 % and « Stock libre » above « · 40 » at 320 points. `apps/mobile/strings/pro.json` `stock.line` and `stock.lineUncovered` now join each count's word and its number with a no-break space either side of the dot. New test `tests/catalog.test.tsx` "the stock list keeps each count with its number …"; the missing units' test reads the line as it is (`AS_IS`).

**Why:** ux §16 and T51: text up to 200 % on a small phone must still read; a number set apart from its word, or a word apart from its number, is a count the shop can't read at a glance. The testing library's default normalizer folds no-break spaces into spaces, so the tests match the raw text.

**Verified:** `CI=1 npx jest`: 53 suites, 1 522 tests passed. Both stock line tests fail with the old strings and pass with the new. `npx tsc --noEmit -p .`, `npx eslint .`, the copy lint (0 findings), `pnpm run format:check`, `python3 tools/ci/journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py` pass.

**Not verified:** The shots of this commit (its `app` run) are not back yet.

**Decisions and questions:** None.

**Next:** `ci` and `app` on this commit; the stock list's shots at 320 points and 200 % checked; PR #166's Evidence updated; `mergeable_state` and a trial merge with `main`; the founder's card at that head; once merged, the coordinator and the api lane told.
