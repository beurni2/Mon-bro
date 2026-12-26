#### 2026-12-26 20:53 UTC · api · api/st4-money-health · PR none

**Did:** Stage 4's slice 10: `getStudioMoneyHealth`, spec §33's measures of the money, for finance and administration: how many payments to check, partner's messages, refunds, payouts, sales held and differences wait, the oldest of each and since when, the last statement and the days that miss. Each is counted by its own list's words. `services/api/src/money/payout-reads.ts` chooses a sale before it works out its money, so the lists of held sales are quicker too. `PLANNED` is empty: every operation the contract declares is served. No migration. Records PR #434's merge.

**Why:** spec §33 asks for what waits too long, with the money above all; Studio's line « Ce qui attend » is built and reads this.

**Verified:** in the session, on `main` at `d34341b`:
- `tests/src/money/health.test.ts`: each measure against what its own list shows, from the day before it counts to the day after, with an empty book, without a partner, and at the instant a time runs out.
- Fourteen planted faults: thirteen caught by a test; the fourteenth (reading the sales already paid out too) changes no answer, only the time it takes.
- Every suite of the database, the cases and the money: 1,379 tests, run just before #433 (Studio alone) and #434's last commit (one test) came into `main`; `ci` runs them again on this commit.
- The privacy matrix and the leak scanner, every part passes: finance and administration read it, support and everyone else don't.
- Unit tests: `services/api`, `packages/domain`, `tools/ops`, Studio's own, and the contract's; Studio's page tests of its measures (`waiting.spec.ts`).
- On 11,303 made-up sales, on this machine: 7.2 s at first, 0.11 to 0.14 s now; `listStudioHeldSales`, which counts the same way, from 4.8 s to 0.15 s.

**Not verified:** on `dev`, signed in: finance's pages need an operator's phone. With a large book, only on made-up sales on this machine: Stage 8's load rehearsal measures it. A sale cancelled after its price stays among those a held-sales read looks at, so that set grows slowly.

**Decisions and questions:** No new question. The measures leave no line in the trail (T55 is about who read a person's record; `getStudioOverview` leaves none either): what they open does. The delay at a campaign's close joins them in Stage 6, the notifications that wait in Stage 5.

**Next:** `ci`, the PR and its merge on the founder's card; then `api/st4-gate-b`.
