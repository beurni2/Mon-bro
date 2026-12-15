#### 2026-12-15 06:12 UTC · api · api/st2-reservations · PR none

**Did:** Answered three fresh reviews of `619ec3f` (no blocker). Migration 0027's commit check now runs when a reservation's movement or credential is written too, ties its purchase to its total and `expired` to its deadline, and its insert checks the request's buyer and the offer's current version. A cancellation's release carries the command's key; a lapse's release a request of its own. `getPickupCode` reads in one statement; `mayReserve` goes through `withinBudget`; the merge locks the duplicate's draft first. The contract's words for the checks' order, a reserved request's other offers and the limit's tries; the privacy world's `alsoTo` narrows what the owning buyer may read of the first branch. FQ85 with its default and a test; six route tests added or rewritten; the plan's notes.

**Why:** the reviews' findings (section 4's row).

**Verified:** in the session against Docker's Postgres 17.11: every DB test (972), the counter tests (26); `db/reservations.test.ts` fails with the two new triggers made never to fire; the privacy suite (53); `services/api` 229 and `packages/contracts` 1336 unit tests, `openapi.ts check`; `tsc` and eslint on `services/api`, `tests` and `packages/contracts`. `ci` on `619ec3f`: all but the typecheck, in the app lane's two files.

**Not verified:** `ci` on this commit; root `pnpm run typecheck` until the app lane's PR is on `main`.

**Decisions and questions:** FQ85 added (reserved 2026-12-15): threads read-only while reserved. Codes issued during the privacy run aren't planted, since six random digits could sit in a log line's numbers. A request's side of the commit check stays with the reservation's own writes, as a renewal or a close may store a lapsed request unreserved before its release.

**Next:** `ci`; once the app lane's PR is on `main`, merge it in, open the PR, the journal-only commit and the founder's card.
