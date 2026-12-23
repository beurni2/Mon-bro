#### 2026-12-23 09:49 UTC · web · web/st2a-redesign-cases · PR #301

**Did:** Corrected the entry of 09:19 UTC on 2026-12-23 and its fix. The keyboard test failed for one reason: after its second visit, `navigation.spec.ts` pressed "Aller au contenu" and Tab while the page was still its skeleton, which has nothing to reach. It now waits for the page's title. `skipToContent` is removed, and `vocabulary.spec.ts`, `indexing.spec.ts` and `ai-usage.spec.ts` are as they were on `84085f9`: they already wait for the title. The inventory's row S13 / Catalogue et demande says that its sentence about reports is gone.

**Why:** A second fresh review, of the three small changes made after the first one (the refused cursor, that sentence, the keyboard tests). It found no must-fix, and two should-fix: that row, and the explanation. The frame after the click that the earlier entry named isn't a cause: with the page's content there and no wait for a frame, the focus was never lost (0 of 25 in the review). What passes is the wait for the content.

**Verified:** `navigation.spec.ts`'s keyboard test, 60 times out of 60, with that wait alone; `format:check`, `eslint`, `tsc`. `ci` (51296715504) and `web` (51296715469) were green on `b107953`.

**Not verified:** `ci` and `web` on this commit. On `dev`, signed in: this session can't sign in.

**Decisions and questions:** None.

**Next:** `ci` and `web` green on this commit, its approval, then the merge on the coordinator's go, after the api lane's PR #298.
