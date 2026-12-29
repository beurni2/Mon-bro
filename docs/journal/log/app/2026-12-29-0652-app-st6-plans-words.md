#### 2026-12-29 06:52 UTC · app · app/st6-plans-words · PR none

**Did:** « Tu ne paieras jamais plus cher. » and « … jamais plus de 14 000 F. » are gone from the plan's page, the cards and the conditions. Under the price, a card and the page say « Peut encore baisser à 12 500 F » while it can for who joins (`lower` in `priceOf`, `src/plans/planWords.ts`), then « Maximum : 14 000 F » once the price is below it (`most`). The conditions' « Le maximum » answers « 14 000 F CFA pour ce produit. » The shop's form says « Peut encore baisser à … » to the shop (`strings/pro.json`). ADR-086, the plan and the inventory say the new words. This entry also records PR #553: squash-merged as `760a68d47` at 06:49 UTC on 2026-12-29 at `1d4e0216b`, on the founder's card of 06:40 UTC in the app lane's thread, once `main` at `8bce7441b` had passed.

**Why:** The founder, 06:42 UTC on 29 December 2026: « and also remove the ' tu ne paieras jamais plus cher' and just keep the ' peut toujours baisser a .....' or something better ». « Encore » says that it can still go lower now; « toujours » could be read as always.

**Verified:** The 439 tests of the plans' pages, Accueil and the shop's form pass, with the three files that held the old words changed (`tests/plan-words.test.ts`, `tests/plans.test.tsx`, `tests/plan-editor.test.tsx`): the price at its highest, lowered, at its lowest, in a full plan, a suspended one, and while the last payments are checked. Types, ESLint and the copy lint pass.

**Not verified:** The pictures: this push's `app` run. `main`'s runs on `760a68d47`, still going.

**Decisions and questions:** « Maximum : … » stays under a price that has come down, on a card too: the price goes back up when someone leaves, and T28 asks for it. Agreed with the web lane, whose reviewer raised it. The rulebook's own lines follow in their own PR.

**Next:** A fresh review, `ci`, the pictures against those of `1d4e021`, the PR, then the founder's approval at the head.
