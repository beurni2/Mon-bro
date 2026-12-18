#### 2026-12-18 02:01 UTC · api · api/st2-purchase-product · PR none

**Did:** Recorded PR #195's merge (Gate A's api part, `50818d6` at 01:08 UTC on the founder's card at `bbf8c13`; on `main`, `ci` 50198527944 and `deploy-dev` 50198527957 green, nothing to migrate, the probe 113 of 113). Planned and built the app lane's ask for its PR #196 (`docs/plans/stage-2-purchase-product.md`): `BranchPurchaseSummary` gains a required `product: OfferProduct` after `title` (contract, example, pinned fields, `openapi.json`), built by `services/api/src/purchases.ts` `branchSummaryOf` through `productOf`, as `BranchPurchase.product` is; the `branch` projection, the scanner's copy and `SIGNED_URL_AT` (`listBranchPurchases`) name it. `tests/src/counter/purchases.test.ts`'s board test checks each row's product against its own `getBranchPurchase` and the variant's next version (T72). One fresh review: nothing must-fix, 2 should-fix fixed, nits answered (`docs/journal/api.md` section 4).

**Why:** Handoff 3's F30 draws each purchase on M16 with its attributes and condition (« Taille M · quantité 1 »), which the summary didn't carry; the coordinator relayed the ask at 01:35 UTC. PR #184 did the same for `ReservationSummary`.

**Verified:** In the session: the changed test failing first on the missing key, then `purchases.test.ts` 18 of 18, a planted fault (every row one purchase's product) caught; the DB suite 1 137 of 1 137 and the privacy suite 54 of 54, each on a fresh database; `@monbro/contracts`' tests 1 344; `apps/mobile` `tests/api-shapes.test.ts` 31; root typecheck and lint; `format:check`.

**Not verified:** `ci` on this commit; the squares in `listBranchPurchases` exercised (the privacy world's reserved variant has no image); PR #196's own `api-shapes.test.ts` against this example (read, not run: its guard takes extra fields).

**Decisions and questions:** `product` required, not optional: every answer carries it, and nothing outside the contract builds a typed `BranchPurchaseSummary` on `main`.

**Next:** Push, `ci`, then the PR and the founder's card (`docs/journal/api.md` section 1, Next 2).
