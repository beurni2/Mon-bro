#### 2026-12-19 04:50 UTC · api · api/st2a-contract-usage · PR none

**Did:** Recorded PR #215's merge (`3b52b5d`, 03:56 UTC; `ci` 50440397244 and `deploy-dev` 50440397194 green, 0037 applied, the probe 115 of 115) and ADR-061's approval with it. Then, at the web lane's ask for S13's AI usage (handoff 4's F11, through the coordinator), changed the contract alone: `StudioAiUsage` gains `total` with the cache's share, `by_mode`, `by_model` (each with its cache share where the cache can answer) and `test_adapter`, the test adapter kept out of the totals; `from` is included and `to` excluded; three examples that add up (`this_month`, `last_month`, `empty`); the second unmet search's last day moved into December; `ai_merchant_guidance` named as one switch for Mon Bro where two descriptions said "off for the branch". `openapi.json` written again.

**Why:** Studio shows what the API counts and adds nothing up; F11 draws an overall total, the cache's share, tables by mode and by model and the test adapter in a strip of its own. The switch has been platform-wide since PR #212.

**Verified:** `packages/contracts` vitest 1 610 (the new test "give Studio's usage counted by the API, the test adapter apart, so S13 adds nothing up (the examples are their rows' sums)" fails on a wrong share or a share on Whisper's item, checked by changing the example and restoring it); root `pnpm run typecheck` and `pnpm run lint`; Studio's vitest 1 004; `apps/mobile` `npx jest tests/api-shapes.test.ts` 35; `services/api` `src/app.test.ts` 11; the copy lint.

**Not verified:** No route serves `getStudioAiUsage` until slice 6; its counting is that slice's to test against Postgres.

**Decisions and questions:** The cache's share counts a language model's calls alone, since the cache answers neither an embedding nor a transcription; rounded down, as `used_basis_points`. `test_adapter` is absent when the adapter wasn't used. Part 3 splits in two (sessions without a model on 0038, messages on 0039), told to the coordinator.

**Next:** A fresh review, `ci`, the PR and the founder's card; then part 3, `api/st2a-ai-module`.
