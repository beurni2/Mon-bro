#### 2026-12-25 03:11 UTC · app · app/st3-price-guidance · PR none

**Did:** Built slice 10 of Stage 3's plan: searching Le Prix du Jour in one's own words, or aloud (`apps/mobile/src/daily/{useDayGuide,dayGuided}.ts`, `src/api/dayGuidance.ts`, `src/screens/DayGuided.tsx`; `docs/plans/stage-3-app-price-guidance.md`). Six new Lab states; the inventory's rows. Recorded PR #361's merge and `main`'s runs.

**Why:** A buyer who writes « le prix du riz », or says it, finds the product without knowing how the list spells it (ai §8.1).

**Verified:** On this tree in the session: 3,630 of the app's tests, the type check, ESLint, Prettier and the copy lint. Two fresh subagents before the branch was opened: 5 must-fix, 9 should-fix, 14 small, all settled. On `dev`: the seven operations of `/v1/daily-price-guidance` answered 401 without an account on 25 December: they're served; `words_served` and `voice_served` are false until the switch `ai_price_guidance` is on.

**Not verified:** On an emulator: the `app` run of this push shoots the six states. The flow on a phone, on `dev`.

**Decisions and questions:** None new; the plan's "Decided here" lists the choices.

**Next:** `ci` green on this commit, the `app` shots read beside F02 of handoff 6, the PR, its merge.
