#### 2026-12-23 09:19 UTC · web · web/st2a-redesign-cases · PR #301

**Did:** Fixed the keyboard tests that failed `web` on `84085f9`, and recorded the pull request, #301. `e2e/helpers.ts` `skipToContent` presses Enter on "Aller au contenu" and waits for a drawn frame; `navigation.spec.ts`, `vocabulary.spec.ts`, `indexing.spec.ts` and `ai-usage.spec.ts` use it, and `navigation.spec.ts` waits for the page's own content after its second visit. No assertion is removed or loosened; no page changes.

**Why:** `web` (51291077252) failed 1 of 494: "the frame from the keyboard" expected the focus on "Indexation" and found it nowhere. Two causes, both the test's own speed. Chromium moves the keyboard's place to the page's content in the frame after the click, before `hashchange`: a Tab sent within that frame leaves the document (traced with the page's own events; 5 failures out of 12). And the streamed page replaces its skeleton in a frame after `load`: a Tab before that finds no link in `main`. A hand is never that fast.

**Verified:** `navigation.spec.ts`'s keyboard test 60 times out of 60; the four specs whole, 57 passed; `tsc`, `eslint`, `format:check`. `ci` (51291077216) green on `84085f9`. `main`'s `ci` (51290398797), `web` (51290398820) and `deploy-dev` (51290399089) green on `7f1b0bea7`.

**Not verified:** `ci` and `web` on this commit. On `dev`, signed in: this session can't sign in.

**Decisions and questions:** None.

**Next:** `ci` and `web` green on this commit, the pull request's evidence filled in, its approval, then the merge on the coordinator's go.
