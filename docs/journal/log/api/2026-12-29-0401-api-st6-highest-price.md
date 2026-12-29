#### 2026-12-29 04:01 UTC · api · api/st6-highest-price · PR none

**Did:** `attainable` gives the prices a success can end at, from the minimum of buyers; the maximum is the first of them, the price shown while the minimum isn't reached, and what a full payment collects. `judged` refuses a price, after the first, for no more buyers than the minimum, a minimum that leaves no place above it, and more prices than those places. `lowest_xof` on a plan's line. An order takes its maximum from the quote its buyer accepted. Migration 0104: `app.price_at`, and a quote may name the price at the minimum or, as before, the first. A plan paid in full published before keeps its first price as its maximum. The contract's words and examples; INVARIANTS T31; ADR-085, which lists the figures of the specifications it changes; `docs/plans/stage-6-highest-price.md`. `campaign-random` plays ten plans instead of eight, and no longer expects a payment taken back in the very moment it was first heard of to have paid for its place. Also: PR #547's merge, and PR #545's in `docs/journal/shared.md`, asked by its thread.

**Why:** the founder's redesign, 29 December 2026: « I have retained the three-buyer minimum and shown 14,000 F as the highest possible successful campaign price »; then, on plans paid in full, « Yes, 14 000 in that example ».

**Verified:** in the session, on Postgres: every test of a plan's drafts, publication, page, joins, leaves, payments, close, purchases, cases and end, the prices' reservations, and the database's own (24 files, over 400 tests); 34 random plans; the domain's 299 tests, the independent check over 402 schedules among them; the whole privacy step; the website's 94 and Studio's 1,737 unit tests, and the app's 40 files that read a plan or an example; lint, types and the contract's checks. A fresh reader found no fault in the money in two readings; its eighteen points are corrected, the main one being that a draft whose prices nobody could pay was accepted.

**Not verified:** on `dev`, before its deployment: the founder's plan on its page at 14 000 at most.

**Decisions and questions:** ADR-085, proposed, approved with this pull request. FQ131 says what it changes to the number of prices.

**Next:** `ci`, the pull request, the founder's card and the merge. The pages on `main` already read both the old steps and the new (PRs #548 and #549).
