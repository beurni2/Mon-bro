#### 2026-12-14 16:09 UTC · app · app/st2-count-limit · PR none

**Did:** Recorded PR #147's merge (`92a99b3`) and `main`'s runs on it in `docs/journal/app.md` and `docs/progress/app.md`. Gave B05's counts a rule under the api lane's count limit (its PR #144: 60 reads of `countCatalogRegistrations` in 10 minutes, then 429 RATE_LIMITED). `apps/mobile/src/api/requests.ts` `countsKept` picks, for each entry on the page, the newest count read in the same Mes zones within 10 minutes of the refusal. `src/requests/FindFlow.tsx` shows those counts when the read is refused as RATE_LIMITED, shows none for other entries, and reads again once `retry_after_seconds` ends. Every other failure still shows no count. `src/api/keys.ts` `countsIn` names the cache's counts for one set of zones. The plan's new section is in `docs/plans/stage-2-app-requests.md`, "After the count limit". New tests: `tests/counts-kept.test.ts` (3) and four in `tests/find.test.tsx`.

**Why:** The api lane's plan says B05 and B07 keep the counts they had and say nothing new until the wait ends. Part 4a's rule, that a failed read leaves no count standing as if current, still holds for any other failure. A kept count is one the server gave for these zones within its own window. B07's counts come from `previewIntent`, not this operation.

**Verified:** Undoing each part fails a test: the kept counts, the window, the RATE_LIMITED gate, the timer's read, a timer with no wait, newest-wins and `Object.hasOwn`. `CI=1 npx jest`: 1 349 tests in 48 suites, all passed. Typecheck, ESLint and the copy lint are clean. On `main` at `92a99b3`: `ci` 49323457865, `web` 49323457771 and `deploy-dev` 49323457716 passed; `app` 49323457736 was still running.

**Not verified:** The limit on `dev`, which needs 61 count reads in 10 minutes from one account. No screen changed, so the `app` run's shots should match `main`'s.

**Decisions and questions:** No new words and no Lab state: a kept count reads as it did before.

**Next:** `ci` on this commit; a fresh subagent's review and its fixes; the PR; the founder's card.
