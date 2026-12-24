#### 2026-12-24 12:37 UTC · app · app/st3-prices-elsewhere · PR none

**Did:** Built slice 4b of Stage 3's plan: Le Prix du Jour on Accueil (B04) in place of its « Bientôt », two packs at most and « Comparer », and a shop's prices on its page (B31) (`apps/mobile/src/screens/HomePrices.tsx`, `src/daily/useHomePrices.ts`, `src/daily/read.ts`, `src/screens/Shop.tsx`, `src/requests/ShopPageFlow.tsx`; `docs/plans/stage-3-elsewhere.md`). Two new Lab states; the inventory's rows of B04 and B31. Recorded PR #341's merge and `main`'s runs.

**Why:** Accueil is where a buyer finds the day's prices, and a shop's page is where they check one shop's (ux §04, §27; spec §6).

**Verified:** On this tree in the session: 3,103 of the app's tests, the type check, ESLint, Prettier and the copy lint. One fresh subagent before the branch was opened: 2 must-fix, 3 should-fix, 4 small, all settled. On `dev`: the server's part (PR #340) is live since 12:24 UTC: the list of packs, one pack's prices and a sample shop's page answer and pass the app's own checks (`src/api/shapes.ts`). No pack is followed there yet, so nothing shows a price: the founder follows one and opens Le Prix du Jour in Studio, then the api lane runs its seed.

**Not verified:** On an emulator: the `app` run of this push shoots both states. Home's time to show with one read more (spec §33), and the pages on a phone.

**Decisions and questions:** None new; the plan's "Decided here" lists the choices.

**Next:** `ci` green on this commit, the `app` shots read beside F01 of handoff 6, the PR, its merge.
