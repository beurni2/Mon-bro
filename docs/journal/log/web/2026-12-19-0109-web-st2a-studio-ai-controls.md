#### 2026-12-19 01:09 UTC · web · web/st2a-studio-ai-controls · PR none
**Did:** `ci` ([50420367774](https://github.com/beurni2/Mon-bro/actions/runs/50420367774)) and `web` ([50420367777](https://github.com/beurni2/Mon-bro/actions/runs/50420367777)) failed on `7ea9cd8`: three S05 smoke tests in `apps/studio/e2e/moderation.spec.ts` (the queue, a request, a dismissal), all at `noneOf`'s check that no "budget" appears anywhere in the page's HTML or its payload (T8). The rail on every Studio page now holds "Budget IA", its address `/parametres/ia/budget` and the rail's `aiBudget` flag. `noneOf` sets aside those three alone (`RAIL_AI_BUDGET`) before looking for the word, so any other "budget" still fails: a field's name, a label, an amount's caption.

**Why:** The check guards a buyer's budget (T8); Studio's own AI spending page, which the plan names (S14 / IA / Budget, FQ63), is not one. Renaming the page to dodge the word would hide what it is.

**Verified:** The whole Studio smoke suite locally, 383 of 383 passed; `moderation.spec.ts`'s typecheck and format.

**Not verified:** `ci` and `web` on this commit.

**Decisions and questions:** The narrowed check is said in the PR for the founder (T58: a test changed, and why). Lesson: a change to the rail runs the whole smoke suite before a push, not only the specs it touches.

**Next:** Push; `ci` and `web` green; open the PR; the founder's card.
