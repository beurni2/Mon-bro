#### 2026-12-17 21:03 UTC · api · api/st2-request-moderation · PR none

**Did:** Fixed or answered three fresh reviews of `5921933` (general; privacy and security; concurrency and the database). Must-fix: a request with more than 50 open reports could never be dismissed; past 50, a dismissal now names exactly the 50 oldest (`studio-requests.ts` `DISMISSED_AT_ONCE`; the contract says so). Should-fix: reportIntent asks the policy and the predicate again after the request's lock (`leads.ts`); migration 0035's `app.check_intent_decision_whole`, a deferred check that a decision decided exactly the reports it counts and a removal applied its preview and left no report open; the privacy world's S05 readings split by operation (`world.ts` `inS05`), the place's offer on `removed` with four new matrix states (its buyer's request and offer, the place's lead and offer), and a photo on `flagged`; tests for the case's two resolutions on a removed request, PREVIEW_STALE with nothing to count, the queue's order by first report, a grant ending while a report waits, and decisions after the lock. A flake: `suggestions.test.ts` (slice 2d's) now orders a suggestion's events by version after time. Nits: a fulfilled request can't be removed; a removed request's reservation must predate its removal (0035's `check_reservation_whole`); the preview's operator references `app_user`; Studio lists a request's zones by name alone (T13).

**Why:** The reviews' findings; section 4's row lists each and the answers.

**Verified:** In the session on fresh databases: the DB suite (80 files, 1137 tests, `tests/src/requests/moderation.test.ts` at 21; once, `tests/src/catalog/suggestions.test.ts`'s two events came reversed on a tie of the test clock: now ordered by `aggregate_version` after `occurred_at`, the file then 23 of 23); the privacy suite (5 files, 54 tests, 362 s); root typecheck and lint; contracts (1344 tests) and `openapi:check`; `services/api` (240 tests); copy lint (0 findings); the app's `api-shapes.test.ts` (30).

**Not verified:** On `dev`: not merged.

**Decisions and questions:** No new question. A reading to flag: the dismissal past 50 open reports (the 50 oldest, the rest in turn) keeps the exact-set rule below 50, so the web lane's S05 needs a change only past 50.

**Next:** Push; `ci`; open the PR, then its journal-only commit and the founder's card (`docs/journal/api.md` section 1, Next 2).
