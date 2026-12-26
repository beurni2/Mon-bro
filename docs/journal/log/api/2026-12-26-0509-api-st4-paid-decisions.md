#### 2026-12-26 05:09 UTC · api · api/st4-paid-decisions · PR none

**Did:** Stage 4's slice 8d (`docs/plans/stage-4-paid-decisions.md`), migration 0068. An administrator can decide a case for its buyer once the shop was paid (`giveBack`, `services/api/src/money/paid-orders.ts`). The shop then owes that sum (`app.shop_debt`), under a reference it quotes when it gives the money back; the partner's `repayment` messages count it (`services/api/src/money/repayments.ts`); the refund waits for the whole of it (`refund.waits_for`), then leaves by itself; and a `money_recovery` case follows the debt until then (`openDebtCase`, `services/api/src/money-recovery.ts`), its words landing in the shop's only case. In the contract, `returned_xof` beside a debt's sum, `to_return_xof` as what's left, and `StudioBranchMoney.simulated` required. One sentence is new for a shop whose sale was both taken back by the partner and decided for its buyer (`taken_back_already_owed`, `services/api/src/strings/pro.cases.json`).

**Why:** FQ128: a buyer who's right gets their money back even when the shop was already paid, and no other buyer's money pays it.

**Verified:** in the session, on `main` at `e989b03`:
- The slice's own suites: `money/shop-debts` 37, `support/paid-decisions` 22, `db/shop-debts` with the upgrade and the schema 17, `money/debt-random` over 44 made-up runs.
- With them, 969 tests of the database, the cases and the money; unit tests of `services/api` 784, `packages/contracts` 2,349, `packages/domain` 289, `tools/ops` 312, Studio 1,566; Studio's 797 own examples against the contract.
- 36 faults planted one at a time, all caught; the three first missed brought a test, a stricter one, and the removal of a condition that repeated another.
- The whole privacy matrix and the leak scanner, with the debt's sum, what came back, what's left, and every id and reference planted.
- Four fresh readings: section 4 of `docs/journal/api.md` says what they found.

**Not verified:** on `dev`: a decision there needs a payout sent, which needs the founder's yes. A real partner's way of taking money back from a shop (FQ21, FQ22, T44).

**Decisions and questions:** ADR-077 gains one dated line (the decided case is locked before the one that follows its debt). A return the partner contradicts stays out until a person settles it, in slice 9. The new sentence is the founder's to read in the PR.

**Next:** `ci`, the PR and its merge; then `api/st4-waiting-decisions` (migration 0069).
