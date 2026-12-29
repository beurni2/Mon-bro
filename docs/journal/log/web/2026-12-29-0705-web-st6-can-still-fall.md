#### 2026-12-29 07:05 UTC · web · web/st6-can-still-fall · PR none

**Did:** « Tu ne paieras jamais plus cher. » is gone from a Plan d'offre's public page (W01) and from its line on a shop's page (W03). Under the price: « Peut encore baisser à 12 500 F » while it can fall for whoever joins; « Maximum : 14 000 F » once the price is below it; « 14 000 F maximum », in place of « prix provisoire », when it's the highest and can't fall any more (one price for all, a stopped plan, the last payments being checked). The fees are said apart, once, after the last of them. `apps/site/app/plan-price.tsx`, `strings/buyer.json`. Recorded PR #554's merge (`f66f942b3`).

**Why:** The founder, 2026-12-29 06:42 UTC: « remove the ' tu ne paieras jamais plus cher' and just keep the ' peut toujours baisser a .....' or something better ». The words are the app thread's and this one's, the same in both.

**Verified:** `apps/site`: `tsc`, eslint, prettier, the copy lint, 107 unit tests, the browser tests of W01 and W03 (31), with new ones for a lowered price with fees, one price with fees, a stopped plan at each, a shop's plan at a lowered price; the pictures at 390 and 320 points and at 200 % text, looked at. A fresh read of the first version: a lowered price had lost its maximum on a card (T28), put back.

**Not verified:** `ci` and `web` on this commit; `main`'s `ci` and `deploy-dev` after PR #554, running.

**Decisions and questions:** T28 stays whole: a lowered price keeps its maximum everywhere.

**Next:** a second short read, `ci` green, the PR, the founder's approval at its head.
