#### 2026-12-21 21:02 UTC · app · app/st2a-frames-receipt · PR none

**Did:** Recorded PR #254 (B22's and B23's states) squash-merged as `ec62536` at 20:52 UTC at the founder's approval of `3ea59ed` and the coordinator's go. Rebuilt B24's 12 states from handoff 4's part 5, F11 to F22 (`docs/plans/stage-2a-app-frames.md`, "8.5b: what changes"): « Frais déjà inclus dans ce montant. » under « Payé au comptoir » (`apps/mobile/src/requests/receiptWords.ts` `paidOf`), « Ton avis sera public » before « Publier mon avis », the scores, the review given with what is public in its own card and the purchase's month, the stops in part 3's notice look (`src/screens/Receipt.tsx`); a review with no answer back held as sent until an answer judges its key (`src/requests/ReceiptFlow.tsx` `JUDGED`). A Lab state for a fee's long label (V02). The inventory's 12 rows are `built`.

**Why:** Slice 8 rebuilds handoff 4's `received 4` states from their frames (T50). A changed review sent after one that may be published would meet STATE_CONFLICT and lose the buyer's words, so F14 holds them (T54).

**Verified:** The whole app suite: 2 405 tests in 76 suites pass; TypeScript, ESLint, the copy lint and Prettier pass. Freeing the held review on any answer, as before the review, fails the new test. A fresh subagent's review: no must-fix, 6 should-fix, 9 nits, fixed but two small ones said in the state.

**Not verified:** The emulator's shots (this commit's `app` run); TalkBack and VoiceOver on a phone; `main`'s runs on `ec62536`, still going at this commit.

**Decisions and questions:** New words for the founder (D6), part 5's own proposals: « Frais déjà inclus dans ce montant. » and the card « Ton avis sera public » with its sentence. The fees are said included only when nothing was paid online. The months' names are the public pages'.

**Next:** `ci` green, the PR, its number and `main`'s runs in a journal-only commit, the shots beside the frames, the founder's card.
