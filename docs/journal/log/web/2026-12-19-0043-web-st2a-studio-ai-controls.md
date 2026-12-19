#### 2026-12-19 00:43 UTC · web · web/st2a-studio-ai-controls · PR none
**Did:** Fixed the findings of a fresh review of `47d6f8a` (0 must-fix, 3 should-fix, 10 nits). `apps/studio/src/ai.ts`: `pickModels`, `pickSpending` and `spendingLine` take the answer as unknown and check each field (roles, providers, modes and thresholds from closed lists, whole micro-dollars and basis points, instants, a role, mode or threshold twice), so a malformed answer shows the page's "indisponible" panel and S01 leaves its line out instead of failing; `usd` writes the cent below, in whole numbers. S01's line shows only to admin and finance, and the stop as a critical status, as S14 shows it; at 100 % before the stop, its own body (`ai.line.reachedBody`). `src/roles.ts` `settingsPage` gives Paramètres' first page to the rail and to `/parametres`. New `e2e/ai-fixtures.ts` plants a provider's account id, token, endpoint and a prompt's text at the top and on every row of both answers and on S01's line; `e2e/ai.spec.ts` checks none reaches the HTML or its payload, that support never sees the line, and snapshots `S14-ia-budget-sous-les-seuils`.

**Why:** T9 and T57 (the plan's promise of planted fields at the page), Studio's rule of never guessing from an answer the contract doesn't allow, FQ95 (admin and finance alone), and the plan's list of budget states.

**Verified:** In `apps/studio`, the whole unit suite on `47d6f8a` (988 passed), then `vitest run src/ai.test.ts src/roles.test.ts` after the fixes (98 passed); `pnpm run -s typecheck`; `npx eslint apps/studio`; the copy lint (0 findings); after a fresh build, smoke `ai`, `overview`, `forms`, `switches` and `geography` specs, 138 passed; the new screenshots looked at.

**Not verified:** `ci` and `web` on this commit; the pages against `dev`; the founder's look.

**Decisions and questions:** Amounts show the cent below rather than the nearest (FQ95 says "rounded to the cent"; the cent below never shows the limit reached before it is), said in the PR. Answered, not changed: the model's `code` class is styled (`app/globals.css` `.code`); T69's plan lists wait for Les bons plans' AI. No new FQ or ADR.

**Next:** Push; `ci` and `web` green; open the PR; the founder's card.
