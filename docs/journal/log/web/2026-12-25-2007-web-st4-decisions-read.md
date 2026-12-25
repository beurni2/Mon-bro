#### 2026-12-25 20:07 UTC · web · web/st4-decisions-read · PR none

**Did:** Read « Décider », the buyer's appeal and the shop's (S07) against the api lane's PR #408, and made two things clearer. In the list, a payment's problem now says under it what the buyer reported (« Produit défectueux »), from the new `problem` (`src/cases.ts` `pickSummary`, `assistance/dossiers/page.tsx`): every line read « Problème sur un paiement ». On « Décider », when giving the money back isn't open because the shop has to be asked, a shop that was asked, but not heard before the first decision, is no longer « d'abord » asked: the page says to put the question again (`decider/page.tsx` `askedOf`).

**Why:** Slice 7f of `docs/plans/stage-4-web.md`: the contract's mock hides what the server really sends.

**Verified:** On one machine, never `dev`: the API and worker of PR #408 with migration 0063 on Postgres, Studio built from it with this change. Made-up dossiers decided each way, after the handover with the product brought back and before it; the shop never asked, asked and waiting, heard, and decided about before its answer; the refunds sent to their end by the simulated partner; a buyer's appeal kept, one that changes the decision; a shop's appeal and its answer; finance and support refused the decision; the list, « À traiter » and the payment's page after each. 1,551 unit tests; 87 browser tests of the dossiers, of « Décider » and of the fixtures against the contract. A fresh review: the new sentence said that the shop hadn't answered, which could be untrue once an appeal lets it write again; reworded.

**Not verified:** On `dev`. Against the server: a payout on its way, a sum that moves during a preview, a payment taken back. PR #407 is on `main` (`0a9f10652`): its `ci` (51838350333) and every job of its `deploy-dev` (51838350383) on `main` are green. PR #408 merged at 20:01 UTC (`f32b3d38f`).

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the founder's approval, the coordinator's go; then `api/st4-recovery` read the same way.
