#### 2026-12-23 19:35 UTC · api · api/st2-reservation-dates · PR none

**Did:** `listMyReservations` orders the history by when each reservation ended, the last first, then by id (`services/api/src/reservations.ts` `readEnd`, `secondKey`, `pageOf`); the branch's list keeps its order, the last reserved first. The contract's two descriptions say which. PR #313's runs on `main` recorded, green.

**Why:** The app lane's ask of 19:24 UTC: each card now says when it ended, and a list by when each was reserved read out of order.

**Verified:** On fresh Postgres databases: `counter/reservations` 33, `counter/purchases` 28, `support/cases` 31, the privacy suite's `matrix` 5 and `scanner` 25; types, lint, format. Four wrong orders put in a copy one at a time (by when each was reserved, by the release, a cursor without the id, one without its group), each caught. A second fresh review, of this order and of Studio's setting: nothing serious; its two gaps in the tests are closed.

**Not verified:** `ci`, `app` and `web` on this commit.

**Decisions and questions:** None. The plan records a gap that was there before: a reserved one that ends between two pages, being the last shown.

**Next:** `ci`, the PR, the founder's card, the squash; then tell the app and web lanes.
