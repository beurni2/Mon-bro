#### 2027-01-01 22:38 UTC · app · claude/project-thread-efpomp · PR none

**Did:** A buyer chooses as many zones as they want (ADR-113, `docs/plans/stage-6-all-zones.md`).
- Zones' list (`apps/mobile/src/screens/Places.tsx`): the count and « Tout sélectionner » over it, the refusal over the button; names shortened past four on every page that lists them.
- One limit, `MOST_ZONES` = 200, in the contract, the server, the app and Studio, in place of 50 and 100; a migration widens `app.ai_session`'s two checks.
- `db/seed/ouagadougou_zones.sql`: 24 more zones for `dev` (FQ177).
- This thread has the app's and the server's part, by the coordinator's word.

**Why:** The founder, 1 January 2027, 22:19 UTC: « users can select as many zones as they want instead of just being limited by 3 selection ». There was no limit of three: `dev` had four zones.

**Verified:** the app's whole suite (154 suites, 6,295 tests); on Postgres, 14 database test files (205 tests) with the migration applied; the contract's tests; Studio's `support.test.ts`; type checks, ESLint, copy lint. Pages looked at in a browser at 390 points and at 320 with 200 % text. One fresh reviewer, every finding fixed.

**Not verified:** the privacy suite and the other database tests (`ci`), Android's pictures (`app`), a phone, `dev`. Speed with 200 zones wasn't measured; the audit thread measured 20.

**Decisions and questions:** ADR-113; FQ177, answered by the founder on a card at 22:25 UTC. The migration's number is the next on `main` today and changes before the merge.

**Next:** the PR, its checks, the pictures, the founder's card, the slot, the merge, then the seed on `dev`.
