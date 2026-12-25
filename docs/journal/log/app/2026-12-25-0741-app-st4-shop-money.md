#### 2026-12-25 07:41 UTC · app · app/st4-shop-money · PR none

**Did:** Stage 4's app slice 4 (`docs/plans/stage-4-app-shop-money.md`): the shop's money. « Argent de la boutique » (M18 / Vue d'ensemble): what the partner holds and what it paid, each with what it's made of, what the shop has to give back, what isn't the shop's; « Bloqué »: each sale and every reason. A line in Ventes for whoever holds `view_settlements`; for the finance role Ventes is that page, and Accueil leads to it. `apps/mobile/src/api/shopMoney.ts`, guards in `src/api/shapes.ts`, `src/api/cache.ts` (`NEEDS`), `src/pro/moneyWords.ts`, `src/pro/MoneyFlow.tsx`, `src/screens/Money.tsx`; 16 Lab states and their inventory rows. The journal records PR #374's merge and `main`'s runs on it.

**Why:** the founder started Stage 4 (03:46 UTC); ux §16; spec §16, §18, §20; T6, T7, T9, T13, T14, T20, T34, T38, T41 to T44, T47 to T54; handoff 7's F08 and F09. The contract's part 2 is on `main` since PR #376 (`614a12a16`).

**Verified:** 3,789 tests of the app pass in the session, with `tsc`, ESLint, Prettier and the copy lint. One fresh subagent, privacy and money included: 2 must-fix (a payout promised « 48 heures après le retrait » under a hold on every payout; « Aujourd'hui » judged by the last answer's time after midnight), 5 should-fix, 5 small, all fixed (the plan's "After the independent review").

**Not verified:** its screenshots, until the `app` run; `dev`, which has no such money until the api lane's settlements; TalkBack and VoiceOver on a phone.

**Decisions and questions:** no new question; FQ124 to FQ129 stand on their defaults. Words no source gives are in the plan and the pull request. This branch started from `main` while PR #377 (slice 3) waits for the founder: `main` is merged in after it, before this branch's own approval.

**Next:** `ci`, the shots, PR #377's merge, `main` merged in, the pull request, the founder's approval.
