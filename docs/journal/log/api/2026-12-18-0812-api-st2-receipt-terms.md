#### 2026-12-18 08:12 UTC · api · api/st2-receipt-terms · PR none

**Did:** Recorded PR #198's merge (the purchase's product on the counter's board, `61b478e` at 04:39 UTC on the founder's card at `efcc2b2`; on `main`, `ci` 50226349585, `web` 50226349684 and `deploy-dev` 50226349569 green, nothing to migrate, the probe 113 of 113). Planned and built the app lane's ask for B24's receipt (`docs/plans/stage-2-receipt-terms.md`): `Receipt` gains required `warranty_months` and `fees` (`OfferFee[]`) after `branch` (contract, example, pinned fields, `openapi.json`), read by `services/api/src/purchases.ts` `purchaseRows` from the reservation's fees and its offer version's warranty (a left join; `receiptOf` refuses a receipt without a version) and named in the `self` and `branch` projections and the scanner's copy, `branch` gaining `OfferFee`. Two tests in `tests/src/counter/purchases.test.ts`. One fresh review: nothing must-fix, 3 should-fix (2 fixed, 1 a follow-up), 5 nits (`docs/journal/api.md` section 4).

**Why:** Handoff 3's F49 draws « Garantie · 6 mois » and « Frais » on the receipt, terms the offer's version kept that the receipt didn't name; the coordinator relayed the ask at 07:30 UTC.

**Verified:** In the session: both tests failing first on the missing keys, then `purchases.test.ts` 19 of 19, a planted fault (the offer's first version) caught; the DB suite 1 138 of 1 138 and the privacy suite 54 of 54 on fresh databases, after the review's fixes (1 138 and 54 before them); `@monbro/contracts`' tests 1 344; `apps/mobile` `tests/api-shapes.test.ts` 32; `services/api` unit tests 240; root typecheck and lint; `format:check`.

**Not verified:** `ci` on this commit; fees in the privacy matrix (its world plants none: Next 2); a replay of a key answered before this change (it returns the stored answer, without the fields: a `dev`-only limit).

**Decisions and questions:** Both fields required: every Stage 2 purchase comes from an offer version. Whether a required field may be added to an answer kept for replays is left for before the pilot (Next 2).

**Next:** Push, `ci`, then the PR and the founder's card (`docs/journal/api.md` section 1, Next 2).
