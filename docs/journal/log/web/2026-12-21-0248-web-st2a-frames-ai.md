#### 2026-12-21 02:48 UTC · web · web/st2a-frames-ai · PR none

**Did:** Slice 6.2a of `docs/plans/stage-2a-web-frames.md` (new section; 6.2 now in three parts), on the mock: handoff 4's part 2 F01 to F10 for seven states. S01's budget line as F01's one line (`app/(studio)/page.tsx`, `src/ai.ts` `spendingLine`); S14's AI switches as F02's table with its stop band and F03's cards, the AI preview in F04's columns with its consequences first in the page's order (`parametres/interrupteurs/flow.tsx` `AiSwitches`, `effectWord`, `PreviewView`, `AiEffect`); Modèles et consignes in F05's tables with F06's cards, F07's strip and a line at the budget's stop (`parametres/ia/modeles/page.tsx`, `src/viewer.ts` `aiStoppedOf`, null when the overview didn't answer); Budget IA's month card, thresholds table and F09's cards, F10's stop page with F08's link to the switches and FQ98's thresholds kept (`parametres/ia/budget/page.tsx`); `app/globals.css`'s part 2 block; the new words in `strings/studio.json`; the seven inventory rows `built` with their differences. Also records PR #239's merge (`47c2b7e`) and `main`'s runs on it (`ci`, `web`, `deploy-dev` and `app`, all green), and corrects its opening time (01:03 UTC, not 01:05).

**Why:** The plan's slice 6: this lane's states rebuilt from handoff 4's frames, the founder's "ok" at 23:42 UTC on 2026-12-20.

**Verified:** Studio's typecheck, eslint and copy lint (0 findings); Vitest 1,163 of 1,163; the smoke suite 462 of 462 (10.6 min) after the review's fixes, 462 of 462 before them; every new screenshot read beside its frame at 1280 and 390, and at 320 and 200 % for overflow. A fresh subagent review: two must-fix and four should-fix, all fixed; its nits fixed but one answered (this lane's state, "A fresh review").

**Not verified:** `ci`, `web` and `app` on this commit (to run after the push); `dev` (the pages read the mock; S14's AI pages on `dev` wait for the founder's own check).

**Decisions and questions:** The plan's differences, each in its inventory row: no amount the API doesn't give (none on S01's line, none per threshold); the AI table stays in the switches page; no "État demandé" select; Studio's words kept ("traitement" for "workflow"); F10's thresholds kept for FQ98. New words for the founder in the PR (D6).

**Next:** Push; `ci`, `web` and `app` green; open the PR, assign it, record its number; `mergeable_state` and a trial merge; the founder's card.
