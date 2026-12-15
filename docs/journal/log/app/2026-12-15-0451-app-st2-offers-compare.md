#### 2026-12-15 04:51 UTC · app · app/st2-offers-compare · PR #160

**Did:** Merged `main` at `cd61817` (the api lane's PR #161) into the branch as `935f6b3`, then read what that PR gives B09. The earlier version's quantity: `apps/mobile/src/api/shapes.ts` `isBuyerOffer` takes an optional whole `previous.quantity` of at least 1, `src/api/matches.ts` `theirOffer` keeps it (null when the answer has none), and `src/requests/matchWords.ts` `changesOf` reads it before `quantityOf`'s arithmetic. The app's own filter on an earlier version above the budget (`withinBudget`) is gone: the server leaves it out now, and the fake API answers as it does (`tests/fake-api.ts` `served`). Fixtures carry the quantity. Plan: "6b: after the api lane's PR #161". Next, item 5 now holds the api lane's heads-up for its slice 5 (M11's history must accept the reservation movements first).

**Why:** The api lane's relay of 04:45 UTC: PR #161 is on `dev` (`ci` 49462205648, `deploy-dev` 49462205601).

**Verified:** `pnpm run typecheck`, `npx eslint .` and the copy lint are clean; `CI=1 npx jest` passes in full. New tests: `tests/match-words.test.ts` "the earlier version's own quantity, when the answer says it, wins …" and `tests/api-shapes.test.ts` (a quantity of 0 or 1.5 refused, none accepted); with `changesOf` back on the arithmetic alone, or the guard without the quantity, each fails. `python3 tools/ci/journal_check.py --branch` passes with the merge.

**Not verified:** This commit's `ci` and `app` runs; B09 against `dev`.

**Decisions and questions:** The app no longer filters an earlier version by the budget itself: the server's rule is the one (T9), as for an offer above the budget.

**Next:** `ci` and the `app` run of this commit; `mergeable_state` and a trial merge; the founder's card.
