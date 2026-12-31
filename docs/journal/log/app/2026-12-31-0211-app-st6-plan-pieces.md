#### 2026-12-31 02:11 UTC · app · app/st6-plan-pieces · PR none

**Did:** Several pieces for one buyer in a Plan d'offre (`docs/plans/stage-6-app-plan-pieces.md`, ADR-098, FQ162), over the server's PR #589:
- « Confirmer ma participation » asks « Combien en veux-tu ? », up to what the shop allows; each amount is the server's for that number (`src/plans/JoinFlow.tsx`, `joinWords.ts`, `src/api/joining.ts`, `src/ui/Stepper.tsx`).
- The plans' pages, a payment, the final price, the pickup, the counter and a case say pieces, and how many a sum is for (`src/plans/planWords.ts`, `src/pro/shopPlanWords.ts`, `counterWords.ts`).
- The shop's form has « Maximum par acheteur » and no minimum; drafts and plans from before keep what they were sent with (`src/pro/planForm.ts`, `planDrafts.ts`).
- 17 new Lab states with their inventory rows; four audit rows; ADR-098 and FQ162. The journal records PR #590's merge.

**Why:** The founder's words of 30 December 2026 (21:09 UTC), « Count pieces » (21:16) and the drawing they approved at 21:27 with two corrections: no minimum, simpler words.

**Verified:** The whole app suite before the reviews' corrections, 5,970 of 5,971, its one failure a state's name missing from a list in `tests/screens.test.tsx`, corrected and run again; since, over `main` with PR #589 and PR #590, the suites of every file touched (781 tests). Types, lint, copy lint, no unused string. Two fresh reviews by subagents that hadn't seen the work, one of them on money, on two buyers at once and on what each page may say: no wrong charge and no leak; every finding corrected, each with a test where one could show it. The pages looked at in the session at 390 and 320 points and at 200 % text.

**Not verified:** On the emulator, on a phone and on `dev`; TalkBack and VoiceOver.

**Decisions and questions:** ADR-098. FQ162: a buyer starts at one piece, chooses on the page that confirms, and reads how few are left only after asking for more; defaults stand until the founder answers.

**Next:** `ci`, `web` and the `app` run on this head, the PR, the pictures read, the founder's card.
