#### 2026-12-13 23:02 UTC · app · app/st2-requests-suggestions · PR none

**Did:** Fixed the fresh review of `c0a42a3` (2 must-fix, 8 should-fix, 6 nits). `src/requests/draft.ts`: `FindDraft.suggesting` keeps the fields sent (`PendingSuggestion`, parsed with the contract's lengths), and `waitsOn` with `useFindDraft`'s `keep` rule: a draft that names an entry or other words no longer waits on a suggestion. `src/requests/SuggestFlow.tsx`: F11 opens on what a send with no answer went with; RATE_LIMITED and an ended session keep the key for the suggestion and the answer (`unjudged`); F28's links start a new draft over another search's, and a second press opens nothing more; `useCloseOnBack` (Android's Back, iOS's swipe) closes the number's warning; the said line follows the status read; F12 opens only while F11 is there; the name's cut never splits an emoji. `FindFlow.tsx` suggests with no entry; `MineFlow.tsx` uses `waitsOn`. Copy: a refused field, the two lost answers, B08 offline, the guest's line, one new line (`suggest.view.moved`). 8 Lab states from components (224) and their inventory rows.

**Why:** the review's findings (`docs/GITHUB.md`): a restart that lost the fields sent a second key (T54), and a draft could claim a suggestion after another product was chosen (T64, cat §6.3).

**Verified:** `CI=1 npx jest`: 1 265 tests in 44 suites (`tests/suggest.test.tsx` 24: 7 new); typecheck, ESLint, Prettier, the copy lint and `node scripts/lab-states.mts` pass. Each new test fails with its fix undone (the prefill, the waiting rule, the kept key, the new draft, the Back handler). `ci` passed on `c0a42a3` (run 49173858577).

**Not verified:** the shots of this commit against F04, F11, F12 and F26 to F28 (its `app` run cancels `c0a42a3`'s); nothing tried on `dev`.

**Decisions and questions:** after a lost send, F11 keeps the fields sent in the session's draft note until the answer comes (deleted at sign-out), as the draft already keeps the private budget; F28 over another search's draft replaces it (one Trouve-moi ça draft at a time), said in the PR. Not taken: a marker on Recherches' suggestions when their read is stale. PublishFlow (B07) also drops its key on RATE_LIMITED: its own PR later. No new FQ.

**Next:** this commit's `app` shots against the frames, then the PR and the founder's card (`docs/journal/app.md` section 1, "Next, in order", step 1).
