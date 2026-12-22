#### 2026-12-22 00:04 UTC · app · app/st2a-frames-pro-requests · PR none

**Did:** Rebuilt M05 and M06's fourteen states from handoff 4's part 6, F09 to F22 with its reference R01 (`docs/plans/stage-2a-app-frames.md`, "8.6b: what changes"): the requests' cards, offline and way back (`apps/mobile/src/screens/Leads.tsx`, `src/pro/LeadsFlow.tsx`, `src/pro/leadWords.ts`); the offer's refused fields, its withdrawal in a sheet and what became of it (`src/screens/Offers.tsx`, `src/pro/OffersFlow.tsx`); the conversation's report in the message and its reply in the dock (`src/screens/Thread.tsx`, `src/pro/ThreadFlow.tsx`, `src/requests/reportFlow.ts`, `src/ui/Screen.tsx`). The catalog photo's box is one component (`src/ui/CatalogPhoto.tsx`). Recorded PR #254's merge and `main`'s runs. The inventory's 14 rows are `built`.

**Why:** Slice 8 rebuilds handoff 4's `received 4` states from their frames (T50). The review found that a report whose answer was lost, then refused for too many tries, left nothing to press (T54).

**Verified:** The whole app suite: 2 414 tests in 76 suites pass; TypeScript, ESLint, the copy lint and Prettier pass. A fresh subagent's review: 1 must-fix, 4 should-fix, 9 nits, all fixed; no leak found.

**Not verified:** The emulator's shots (this commit's `app` run); TalkBack, VoiceOver, a phone's keyboard over the docked reply.

**Decisions and questions:** No new words on screen. Kept beside the frames, each on its row: a closed conversation's message can still be reported; while a report is in doubt « Annuler » is held; the tab bar marks Demandes where the form was opened from a request; at large text or on a short window the reply goes back under the messages.

**Next:** the shots beside F09 to F22; `main` merged in and the PR once 8.5b, 8.5c and 8.6a are on `main`.
