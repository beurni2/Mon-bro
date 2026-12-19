#### 2026-12-19 00:18 UTC · web · web/st2a-studio-ai-controls · PR none
**Did:** Started the web plan's slice 2a (`docs/plans/stage-2a-web.md`, slice 2) on the mock of api [PR #211](https://github.com/beurni2/Mon-bro/pull/211)'s contract, and recorded [PR #210](https://github.com/beurni2/Mon-bro/pull/210)'s merge (`f6c85eb`). New pages `apps/studio/app/(studio)/parametres/ia/modeles/page.tsx` (S14 / Modèles et consignes, `getStudioAiModels`, admin) and `parametres/ia/budget/page.tsx` (S14 / Budget IA, `getStudioAiBudget`, admin and finance), each with its loading state; `src/ai.ts` formats US-dollar micro-amounts, basis points, thresholds and months, and picks only the fields each page shows; S01's overview shows `ai_spending` as one warning card, with a link for those who may read the budget. The rail and `/parametres` open the first settings page the viewer may read. New strings under `ai.*` and `nav.aiModels`, `nav.aiBudget`; fixtures `web-overview-ai-stopped`, `web-overview-ai-finance`; tests `src/ai.test.ts` (16) and `e2e/ai.spec.ts` (10). Five INVENTORY rows keep `requested 4` with a "built from components meanwhile" note.

**Why:** Stage 2A's Studio AI controls (ai §17 and §15.3; FQ63, FQ95, FQ98); the switches (slice 2b) wait for the api lane's wider `FeatureKey` and `FeatureScope` and `AI_LOCKED`.

**Verified:** In `apps/studio`: `vitest run src/ai.test.ts src/roles.test.ts`; `pnpm run -s typecheck`; `npx eslint apps/studio`; the copy lint (0 findings); after a fresh build, smoke `ai.spec.ts` 10 of 10, and `ai`, `forms`, `overview`, `switches` and `geography` specs 137 passed. Screenshots at 1280, 390, 320 and 390 at 200 % looked at.

**Not verified:** `ci` and `web` on this commit; the pages against `dev` (the api lane builds both operations in its slice 2); the founder's look on a phone.

**Decisions and questions:** Amounts stay in US dollars, never converted to F CFA (FQ95's default); under one cent reads "moins de 0,01 $ US". The budget page adds a card for the highest threshold crossed, with its time, and the stopped state says what keeps working. No new FQ or ADR.

**Next:** The fresh review and its fixes; `ci` green; open the PR; the founder's card; then slice 2b `web/st2a-studio-ai-switches` once the api lane's switch keys are on `main`.
