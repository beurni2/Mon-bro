#### 2026-12-21 22:46 UTC · app · app/st2a-frames-pro-setup · PR none

**Did:** Rebuilt M01, M02 and M03's eight states from handoff 4's part 6, F01 to F08 (`docs/plans/stage-2a-app-frames.md`, "8.6a: what changes"): the branch's city and zone read in the fields' place and the dock naming it (`apps/mobile/src/screens/Register.tsx`, `src/pro/RegisterFlow.tsx`), a file refused on the critical edge (`Attachments.tsx`), a piece chosen no longer asked for (`Verification.tsx`), several drafts counted by kind (`src/pro/drafts.ts`, `ShopFlow.tsx`), one refusal for every screen (`src/pro/DeniedFlow.tsx`), Android's Back on both (`src/nav/back.ts`). Every Espace Pro dock names its branch in the small type, in forest. Recorded PR #254's merge and `main`'s runs. The inventory's 8 rows are `built`; part 6 is split in five.

**Why:** Slice 8 rebuilds handoff 4's `received 4` states from their frames (T50). The review found that the stock refused in Ventes couldn't be left.

**Verified:** The whole app suite: 2 403 tests in 76 suites pass; TypeScript, ESLint, the copy lint and Prettier pass. A fresh subagent's review: 1 must-fix, 5 should-fix, 7 nits, all fixed; undoing each fix fails its test.

**Not verified:** The emulator's shots (this commit's `app` run); TalkBack, VoiceOver and a phone's own Back.

**Decisions and questions:** New words for the founder (D6): « Document demandé », « Documents demandés », « Réponse à une demande », « Proposition de produit », « 1 brouillon », « N brouillons ». Where the frames' notes send Android's Back elsewhere (F01 to F04), the app's way stays, said on the rows.

**Next:** `main` merged in; the shots beside F01 to F08; the PR once 8.5b and 8.5c are on `main`.
