#### 2026-12-23 18:57 UTC · api · api/st2-reservation-dates · PR none

**Did:** Recorded PR #313's merge. `ReservationSummary`, a buyer's reservation in their own list, carries `created_at`, and `ended_at` once it isn't reserved (`docs/plans/stage-2-reservation-dates.md`): `services/api/src/reservations.ts`, both whitelists, the contract with an example of a history. `infra/studio/fly.toml` sets `MONBRO_SITE_URL`, the public site's address, and `tools/ops/src/deploy-files.test.ts` lists it and checks that it's the site's own app.

**Why:** The app lane asked on 2026-12-23: Mes réservations' history couldn't say when a purchase was collected or cancelled, since the list gave the deadline alone. The web lane asked for the site's address the same day: a shop's page in Studio links to its public page (W03).

**Verified:** In the session, on fresh Postgres databases: `counter/reservations` 32, `counter/purchases` 28, `support/cases` 31; the privacy suite's `matrix` 5, `matrix-demand` 1 and `scanner` 25; the contract's 1,650 and the app's guard of its shapes 40; `tools/ops`'s tests; types, lint, format. Three wrong dates put in a copy one at a time (an expired one by its release, an end capped at the deadline, a handover by its reservation), each caught. One fresh review: nothing serious, its findings fixed.

**Not verified:** `ci` on this commit; the dates on a phone, which come with the app lane's own change.

**Decisions and questions:** An expired reservation is dated by its deadline, never by its release (T1). The history keeps its order, the newest reserved first.

**Next:** Push, `ci`, the PR, the founder's card, the squash; then tell the app and web lanes.
