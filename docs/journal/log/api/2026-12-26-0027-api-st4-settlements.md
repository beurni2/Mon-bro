#### 2026-12-26 00:27 UTC · api · api/st4-settlements · PR none

**Did:** Stage 4's slice 8b, part 1 of 3 (`docs/plans/stage-4-settlements.md`), migration 0066: payouts to shops, for Studio's S11. `shareOf` (`services/api/src/money/shares.ts`) says where each sale's money is and everything that holds it. The worker prepares one payout a branch each morning (`preparePayouts`), a person sends it as they previewed it (`services/api/src/studio-payouts.ts`), and it's followed until the partner says how it ended (`money/payout-jobs.ts`, `payout-word.ts`). A payout and a refund share the code that reads the partner's word (`money/instruction-word.ts`). FQ125's 48 hours are one of each order's terms. Records PR #413, merged as `e46e337`; on `main`: `ci` 51858719419 and `deploy-dev` 51858719434 passed.

**Why:** spec §12, §13, §16, §19, §27, §32; S11; F14, F16; T1, T9, T24, T34, T38, T40 to T44, T55; FQ124, FQ125, FQ126, FQ129; ADR-076, ADR-077: a shop is paid once, for what nothing holds.

**Verified:** in the session, on `main` at `8706636`:
- The payouts' own tests, 131: in `tests/src/money/`, `payouts.test.ts` (51), `payout-races.test.ts` (22), `payout-reads.test.ts` (15), `shares.test.ts` (15), `payout-doubts.test.ts` (14) and `payout-random.test.ts` (2, over 40 made-up runs); and `tests/src/db/payouts.test.ts` (12). With the money, cases, Studio and database suites: 755 tests passed. Unit tests: `services/api` 784, `packages/contracts` 2,349, `packages/domain` 289, `tools/ops` 312, Studio 1,557.
- 80 faults planted one at a time: 79 are caught. The last can't change anything: a share's sum can't move while its sale stays payable, and the preview compares the sales already.
- `tests/src/money/script.test.ts` starts the API and the worker as on `dev`, and has the made-up partner answer a shop's next payout in a chosen way.
- Migration 0066 ran on an empty database and on one filled under 0065.
- The whole privacy matrix, with the six payout routes for every role, and the leak scanner.

**Not verified:** any of it on `dev`: sending a payout there is an act on made-up money that needs the founder's yes. A real partner's payouts (T44).

**Decisions and questions:** FQ126's default covers a payout that's late, FQ129's an account the partner couldn't pay; the founder reads both sentences in the PR. A payout refused, then said to be paid, holds its sales for everybody until `api/st4-reconciliation` settles it.

**Next:** `ci`, the PR and its merge; then `api/st4-shop-finances` (migration 0067).
