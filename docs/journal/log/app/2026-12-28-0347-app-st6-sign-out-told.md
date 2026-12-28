#### 2026-12-28 03:47 UTC · app · app/st6-sign-out-told · PR none

**Did:** A session signed out while the phone is offline is told to the server at launch, once the phone is online again, when the app comes back in front and at the next sign-in (`apps/mobile/src/session/SessionProvider.tsx` `finishSignOut`). One is told at a time, and the answer settles that session alone (`src/session/storage.ts` `settleRevocation`). PR #495's merge recorded: `b5c63abf0`, 03:30 UTC, on the founder's card and the coordinator's go.

**Why:** T13. It was tried at launch only, with room for one session: an app left open told nothing, and a second sign-out offline took the first one's place. Noted in this lane's earlier reviews.

**Verified:** The tests of the routes, the phone's storage and the app coming back in front pass (34); the whole suite runs in `ci`. The three new tests of `tests/routes.test.tsx` fail on the code from before. Types, ESLint, Prettier and the copy lint pass. Two fresh reviews, one of security alone; every point corrected or answered (`docs/plans/stage-6-app-sign-out-told.md`, "Review"). `main` after PR #489 (`bfed86611`): its cancelled `ci` job passed when run again (52205060708, 02:21 UTC), then `migrate` and `deploy-api` (52205060738, 02:24 UTC).

**Not verified:** On a real phone. `main` at `b5c63abf0`: `ci` 52217419751 failed at `privacy`, by the chance `docs/LIMITATIONS.md` has for 23 December 2026 (a request's random id held a planted code, in the body, the `x-request-id` header and `reqId` of one request, and nothing else); PR #495 changed no server file. That job was started again once, at 03:45 UTC; deploy-dev 52217419902 follows it. How both end goes in the next entry.

**Decisions and questions:** One session waits at a time, as before: a list would close the last rare case, and isn't worth its weight (the plan's "What's left").

**Next:** `ci` on this branch, then its PR.
