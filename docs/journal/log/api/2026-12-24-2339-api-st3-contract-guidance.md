#### 2026-12-24 23:39 UTC · api · api/st3-contract-guidance · PR none

**Did:** Stage 3's slice 11, its contract (`docs/plans/stage-3-price-guidance.md` section 2): `createDailyPriceGuidance`, `getDailyPriceGuidance`, `sendDailyPriceGuidanceMessage`, `answerDailyPriceGuidance`, `discardDailyPriceGuidance` and the two recording operations (`packages/contracts/src/operations/ai.ts`), with `DailyPriceGuidance`, its filters, its step and its taps (`schemas/ai.ts`) and their examples (`fixtures/ai.ts`). They're in `PLANNED` (`services/api/src/routes.ts`) until the server's pull request. `listDailyProducts` says `words_served` and `voice_served` (`services/api/src/daily-prices.ts`), both false until the server's pull request, so the app never draws a microphone that would fail. Recorded the merge of PR #355.

**Why:** ai §8.1 (B10): a buyer finds the packs of Le Prix du Jour in their own words; the app lane builds its page on the mock meanwhile.

**Verified:** `packages/contracts/src/contract.test.ts` (each session's answer on its own paths alone, no field for an amount, a condition or a quantity, every example's step offers what its packs hold); the prices of the day, the shops' prices and the rule that hides one, 57 of 57 in the session, and the matrix's own file, the scanner and the harness, 55 of 55; the contract's own 1,881; the three apps' types. Three fresh reviews of the contract and the server together: what they asked of the contract is done.

**Not verified:** nothing on `dev`: the operations answer as a path the API doesn't serve.

**Decisions and questions:** none new. `AiMode` and `FeatureKey` stay as they are: Studio types its pages on both, whose words for the new ones are on `main` since PR #346, and the server's pull request widens them.

**Next:** `ci`, the PR, its approval, the squash; then the server (`api/st3-price-guidance`, migration 0057).
