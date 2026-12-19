#### 2026-12-19 09:43 UTC · api · api/st2a-ai-messages · PR none

**Did:** Recorded PR #221's merge (`d5cbb34`, 07:51 UTC; on `main`, `ci` 50461982288, `web` 50461982299, `app` 50461982296 and `deploy-dev` 50461982285 green, 0038 applied on `dev`, the probe 116 of 116). Built Stage 2A's slice 2, part 4 (`docs/plans/stage-2a-messages.md`), the buyer's words on the fake model: migration 0039 (`app.ai_call`, `app.ai_cache`, the `ai.purge` job), `withoutContactDetails`, `services/api/src/ai/language.ts`, `prompts.ts`, `validate.ts`, `purge.ts`, `sessions.ts` `interpreted`, and `sendIntentGuidanceMessage` in three steps (the lease, the call with no transaction open, the answer). The privacy matrix gains nine message states, and the scanner reads every model call. `syntheticNumber` never repeats in a file. A fresh review's 2 must-fix and 8 should-fix are fixed or answered (section 4's row).

**Why:** B05's words box (the app lane's slices 3 and 4) needs the words read; T67 and T68 hold from the first model call.

**Verified:** On the session's Docker Postgres 17.11, fresh with 0039: the DB suite 1 189 of 1 189 (`tests/src/requests/guidance-messages.test.ts` 15), the privacy suite 55 of 55; `services/api` 295, `packages/domain` 265, `packages/contracts` 1 610; root typecheck, eslint, prettier.

**Not verified:** On `dev`: `ai_request_guidance` stays off until this is deployed and the founder turns it on. No real model: the Cloudflare adapter is slice 7c.

**Decisions and questions:** A refusal isn't kept under its key (`idempotency_record` holds 200 to 202): a failed session answers STATE_CONFLICT after, and a provider failure or a timeout is read afresh; the contract says so. The server's timeout is 8 s. An inferred number the words don't hold waits for a tap and filters nothing until then.

**Next:** Push, `ci`, the PR and the founder's card; then slice 3b, retrieval by meaning (0040).
