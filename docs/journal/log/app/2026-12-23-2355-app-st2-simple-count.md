#### 2026-12-23 23:55 UTC · app · app/st2-simple-count · PR none

**Did:** M11 / Stock lists the branch's products from Mes produits, each with its numbers or « pas encore compté », whose touch opens its first count in the condition it's sold in (`docs/plans/simple-count.md`; `apps/mobile/src/pro/StockFlow.tsx` `stockItems`, `StockListFlow`; `src/screens/Stock.tsx`). « Catalogue partagé », its search of the whole catalog and the question « Neuf ou d’occasion ? » are gone (`CatalogFlow.tsx`, `Catalog.tsx`, two routes, `variantsQuery`), with the count of the other condition. « Produits proposés » in Mes produits keeps for 30 days a proposal answered without being registered (`src/api/proposals.ts` `listedOf`).

**Why:** The founder's standing rule of 2026-12-23 (ADR-067), "very simple and easily understandable": a shop had two lists of what it sells, and a third page between them. It was this lane's own next slice (`docs/plans/stage-2-app-mes-produits.md`, "Not in this slice").

**Verified:** The whole app suite passes (2,927 tests); TypeScript, ESLint, the copy lint and Prettier pass. One fresh subagent before the first commit: no must-fix, 5 should-fix, 6 small points, all fixed or answered (the plan's "Review").

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, `dev`.

**Decisions and questions:** FQ107, with its default. KD24; two states retired, one new. Records PR #319's merge (`d3c6e49a4`, 22:54 UTC, the founder's card at 22:33 UTC) and `main`'s runs on #317 (`ci` 51444780510, `deploy-dev` 51444780515, `app` 51444780462) and on #319 (`ci` 51457980186, `deploy-dev` 51457980173, `app` 51457980142), all passed.

**Next:** Read its shots, open its PR, the founder's card, the merge; tell the api lane the app no longer calls `searchVariants`; then what the founder's try of both apps finds, and handoff 6 cut to the simpler pages.
