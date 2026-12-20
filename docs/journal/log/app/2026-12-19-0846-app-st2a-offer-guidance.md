#### 2026-12-19 08:46 UTC · app · app/st2a-offer-guidance · PR none

**Did:** Fixed a fresh subagent's review of `f57c0c1` (no must-fix, 6 should-fix, 7 nits). `src/pro/offerGuide.ts`:
- M06 / Décrire l'offre is drawn at once while the session opens, one opening at a time, so the form is a tap away. Words sent meanwhile go once it opens.
- A session opened after « Remplir le formulaire » or the composer's closing is discarded as it comes (an epoch, as M07's hook has).
- « Préremplir mon offre » opens a new session when a reopening after SESSION_EXPIRED was lost.
- STATE_CONFLICT again, once the session reads open, reads the lead again and gives the form (FQ69).
- A session on another revision than the lead read reads the lead again.
- A manual step that still holds values proposes them, without the manual line (`offerRouteOf`).
- `decide` lets only « Retirer » empty the registration.

Copy: the hint no longer names a note, the lost line no longer promises a single analysis, the button no longer repeats « Mon Bro lit votre description… », and the form's line is a live region. Fourteen tests added; the plan and the inventory rows say the same.

**Why:** The review's findings, each checked against the code.

**Verified:**
- `tsc --noEmit`, eslint over `src`, `tests` and `fixtures`, the copy lint, `pnpm run format:check`.
- `tests/offer-guide.test.tsx` (36) and `tests/offer-guided.test.ts`.
- The whole app suite: 76 suites, 2 263 tests, all passed.

**Not verified:**
- The Lab's shots (the `app` run on push).
- `ci` on `f57c0c1` (run 50465051731) failed in `postgres`, in `tests/src/support/accounts.test.ts` (ADR-058's session count). That is the api lane's test, and this branch touches nothing it runs; this push runs it again.

**Decisions and questions:**
- Answered, not changed: on M06 / Explication the title and the card's heading are both « Wi-Fi · obligatoire », as F28 draws them.
- Answered, not changed: unknown refusal codes at a message give the lost line, since `failureOf` can't tell them from a lost answer.
- Answered, not changed: a signed-out re-read leaving Décrire busy is moot, because sign-out unmounts the composer.
- Corrected: the claim of a discard at sign-out. The account is gone first, so the session expires on its own (FQ98).

**Next:** `ci` green, the PR, the shots against F26 to F29 and F34, the founder's card.
