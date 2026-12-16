#### 2026-12-16 00:58 UTC · app · app/st2-stock-uncovered · PR #166

**Did:** Compared the shots of `e324f02` (`app` 49681076879 passed; `evidence` `app/st2-stock-uncovered/e324f02/app/shots/M11-stock-manquant-*.png`, `M11-stock-*.png`): each count's number now stays with its word, but the line still broke inside « Stock libre » at 320 points (« Stock » / « libre · 40 ») and began a line with « · Stock libre » at 200 %. `apps/mobile/strings/pro.json` `stock.line` and `stock.lineUncovered` now hold each count whole, with no-break spaces inside it, and keep the dot after it at the end of a line, with a no-break space before it: a line breaks only after a dot. `tests/catalog.test.tsx` gains `stockLine`, which builds a line by that rule; "the stock list keeps each count whole, its dot at the end of a line …" and the missing units' test use it.

**Why:** ux §16 and T51: at 320 points and at 200 % each count must read whole, word and number together, and no line should begin with a separator.

**Verified:** `CI=1 npx jest`: 53 suites, 1 522 tests passed. Both stock line tests fail with the strings of `79afc73` and of `e324f02`. `npx tsc --noEmit -p .`, `npx eslint .`, the copy lint (0 findings), `pnpm run format:check`, `python3 tools/ci/journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py` pass. `ci` 49681076860 passed on `e324f02`; `mergeable_state` was clean there and the trial merge with `main` at `4170c94` clean.

**Not verified:** The shots of this commit are not back yet.

**Decisions and questions:** None.

**Next:** `ci` and `app` on this commit; the stock list's shots at 320 points and 200 % checked; PR #166's Evidence updated; `mergeable_state` and a trial merge with `main`; the founder's card at that head; once merged, the coordinator and the api lane told.
