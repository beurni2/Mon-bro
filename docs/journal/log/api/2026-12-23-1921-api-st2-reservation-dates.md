#### 2026-12-23 19:21 UTC · api · api/st2-reservation-dates · PR none

**Did:** Took `created_at` out of `ReservationSummary` again, before the PR: the contract, both whitelists, the example, the test and the plan. `ended_at` stays.

**Why:** The app lane, which had asked for both, designed the card with `ended_at` alone (19:20 UTC). A field nobody reads doesn't belong in a whitelist (T9).

**Verified:** On a fresh Postgres database `counter/reservations` 32; the privacy suite's `scanner` 25, the contract's 1,650, the app's guard of its shapes 40; types, lint, format. `web` was green on `49ec7a0`, the commit before.

**Not verified:** `ci` and `app` on this commit.

**Decisions and questions:** None.

**Next:** `ci`, the PR, the founder's card, the squash; then tell the app and web lanes.
