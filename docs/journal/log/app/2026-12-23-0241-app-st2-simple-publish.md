#### 2026-12-23 02:41 UTC · app · app/st2-simple-publish · PR none

**Did:** Publishing a request on two pages, the first of the seven parts that make the buyer's app and Espace Pro simpler (`docs/plans/simple-publish.md`). Results: one row per product, a family chosen at once (`apps/mobile/src/screens/Find.tsx`, `src/requests/FindFlow.tsx`). The first page asks the product, the quantity, the condition and the private budget, the rest behind « Ajouter une précision » (`src/screens/Compose.tsx`, `src/requests/ComposeFlow.tsx`). « Vérifie ta recherche » says what shops will read, the zones, the count, the budget and the expiry, and publishes (`src/screens/Publish.tsx`, `src/requests/PublishFlow.tsx`). « Modifie ta recherche » shares the shorter form. A shop's page shows no description when the buyer wrote none (`src/pro/leadWords.ts` `wordsOf`).

**Why:** The founder, 2026-12-23: both apps must not be "overly design" and be "very simple and easily understandable"; they chose all seven parts by card (02:34 UTC).

**Verified:** The whole app suite: 2,778 tests; TypeScript, ESLint, the copy lint, Prettier. A fresh subagent's review, privacy included: 2 must-fix, 4 should-fix, 5 nits, all fixed but one (the plan lists them).

**Not verified:** The Android screens: the `app` workflow draws them on this push. Nothing tried on `dev`.

**Decisions and questions:** ADR-067 (how much a page shows follows the founder's word before its frame) and FQ106 (no description goes as the product's title), both waiting for the founder with the PR.

**Next:** Read the shots at 390, 320 and 200 % beside `main`'s, then the PR and its card.
